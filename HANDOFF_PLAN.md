# 🎲 Board Game Hub — Architecture & Model Handoff Plan
> **เอกสารส่งต่อสำหรับโมเดล AI หรือทีมพัฒนา** เพื่อยกระดับโปรเจกต์ `sheriff-of-nottingham-online` ให้เป็น **เว็บศูนย์รวมบอร์ดเกมออนไลน์ (Multi-Board-Game Hub)** โดยมี 2 เกมแรกคือ:
> 1. **ผู้ตรวจการแห่งนอตทิงแฮม (Sheriff of Nottingham)** — 3–5 คน (มีอยู่แล้ว, ต้องแยกเป็น Module โดยไม่ทำให้ของเดิมพัง)
> 2. **แวร์วูฟ / หมาป่า (Werewolf)** — 5–12 คน (สร้างใหม่ทั้ง Server Engine, Bot AI และ UI)

---

## 1. สถานะปัจจุบันของโปรเจกต์ (Current Snapshot)
- **Repository:** `https://github.com/Sil2Z/sheriff-of-nottingham-online` (branch: `master`)
- **Local Path:** `C:\Users\teebe\.gemini\antigravity\scratch\sheriff-of-nottingham`
- **Hosting:** Render.com (`render.yaml`, Node.js `>=18`, Free Plan) + PostgreSQL (`DATABASE_URL` เช่น Neon.tech) พร้อม fallback เป็น `data/users.json` เมื่อรันบนเครื่อง
- **Dependencies ปัจจุบัน:** `express ^4.21.2`, `socket.io ^4.8.1`, `pg`
- **โครงสร้างไฟล์ปัจจุบัน:**
  ```text
  server/
    index.js         # Express + Socket.IO + Auth routes + Room map + Bot loop
    db.js            # PostgreSQL / local JSON auth (scrypt + HMAC token) + stats
    gameData.js      # ข้อมูลการ์ด Sheriff 204 ใบ
    gameEngine.js    # GameRoom ของ Sheriff ทั้งหมด
    botAI.js         # Bot AI ของ Sheriff
  public/
    index.html       # รวม Home + Lobby + Game ของ Sheriff ในไฟล์เดียว
    styles.css       # CSS ทั้งหมด (~2,000 บรรทัด)
    app.js           # Client logic ทั้งหมด (~1,400 บรรทัด)
    icons.js         # SVG icons ของ Sheriff
    sound.js         # Web Audio API sound effects (ใช้ร่วมกันได้)
    assets/          # bg-nottingham.jpg, sheriff-crest.jpg, sheriff-crest.ico
  launcher.ps1       # GUI launcher บน Windows (Cloudflare Quick Tunnel)
  start-online.bat   # Shortcut เรียก launcher.ps1
  render.yaml        # Render Blueprint
  ```

---

## 2. การตัดสินใจเชิงสถาปัตยกรรม (Key Architectural Decisions)

### ✅ Decision A: ใช้ **Multi-Page per Game** แทน SPA ไฟล์เดียว
| หน้าเว็บ (URL) | หน้าที่ |
| :--- | :--- |
| `/` (`public/index.html`) | **Game Hub หลัก:** สมัคร/ล็อกอิน, เลือกเกม (Sheriff / Werewolf), Live Room Browser (กรองตามเกมได้), สร้างห้อง, Leaderboard รวม/แยกตามเกม |
| `/play/sheriff` (`public/games/sheriff/index.html`) | **เกมผู้ตรวจการฯ:** แยก HTML/CSS/JS ของตัวเองทั้งหมด |
| `/play/werewolf` (`public/games/werewolf/index.html`) | **เกมแวร์วูฟ:** แยก HTML/CSS/JS ของตัวเองทั้งหมด |

