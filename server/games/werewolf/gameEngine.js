const crypto = require('crypto');
const {
  ROLES,
  WW_PHASES,
  PLAYER_COLORS,
  WW_BOT_NAMES,
  getRoleDistribution,
} = require('./roles');

class WerewolfRoom {
  constructor(code, hostName, socketId, roomName = '', hostUser = null, config = {}, callbacks = {}) {
    this.gameId = 'werewolf';
    this.gameName = 'แวร์วูฟ / หมาป่า';
    this.code = code;
    this.phase = WW_PHASES.LOBBY;
    this.players = [];
    this.hostId = null;
    this.createdAt = Date.now();
    this.onGameOver = callbacks.onGameOver || null;
    this.onBroadcast = callbacks.onBroadcast || null;
    this._resultsRecorded = false;

    this.config = {
      roleRevealSeconds: 6,
      nightSeconds: Math.max(15, Math.min(120, Number(config?.nightSeconds) || 45)),
      announceSeconds: 6,
      discussSeconds: Math.max(20, Math.min(240, Number(config?.discussSeconds) || 90)),
      voteSeconds: Math.max(15, Math.min(120, Number(config?.voteSeconds) || 45)),
      hunterSeconds: 25,
      revealRoleOnDeath: config?.revealRoleOnDeath !== false,
    };

    this.round = 0; // Day/Night cycle count
    this.phaseEndsAt = 0;
    this.phaseTimer = null;

    // Night actions (NEVER exposed to unauthorized viewers!)
    this.wolfVotes = {};        // { wolfId: targetId }
    this.seerChoice = null;     // targetId
    this.doctorChoice = null;   // targetId
    this.lastDoctorTarget = null;
    this.seerHistory = {};      // { seerPlayerId: [{ targetId, targetName, team, round }] }

    // Day actions
    this.dayVotes = {};         // { voterId: targetId | 'skip' }
    this.skipDiscussVotes = new Set();

    // Events & Announcements
    this.lastAnnouncement = null; // { text, victims: [{id, name, role?}], saved: boolean, round }
    this.pendingHunterId = null;
    this.hunterNextStep = null;   // 'after_night' | 'after_vote'
    this.winner = null;           // 'villagers' | 'werewolves'
    this.winReason = '';

    // Chat channels separated strictly for privacy!
    this.publicChat = [];
    this.wolfChat = [];
    this.deadChat = [];
    this.log = [];

    const host = this.addPlayer(hostName, socketId, false, hostUser);
    this.hostId = host.id;
    const cleanRoomName = String(roomName || '').trim().slice(0, 32);
    this.roomName = cleanRoomName || `หมู่บ้านของ ${host.name}`;
  }

  notify() {
    if (typeof this.onBroadcast === 'function') this.onBroadcast();
  }

  clearPhaseTimer() {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    this.phaseEndsAt = 0;
  }

  schedulePhase(seconds, fn) {
    this.clearPhaseTimer();
    this.phaseEndsAt = Date.now() + seconds * 1000;
    this.phaseTimer = setTimeout(() => {
      this.phaseTimer = null;
      this.phaseEndsAt = 0;
      fn();
      this.notify();
    }, seconds * 1000);
  }

  destroy() {
    this.clearPhaseTimer();
  }

