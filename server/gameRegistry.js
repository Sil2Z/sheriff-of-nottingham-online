const sheriff = require('./games/sheriff');
const werewolf = require('./games/werewolf');

const GAMES = {
  [sheriff.meta.id]: sheriff,
  [werewolf.meta.id]: werewolf,
};

function getGameModule(gameId) {
  return GAMES[String(gameId || '').toLowerCase()] || null;
}

function getAllGameMetas() {
  return Object.values(GAMES).map((g) => g.meta);
}

function getAllGameModules() {
  return Object.values(GAMES);
}

module.exports = {
  GAMES,
  getGameModule,
  getAllGameMetas,
  getAllGameModules,
};
