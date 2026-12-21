const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');

const DATA_DIR = path.join(__dirname, '..', 'data');
const LOCAL_USERS_FILE = path.join(DATA_DIR, 'users.json');
const AUTH_SECRET = process.env.AUTH_SECRET || 'sheriff-nottingham-dev-secret-change-in-prod';

let pool = null;
let usePostgres = false;

async function initDB() {
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (dbUrl) {
    const isLocalhost = /localhost|127\.0\.0\.1/i.test(dbUrl);
    pool = new Pool({
      connectionString: dbUrl,
      ssl: isLocalhost ? false : { rejectUnauthorized: false },
    });
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        games_played INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        best_score INTEGER NOT NULL DEFAULT 0,
        total_gold INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    usePostgres = true;
    console.log('🗄️  Connected to PostgreSQL database for member accounts.');
  } else {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(LOCAL_USERS_FILE)) {
      fs.writeFileSync(LOCAL_USERS_FILE, '[]', 'utf8');
    }
    usePostgres = false;
    console.log('💾 Using local JSON storage (data/users.json). Set DATABASE_URL for PostgreSQL.');
  }
}

function readLocalUsers() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_USERS_FILE, 'utf8') || '[]');
  } catch (_) {
    return [];
  }
}

function writeLocalUsers(users) {
  fs.writeFileSync(LOCAL_USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name ?? row.displayName,
    gamesPlayed: Number(row.games_played ?? row.gamesPlayed ?? 0),
    wins: Number(row.wins ?? 0),
    bestScore: Number(row.best_score ?? row.bestScore ?? 0),
    totalGold: Number(row.total_gold ?? row.totalGold ?? 0),
    createdAt: row.created_at ?? row.createdAt,
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored || '').split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signAuthToken(userId) {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: Date.now() })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token) {
  try {
    const [payload, sig] = String(token || '').split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', AUTH_SECRET)
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data?.uid || null;
  } catch (_) {
    return null;
  }
}

async function registerUser({ username, password, displayName }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,20}$/.test(cleanUser)) {
    throw new Error('ชื่อผู้ใช้ (Username) ต้องเป็นภาษาอังกฤษ/ตัวเลข 3–20 ตัว (ใช้ _ . - ได้)');
  }
  const cleanPass = String(password || '');
  if (cleanPass.length < 4 || cleanPass.length > 64) {
    throw new Error('รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร');
  }
  const cleanDisplay = String(displayName || cleanUser).trim().slice(0, 20) || cleanUser;

  const id = `u_${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = hashPassword(cleanPass);

  if (usePostgres) {
    const existing = await pool.query('SELECT id FROM users WHERE username = $1', [cleanUser]);
    if (existing.rows.length > 0) {
      throw new Error('ชื่อผู้ใช้นี้ถูกสมัครไปแล้ว กรุณาใช้ชื่ออื่น');
    }
    const res = await pool.query(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, display_name, games_played, wins, best_score, total_gold, created_at`,
      [id, cleanUser, cleanDisplay, passwordHash]
    );
    const user = sanitizeUser(res.rows[0]);
    return { user, token: signAuthToken(user.id) };
  }

  const users = readLocalUsers();
  if (users.some((u) => u.username === cleanUser)) {
    throw new Error('ชื่อผู้ใช้นี้ถูกสมัครไปแล้ว กรุณาใช้ชื่ออื่น');
  }
  const newUser = {
    id,
    username: cleanUser,
    display_name: cleanDisplay,
    password_hash: passwordHash,
    games_played: 0,
    wins: 0,
    best_score: 0,
    total_gold: 0,
    created_at: new Date().toISOString(),
  };
  users.push(newUser);
  writeLocalUsers(users);
  const user = sanitizeUser(newUser);
  return { user, token: signAuthToken(user.id) };
}