  addLog(text, type = 'info') {
    this.log.push({
      id: `ww_log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      type,
      timestamp: Date.now(),
    });
    if (this.log.length > 80) this.log.shift();
  }

  addPlayer(name, socketId, isBot = false, userInfo = null) {
    if (this.phase !== WW_PHASES.LOBBY) {
      throw new Error('เกมเริ่มไปแล้ว ไม่สามารถเข้าร่วมได้');
    }
    if (this.players.length >= 12) {
      throw new Error('ห้องเต็มแล้ว (สูงสุด 12 คน)');
    }
    const usedColors = new Set(this.players.map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) || PLAYER_COLORS[0];
    const id = `p_${crypto.randomBytes(4).toString('hex')}`;
    const token = crypto.randomBytes(12).toString('hex');

    const player = {
      id,
      token,
      socketId,
      userId: userInfo?.id || null,
      isMember: Boolean(userInfo?.id),
      name: String(name || 'ชาวบ้าน').trim().slice(0, 20) || 'ชาวบ้าน',
      isBot,
      connected: true,
      color,
      role: null,
      alive: true,
      deathReason: null, // 'killed' | 'lynched' | 'shot'
      deathRound: null,
    };

    this.players.push(player);
    this.addLog(`${player.name}${isBot ? ' (บอท)' : ''} เดินทางเข้าสู่หมู่บ้าน`, 'system');
    return player;
  }

  addBot() {
    const usedNames = new Set(this.players.map((p) => p.name));
    const botName = WW_BOT_NAMES.find((n) => !usedNames.has(n)) || `บอทชาวบ้าน ${this.players.length + 1}`;
    return this.addPlayer(botName, null, true);
  }

  removePlayer(playerId) {
    if (this.phase !== WW_PHASES.LOBBY) return false;
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return false;
    const removed = this.players.splice(idx, 1)[0];
    this.addLog(`${removed.name} ออกจากห้อง`, 'system');
    if (this.hostId === playerId) {
      const nextHuman = this.players.find((p) => !p.isBot);
      this.hostId = nextHuman ? nextHuman.id : (this.players[0]?.id || null);
    }
    return true;
  }

  leaveMidGame(playerId) {
    const p = this.getPlayer(playerId);
    if (!p) return { roomEmpty: false };
    p.isBot = true;
    p.socketId = null;
    p.connected = false;
    if (!p.name.includes('(บอท)')) p.name = `${p.name} (บอท)`;
    this.addLog(`${p.name} ออกจากเกม — บอท AI เข้ามาสวมบทบาทแทน`, 'system');
    if (this.hostId === playerId) {
      const nextHuman = this.players.find((pl) => !pl.isBot && pl.connected);
      this.hostId = nextHuman ? nextHuman.id : (this.players[0]?.id || null);
    }
    const anyHumanLeft = this.players.some((pl) => !pl.isBot);
    if (!anyHumanLeft) this.destroy();
    return { roomEmpty: !anyHumanLeft };
  }

  getPlayer(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  getPlayerByToken(token) {
    return this.players.find((p) => p.token === token) || null;
  }

  getAlivePlayers() {
    return this.players.filter((p) => p.alive);
  }

  updateConfig(requesterId, partial = {}) {
    if (requesterId !== this.hostId) throw new Error('เฉพาะหัวหน้าห้องเท่านั้นที่ตั้งค่าได้');
    if (this.phase !== WW_PHASES.LOBBY) throw new Error('ตั้งค่าได้เฉพาะในห้องรอเล่น');
    if (partial.nightSeconds != null) this.config.nightSeconds = Math.max(15, Math.min(120, Number(partial.nightSeconds) || 45));
    if (partial.discussSeconds != null) this.config.discussSeconds = Math.max(20, Math.min(240, Number(partial.discussSeconds) || 90));
    if (partial.voteSeconds != null) this.config.voteSeconds = Math.max(15, Math.min(120, Number(partial.voteSeconds) || 45));
    if (typeof partial.revealRoleOnDeath === 'boolean') this.config.revealRoleOnDeath = partial.revealRoleOnDeath;
  }

  startGame(requesterId) {
    if (requesterId !== this.hostId) throw new Error('เฉพาะหัวหน้าห้องเท่านั้นที่เริ่มเกมได้');
    if (this.players.length < 5 || this.players.length > 12) {
      throw new Error('เกมแวร์วูฟต้องมีผู้เล่น 5 ถึง 12 คน');
    }

    this.clearPhaseTimer();
    this._resultsRecorded = false;
    this.winner = null;
    this.winReason = '';
    this.round = 1;
    this.lastDoctorTarget = null;
    this.lastAnnouncement = null;
    this.pendingHunterId = null;
    this.hunterNextStep = null;
    this.publicChat = [];
    this.wolfChat = [];
    this.deadChat = [];
    this.seerHistory = {};

    const roles = getRoleDistribution(this.players.length);
    this.players.forEach((p, idx) => {
      p.role = roles[idx];
      p.alive = true;
      p.deathReason = null;
      p.deathRound = null;
      if (p.role === 'seer') this.seerHistory[p.id] = [];
    });

    this.phase = WW_PHASES.ROLE_REVEAL;
    this.addLog(`🌕 เริ่มเกมแวร์วูฟ! ผู้เล่น ${this.players.length} คน กำลังดูบทบาทลับของตัวเอง...`, 'highlight');
    this.schedulePhase(this.config.roleRevealSeconds, () => this.enterNight());
  }

  enterNight() {
    this.phase = WW_PHASES.NIGHT;
    this.wolfVotes = {};
    this.seerChoice = null;
    this.doctorChoice = null;
    this.addLog(`🌙 คืนที่ ${this.round} เริ่มต้นขึ้น — ทุกคนหลับตาลง เหล่าหมาป่าและผู้มีพลังพิเศษออกปฏิบัติการ`, 'night');
    this.schedulePhase(this.config.nightSeconds, () => this.resolveNight());
  }

  submitNightAction(playerId, targetId) {
    if (this.phase !== WW_PHASES.NIGHT) throw new Error('ยังไม่ถึงช่วงกลางคืน');
    const p = this.getPlayer(playerId);
    if (!p || !p.alive) throw new Error('คุณไม่สามารถใช้พลังได้');
    const target = this.getPlayer(targetId);
    if (!target || !target.alive) throw new Error('เป้าหมายไม่ถูกต้องหรือเสียชีวิตแล้ว');

    if (p.role === 'werewolf') {
      if (target.role === 'werewolf') throw new Error('หมาป่าไม่สามารถกัดพวกเดียวกันได้');
      this.wolfVotes[p.id] = target.id;
    } else if (p.role === 'seer') {
      if (target.id === p.id) throw new Error('ไม่สามารถส่องตัวเองได้');
      if (this.seerChoice) throw new Error('คืนนี้คุณใช้พลังส่องไปแล้ว');
      this.seerChoice = target.id;
      const team = target.role === 'werewolf' ? 'werewolves' : 'villagers';
      this.seerHistory[p.id] = this.seerHistory[p.id] || [];
      this.seerHistory[p.id].push({
        targetId: target.id,
        targetName: target.name,
        team,
        round: this.round,
      });
    } else if (p.role === 'doctor') {
      if (this.lastDoctorTarget && target.id === this.lastDoctorTarget) {
        throw new Error('ไม่สามารถปกป้องคนเดิม 2 คืนติดต่อกันได้');
      }
      this.doctorChoice = target.id;
    } else {
      throw new Error('บทบาทของคุณไม่มีสกิลในตอนกลางคืน');
    }

    // Fast-forward night if all alive special roles acted!
    if (this.haveAllNightActionsSubmitted()) {
      this.resolveNight();
    }
  }

  haveAllNightActionsSubmitted() {
    const alive = this.getAlivePlayers();
    const aliveWolves = alive.filter((p) => p.role === 'werewolf');
    const wolvesDone = aliveWolves.every((w) => Boolean(this.wolfVotes[w.id]));
    const aliveSeer = alive.find((p) => p.role === 'seer');
    const seerDone = !aliveSeer || Boolean(this.seerChoice);
    const aliveDoctor = alive.find((p) => p.role === 'doctor');
    const doctorDone = !aliveDoctor || Boolean(this.doctorChoice);
    return wolvesDone && seerDone && doctorDone;
  }

  resolveNight() {
    this.clearPhaseTimer();
    const aliveWolves = this.getAlivePlayers().filter((p) => p.role === 'werewolf');

    // Tally wolf votes
    const tally = {};
    for (const w of aliveWolves) {
      const tid = this.wolfVotes[w.id];
      if (tid) tally[tid] = (tally[tid] || 0) + 1;
    }

    let victimId = null;
    const entries = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    if (entries.length > 0) {
      const maxVotes = entries[0][1];
      const top = entries.filter((e) => e[1] === maxVotes);
      victimId = top[Math.floor(Math.random() * top.length)][0];
    }

    const protectedId = this.doctorChoice;
    this.lastDoctorTarget = protectedId || null;

    const victims = [];
    let saved = false;
    if (victimId) {
      if (victimId === protectedId) {
        saved = true;
      } else {
        const victim = this.getPlayer(victimId);
        if (victim && victim.alive) {
          victim.alive = false;
          victim.deathReason = 'killed';
          victim.deathRound = this.round;
          victims.push({
            id: victim.id,
            name: victim.name,
            role: this.config.revealRoleOnDeath ? victim.role : null,
          });
        }
      }
    }

    if (victims.length > 0) {
      const v = victims[0];
      const roleNote = v.role ? ` (${ROLES[v.role].emoji} ${ROLES[v.role].name})` : '';
      this.lastAnnouncement = {
        round: this.round,
        saved: false,
        victims,
        text: `เมื่อคืนที่ผ่านมา ${v.name}${roleNote} ถูกหมาป่าขย้ำเสียชีวิต!`,
      };
      this.addLog(`☀️ เช้าวันที่ ${this.round}: ${this.lastAnnouncement.text}`, 'death');
    } else {
      this.lastAnnouncement = {
        round: this.round,
        saved,
        victims: [],
        text: saved ? 'เมื่อคืนมีเสียงฝีเท้าหมาป่า... แต่บอดี้การ์ดช่วยชีวิตไว้ได้ทัน! ไม่มีใครเสียชีวิต' : 'เมื่อคืนเงียบสงบ ไม่มีใครเสียชีวิต',
      };
      this.addLog(`☀️ เช้าวันที่ ${this.round}: ${this.lastAnnouncement.text}`, 'safe');
    }

    this.phase = WW_PHASES.DAY_ANNOUNCE;
    this.schedulePhase(this.config.announceSeconds, () => {
      const deadHunter = victims.find((v) => this.getPlayer(v.id)?.role === 'hunter');
      if (deadHunter) {
        this.enterHunterRevenge(deadHunter.id, 'after_night');
      } else if (!this.checkWinCondition()) {
        this.enterDayDiscuss();
      }
    });
  }

  enterHunterRevenge(hunterId, nextStep) {
    this.phase = WW_PHASES.HUNTER_REVENGE;
    this.pendingHunterId = hunterId;
    this.hunterNextStep = nextStep;
    const h = this.getPlayer(hunterId);
    this.addLog(`🏹 ${h.name} คือนายพราน! กำลังเลือกยิงผู้เล่นอีก 1 คนก่อนสิ้นใจ...`, 'highlight');
    this.schedulePhase(this.config.hunterSeconds, () => {
      // Timeout: hunter holds fire
      this.finishHunterRevenge(null);
    });
  }

  hunterShoot(playerId, targetId) {
    if (this.phase !== WW_PHASES.HUNTER_REVENGE || this.pendingHunterId !== playerId) {
      throw new Error('ไม่ใช่ตานายพรานยิง');
    }
    const target = this.getPlayer(targetId);
    if (!target || !target.alive) throw new Error('เป้าหมายไม่ถูกต้อง');
    this.finishHunterRevenge(target.id);
  }

  finishHunterRevenge(targetId) {
    this.clearPhaseTimer();
    const hunter = this.getPlayer(this.pendingHunterId);
    const nextStep = this.hunterNextStep;
    this.pendingHunterId = null;
    this.hunterNextStep = null;

    if (targetId) {
      const target = this.getPlayer(targetId);
      if (target && target.alive) {
        target.alive = false;
        target.deathReason = 'shot';
        target.deathRound = this.round;
        const roleNote = this.config.revealRoleOnDeath ? ` (${ROLES[target.role].emoji} ${ROLES[target.role].name})` : '';
        this.addLog(`💥 นายพราน ${hunter?.name} ลั่นไกยิง ${target.name}${roleNote} ตายตามไป!`, 'death');
        this.lastAnnouncement = {
          round: this.round,
          saved: false,
          victims: [{ id: target.id, name: target.name, role: this.config.revealRoleOnDeath ? target.role : null }],
          text: `นายพราน ${hunter?.name} ยิง ${target.name}${roleNote} เสียชีวิต!`,
        };
      }
    } else {
      this.addLog(`🏹 นายพราน ${hunter?.name} ไม่ได้ลั่นไก`, 'info');
    }

    if (this.checkWinCondition()) return;
    if (nextStep === 'after_night') {
      this.enterDayDiscuss();
    } else {
      this.round++;
      this.enterNight();
    }
  }

  enterDayDiscuss() {
    this.phase = WW_PHASES.DAY_DISCUSS;
    this.skipDiscussVotes = new Set();
    this.addLog(`💬 ช่วงพูดคุยวันที่ ${this.round} — ช่วยกันหาว่าใครคือหมาป่า!`, 'day');
    this.schedulePhase(this.config.discussSeconds, () => this.enterDayVote());
  }

  skipDiscuss(playerId) {
    if (this.phase !== WW_PHASES.DAY_DISCUSS) throw new Error('ไม่ได้อยู่ในช่วงพูดคุย');
    const p = this.getPlayer(playerId);
    if (!p || !p.alive) throw new Error('เฉพาะผู้มีชีวิตเท่านั้น');
    if (playerId === this.hostId) {
      this.enterDayVote();
      return;
    }
    this.skipDiscussVotes.add(playerId);
    const needed = Math.ceil(this.getAlivePlayers().length / 2);
    if (this.skipDiscussVotes.size >= needed) {
      this.enterDayVote();
    }
  }

  enterDayVote() {
    this.clearPhaseTimer();
    this.phase = WW_PHASES.DAY_VOTE;
    this.dayVotes = {};
    this.addLog(`⚖️ เข้าสู่ช่วงโหวตวันที่ ${this.round} — เลือกผู้ต้องสงสัยที่จะนำตัวออกจากหมู่บ้าน`, 'highlight');
    this.schedulePhase(this.config.voteSeconds, () => this.resolveDayVote());
  }

  submitDayVote(playerId, targetId) {
    if (this.phase !== WW_PHASES.DAY_VOTE) throw new Error('ไม่ได้อยู่ในช่วงโหวต');
    const p = this.getPlayer(playerId);
    if (!p || !p.alive) throw new Error('ผู้ที่เสียชีวิตแล้วไม่สามารถโหวตได้');

    if (targetId !== 'skip') {
      const target = this.getPlayer(targetId);
      if (!target || !target.alive) throw new Error('เป้าหมายไม่ถูกต้อง');
      if (target.id === p.id) throw new Error('ไม่สามารถโหวตตัวเองได้');
    }

    this.dayVotes[p.id] = targetId;
    const allVoted = this.getAlivePlayers().every((pl) => Boolean(this.dayVotes[pl.id]));
    if (allVoted) this.resolveDayVote();
  }

  resolveDayVote() {
    this.clearPhaseTimer();
    const tally = {};
    for (const pl of this.getAlivePlayers()) {
      const tid = this.dayVotes[pl.id];
      if (!tid) continue;
      tally[tid] = (tally[tid] || 0) + 1;
    }

    const entries = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    let lynched = null;

    if (entries.length > 0) {
      const maxVotes = entries[0][1];
      const leaders = entries.filter((e) => e[1] === maxVotes);
      if (leaders.length === 1 && leaders[0][0] !== 'skip') {
        const victim = this.getPlayer(leaders[0][0]);
        if (victim && victim.alive) {
          victim.alive = false;
          victim.deathReason = 'lynched';
          victim.deathRound = this.round;
          lynched = victim;
        }
      }
    }

    if (lynched) {
      const roleNote = this.config.revealRoleOnDeath ? ` (${ROLES[lynched.role].emoji} ${ROLES[lynched.role].name})` : '';
      this.lastAnnouncement = {
        round: this.round,
        saved: false,
        victims: [{ id: lynched.id, name: lynched.name, role: this.config.revealRoleOnDeath ? lynched.role : null }],
        text: `ชาวบ้านมีมติโหวต ${lynched.name}${roleNote} ออกจากหมู่บ้าน!`,
      };
      this.addLog(`⚖️ ${this.lastAnnouncement.text}`, 'death');

      if (lynched.role === 'hunter') {
        this.enterHunterRevenge(lynched.id, 'after_vote');
        return;
      }
    } else {
      this.lastAnnouncement = {
        round: this.round,
        saved: false,
        victims: [],
        text: 'ผลโหวตเสมอหรือชาวบ้านเลือกข้าม — วันนี้ไม่มีใครถูกโหวตออก',
      };
      this.addLog(`🤷 ${this.lastAnnouncement.text}`, 'safe');
    }

    if (!this.checkWinCondition()) {
      this.round++;
      this.enterNight();
    }
  }

  checkWinCondition() {
    const alive = this.getAlivePlayers();
    const aliveWolves = alive.filter((p) => p.role === 'werewolf').length;
    const aliveVillagers = alive.length - aliveWolves;

    if (aliveWolves === 0) {
      this.finishGame('villagers', 'หมาป่าทั้งหมดถูกกำจัดออกจากหมู่บ้านแล้ว!');
      return true;
    }
    if (aliveWolves >= aliveVillagers) {
      this.finishGame('werewolves', 'ฝูงหมาป่ามีจำนวนเท่ากับหรือมากกว่าชาวบ้าน และเข้ายึดหมู่บ้านได้สำเร็จ!');
      return true;
    }
    return false;
  }

  finishGame(winner, reason) {
    this.clearPhaseTimer();
    this.phase = WW_PHASES.GAME_OVER;
    this.winner = winner;
    this.winReason = reason;
    const label = winner === 'villagers' ? '🎉 ฝ่ายชาวบ้านเป็นฝ่ายชนะ!' : '🐺 ฝ่ายหมาป่าเป็นฝ่ายชนะ!';
    this.addLog(`${label} — ${reason}`, 'highlight');

    if (!this._resultsRecorded && typeof this.onGameOver === 'function') {
      this._resultsRecorded = true;
      this.onGameOver(this);
    }
  }

  restartToLobby(requesterId) {
    if (requesterId !== this.hostId) throw new Error('เฉพาะหัวหน้าห้องเท่านั้นที่รีเซ็ตเกมได้');
    this.clearPhaseTimer();
    this.phase = WW_PHASES.LOBBY;
    this.round = 0;
    this.winner = null;
    this.winReason = '';
    this.lastAnnouncement = null;
    this.pendingHunterId = null;
    this.wolfVotes = {};
    this.dayVotes = {};
    for (const p of this.players) {
      p.role = null;
      p.alive = true;
      p.deathReason = null;
      p.deathRound = null;
    }
    this.addLog('กลับสู่ห้องรอเล่นเพื่อเริ่มรอบใหม่', 'system');
  }

  // ========== CHAT WITH STRICT CHANNEL PRIVACY ==========
  addChat(playerId, text, requestedChannel = 'public') {
    const p = this.getPlayer(playerId);
    if (!p) return null;
    const clean = String(text || '').trim().slice(0, 240);
    if (!clean) return null;

    let channel = 'public';
    if (this.phase !== WW_PHASES.LOBBY && this.phase !== WW_PHASES.GAME_OVER) {
      if (!p.alive) {
        channel = 'dead';
      } else if (requestedChannel === 'werewolf' && p.role === 'werewolf' && this.phase === WW_PHASES.NIGHT) {
        channel = 'werewolf';
      } else if (this.phase === WW_PHASES.NIGHT) {
        if (p.role === 'werewolf') channel = 'werewolf';
        else throw new Error('ตอนกลางคืนชาวบ้านต้องเงียบเสียง! (รอตอนเช้าค่อยคุย)');
      }
    }

    const msg = {
      id: `ww_msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      channel,
      playerId: p.id,
      playerName: p.name,
      color: p.color,
      isBot: p.isBot,
      text: clean,
      timestamp: Date.now(),
    };

    if (channel === 'werewolf') {
      this.wolfChat.push(msg);
      if (this.wolfChat.length > 80) this.wolfChat.shift();
    } else if (channel === 'dead') {
      this.deadChat.push(msg);
      if (this.deadChat.length > 80) this.deadChat.shift();
    } else {
      this.publicChat.push(msg);
      if (this.publicChat.length > 100) this.publicChat.shift();
    }
    return msg;
  }

  getChatRecipients(channel) {
    if (this.phase === WW_PHASES.LOBBY || this.phase === WW_PHASES.GAME_OVER) {
      return this.players;
    }
    if (channel === 'werewolf') {
      return this.players.filter((p) => p.role === 'werewolf');
    }
    if (channel === 'dead') {
      return this.players.filter((p) => !p.alive);
    }
    return this.players;
  }

  getPublicSummary() {
    const host = this.getPlayer(this.hostId);
    return {
      code: this.code,
      gameId: this.gameId,
      gameName: this.gameName,
      playPath: '/play/werewolf',
      roomName: this.roomName,
      hostName: host?.name || 'หัวหน้าห้อง',
      phase: this.phase,
      playerCount: this.players.length,
      maxPlayers: 12,
      humanCount: this.players.filter((p) => !p.isBot).length,
      botCount: this.players.filter((p) => p.isBot).length,
      canJoin: this.phase === WW_PHASES.LOBBY && this.players.length < 12,
      round: this.round,
      totalRounds: 0,
      createdAt: this.createdAt,
    };
  }

  getResultsForStats() {
    if (!this.winner) return [];
    const out = [];
    for (const p of this.players) {
      if (!p.userId || p.isBot) continue;
      const team = ROLES[p.role]?.team;
      const isWin = team === this.winner;
      out.push({
        userId: p.userId,
        playerId: p.id,
        isWin,
        score: isWin ? 1 : 0,
        gold: 0,
        extra: { lastRole: p.role, lastTeam: team },
      });
    }
    return out;
  }

  /**
   * STRICT PRIVACY FILTER: Never leak other players' roles, wolfVotes, seerHistory,
   * or secret chat channels to unauthorized players.
   */
  getStateForPlayer(viewerId) {
    const viewer = this.getPlayer(viewerId);
    const isGameOver = this.phase === WW_PHASES.GAME_OVER;
    const isWolfViewer = viewer?.role === 'werewolf';
    const isDeadViewer = viewer && !viewer.alive;

    const playersView = this.players.map((p) => {
      const isMe = p.id === viewerId;
      const revealDeadRole = !p.alive && this.config.revealRoleOnDeath;
      const showRole = isGameOver || isMe || revealDeadRole;
      const isWolfMate = !isMe && isWolfViewer && p.role === 'werewolf';

      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        isMember: p.isMember,
        connected: p.connected,
        color: p.color,
        alive: p.alive,
        deathReason: p.deathReason,
        deathRound: p.deathRound,
        isHost: p.id === this.hostId,
        role: showRole ? p.role : undefined,
        isWolfMate: isWolfMate ? true : undefined,
        hasVotedDay: this.phase === WW_PHASES.DAY_VOTE ? Boolean(this.dayVotes[p.id]) : undefined,
      };
    });

    // Only expose vote counts during DAY_VOTE (or after)
    const voteTally = {};
    if (this.phase === WW_PHASES.DAY_VOTE) {
      for (const tid of Object.values(this.dayVotes)) {
        voteTally[tid] = (voteTally[tid] || 0) + 1;
      }
    }

    // Viewer's own night target
    let myNightTarget = null;
    if (viewer?.role === 'werewolf') myNightTarget = this.wolfVotes[viewer.id] || null;
    else if (viewer?.role === 'seer') myNightTarget = this.seerChoice || null;
    else if (viewer?.role === 'doctor') myNightTarget = this.doctorChoice || null;

    return {
      code: this.code,
      gameId: this.gameId,
      gameName: this.gameName,
      roomName: this.roomName,
      phase: this.phase,
      hostId: this.hostId,
      round: this.round,
      config: this.config,
      phaseEndsAt: this.phaseEndsAt,
      pendingHunterId: this.pendingHunterId,
      lastAnnouncement: this.lastAnnouncement,
      winner: this.winner,
      winReason: this.winReason,
      myRole: viewer?.role || null,
      myNightTarget,
      lastDoctorTarget: viewer?.role === 'doctor' ? this.lastDoctorTarget : undefined,
      wolfVotes: isWolfViewer && this.phase === WW_PHASES.NIGHT ? { ...this.wolfVotes } : undefined,
      seerHistory: viewer?.role === 'seer' ? (this.seerHistory[viewer.id] || []) : undefined,
      myDayVote: viewer ? (this.dayVotes[viewer.id] || null) : null,
      voteTally,
      skipDiscussCount: this.skipDiscussVotes.size,
      players: playersView,
      chat: {
        public: this.publicChat.slice(-50),
        werewolf: isWolfViewer || isGameOver ? this.wolfChat.slice(-50) : undefined,
        dead: isDeadViewer || isGameOver ? this.deadChat.slice(-50) : undefined,
      },
      log: this.log.slice(-30),
    };
  }
}

module.exports = { WerewolfRoom };