**เหตุผล:**
1. **Zero CSS & DOM ID Collision:** ปัญหาใน Werewolf จะไม่สามารถทำให้ Sheriff พังได้
2. **รองรับการเพิ่มเกมใหม่ในอนาคต (Coup, Avalon, Spyfall ฯลฯ)** แค่เพิ่ม 1 โฟลเดอร์ใน `server/games/<id>/` และ 1 โฟลเดอร์ใน `public/games/<id>/`
3. **ใช้กลไก Session Reconnect ที่มีอยู่แล้วได้ทันที:** เมื่อกดเข้า/สร้างห้องที่ `/` ระบบจะเก็บ `bg_session` (`{ gameId, code, token, name }`) ใน `localStorage` แล้ว redirect ไป `/play/<gameId>?room=<code>` จากนั้นหน้าเกมจะเชื่อมต่อ Socket.IO และเรียก `room:join` ด้วย `token` อัตโนมัติ (ใช้เวลาไม่เกิน ~50ms)

---

### ✅ Decision B: โครงสร้างโฟลเดอร์เป้าหมาย (Target Directory Structure)
```text
server/
  index.js                     # Platform bootstrap (Express, Socket.IO, routes, intervals)
  db.js                        # Auth + users table + user_game_stats table (backward compatible)
  roomManager.js               # Map<code, room>, room creation, cleanup, room list broadcast
  socketHub.js                 # Shared socket events (auth, rooms, room:join/leave/sync, chat)
  gameRegistry.js              # Central registry of all games & their metadata/handlers
  games/
    sheriff/
      index.js                 # Exports { meta, createRoom, registerEvents, runBotStep }
      gameData.js              # Moved from server/gameData.js (unchanged rules)
      gameEngine.js            # Moved from server/gameEngine.js (adds gameId = 'sheriff')
      botAI.js                 # Moved from server/botAI.js
    werewolf/
      index.js                 # Exports { meta, createRoom, registerEvents, runBotStep }
      roles.js                 # Role definitions, presets (5–12 players), Thai descriptions
      gameEngine.js            # WerewolfRoom state machine + server timers + privacy filter
      botAI.js                 # Werewolf Bot AI (night actions + day voting)

public/
  index.html                   # Main Board Game Hub (Portal + Room Browser + Auth + Leaderboard)
  hub.css                      # Styles for main hub
  hub.js                       # Logic for game picker, room browser filter, auth, leaderboard
  shared/
    base.css                   # Variables, buttons, modals, toasts, reconnect banner
    sound.js                   # Moved from public/sound.js (shared across all games)
    auth.js                    # Shared login/register/profile/token helper
    session.js                 # Shared localStorage helpers (bg_session + legacy migration)
    socketClient.js            # Shared Socket.IO init + auto-reconnect + visibilitychange sync
  games/
    sheriff/
      index.html               # Sheriff lobby + tabletop board
      styles.css               # Sheriff-specific styles
      icons.js                 # Moved from public/icons.js
      app.js                   # Sheriff client logic (imports shared helpers)
    werewolf/
      index.html               # Werewolf lobby + village board (day/night theme)
      styles.css               # Werewolf atmospheric dark/day CSS (responsive mobile + desktop)
      icons.js                 # Crisp SVG icons for Werewolf roles & UI
      app.js                   # Werewolf client logic (phase timer, role card, vote, chats)
  assets/
    bg-nottingham.jpg          # Existing
    sheriff-crest.jpg          # Existing
    sheriff-crest.ico          # Existing
    bg-werewolf.jpg            # (Optional) New medieval village moonlit backdrop
    werewolf-crest.jpg         # (Optional) New werewolf emblem
```

---

### ✅ Decision C: Game Module Interface Contract (`server/gameRegistry.js`)
ทุกเกมใน `server/games/<gameId>/index.js` **ต้อง** Export โครงสร้างมาตรฐานเดียวกันนี้:

