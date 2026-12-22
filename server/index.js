const fs = require('fs');
const path = require('path');
const os = require('os');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const db = require('./db');
const roomManager = require('./roomManager');
const { getAllGameMetas } = require('./gameRegistry');
const { attachSocketHub } = require('./socketHub');
const { GOODS, LEGAL_GOOD_IDS, CONTRABAND_IDS, PHASES } = require('./games/sheriff/gameData');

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

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(express.json());

// Clean routes for each game page
app.get('/play/sheriff', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'games', 'sheriff', 'index.html'));
});
app.get('/play/werewolf', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'games', 'werewolf', 'index.html'));
});

app.use(express.static(PUBLIC_DIR));

// ========== PLATFORM & API ROUTES ==========
app.get('/api/health', (_req, res) => {
  let publicUrl = '';
  try {
    publicUrl = fs.readFileSync(path.join(os.tmpdir(), 'sheriff_public_url.txt'), 'utf8').trim();
  } catch (_) {}
  res.json({
    ok: true,
    rooms: roomManager.getRoomCount(),
    games: getAllGameMetas().map((g) => g.id),
    publicUrl,
    storage: db.isUsingPostgres() ? 'postgres' : 'local-json',
  });
});

app.get('/api/games', (_req, res) => {
  res.json({ ok: true, games: getAllGameMetas() });
});

app.get('/api/rooms', (req, res) => {
  res.json({ ok: true, rooms: roomManager.getRoomList(req.query.game) });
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

app.get('/api/leaderboard', async (req, res) => {
  try {
    const gameId = String(req.query.game || 'all').toLowerCase();
    const leaderboard = await db.getLeaderboard(gameId, 15);
    res.json({ ok: true, gameId, leaderboard });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

attachSocketHub(io);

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
      console.log(`\n🎲 Board Game Hub (Sheriff of Nottingham + Werewolf) พร้อมใช้งาน!`);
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
