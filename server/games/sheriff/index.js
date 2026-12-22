const { PHASES } = require('./gameData');
const { GameRoom } = require('./gameEngine');
const { runBotStep } = require('./botAI');

const meta = {
  id: 'sheriff',
  name: 'ผู้ตรวจการแห่งนอตทิงแฮม',
  nameEn: 'Sheriff of Nottingham',
  minPlayers: 3,
  maxPlayers: 5,
  estimatedMinutes: '30–60',
  playPath: '/play/sheriff',
  badge: '⚖️',
  description: 'เกมบลัฟและเจรจาติดสินบน แอบขนสินค้าเถื่อนผ่านด่านตรวจเข้าเมืองให้ได้มูลค่าสูงสุด',
  tags: ['บลัฟ', 'เจรจา', 'ปาร์ตี้'],
  accentColor: '#e6b95c',
  coverImage: '/assets/sheriff-crest.jpg',
};

function cleanupBotFlags(room) {
  for (const p of room.players) {
    delete p._botOfferedThisRound;
    delete p._botDemanded;
    delete p._botWaitTicks;
  }
}

function createRoom({ code, hostName, socketId, roomName, hostUser, onGameOver }) {
  const room = new GameRoom(code, hostName, socketId, roomName, hostUser);
  room.onGameOver = onGameOver;
  return room;
}

function runSheriffBotStep(room) {
  const prevPhase = room.phase;
  const acted = runBotStep(room);
  if (acted && prevPhase !== room.phase && room.phase === PHASES.INSPECTION) {
    cleanupBotFlags(room);
  }
  return acted;
}

function registerEvents(socket, { getRoomForSocket, broadcastRoom, broadcastRoomList, safeEmitError }) {
  const requireSheriffRoom = () => {
    const { room, player } = getRoomForSocket(socket);
    if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
    if (room.gameId !== 'sheriff') throw new Error('คำสั่งนี้ใช้ได้เฉพาะเกมผู้ตรวจการฯ');
    return { room, player };
  };

  socket.on('market:skip', (_payload, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.marketSkip(player.id);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('market:selectDiscards', ({ cardUids }, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.marketSelectDiscards(player.id, cardUids);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('market:draw', ({ source }, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      const card = room.marketDraw(player.id, source);
      if (typeof cb === 'function') cb({ ok: true, card });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('market:dropDiscards', ({ pile }, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.marketDropDiscards(player.id, pile);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bag:load', ({ cardUids }, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.loadBag(player.id, cardUids);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bag:declare', ({ goodId }, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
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
      const { room, player } = requireSheriffRoom();
      room.selectMerchantToInspect(player.id, merchantId);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bribe:offer', (payload, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.offerBribe(player.id, payload || {});
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('bribe:demand', (payload, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.demandBribe(player.id, payload || {});
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('inspect:pass', ({ merchantId, acceptBribe }, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.resolveMerchantPass(player.id, merchantId, Boolean(acceptBribe));
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('inspect:openBag', ({ merchantId }, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.resolveMerchantInspect(player.id, merchantId);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('round:next', (_payload, cb) => {
    try {
      const { room, player } = requireSheriffRoom();
      room.proceedNextRound(player.id);
      cleanupBotFlags(room);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
      broadcastRoomList();
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });
}

module.exports = {
  meta,
  createRoom,
  registerEvents,
  runBotStep: runSheriffBotStep,
  onStartGame: cleanupBotFlags,
};