```js
module.exports = {
  meta: {
    id: 'sheriff',                    // unique lowercase slug
    name: 'ผู้ตรวจการแห่งนอตทิงแฮม',
    nameEn: 'Sheriff of Nottingham',
    minPlayers: 3,
    maxPlayers: 5,
    estimatedMinutes: '30–60',
    playPath: '/play/sheriff',
    badge: '⚖️',
    description: 'เกมบลัฟและเจรจาติดสินบน ลักลอบนำสินค้าเข้าเมือง',
    tags: ['บลัฟ', 'เจรจา', 'ปาร์ตี้'],
    accentColor: '#e6b95c',
    coverImage: '/assets/sheriff-crest.jpg',
  },
  createRoom({ code, hostName, socketId, roomName, hostUser, config, onGameOver }),
  registerEvents(socket, { getRoomForSocket, broadcastRoom, broadcastRoomList, safeEmitError }),
  runBotStep(room),   // returns boolean (true if state changed)
};
```

และทุก `Room` instance **ต้อง** มี Method มาตรฐานเหล่านี้เพื่อให้ `roomManager.js` / `socketHub.js` เรียกใช้ได้โดยไม่สนว่าเป็นเกมไหน:
- `room.gameId` (`'sheriff'` | `'werewolf'`)
- `room.code`, `room.roomName`, `room.phase`, `room.players`, `room.hostId`
- `room.addPlayer(name, socketId, isBot, userInfo)`
- `room.addBot()`
- `room.removePlayer(playerId)` (เฉพาะตอน `lobby`)
- `room.leaveMidGame(playerId)` → returns `{ roomEmpty: boolean }`
- `room.startGame(requesterId)`
- `room.restartToLobby(requesterId)`
- `room.getPublicSummary()` → `{ code, gameId, gameName, roomName, hostName, phase, playerCount, maxPlayers, humanCount, botCount, canJoin, round, totalRounds, createdAt }`
- `room.getStateForPlayer(viewerId)` (กรองข้อมูลลับเฉพาะตัวผู้เล่นนั้น **ห้ามหลุด!**)
- `room.destroy()` (สำคัญมากสำหรับ Werewolf: ใช้ `clearTimeout`/`clearInterval` ทั้งหมดก่อนลบห้องออกจาก `rooms` Map เพื่อป้องกัน Memory Leak)

---

### ✅ Decision D: Database Schema Migration (`server/db.js`)
**กฎเหล็ก: ห้ามลบหรือแก้ชื่อคอลัมน์เดิมในตาราง `users`** เพื่อให้ข้อมูลสมาชิกเดิมบน Neon/Render อยู่ครบ 100%

```sql
-- ตาราง users เดิม (คงไว้ทั้งหมด)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  games_played INTEGER NOT NULL DEFAULT 0,   -- รวมทุกเกม
  wins INTEGER NOT NULL DEFAULT 0,           -- รวมทุกเกม
  best_score INTEGER NOT NULL DEFAULT 0,     -- Sheriff legacy
  total_gold INTEGER NOT NULL DEFAULT 0,     -- Sheriff legacy
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ตารางใหม่: เก็บสถิติแยกตามแต่ละเกม (รองรับทุกเกมในอนาคต)
CREATE TABLE IF NOT EXISTS user_game_stats (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,                     -- 'sheriff', 'werewolf', ...
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  extra_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, game_id)
);
```

- **Local JSON Fallback (`data/users.json`):** เพิ่ม property `gameStats: { sheriff: {...}, werewolf: {...} }` ใน object ผู้ใช้แต่ละคน (และยังรองรับ user เก่าที่ไม่มี `gameStats` โดย default เป็น `{}`)
- **API Leaderboard:**
  - `GET /api/leaderboard` → รวมทุกเกม (`?game=all`)
  - `GET /api/leaderboard?game=sheriff` → อันดับเกมผู้ตรวจการฯ
  - `GET /api/leaderboard?game=werewolf` → อันดับเกมแวร์วูฟ
