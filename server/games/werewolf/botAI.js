const { WW_PHASES } = require('./roles');

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function runBotStep(room) {
  if (!room || room.phase === WW_PHASES.LOBBY || room.phase === WW_PHASES.GAME_OVER) {
    return false;
  }

  // 1. NIGHT PHASE: bots act for werewolf / seer / doctor
  if (room.phase === WW_PHASES.NIGHT) {
    const alive = room.getAlivePlayers();
    for (const bot of alive.filter((p) => p.isBot)) {
      if (bot.role === 'werewolf' && !room.wolfVotes[bot.id]) {
        const targets = alive.filter((t) => t.role !== 'werewolf');
        if (targets.length > 0) {
          room.submitNightAction(bot.id, pickRandom(targets).id);
          return true;
        }
      }
      if (bot.role === 'seer' && !room.seerChoice) {
        const historyIds = new Set((room.seerHistory[bot.id] || []).map((h) => h.targetId));
        const uninspected = alive.filter((t) => t.id !== bot.id && !historyIds.has(t.id));
        const pool = uninspected.length > 0 ? uninspected : alive.filter((t) => t.id !== bot.id);
        if (pool.length > 0) {
          room.submitNightAction(bot.id, pickRandom(pool).id);
          return true;
        }
      }
      if (bot.role === 'doctor' && !room.doctorChoice) {
        const pool = alive.filter((t) => t.id !== room.lastDoctorTarget);
        if (pool.length > 0) {
          room.submitNightAction(bot.id, pickRandom(pool).id);
          return true;
        }
      }
    }
    return false;
  }

  // 2. HUNTER REVENGE
  if (room.phase === WW_PHASES.HUNTER_REVENGE && room.pendingHunterId) {
    const hunter = room.getPlayer(room.pendingHunterId);
    if (hunter && hunter.isBot) {
      const targets = room.getAlivePlayers();
      if (targets.length > 0) {
        room.hunterShoot(hunter.id, pickRandom(targets).id);
        return true;
      }
    }
    return false;
  }

  // 3. DAY VOTE
  if (room.phase === WW_PHASES.DAY_VOTE) {
    const alive = room.getAlivePlayers();
    for (const bot of alive.filter((p) => p.isBot)) {
      if (room.dayVotes[bot.id]) continue;

      let targetId = null;
      if (bot.role === 'seer') {
        const knownWolf = (room.seerHistory[bot.id] || []).find(
          (h) => h.team === 'werewolves' && room.getPlayer(h.targetId)?.alive
        );
        if (knownWolf) targetId = knownWolf.targetId;
      }
      if (!targetId) {
        const candidates =
          bot.role === 'werewolf'
            ? alive.filter((t) => t.role !== 'werewolf')
            : alive.filter((t) => t.id !== bot.id);
        if (candidates.length > 0 && Math.random() < 0.88) {
          targetId = pickRandom(candidates).id;
        } else {
          targetId = 'skip';
        }
      }
      room.submitDayVote(bot.id, targetId);
      return true;
    }
  }

  return false;
}

module.exports = { runBotStep };
