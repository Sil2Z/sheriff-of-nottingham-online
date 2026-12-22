const fs = require('fs');
const path = require('path');
const os = require('os');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { GOODS, LEGAL_GOOD_IDS, CONTRABAND_IDS, PHASES } = require('./gameData');
const { GameRoom, generateRoomCode } = require('./gameEngine');
const { runBotStep } = require('./botAI');
const db = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 15000,
  pingTimeout: 35000,
  connectionStateRecovery: {
    maxDisconnectionDuration: 2 * 60 * 1000,
  },
});

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/health', (_req, res) => {
  let publicUrl = '';
  try {
    publicUrl = fs.readFileSync(path.join(os.tmpdir(), 'sheriff_public_url.txt'), 'utf8').trim();
  } catch (_) {}
  res.json({
    ok: true,
    rooms: rooms.size,
    publicUrl,
    storage: db.isUsingPostgres() ? 'postgres' : 'local-json',
  });
});

app.get('/api/goods', (_req, res) => {
  res.json({ GOODS, LEGAL_GOOD_IDS, CONTRABAND_IDS, PHASES });
});

// ========== AUTH & LEADERBOARD ROUTES ==========
function getBearerToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return '';
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const result = await db.registerUser(req.body || {});
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const result = await db.loginUser(req.body || {});
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/auth/me', async (req, res) => {
  try {
    const userId = db.verifyAuthToken(getBearerToken(req));
    if (!userId) return res.status(401).json({ ok: false, error: 'กรุณาเข้าสู่ระบบ' });
    const user = await db.getUserById(userId);
    if (!user) return res.status(401).json({ ok: false, error: 'ไม่พบบัญชีผู้ใช้' });
    res.json({ ok: true, user });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.patch('/api/auth/profile', async (req, res) => {
  try {
    const userId = db.verifyAuthToken(getBearerToken(req));
    if (!userId) return res.status(401).json({ ok: false, error: 'กรุณาเข้าสู่ระบบ' });
    const user = await db.updateDisplayName(userId, req.body?.displayName);
    res.json({ ok: true, user });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/leaderboard', async (_req, res) => {
  try {
    const leaderboard = await db.getLeaderboard(15);
    res.json({ ok: true, leaderboard });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/** @type {Map<string, GameRoom>} */
const rooms = new Map();

function getRoomList() {
  return Array.from(rooms.values())
    .map((r) => r.getPublicSummary())
    .sort((a, b) => {
      if (a.canJoin !== b.canJoin) return a.canJoin ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
}

function broadcastRoomList() {
  io.emit('rooms:list', getRoomList());
}

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: getRoomList() });
});

function broadcastRoom(room) {
  for (const player of room.players) {
    if (player.socketId && !player.isBot) {
      io.to(player.socketId).emit('game:state', room.getStateForPlayer(player.id));
    }
  }
}

function getRoomForSocket(socket) {
  const code = socket.data?.roomCode;
  if (!code) return { room: null, player: null };
  const room = rooms.get(code);
  if (!room) return { room: null, player: null };
  const player = room.getPlayer(socket.data.playerId);
  return { room, player };
}

function cleanupBotFlags(room) {
  for (const p of room.players) {
    delete p._botOfferedThisRound;
    delete p._botDemanded;
    delete p._botWaitTicks;
  }
}

// Bot automation loop (every 1.4 seconds)
setInterval(() => {
  for (const room of rooms.values()) {
    try {
      const prevPhase = room.phase;
      const acted = runBotStep(room);
      if (acted) {
        if (prevPhase !== room.phase && room.phase === PHASES.INSPECTION) {
          cleanupBotFlags(room);
        }
        broadcastRoom(room);
      }
    } catch (err) {
      console.error('[BotAI error]', err.message);
    }
  }
}, 1400);

async function handleGameOver(room) {
  try {
    if (!room.finalScores?.rankings) return;
    const playerUserMap = new Map();
    for (const p of room.players) {
      if (p.userId && !p.isBot) {
        playerUserMap.set(p.id, p.userId);
      }
    }
    if (playerUserMap.size === 0) return;
    const updatedUsers = await db.recordGameResults(room.finalScores.rankings, playerUserMap);
    for (const u of updatedUsers) {
      const player = room.players.find((p) => p.userId === u.id && p.socketId);
      if (player) {
        io.to(player.socketId).emit('auth:userUpdated', { user: u });
      }
    }
  } catch (err) {
    console.error('[RecordGameResults error]', err.message);
  }
}

async function resolveAuthUser(authToken) {
  if (!authToken) return null;
  const userId = db.verifyAuthToken(authToken);
  if (!userId) return null;
  return db.getUserById(userId);
}

io.on('connection', (socket) => {
  const safeEmitError = (cb, message) => {
    if (typeof cb === 'function') cb({ ok: false, error: message });
    else socket.emit('game:error', { error: message });
  };

  // Send current room list immediately on connect
  socket.emit('rooms:list', getRoomList());

  socket.on('rooms:get', (_payload, cb) => {
    if (typeof cb === 'function') cb({ ok: true, rooms: getRoomList() });
    else socket.emit('rooms:list', getRoomList());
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

  socket.on('room:create', async ({ playerName, roomName, authToken }, cb) => {
    try {
      const user = await resolveAuthUser(authToken);
      const finalName = String(playerName || user?.displayName || 'เจ้าเมือง').trim();

      let code = generateRoomCode();
      while (rooms.has(code)) code = generateRoomCode();

      const room = new GameRoom(code, finalName, socket.id, roomName, user);
      room.onGameOver = handleGameOver;
      rooms.set(code, room);

      const host = room.players[0];
      socket.data.roomCode = code;
      socket.data.playerId = host.id;
      socket.join(code);

      if (typeof cb === 'function') {
        cb({ ok: true, code, playerId: host.id, token: host.token });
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
      const room = rooms.get(cleanCode);
      if (!room) {
        return safeEmitError(cb, `ไม่พบห้องรหัส "${cleanCode}"`);
      }

      // Attempt reconnect by token
      if (token) {
        const existing = room.getPlayerByToken(token);
        if (existing) {
          existing.socketId = socket.id;
          existing.connected = true;
          socket.data.roomCode = cleanCode;
          socket.data.playerId = existing.id;
          socket.join(cleanCode);
          if (typeof cb === 'function') {
            cb({ ok: true, code: cleanCode, playerId: existing.id, token: existing.token, reconnected: true });
          }
          broadcastRoom(room);
          return;
        }
      }

      const user = await resolveAuthUser(authToken);
      const finalName = String(playerName || user?.displayName || 'พ่อค้า').trim();
      const player = room.addPlayer(finalName, socket.id, false, user);
      socket.data.roomCode = cleanCode;
      socket.data.playerId = player.id;
      socket.join(cleanCode);

      if (typeof cb === 'function') {
        cb({ ok: true, code: cleanCode, playerId: player.id, token: player.token });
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

        if (room.phase === PHASES.LOBBY) {
          room.removePlayer(player.id);
          const anyHumanLeft = room.players.some((p) => !p.isBot);
          if (!anyHumanLeft) rooms.delete(roomCode);
          else broadcastRoom(room);
        } else {
          const { roomEmpty } = room.leaveMidGame(player.id);
          if (roomEmpty) rooms.delete(roomCode);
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
      cleanupBotFlags(room);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
      broadcastRoomList();
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('market:skip', (_payload, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.marketSkip(player.id);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('market:selectDiscards', ({ cardUids }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.marketSelectDiscards(player.id, cardUids);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('market:draw', ({ source }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      const card = room.marketDraw(player.id, source);
      if (typeof cb === 'function') cb({ ok: true, card });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('market:dropDiscards', ({ pile }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.marketDropDiscards(player.id, pile);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bag:load', ({ cardUids }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.loadBag(player.id, cardUids);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bag:declare', ({ goodId }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.declareGoods(player.id, goodId);
      if (room.phase === PHASES.INSPECTION) cleanupBotFlags(room);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('inspect:selectMerchant', ({ merchantId }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.selectMerchantToInspect(player.id, merchantId);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bribe:offer', (payload, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.offerBribe(player.id, payload || {});
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bribe:demand', (payload, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.demandBribe(player.id, payload || {});
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('inspect:pass', ({ merchantId, acceptBribe }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.resolveMerchantPass(player.id, merchantId, Boolean(acceptBribe));
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('inspect:openBag', ({ merchantId }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.resolveMerchantInspect(player.id, merchantId);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('round:next', (_payload, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      room.proceedNextRound(player.id);
      cleanupBotFlags(room);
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

  socket.on('chat:send', ({ text }, cb) => {
    try {
      const { room, player } = getRoomForSocket(socket);
      if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
      const msg = room.addChat(player.id, text);
      if (typeof cb === 'function') cb({ ok: true, msg });
      if (msg) io.to(room.code).emit('chat:message', msg);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('disconnect', () => {
    const { room, player } = getRoomForSocket(socket);
    if (!room || !player) return;
    player.connected = false;
    player.socketId = null;

    // If all human players left in lobby, clean up room after a bit
    const anyHumanConnected = room.players.some((p) => !p.isBot && p.connected);
    if (!anyHumanConnected && room.phase === PHASES.LOBBY) {
      setTimeout(() => {
        const stillEmpty = room.players.every((p) => p.isBot || !p.connected);
        if (stillEmpty) {
          rooms.delete(room.code);
          broadcastRoomList();
        }
      }, 60_000);
    }
    broadcastRoom(room);
  });
});

function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

const PORT = process.env.PORT || 3000;
db.initDB()
  .then(() => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`\n🏰 ผู้ตรวจการแห่งนอตทิงแฮม (Sheriff of Nottingham) Web Server พร้อมใช้งาน!`);
      console.log(`   ➜ Local:   http://localhost:${PORT}`);
      for (const ip of getLocalIPs()) {
        console.log(`   ➜ Network: http://${ip}:${PORT}  (แชร์ให้เพื่อนใน Wi-Fi เดียวกัน)`);
      }
      console.log('');
    });
  })
  .catch((err) => {
    console.error('❌ Failed to initialize database:', err);
    process.exit(1);
  });