- **One-time Legacy Migration:** หากมี user ในตาราง `users` ที่ `games_played > 0` แต่ยังไม่มีแถวใน `user_game_stats` สำหรับ `'sheriff'` ให้ copy ค่าเริ่มต้นเข้า `user_game_stats` อัตโนมัติตอน `initDB()`

---

### ✅ Decision E: Socket Event Naming & Redirect Handshake
| Event | Direction | คำอธิบาย |
| :--- | :--- | :--- |
| `rooms:list` | S → C | ส่งรายการห้องทั้งหมด (มี `gameId` ในแต่ละห้อง) |
| `rooms:get` | C → S | ขอลิสต์ห้อง (รองรับ `{ gameId }` filter) |
| `room:create` | C → S | `{ gameId, playerName, roomName, authToken, config }` → callback `{ ok, code, gameId, playerId, token, playPath }` |
| `room:join` | C → S | `{ code, playerName, token?, authToken? }` → callback `{ ok, code, gameId, playerId, token, playPath, reconnected }` |
| `room:sync` | C → S | ซิงค์ `game:state` ล่าสุดทันที (ใช้หลัง `visibilitychange` / timeout) |
| `room:leave` | C → S | ออกจากห้อง (ถ้าอยู่ระหว่างเกม ให้บอทเล่นแทน หรือทำลายห้องถ้าไม่เหลือคนจริง) |
| `room:addBot` / `room:removePlayer` | C → S | จัดการสมาชิกในล็อบบี้ |
| `game:start` / `game:restart` | C → S | เริ่มเกม / กลับล็อบบี้ |
| `game:state` | S → C | สถานะเกมปัจจุบัน (filtered per `viewerId`) |
| `chat:send` | C → S | `{ text, channel?: 'public' | 'werewolf' | 'dead' }` (Server **ต้อง** ตรวจสอบสิทธิ์ channel!) |
| `chat:message` | S → C | ส่งเฉพาะผู้มีสิทธิ์เห็น channel นั้น (ไม่ re-render ทั้งกระดาน!) |
| `sheriff:*` | C → S | Event เฉพาะเกมผู้ตรวจการฯ |
| `werewolf:*` | C → S | Event เฉพาะเกมแวร์วูฟ |

**ลำดับการย้ายหน้า (Hub → Game Page) ป้องกัน Race Condition:**
1. บนหน้า Hub (`/`): กด **"สร้างห้อง"** หรือ **"เข้าห้องนี้"** → เรียก `room:create` หรือ `room:join`
2. ได้ callback `{ ok: true, code, gameId, playerId, token, playPath }`
3. บันทึก `localStorage.setItem('bg_session', JSON.stringify({ code, gameId, token, name }))`
4. Set flag `sessionStorage.setItem('bg_just_entered', '1')` ก่อน `window.location.href = `${playPath}?room=${code}``
5. **ข้อควรระวังสำคัญมาก (Disconnect Grace Window!):** ตอนเบราว์เซอร์กำลังเปลี่ยนหน้าจาก `/` ไป `/play/sheriff` socket เดิมบนหน้า `/` จะ `disconnect` ทันที!
   - **ห้าม** ลบห้องทันทีตอน `disconnect` ใน `lobby`! ให้ตั้ง **Grace Period 60 วินาที** เหมือนเดิม (แต่ยกเลิก timer เมื่อผู้เล่น `room:join` กลับเข้ามาด้วย `token` ทัน)
   - และฝั่ง `room:join` เมื่อผู้เล่นมาจากหน้า Hub ด้วย `token` เดิม ให้ถือว่าเป็นการ reconnect เข้านั่งที่เดิมโดยไม่สร้าง player ซ้ำ!

---

## 3. ออกแบบเกมที่ 2: แวร์วูฟ / หมาป่า (`server/games/werewolf/`)

### จำนวนผู้เล่น: **5–12 คน** (เพิ่มบอท AI ได้เพื่อทดลองเล่นคนเดียวหรือเติมที่นั่ง)

