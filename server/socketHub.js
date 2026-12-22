const db = require('./db');
const roomManager = require('./roomManager');
const { getGameModule, getAllGameModules } = require('./gameRegistry');

async function resolveAuthUser(authToken) {
  if (!authToken) return null;
  const userId = db.verifyAuthToken(authToken);
  if (!userId) return null;
  return db.getUserById(userId);
}

function createHubHelpers(io) {
  function broadcastRoom(room) {
    if (!room) return;
    for (const player of room.players) {
      if (player.socketId && !player.isBot) {
        io.to(player.socketId).emit('game:state', room.getStateForPlayer(player.id));
      }
    }
  }

  function broadcastRoomList() {
    io.emit('rooms:list', roomManager.getRoomList());
  }

  function emitChatMessage(room, msg, channel = 'public') {
    if (!room || !msg) return;
    // Allow games with secret chat channels (like Werewolf) to filter recipients strictly!
    if (typeof room.getChatRecipients === 'function') {
      const recipients = room.getChatRecipients(channel);
      for (const p of recipients) {
        if (p.socketId && !p.isBot) {
          io.to(p.socketId).emit('chat:message', msg);
        }
      }
    } else {
      io.to(room.code).emit('chat:message', msg);
    }
  }

  async function handleGameOver(room) {
    try {
      const results = typeof room.getResultsForStats === 'function' ? room.getResultsForStats() : [];
      if (!results.length) return;
      const updatedUsers = await db.recordGameResults(room.gameId, results);
      for (const u of updatedUsers) {
        const player = room.players.find((p) => p.userId === u.id && p.socketId && !p.isBot);
        if (player) {
          io.to(player.socketId).emit('auth:userUpdated', { user: u });
        }
      }
    } catch (err) {
      console.error('[RecordGameResults error]', err.message);
    }
  }

  function getRoomForSocket(socket) {
    const code = socket.data?.roomCode;
    if (!code) return { room: null, player: null };
    const room = roomManager.getRoom(code);
    if (!room) return { room: null, player: null };
    const player = room.getPlayer(socket.data.playerId);
    return { room, player };
  }

  return {
    broadcastRoom,
    broadcastRoomList,
    emitChatMessage,
    handleGameOver,
    getRoomForSocket,
  };
}