async function loginUser({ username, password }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  if (!cleanUser || !cleanPass) {
    throw new Error('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
  }

  let row = null;
  if (usePostgres) {
    const res = await pool.query('SELECT * FROM users WHERE username = $1', [cleanUser]);
    row = res.rows[0] || null;
  } else {
    const users = readLocalUsers();
    row = users.find((u) => u.username === cleanUser) || null;
  }

  if (!row || !verifyPassword(cleanPass, row.password_hash)) {
    throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  }

  const user = sanitizeUser(row);
  return { user, token: signAuthToken(user.id) };
}

async function getUserById(userId) {
  if (!userId) return null;
  if (usePostgres) {
    const res = await pool.query(
      'SELECT id, username, display_name, games_played, wins, best_score, total_gold, created_at FROM users WHERE id = $1',
      [userId]
    );
    return sanitizeUser(res.rows[0]);
  }
  const users = readLocalUsers();
  return sanitizeUser(users.find((u) => u.id === userId) || null);
}

async function updateDisplayName(userId, displayName) {
  const clean = String(displayName || '').trim().slice(0, 20);
  if (!clean) throw new Error('กรุณากรอกชื่อที่ต้องการแสดง');

  if (usePostgres) {
    const res = await pool.query(
      `UPDATE users SET display_name = $2 WHERE id = $1
       RETURNING id, username, display_name, games_played, wins, best_score, total_gold, created_at`,
      [userId, clean]
    );
    return sanitizeUser(res.rows[0]);
  }
  const users = readLocalUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) throw new Error('ไม่พบบัญชีผู้ใช้');
  users[idx].display_name = clean;
  writeLocalUsers(users);
  return sanitizeUser(users[idx]);
}

async function recordGameResults(rankings, playerUserMap) {
  // rankings: array from finishGame, playerUserMap: Map<playerId, userId>
  const winnerId = rankings[0]?.playerId;
  const updatedUsers = [];

  if (usePostgres) {
    for (const r of rankings) {
      const userId = playerUserMap.get(r.playerId);
      if (!userId) continue;
      const isWin = r.playerId === winnerId ? 1 : 0;
      const res = await pool.query(
        `UPDATE users
         SET games_played = games_played + 1,
             wins = wins + $2,
             best_score = GREATEST(best_score, $3),
             total_gold = total_gold + $4
         WHERE id = $1
         RETURNING id, username, display_name, games_played, wins, best_score, total_gold, created_at`,
        [userId, isWin, r.total, r.gold]
      );
      if (res.rows[0]) updatedUsers.push(sanitizeUser(res.rows[0]));
    }
    return updatedUsers;
  }

  const users = readLocalUsers();
  let changed = false;
  for (const r of rankings) {
    const userId = playerUserMap.get(r.playerId);
    if (!userId) continue;
    const u = users.find((x) => x.id === userId);
    if (!u) continue;
    u.games_played = (u.games_played || 0) + 1;
    if (r.playerId === winnerId) u.wins = (u.wins || 0) + 1;
    u.best_score = Math.max(u.best_score || 0, r.total);
    u.total_gold = (u.total_gold || 0) + r.gold;
    updatedUsers.push(sanitizeUser(u));
    changed = true;
  }
  if (changed) writeLocalUsers(users);
  return updatedUsers;
}

async function getLeaderboard(limit = 15) {
  if (usePostgres) {
    const res = await pool.query(
      `SELECT id, username, display_name, games_played, wins, best_score, total_gold
       FROM users
       ORDER BY wins DESC, best_score DESC, games_played DESC
       LIMIT $1`,
      [limit]
    );
    return res.rows.map(sanitizeUser);
  }
  const users = readLocalUsers();
  return users
    .slice()
    .sort((a, b) => {
      if ((b.wins || 0) !== (a.wins || 0)) return (b.wins || 0) - (a.wins || 0);
      if ((b.best_score || 0) !== (a.best_score || 0)) return (b.best_score || 0) - (a.best_score || 0);
      return (b.games_played || 0) - (a.games_played || 0);
    })
    .slice(0, limit)
    .map(sanitizeUser);
}

module.exports = {
  initDB,
  registerUser,
  loginUser,
  getUserById,
  updateDisplayName,
  recordGameResults,
  getLeaderboard,
  verifyAuthToken,
  isUsingPostgres: () => usePostgres,
};