### บทบาท (Roles)
| Role ID | ชื่อไทย | ทีม | ความสามารถ |
| :--- | :--- | :--- | :--- |
| `werewolf` | 🐺 หมาป่า | หมาป่า | กลางคืนเลือกเหยื่อ 1 คน (คุยแชทลับ `werewolf` ได้, โหวตเสียงข้างมาก/สุ่มเมื่อเสมอ) |
| `seer` | 🔮 ผู้หยั่งรู้ | ชาวบ้าน | กลางคืนส่อง 1 คน รู้ว่าอยู่ฝ่าย `หมาป่า` หรือ `ชาวบ้าน` (เก็บประวัติผลการส่องส่วนตัว) |
| `doctor` | 🛡️ บอดี้การ์ด/หมอ | ชาวบ้าน | กลางคืนปกป้อง 1 คนจากการถูกฆ่า (ห้ามปกป้องคนเดิม 2 คืนติด) |
| `hunter` | 🏹 นายพราน | ชาวบ้าน | เมื่อถูกฆ่าตอนกลางคืนหรือถูกโหวตออกตอนกลางวัน สามารถยิงตามได้ 1 คน |
| `villager` | 🧑‍🌾 ชาวบ้าน | ชาวบ้าน | ไม่มีสกิลกลางคืน ช่วยกันวิเคราะห์และโหวตหาหมาป่าตอนกลางวัน |

*(Extension Ready: เพิ่ม `witch`, `cupid`, `jester` ภายหลังได้ง่ายใน `roles.js`)*

### การจัดสัดส่วนบทบาทอัตโนมัติ (Balanced Role Distribution)
- **5 คน:** 1 Werewolf, 1 Seer, 1 Doctor, 2 Villagers
- **6 คน:** 1 Werewolf, 1 Seer, 1 Doctor, 1 Hunter, 2 Villagers
- **7 คน:** 2 Werewolves, 1 Seer, 1 Doctor, 1 Hunter, 2 Villagers
- **8–9 คน:** 2 Werewolves, 1 Seer, 1 Doctor, 1 Hunter, 3–4 Villagers
- **10–12 คน:** 3 Werewolves, 1 Seer, 1 Doctor, 1 Hunter, 5–7 Villagers

### State Machine ของ Werewolf
```text
lobby
  ↓ (host starts, 5–12 players)
role_reveal      (7 วิ — ทุกคนดูบทบาทตัวเองแบบลับๆ)
  ↓
night            (45 วิ หรือจบไวเมื่อทุกคนที่มีสกิลกดครบ — Wolves เลือกเหยื่อ, Seer ส่อง, Doctor ป้องกัน)
  ↓
day_announce     (6 วิ — ประกาศผู้เสียชีวิตเมื่อคืน หรือ "เมื่อคืนไม่มีใครตาย")
  ↓ (ถ้า Hunter ตาย → hunter_revenge 25 วิ แล้วเช็กแพ้ชนะ)
check_win → game_over
  ↓ (ยังไม่จบ)
day_discuss      (90 วิ — แชทกลาง + host/ผู้เล่นกดข้ามเข้าโหวตได้)
  ↓
day_vote         (45 วิ หรือจบไวเมื่อคนเป็นโหวตครบ — เสียงข้างมากออก, เสมอ/ข้าม = ไม่มีคนตาย)
  ↓ (ถ้า Hunter ถูกโหวตออก → hunter_revenge 25 วิ แล้วเช็กแพ้ชนะ)
check_win → game_over หรือกลับไป night (รอบถัดไป)
```

### เงื่อนไขแพ้ชนะ (Win Conditions)
- **ชาวบ้านชนะ (`villagers`):** หมาป่าที่ยังมีชีวิตอยู่ `= 0`
- **หมาป่าชนะ (`werewolves`):** หมาป่าที่ยังมีชีวิตอยู่ `>=` ชาวบ้านที่ยังมีชีวิตอยู่
- เมื่อ `game_over` ให้ **เปิดเผยบทบาทของทุกคน** และบันทึกสถิติลง `user_game_stats` (`game_id = 'werewolf'`)

