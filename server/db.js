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

    // Existing users table (never drop or rename legacy columns)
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

    // Multi-game stats table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_game_stats (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game_id TEXT NOT NULL,
        games_played INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        best_score INTEGER NOT NULL DEFAULT 0,
        extra_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, game_id)
      );
    `);

    // One-time backward-compatible migration: copy legacy Sheriff stats into user_game_stats
    await pool.query(`
      INSERT INTO user_game_stats (user_id, game_id, games_played, wins, best_score, extra_json)
      SELECT id, 'sheriff', games_played, wins, best_score, jsonb_build_object('totalGold', total_gold)
      FROM users
      WHERE games_played > 0
      ON CONFLICT (user_id, game_id) DO NOTHING;
    `);

    usePostgres = true;
    console.log('🗄️  Connected to PostgreSQL database (users + user_game_stats).');
  } else {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(LOCAL_USERS_FILE)) {
      fs.writeFileSync(LOCAL_USERS_FILE, '[]', 'utf8');
    }
    // Migrate local JSON users if needed
    const users = readLocalUsers();
    let migrated = false;
    for (const u of users) {
      if (!u.gameStats) {
        u.gameStats = {};
        if ((u.games_played || 0) > 0) {
          u.gameStats.sheriff = {
            gamesPlayed: Number(u.games_played || 0),
            wins: Number(u.wins || 0),
            bestScore: Number(u.best_score || 0),
            extra: { totalGold: Number(u.total_gold || 0) },
          };
        }
        migrated = true;
      }
    }
    if (migrated) writeLocalUsers(users);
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

function sanitizeUser(row, gameStatsMap = null) {
  if (!row) return null;
  const stats = gameStatsMap || row.gameStats || {};
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name ?? row.displayName,
    gamesPlayed: Number(row.games_played ?? row.gamesPlayed ?? 0),
    wins: Number(row.wins ?? 0),
    bestScore: Number(row.best_score ?? row.bestScore ?? 0),
    totalGold: Number(row.total_gold ?? row.totalGold ?? 0),
    gameStats: stats,
    createdAt: row.created_at ?? row.createdAt,
  };
}

async function loadUserGameStatsPg(userId) {
  const res = await pool.query(
    'SELECT game_id, games_played, wins, best_score, extra_json FROM user_game_stats WHERE user_id = $1',
    [userId]
  );
  const map = {};
  for (const r of res.rows) {
    map[r.game_id] = {
      gamesPlayed: Number(r.games_played || 0),
      wins: Number(r.wins || 0),
      bestScore: Number(r.best_score || 0),
      extra: r.extra_json || {},
    };
  }
  return map;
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
    const user = sanitizeUser(res.rows[0], {});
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
    gameStats: {},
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

  const statsMap = usePostgres ? await loadUserGameStatsPg(row.id) : row.gameStats || {};
  const user = sanitizeUser(row, statsMap);
  return { user, token: signAuthToken(user.id) };
}

async function getUserById(userId) {
  if (!userId) return null;
  if (usePostgres) {
    const res = await pool.query(
      'SELECT id, username, display_name, games_played, wins, best_score, total_gold, created_at FROM users WHERE id = $1',
      [userId]
    );
    if (!res.rows[0]) return null;
    const statsMap = await loadUserGameStatsPg(userId);
    return sanitizeUser(res.rows[0], statsMap);
  }
  const users = readLocalUsers();
  const row = users.find((u) => u.id === userId) || null;
  return sanitizeUser(row);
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
    if (!res.rows[0]) throw new Error('ไม่พบบัญชีผู้ใช้');
    const statsMap = await loadUserGameStatsPg(userId);
    return sanitizeUser(res.rows[0], statsMap);
  }
  const users = readLocalUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) throw new Error('ไม่พบบัญชีผู้ใช้');
  users[idx].display_name = clean;
  writeLocalUsers(users);
  return sanitizeUser(users[idx]);
}

/**
 * Record results for any game module.
 * @param {string} gameId - 'sheriff' | 'werewolf' | ...
 * @param {Array<{ userId: string, isWin: boolean, score?: number, gold?: number, extra?: object }>} results
 */
async function recordGameResults(gameId, results) {
  if (!Array.isArray(results) || results.length === 0) return [];
  const updatedUsers = [];

  if (usePostgres) {
    for (const r of results) {
      if (!r.userId) continue;
      const winInc = r.isWin ? 1 : 0;
      const score = Number(r.score || 0);
      const goldInc = Number(r.gold || 0);

      // Update aggregate totals on users table (preserves legacy columns)
      const userRes = await pool.query(
        `UPDATE users
         SET games_played = games_played + 1,
             wins = wins + $2,
             best_score = CASE WHEN $5 = 'sheriff' THEN GREATEST(best_score, $3) ELSE best_score END,
             total_gold = total_gold + $4
         WHERE id = $1
         RETURNING id, username, display_name, games_played, wins, best_score, total_gold, created_at`,
        [r.userId, winInc, score, goldInc, gameId]
      );
      if (!userRes.rows[0]) continue;

      // Upsert per-game stats
      await pool.query(
        `INSERT INTO user_game_stats (user_id, game_id, games_played, wins, best_score, extra_json, updated_at)
         VALUES ($1, $2, 1, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (user_id, game_id) DO UPDATE SET
           games_played = user_game_stats.games_played + 1,
           wins = user_game_stats.wins + EXCLUDED.wins,
           best_score = GREATEST(user_game_stats.best_score, EXCLUDED.best_score),
           extra_json = CASE
             WHEN $2 = 'sheriff' THEN jsonb_set(
               COALESCE(user_game_stats.extra_json, '{}'::jsonb),
               '{totalGold}',
               to_jsonb(COALESCE((user_game_stats.extra_json->>'totalGold')::int, 0) + $6)
             )
             ELSE COALESCE(user_game_stats.extra_json, '{}'::jsonb) || EXCLUDED.extra_json
           END,
           updated_at = NOW()`,
        [r.userId, gameId, winInc, score, JSON.stringify(r.extra || {}), goldInc]
      );

      const statsMap = await loadUserGameStatsPg(r.userId);
      updatedUsers.push(sanitizeUser(userRes.rows[0], statsMap));
    }
    return updatedUsers;
  }

  const users = readLocalUsers();
  let changed = false;
  for (const r of results) {
    if (!r.userId) continue;
    const u = users.find((x) => x.id === r.userId);
    if (!u) continue;
    const winInc = r.isWin ? 1 : 0;
    const score = Number(r.score || 0);
    const goldInc = Number(r.gold || 0);

    u.games_played = (u.games_played || 0) + 1;
    u.wins = (u.wins || 0) + winInc;
    if (gameId === 'sheriff') {
      u.best_score = Math.max(u.best_score || 0, score);
    }
    u.total_gold = (u.total_gold || 0) + goldInc;

    u.gameStats = u.gameStats || {};
    const prev = u.gameStats[gameId] || { gamesPlayed: 0, wins: 0, bestScore: 0, extra: {} };
    const nextExtra = { ...(prev.extra || {}), ...(r.extra || {}) };
    if (gameId === 'sheriff') {
      nextExtra.totalGold = Number(prev.extra?.totalGold || 0) + goldInc;
    }
    u.gameStats[gameId] = {
      gamesPlayed: prev.gamesPlayed + 1,
      wins: prev.wins + winInc,
      bestScore: Math.max(prev.bestScore, score),
      extra: nextExtra,
    };

    updatedUsers.push(sanitizeUser(u));
    changed = true;
  }
  if (changed) writeLocalUsers(users);
  return updatedUsers;
}

async function getLeaderboard(gameId = 'all', limit = 15) {
  const cleanGame = String(gameId || 'all').toLowerCase();

  if (usePostgres) {
    if (cleanGame === 'all') {
      const res = await pool.query(
        `SELECT id, username, display_name, games_played, wins, best_score, total_gold
         FROM users
         WHERE games_played > 0
         ORDER BY wins DESC, games_played DESC, best_score DESC
         LIMIT $1`,
        [limit]
      );
      return res.rows.map((r) => sanitizeUser(r, {}));
    }

    const res = await pool.query(
      `SELECT u.id, u.username, u.display_name,
              s.games_played, s.wins, s.best_score,
              COALESCE((s.extra_json->>'totalGold')::int, 0) AS total_gold,
              s.extra_json
       FROM user_game_stats s
       JOIN users u ON u.id = s.user_id
       WHERE s.game_id = $1 AND s.games_played > 0
       ORDER BY s.wins DESC, s.best_score DESC, s.games_played DESC
       LIMIT $2`,
      [cleanGame, limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      gamesPlayed: Number(r.games_played || 0),
      wins: Number(r.wins || 0),
      bestScore: Number(r.best_score || 0),
      totalGold: Number(r.total_gold || 0),
      extra: r.extra_json || {},
    }));
  }

  const users = readLocalUsers();
  if (cleanGame === 'all') {
    return users
      .filter((u) => (u.games_played || 0) > 0)
      .sort((a, b) => {
        if ((b.wins || 0) !== (a.wins || 0)) return (b.wins || 0) - (a.wins || 0);
        if ((b.games_played || 0) !== (a.games_played || 0)) return (b.games_played || 0) - (a.games_played || 0);
        return (b.best_score || 0) - (a.best_score || 0);
      })
      .slice(0, limit)
      .map((u) => sanitizeUser(u));
  }

  return users
    .map((u) => {
      const s = u.gameStats?.[cleanGame];
      if (!s || !s.gamesPlayed) return null;
      return {
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        gamesPlayed: Number(s.gamesPlayed || 0),
        wins: Number(s.wins || 0),
        bestScore: Number(s.bestScore || 0),
        totalGold: Number(s.extra?.totalGold || 0),
        extra: s.extra || {},
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
      return b.gamesPlayed - a.gamesPlayed;
    })
    .slice(0, limit);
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
