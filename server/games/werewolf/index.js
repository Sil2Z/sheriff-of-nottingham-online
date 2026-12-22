const { WerewolfRoom } = require('./gameEngine');
const { runBotStep } = require('./botAI');

const meta = {
  id: 'werewolf',
  name: 'แวร์วูฟ / หมาป่า',
  nameEn: 'Werewolf',
  minPlayers: 5,
  maxPlayers: 12,
  estimatedMinutes: '15–30',
  playPath: '/play/werewolf',
  badge: '🐺',
  description: 'เกมจับโกหกคืนหมาหอน! สวมบทหมาป่า ผู้หยั่งรู้ หมอ นายพราน และชาวบ้าน เพื่อค้นหาผู้ร้ายก่อนหมู่บ้านล่มสลาย',
  tags: ['จับโกหก', 'จิตวิทยา', 'ทีม'],
  accentColor: '#a78bfa',
};

function createRoom({ code, hostName, socketId, roomName, hostUser, config, onGameOver, onBroadcast }) {
  return new WerewolfRoom(code, hostName, socketId, roomName, hostUser, config, {
    onGameOver,
    onBroadcast,
  });
}

function registerEvents(socket, { getRoomForSocket, broadcastRoom, safeEmitError }) {
  const requireWwRoom = () => {
    const { room, player } = getRoomForSocket(socket);
    if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้อง');
    if (room.gameId !== 'werewolf') throw new Error('คำสั่งนี้ใช้ได้เฉพาะเกมแวร์วูฟ');
    return { room, player };
  };

  socket.on('werewolf:nightAction', ({ targetId }, cb) => {
    try {
      const { room, player } = requireWwRoom();
      room.submitNightAction(player.id, targetId);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('werewolf:vote', ({ targetId }, cb) => {
    try {
      const { room, player } = requireWwRoom();
      room.submitDayVote(player.id, targetId);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('werewolf:skipDiscuss', (_payload, cb) => {
    try {
      const { room, player } = requireWwRoom();
      room.skipDiscuss(player.id);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('werewolf:hunterShoot', ({ targetId }, cb) => {
    try {
      const { room, player } = requireWwRoom();
      room.hunterShoot(player.id, targetId);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });

  socket.on('werewolf:updateConfig', (config, cb) => {
    try {
      const { room, player } = requireWwRoom();
      room.updateConfig(player.id, config);
      if (typeof cb === 'function') cb({ ok: true });
      broadcastRoom(room);
    } catch (err) {
      safeEmitError(cb, err.message);
    }
  });
}

module.exports = {
  meta,
  createRoom,
  registerEvents,
  runBotStep,
};