### 🔒 กฎความปลอดภัยของข้อมูลลับ (Anti-Cheat / Privacy Rules — สำคัญที่สุด!)
1. **ใน `getStateForPlayer(viewerId)`:**
   - ขณะยังไม่จบเกม (`phase !== 'game_over'`):
     - ส่ง `role` เฉพาะของ `viewerId` เท่านั้น (ผู้เล่นอื่นเป็น `role: undefined` ยกเว้นหมาป่าเห็นหมาป่าด้วยกันเป็น `isWolfMate: true`)
     - ส่ง `seerHistory` เฉพาะของ `viewerId` ที่เป็น `seer`
     - ส่ง `nightActions` **ห้ามส่งข้อมูลการเลือกของคนอื่นเด็ดขาด** (ส่งเฉพาะ `myNightTarget` ของตัวเอง และสำหรับหมาป่าส่ง `wolfVotes` เฉพาะในทีมหมาป่า)
     - **Dead players (คนตาย):** ห้ามส่งข้อความของคนตายกลับไปใน `public` chat ของคนเป็น
2. **ใน `chat:send`:**
   - ถ้า `channel === 'werewolf'` → อนุญาตเฉพาะ `alive && role === 'werewolf' && phase === 'night'` และ emit เฉพาะ `socketId` ของหมาป่าเท่านั้น (**ห้าม** `io.to(room.code).emit(...)`!)
   - ถ้า `channel === 'dead'` → อนุญาตเฉพาะ `!alive` และ emit เฉพาะผู้เล่นที่ `!alive` เท่านั้น
   - ถ้า `channel === 'public'` → อนุญาตเฉพาะ `alive` (และไม่อยู่ในช่วง `night`)
3. **Timer Cleanup:** ทุกครั้งที่เปลี่ยน phase หรือ `destroy()` ต้องเรียก `clearTimeout(this.phaseTimer)` ทันที

### Werewolf Socket Events (`werewolf:*`)
- `werewolf:nightAction` → `{ targetId }` (server รู้เองจาก `player.role` ว่าจะ kill / inspect / protect)
- `werewolf:vote` → `{ targetId }` (`targetId = 'skip'` ได้)
- `werewolf:skipDiscuss` → หัวหน้าห้องหรือเสียงข้างมากข้ามช่วงคุยไปโหวตเลย
- `werewolf:hunterShoot` → `{ targetId }` (เฉพาะ Hunter ที่เพิ่งตายและอยู่ใน phase `hunter_revenge`)
- `werewolf:updateConfig` → `{ nightSeconds, discussSeconds, voteSeconds, revealRoleOnDeath }` (host เฉพาะใน `lobby`)

---

## 4. แผนการลงมือทำแบบทีละขั้น (Step-by-Step Execution Phases)

> **คำแนะนำสำหรับโมเดลผู้รับงาน:** ทำทีละ Phase และ **รันชุดทดสอบให้ผ่านก่อนเริ่ม Phase ถัดไปเสมอ** เพื่อจำกัดวงข้อผิดพลาด

### Phase 1: Database Upgrade (`server/db.js`)
- [ ] เพิ่มตาราง `user_game_stats` ใน `initDB()` (ทั้ง PostgreSQL และ fallback local JSON)
- [ ] เพิ่ม legacy migration copy สถิติเดิมของ Sheriff จาก `users` ไป `user_game_stats`
- [ ] อัปเดต `recordGameResults(gameId, results)` และ `getLeaderboard(gameId = 'all', limit = 15)`
- [ ] **Verify:** รันสคริปต์ Node ทดสอบ register → login → record Sheriff stats → record Werewolf stats → query leaderboard ทั้ง `all`, `sheriff`, `werewolf`