function attachSocketHub(io) {
  const helpers = createHubHelpers(io);
  const { broadcastRoom, broadcastRoomList, emitChatMessage, handleGameOver, getRoomForSocket } = helpers;

  // Shared Bot automation loop across all registered games
  setInterval(() => {
    for (const room of roomManager.getAllRooms()) {
      try {
        const mod = getGameModule(room.gameId);
        if (!mod || typeof mod.runBotStep !== 'function') continue;
        const acted = mod.runBotStep(room);
        if (acted) {
          broadcastRoom(room);
        }
      } catch (err) {
        console.error(`[BotAI:${room.gameId} error]`, err.message);
      }
    }
  }, 1400);

  io.on('connection', (socket) => {
    const safeEmitError = (cb, message) => {
      if (typeof cb === 'function') cb({ ok: false, error: message });
      else socket.emit('game:error', { error: message });
    };

    // Send room list immediately on connect
    socket.emit('rooms:list', roomManager.getRoomList());

    socket.on('rooms:get', (payload, cb) => {
      const list = roomManager.getRoomList(payload?.gameId);
      if (typeof cb === 'function') cb({ ok: true, rooms: list });
      else socket.emit('rooms:list', list);
    });

    socket.on('room:sync', (_payload, cb) => {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) {
        if (typeof cb === 'function') cb({ ok: false, error: 'ไม่ได้อยู่ในห้อง' });
        return;
      }
      player.connected = true;
      socket.emit('game:state', room.getStateForPlayer(player.id));
      if (typeof cb === 'function') cb({ ok: true });
    });

    socket.on('room:create', async ({ gameId = 'sheriff', playerName, roomName, authToken, config }, cb) => {
      try {
        const user = await resolveAuthUser(authToken);
        const finalName = String(playerName || user?.displayName || 'เจ้าเมือง').trim();
        const { room, mod } = roomManager.createRoom({
          gameId,
          hostName: finalName,
          socketId: socket.id,
          roomName,
          hostUser: user,
          config,
          onGameOver: handleGameOver,
          onBroadcast: () => broadcastRoom(room),
        });

        const host = room.players[0];
        socket.data.roomCode = room.code;
        socket.data.playerId = host.id;
        socket.join(room.code);

        if (typeof cb === 'function') {
          cb({
            ok: true,
            code: room.code,
            gameId: room.gameId,
            playPath: mod.meta.playPath,
            playerId: host.id,
            token: host.token,
          });
        }
        broadcastRoom(room);
        broadcastRoomList();
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('room:join', async ({ code, playerName, token, authToken }, cb) => {
      try {
        const cleanCode = String(code || '').trim().toUpperCase();
        const room = roomManager.getRoom(cleanCode);
        if (!room) {
          return safeEmitError(cb, `ไม่พบห้องรหัส "${cleanCode}"`);
        }
        const mod = getGameModule(room.gameId);

        // Attempt reconnect by token (also handles seamless Hub -> Game page redirect!)
        if (token) {
          const existing = room.getPlayerByToken(token);
          if (existing) {
            existing.socketId = socket.id;
            existing.connected = true;
            socket.data.roomCode = cleanCode;
            socket.data.playerId = existing.id;
            socket.join(cleanCode);
            if (typeof cb === 'function') {
              cb({
                ok: true,
                code: cleanCode,
                gameId: room.gameId,
                playPath: mod?.meta?.playPath || `/play/${room.gameId}`,
                playerId: existing.id,
                token: existing.token,
                reconnected: true,
              });
            }
            broadcastRoom(room);
            return;
          }
        }

        const user = await resolveAuthUser(authToken);
        const finalName = String(playerName || user?.displayName || 'ผู้เล่น').trim();
        const player = room.addPlayer(finalName, socket.id, false, user);
        socket.data.roomCode = cleanCode;
        socket.data.playerId = player.id;
        socket.join(cleanCode);

        if (typeof cb === 'function') {
          cb({
            ok: true,
            code: cleanCode,
            gameId: room.gameId,
            playPath: mod?.meta?.playPath || `/play/${room.gameId}`,
            playerId: player.id,
            token: player.token,
          });
        }
        broadcastRoom(room);
        broadcastRoomList();
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('room:addBot', (_payload, cb) => {
      try {
        const { room, player } = getRoomForSocket(socket);
        if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
        if (room.hostId !== player.id) throw new Error('เฉพาะหัวหน้าห้องเท่านั้นที่เพิ่มบอทได้');
        room.addBot();
        if (typeof cb === 'function') cb({ ok: true });
        broadcastRoom(room);
        broadcastRoomList();
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('room:removePlayer', ({ targetId }, cb) => {
      try {
        const { room, player } = getRoomForSocket(socket);
        if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
        if (room.hostId !== player.id && targetId !== player.id) {
          throw new Error('ไม่มีสิทธิ์ลบผู้เล่นนี้');
        }
        room.removePlayer(targetId);
        if (typeof cb === 'function') cb({ ok: true });
        broadcastRoom(room);
        broadcastRoomList();
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('room:leave', (_payload, cb) => {
      try {
        const { room, player } = getRoomForSocket(socket);
        if (room && player) {
          const roomCode = room.code;
          socket.leave(roomCode);
          socket.data.roomCode = null;
          socket.data.playerId = null;

          if (room.phase === 'lobby') {
            room.removePlayer(player.id);
            const anyHumanLeft = room.players.some((p) => !p.isBot);
            if (!anyHumanLeft) roomManager.deleteRoom(roomCode);
            else broadcastRoom(room);
          } else {
            const { roomEmpty } = room.leaveMidGame(player.id);
            if (roomEmpty) roomManager.deleteRoom(roomCode);
            else broadcastRoom(room);
          }
          broadcastRoomList();
        }
        if (typeof cb === 'function') cb({ ok: true });
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('game:start', (_payload, cb) => {
      try {
        const { room, player } = getRoomForSocket(socket);
        if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
        room.startGame(player.id);
        const mod = getGameModule(room.gameId);
        if (mod && typeof mod.onStartGame === 'function') mod.onStartGame(room);
        if (typeof cb === 'function') cb({ ok: true });
        broadcastRoom(room);
        broadcastRoomList();
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('game:restart', (_payload, cb) => {
      try {
        const { room, player } = getRoomForSocket(socket);
        if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
        room.restartToLobby(player.id);
        if (typeof cb === 'function') cb({ ok: true });
        broadcastRoom(room);
        broadcastRoomList();
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('chat:send', ({ text, channel = 'public' }, cb) => {
      try {
        const { room, player } = getRoomForSocket(socket);
        if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
        const msg = room.addChat(player.id, text, channel);
        if (typeof cb === 'function') cb({ ok: true, msg });
        if (msg) emitChatMessage(room, msg, msg.channel || channel);
      } catch (err) {
        safeEmitError(cb, err.message);
      }
    });

    socket.on('disconnect', () => {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) return;
      player.connected = false;
      player.socketId = null;

      // Grace window (60s) prevents losing room during Hub -> Game page redirect or brief Wi-Fi drops
      const anyHumanConnected = room.players.some((p) => !p.isBot && p.connected);
      if (!anyHumanConnected && room.phase === 'lobby') {
        setTimeout(() => {
          const current = roomManager.getRoom(room.code);
          if (!current) return;
          const stillEmpty = current.players.every((p) => p.isBot || !p.connected);
          if (stillEmpty) {
            roomManager.deleteRoom(room.code);
            broadcastRoomList();
          }
        }, 60_000);
      }
      broadcastRoom(room);
    });

    // Register game-specific socket event handlers
    for (const mod of getAllGameModules()) {
      if (typeof mod.registerEvents === 'function') {
        mod.registerEvents(socket, { ...helpers, safeEmitError });
      }
    }
  });
}

module.exports = { attachSocketHub };
