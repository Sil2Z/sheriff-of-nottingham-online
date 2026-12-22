const { generateRoomCode } = require('./games/sheriff/gameEngine');
const { getGameModule } = require('./gameRegistry');

/** @type {Map<string, any>} */
const rooms = new Map();

function createUniqueCode() {
  let code = generateRoomCode();
  while (rooms.has(code)) {
    code = generateRoomCode();
  }
  return code;
}

function createRoom({ gameId = 'sheriff', hostName, socketId, roomName, hostUser, config, onGameOver, onBroadcast }) {
  const mod = getGameModule(gameId);
  if (!mod) {
    throw new Error(`ไม่พบเกม "${gameId}"`);
  }
  const code = createUniqueCode();
  const room = mod.createRoom({
    code,
    hostName,
    socketId,
    roomName,
    hostUser,
    config,
    onGameOver,
    onBroadcast,
  });
  rooms.set(code, room);
  return { room, mod };
}

function getRoom(code) {
  return rooms.get(String(code || '').trim().toUpperCase()) || null;
}

function deleteRoom(code) {
  const clean = String(code || '').trim().toUpperCase();
  const room = rooms.get(clean);
  if (!room) return false;
  if (typeof room.destroy === 'function') {
    room.destroy();
  }
  return rooms.delete(clean);
}

function getRoomList(gameIdFilter = null) {
  const filter = gameIdFilter && gameIdFilter !== 'all' ? String(gameIdFilter).toLowerCase() : null;
  return Array.from(rooms.values())
    .filter((r) => !filter || r.gameId === filter)
    .map((r) => r.getPublicSummary())
    .sort((a, b) => {
      if (a.canJoin !== b.canJoin) return a.canJoin ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
}

function getAllRooms() {
  return Array.from(rooms.values());
}

function getRoomCount() {
  return rooms.size;
}

module.exports = {
  rooms,
  createRoom,
  getRoom,
  deleteRoom,
  getRoomList,
  getAllRooms,
  getRoomCount,
};