### Phase 2: Modularize Server Core + Sheriff Module
- [ ] สร้าง `server/games/sheriff/` แล้วย้าย `gameData.js`, `gameEngine.js`, `botAI.js` (คงกติกาเดิม 100%)
- [ ] สร้าง `server/games/sheriff/index.js` ตาม Interface Contract
- [ ] สร้าง `server/gameRegistry.js`, `server/roomManager.js`, `server/socketHub.js`
- [ ] ปรับ `server/index.js` ให้บางลง (เฉพาะ HTTP routes, static routes `/play/:gameId`, Socket.IO config `pingInterval/pingTimeout/connectionStateRecovery`, bot loop ผ่าน registry)
- [ ] **Verify:** รัน automated 9-round Sheriff bot simulation test ผ่าน และทดสอบ `GET /api/games`, `GET /api/rooms`, `GET /api/health`

### Phase 3: Frontend Hub + Sheriff Separation
- [ ] แยกไฟล์ที่ใช้ร่วมกันไว้ใน `public/shared/` (`base.css`, `sound.js`, `auth.js`, `session.js`, `socketClient.js`)
- [ ] ย้ายหน้าเล่น Sheriff ไปไว้ที่ `public/games/sheriff/` (`index.html`, `styles.css`, `icons.js`, `app.js`) โดยยังคงฟีเจอร์มือถือแนวนอน, SVG icons, Auto-reconnect, `chat:message` ครบ 100%
- [ ] สร้างหน้าหลัก **Board Game Hub** ใหม่ที่ `public/index.html` + `public/hub.css` + `public/hub.js`:
  - แถบสมาชิก/Guest + ปุ่มเข้าสู่ระบบ/สมัครสมาชิก/Leaderboard (กรองแท็บ รวม / ผู้ตรวจการฯ / แวร์วูฟ)
  - การ์ดเลือกเกม (Game Picker Cards): `ผู้ตรวจการแห่งนอตทิงแฮม` และ `แวร์วูฟ / หมาป่า` (+ การ์ด "เร็วๆ นี้" เช่น Coup / Spyfall เพื่อความสวยงาม)
  - Live Room Browser กรองตามเกมที่เลือก + ปุ่มกดเข้าห้องเดียวจบ
  - ฟอร์มสร้างห้องที่เปลี่ยนจำนวนคน/ตั้งค่าตามเกมที่เลือก
- [ ] **Verify:** ทดสอบ `node --check` ทุกไฟล์ JS และเปิดหน้า `/` → สร้างห้อง Sheriff → redirect ไป `/play/sheriff?room=XXXX` → กลับหน้า `/` ห้องไม่หายและเข้าเล่นต่อได้

### Phase 4: Build Werewolf Module (Backend + Bot AI + Frontend)
- [ ] สร้าง `server/games/werewolf/roles.js`, `gameEngine.js`, `botAI.js`, `index.js`
- [ ] สร้าง `public/games/werewolf/index.html`, `styles.css`, `icons.js`, `app.js`
  - ธีมบรรยากาศหมู่บ้านยามค่ำคืน (กลางคืนสีน้ำเงินเข้ม-แสงจันทร์ / กลางวันสีทองอบอุ่น-เปลวไฟ)
  - รองรับมือถือและแนวนอน (เหมือน Sheriff) + นาฬิกานับถอยหลังชัดๆ
  - การ์ดบทบาทส่วนตัว (กดพลิกดู/ซ่อนได้ กันเพื่อนแอบมองจอ!)
  - แท็บแชทแยกสีชัดเจน: `💬 แชทหมู่บ้าน`, `🐺 แชทลับหมาป่า` (แสดงเฉพาะหมาป่าตอนกลางคืน), `👻 แชทวิญญาณ` (แสดงเฉพาะคนตาย)
  - หน้าจอสรุปผลเปิดเผยบทบาททุกคน + แสดงจำนวนเกม/ชนะที่อัปเดตให้สมาชิก
