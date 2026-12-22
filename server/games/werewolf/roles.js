/**
 * Role Definitions & Balanced Distributions for Werewolf (แวร์วูฟ / หมาป่า)
 * Supports 5–12 Players
 */

const ROLES = {
  werewolf: {
    id: 'werewolf',
    name: 'หมาป่า',
    nameEn: 'Werewolf',
    team: 'werewolves',
    emoji: '🐺',
    color: '#ef4444',
    hasNightAction: true,
    actionLabel: 'เลือกเหยื่อที่จะขย้ำคืนนี้',
    description: 'ร่วมมือกับฝูงหมาป่าเลือกฆ่าชาวบ้านในยามค่ำคืน และแฝงตัวโกหกให้รอดพ้นการโหวตในตอนกลางวัน',
  },
  seer: {
    id: 'seer',
    name: 'ผู้หยั่งรู้',
    nameEn: 'Seer',
    team: 'villagers',
    emoji: '🔮',
    color: '#a855f7',
    hasNightAction: true,
    actionLabel: 'เลือกผู้เล่นที่จะส่องฝ่ายคืนนี้',
    description: 'ในแต่ละคืนสามารถส่องผู้เล่น 1 คนเพื่อรู้ว่าอยู่ฝ่าย "หมาป่า" หรือ "ชาวบ้าน"',
  },
  doctor: {
    id: 'doctor',
    name: 'บอดี้การ์ด / หมอ',
    nameEn: 'Doctor',
    team: 'villagers',
    emoji: '🛡️',
    color: '#22c55e',
    hasNightAction: true,
    actionLabel: 'เลือกผู้เล่นที่จะปกป้องคืนนี้',
    description: 'ในแต่ละคืนสามารถปกป้องผู้เล่น 1 คนจากการถูกหมาป่าฆ่าได้ (ห้ามปกป้องคนเดิม 2 คืนติดต่อกัน)',
  },
  hunter: {
    id: 'hunter',
    name: 'นายพราน',
    nameEn: 'Hunter',
    team: 'villagers',
    emoji: '🏹',
    color: '#f59e0b',
    hasNightAction: false,
    description: 'เมื่อคุณถูกฆ่าหรือถูกโหวตออก สามารถลั่นไกยิงผู้เล่นคนอื่นตายตามไปได้ 1 คนทันที!',
  },
  villager: {
    id: 'villager',
    name: 'ชาวบ้าน',
    nameEn: 'Villager',
    team: 'villagers',
    emoji: '🧑‍🌾',
    color: '#60a5fa',
    hasNightAction: false,
    description: 'ไม่มีพลังพิเศษในยามค่ำคืน ใช้ไหวพริบและการพูดคุยเพื่อโหวตจับหมาป่าให้ได้!',
  },
};

const WW_PHASES = {
  LOBBY: 'lobby',
  ROLE_REVEAL: 'role_reveal',
  NIGHT: 'night',
  DAY_ANNOUNCE: 'day_announce',
  HUNTER_REVENGE: 'hunter_revenge',
  DAY_DISCUSS: 'day_discuss',
  DAY_VOTE: 'day_vote',
  GAME_OVER: 'game_over',
};

const PLAYER_COLORS = [
  '#ef4444', '#3b82f6', '#22c55e', '#eab308',
  '#a855f7', '#ec4899', '#14b8a6', '#f97316',
  '#6366f1', '#84cc16', '#06b6d4', '#f43f5e',
];

const WW_BOT_NAMES = [
  'บอทลูนา', 'บอทซิลเวอร์', 'บอทเวก้า', 'บอทอาเธอร์',
  'บอทโนวา', 'บอทเฟรยา', 'บอทโอไรออน', 'บอทลูคัส',
  'บอทไซเรน', 'บอทดราโก้', 'บอทแอช', 'บอทวิลโลว์',
];

function getRoleDistribution(playerCount) {
  const n = Math.max(5, Math.min(12, playerCount));
  let wolves = 1;
  if (n >= 7 && n <= 9) wolves = 2;
  else if (n >= 10) wolves = 3;

  const list = [];
  for (let i = 0; i < wolves; i++) list.push('werewolf');
  list.push('seer');
  list.push('doctor');
  if (n >= 6) list.push('hunter');

  while (list.length < n) list.push('villager');
  return shuffle(list);
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

module.exports = {
  ROLES,
  WW_PHASES,
  PLAYER_COLORS,
  WW_BOT_NAMES,
  getRoleDistribution,
  shuffle,
};