- [ ] **Verify:**
  - รัน automated Werewolf simulation test (5 คน และ 8 คน) จนจบเกมทุกครั้ง
  - รัน **Privacy Audit Test**: assert ว่า `getStateForPlayer(villagerId)` ไม่มี `role` ของผู้เล่นอื่น, ไม่มี `wolfVotes`, และไม่มีข้อความแชทหมาป่า/คนตาย
  - ตรวจสอบ `destroy()` เคลียร์ timer ทั้งหมด ไม่มี process ค้าง

### Phase 5: Integration Polish & Deploy
- [ ] ตรวจสอบ `launcher.ps1` และ `render.yaml` ยังทำงานได้ครบ (ไม่ต้องเปลี่ยน build/start command)
- [ ] ทดสอบ `GET /api/health` และเช็กทุก route (`/`, `/play/sheriff`, `/play/werewolf`)
- [ ] อัปเดต `README.md` แนะนำทั้ง 2 เกม
- [ ] `git status` → `git add .` → `git commit` → `git push origin master` (Render.com Auto-Deploy)

---

## 5. ข้อผิดพลาดที่พบบ่อย & วิธีป้องกัน (Risk Matrix)

| ความเสี่ยง | วิธีป้องกัน |
| :--- | :--- |
| เปลี่ยนหน้า `/` → `/play/<gameId>` แล้วห้องถูกลบทิ้งเพราะ socket เก่า disconnect | ใช้ Grace Window 60 วินาทีใน `roomManager.js` + join กลับด้วย `token` เดิม |
| ข้อมูลลับใน Werewolf หลุดผ่าน Network tab ของเบราว์เซอร์ | ห้ามส่งบทบาทคนอื่นใน `getStateForPlayer` และแยก `io.to(socketId)` สำหรับแชทลับ (`werewolf` / `dead`) |
| Werewolf timer ค้างหลังผู้เล่นกดออกจากห้องหมด | เก็บ `this.phaseTimer` ตัวเดียวต่อห้อง และเรียก `clearPhaseTimer()` ทุกครั้งที่เปลี่ยน phase / restart / `destroy()` |
| รีสตาร์ท/ปิดคอมแล้วสมาชิกเก่าหายเมื่ออัปเกรด DB | ใช้ `CREATE TABLE IF NOT EXISTS` และห้ามลบคอลัมน์ในตาราง `users` เดิม |
| ผู้เล่นบนมือถือหลุดเพราะสลับแอป | ทุกหน้าเกมต้องใช้ `public/shared/socketClient.js` ที่มี `connect` auto-rejoin + `visibilitychange` `room:sync` + timeout 7 วิใน `emitAck` |
| พิมพ์แชทแล้วช่องโหวต/ช่องกรอกสินบนถูกล้าง | ใช้ event `chat:message` แยกจาก `game:state` เสมอ ห้ามเรียก `broadcastRoom()` ตอนส่งแชท |
| กติกา Sheriff เดิมพังระหว่าง refactor | ทำ Phase 2 ให้เสร็จและผ่าน simulation test ก่อนค่อยเริ่ม Phase 4 (Werewolf) |

---

## 6. Prompt สำเร็จรูปสำหรับส่งต่อให้โมเดลตัวอื่น
> คัดลอกข้อความนี้ไปให้โมเดลตัวถัดไปได้ทันที:
>
> *"โปรดอ่านไฟล์ `HANDOFF_PLAN.md` ในโปรเจกต์ `C:\Users\teebe\.gemini\antigravity\scratch\sheriff-of-nottingham` อย่างละเอียด แล้วลงมือทำงานทีละ Phase (เริ่มจาก Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5) โดยต้องยึด Interface Contract, กฎ Privacy ของ Werewolf และระบบ Auto-Reconnect ตามแผน 100% รันสคริปต์ทดสอบหลังจบทุก Phase รายงานผลทดสอบจริง และเมื่อครบทุก Phase ให้ตรวจสอบ syntax และ Push ขึ้น `origin/master`"*
