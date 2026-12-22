(() => {
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, isError = false) {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${isError ? 'error' : ''}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 250);
    }, 3200);
  }

  let games = [];
  let selectedGameId = 'sheriff';
  let roomFilter = 'all';
  let allRooms = [];
  let authToken = window.HubSession.getAuthToken();
  let currentUser = null;

  const { socket, emitAck } = window.HubSocket.create({
    onToast: showToast,
    getBannerEl: () => $('reconnect-banner'),
    onReconnect: () => socket.emit('rooms:get'),
  });

  // ========== AUTH UI ==========
  function renderAuthUI() {
    if (currentUser) {
      $('nav-guest').classList.add('hidden');
      $('nav-member').classList.remove('hidden');
      $('nav-member-name').textContent = currentUser.displayName;
      $('nav-member-stats').textContent = `🏆 ชนะ ${currentUser.wins || 0} / เล่น ${currentUser.gamesPlayed || 0}`;
      if (!$('input-player-name').value.trim()) {
        $('input-player-name').value = currentUser.displayName;
      }
    } else {
      $('nav-guest').classList.remove('hidden');
      $('nav-member').classList.add('hidden');
    }
  }

  function setAuthTab(tab) {
    const isLogin = tab === 'login';
    $('tab-login').classList.toggle('active', isLogin);
    $('tab-register').classList.toggle('active', !isLogin);
    $('form-login').classList.toggle('hidden', !isLogin);
    $('form-register').classList.toggle('hidden', isLogin);
  }

  $('btn-open-login').addEventListener('click', () => { setAuthTab('login'); $('modal-auth').classList.remove('hidden'); });
  $('btn-open-register').addEventListener('click', () => { setAuthTab('register'); $('modal-auth').classList.remove('hidden'); });
  $('btn-close-auth').addEventListener('click', () => $('modal-auth').classList.add('hidden'));
  $('tab-login').addEventListener('click', () => setAuthTab('login'));
  $('tab-register').addEventListener('click', () => setAuthTab('register'));
  $('modal-auth').addEventListener('click', (e) => {
    if (e.target === $('modal-auth')) $('modal-auth').classList.add('hidden');
  });

  $('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: $('login-username').value.trim(),
          password: $('login-password').value,
        }),
      });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'เข้าสู่ระบบไม่สำเร็จ');
      authToken = data.token;
      currentUser = data.user;
      window.HubSession.setAuthToken(authToken);
      $('input-player-name').value = currentUser.displayName;
      $('login-password').value = '';
      $('modal-auth').classList.add('hidden');
      renderAuthUI();
      SoundFX.truth();
      showToast(`ยินดีต้อนรับกลับ, ${currentUser.displayName}!`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('form-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    const p1 = $('reg-password').value;
    const p2 = $('reg-password2').value;
    if (p1 !== p2) {
      showToast('รหัสผ่านทั้งสองช่องไม่ตรงกัน', true);
      return;
    }
    try {
      const r = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: $('reg-username').value.trim(),
          displayName: $('reg-display-name').value.trim(),
          password: p1,
        }),
      });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'สมัครสมาชิกไม่สำเร็จ');
      authToken = data.token;
      currentUser = data.user;
      window.HubSession.setAuthToken(authToken);
      $('input-player-name').value = currentUser.displayName;
      $('reg-password').value = '';
      $('reg-password2').value = '';
      $('modal-auth').classList.add('hidden');
      renderAuthUI();
      SoundFX.fanfare();
      showToast(`สมัครสมาชิกสำเร็จ! ยินดีต้อนรับ ${currentUser.displayName}`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('btn-logout').addEventListener('click', () => {
    authToken = '';
    currentUser = null;
    window.HubSession.setAuthToken('');
    renderAuthUI();
    showToast('ออกจากระบบแล้ว');
  });

  // ========== LEADERBOARD ==========
  async function loadLeaderboard(gameId = 'all') {
    $('leaderboard-list').innerHTML = '<div class="hint-text">กำลังโหลดอันดับ...</div>';
    try {
      const r = await fetch(`/api/leaderboard?game=${encodeURIComponent(gameId)}`);
      const data = await r.json();
      if (!data.ok || !data.leaderboard?.length) {
        $('leaderboard-list').innerHTML = '<div class="room-empty">ยังไม่มีสถิติสมาชิกในหมวดนี้ — สมัครแล้วมาเป็นอันดับ 1 เลย!</div>';
        return;
      }
      const medals = ['🥇', '🥈', '🥉'];
      $('leaderboard-list').innerHTML = data.leaderboard
        .map(
          (u, idx) => `
          <div class="lb-row ${idx === 0 ? 'top-1' : ''}">
            <div class="lb-rank">${medals[idx] || `#${idx + 1}`}</div>
            <div>
              <strong>${escapeHtml(u.displayName)}</strong> <span class="hint-text">@${escapeHtml(u.username)}</span>
              <div class="hint-text">🎮 เล่น ${u.gamesPlayed} เกม${gameId === 'sheriff' ? ` • 🪙 ทอง ${u.totalGold || 0}` : ''}</div>
            </div>
            <div class="lb-stats">
              <div>🏆 ชนะ ${u.wins}</div>
              ${gameId === 'werewolf' ? '' : `<div>⭐ สูงสุด ${u.bestScore || 0}</div>`}
            </div>
          </div>
        `
        )
        .join('');
    } catch (_) {
      $('leaderboard-list').innerHTML = '<div class="hint-text">โหลดข้อมูลไม่สำเร็จ</div>';
    }
  }

  $('btn-open-leaderboard').addEventListener('click', () => {
    SoundFX.click();
    $('modal-leaderboard').classList.remove('hidden');
    loadLeaderboard('all');
  });
  $('btn-close-leaderboard').addEventListener('click', () => $('modal-leaderboard').classList.add('hidden'));
  $('modal-leaderboard').addEventListener('click', (e) => {
    if (e.target === $('modal-leaderboard')) $('modal-leaderboard').classList.add('hidden');
  });
  $('lb-tabs').querySelectorAll('.filter-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('lb-tabs').querySelectorAll('.filter-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      loadLeaderboard(btn.dataset.lb);
    });
  });

  // ========== GAME CATALOG ==========
  function selectGame(gameId) {
    const g = games.find((x) => x.id === gameId);
    if (!g) return;
    selectedGameId = g.id;
    renderGameCatalog();
    $('selected-game-pill').textContent = `${g.badge} ${g.name}`;
    $('selected-game-hint').textContent = `รองรับผู้เล่น ${g.minPlayers}–${g.maxPlayers} คน • เวลา ~${g.estimatedMinutes} นาที (เพิ่มบอท AI ได้)`;
    const createBtn = $('btn-create-room');
    createBtn.textContent = `${g.badge} สร้างห้อง ${g.name}`;
    createBtn.className = `btn btn-lg ${g.id === 'werewolf' ? 'btn-wolf' : 'btn-gold'}`;
  }

  function renderGameCatalog() {
    const el = $('game-catalog');
    const gameCardsHtml = games
      .map((g) => {
        const iconHtml = g.coverImage
          ? `<img src="${g.coverImage}" alt="${escapeHtml(g.name)}" />`
          : g.badge;
        const tagsHtml = (g.tags || [])
          .map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`)
          .join('');
        return `
          <div class="game-card-tile ${g.id === selectedGameId ? 'selected' : ''}"
               style="--game-accent:${g.accentColor || '#e6b95c'}" data-game="${escapeHtml(g.id)}">
            <div class="game-tile-top">
              <div class="game-tile-icon">${iconHtml}</div>
              <div>
                <div class="game-tile-title">${escapeHtml(g.name)}</div>
                <div class="game-tile-en">${escapeHtml(g.nameEn)}</div>
              </div>
            </div>
            <div class="game-tile-desc">${escapeHtml(g.description)}</div>
            <div class="game-tile-meta">
              <span class="tag-pill gold">👥 ${g.minPlayers}–${g.maxPlayers} คน</span>
              <span class="tag-pill">⏱️ ${escapeHtml(g.estimatedMinutes)} นาที</span>
              ${tagsHtml}
            </div>
          </div>
        `;
      })
      .join('');

    const comingSoonHtml = `
      <div class="game-card-tile coming-soon">
        <div class="game-tile-top">
          <div class="game-tile-icon">✨</div>
          <div>
            <div class="game-tile-title">เกมใหม่กำลังมา...</div>
            <div class="game-tile-en">Coming Soon</div>
          </div>
        </div>
        <div class="game-tile-desc">สถาปัตยกรรมรองรับการเพิ่มบอร์ดเกมใหม่ในอนาคต เช่น Coup, Avalon, Spyfall</div>
        <div class="game-tile-meta">
          <span class="tag-pill">🔜 เร็วๆ นี้</span>
        </div>
      </div>
    `;

    el.innerHTML = gameCardsHtml + comingSoonHtml;
    el.querySelectorAll('[data-game]').forEach((card) => {
      card.addEventListener('click', () => {
        SoundFX.click();
        selectGame(card.dataset.game);
      });
    });
  }

  function renderFilterTabs() {
    const tabsEl = $('room-filter-tabs');
    const items = [{ id: 'all', label: 'ทั้งหมด' }].concat(
      games.map((g) => ({ id: g.id, label: `${g.badge} ${g.name}` }))
    );
    tabsEl.innerHTML = items
      .map(
        (it) => `<button class="filter-tab ${roomFilter === it.id ? 'active' : ''}" data-filter="${escapeHtml(it.id)}">${escapeHtml(it.label)}</button>`
      )
      .join('');
    tabsEl.querySelectorAll('.filter-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        roomFilter = btn.dataset.filter;
        renderFilterTabs();
        renderRoomList();
      });
    });
  }

  // ========== ROOM LIST & ENTER GAME ==========
  function renderRoomList() {
    const el = $('room-list');
    const filtered = allRooms.filter((r) => roomFilter === 'all' || r.gameId === roomFilter);
    if (!filtered.length) {
      el.innerHTML = `
        <div class="room-empty">
          <div style="font-size:2rem;">🎲</div>
          <strong>ยังไม่มีห้องที่เปิดอยู่</strong>
          <span>เลือกเกมด้านบนแล้วกด "สร้างห้อง" เพื่อให้เพื่อนกดเข้าเล่นได้เลย!</span>
        </div>
      `;
      return;
    }

    el.innerHTML = filtered
      .map((r) => {
        const g = games.find((x) => x.id === r.gameId);
        const badge = g?.badge || '🎲';
        const isWerewolf = r.gameId === 'werewolf';
        let statusText = '🟢 รอผู้เล่น';
        if (r.phase !== 'lobby') statusText = `⚔️ กำลังเล่น${r.round ? ` (รอบ ${r.round})` : ''}`;
        else if (r.playerCount >= r.maxPlayers) statusText = '🔴 ห้องเต็มแล้ว';

        return `
          <div class="room-card ${r.canJoin ? 'joinable' : ''}">
            <div>
              <div class="room-card-title">
                <span class="tag-pill ${isWerewolf ? 'purple' : 'gold'}">${badge} ${escapeHtml(r.gameName || g?.name || r.gameId)}</span>
                <strong>${escapeHtml(r.roomName)}</strong>
                <span class="hint-text">#${escapeHtml(r.code)}</span>
              </div>
              <div class="room-card-meta">
                <span>${statusText}</span>
                <span>👥 ${r.playerCount}/${r.maxPlayers}${r.botCount ? ` (บอท ${r.botCount})` : ''}</span>
                <span>👑 ${escapeHtml(r.hostName)}</span>
              </div>
            </div>
            <button class="btn ${r.canJoin ? (isWerewolf ? 'btn-wolf' : 'btn-gold') : 'btn-secondary'} btn-sm btn-join-room"
                    data-code="${escapeHtml(r.code)}" ${r.canJoin ? '' : 'disabled'}>
              ${r.canJoin ? 'เข้าห้องนี้ →' : r.phase !== 'lobby' ? 'กำลังเล่น' : 'เต็ม'}
            </button>
          </div>
        `;
      })
      .join('');

    el.querySelectorAll('.btn-join-room').forEach((btn) => {
      btn.addEventListener('click', () => enterRoomByCode(btn.dataset.code));
    });
  }

  async function enterRoomByCode(code) {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (cleanCode.length < 4) {
      showToast('กรุณากรอกรหัสห้อง 4 ตัวอักษร', true);
      return;
    }
    const playerName = $('input-player-name').value.trim() || currentUser?.displayName || 'ผู้เล่น';
    SoundFX.click();
    const res = await emitAck('room:join', { code: cleanCode, playerName, authToken });
    if (res) {
      window.HubSession.save({
        gameId: res.gameId,
        code: res.code,
        token: res.token,
        name: playerName,
      });
      window.location.href = `${res.playPath}?room=${res.code}`;
    }
  }

  $('btn-create-room').addEventListener('click', async () => {
    const playerName = $('input-player-name').value.trim() || currentUser?.displayName || 'เจ้าเมือง';
    const roomName = $('input-room-name').value.trim();
    SoundFX.click();
    const res = await emitAck('room:create', {
      gameId: selectedGameId,
      playerName,
      roomName,
      authToken,
    });
    if (res) {
      window.HubSession.save({
        gameId: res.gameId,
        code: res.code,
        token: res.token,
        name: playerName,
      });
      window.location.href = `${res.playPath}?room=${res.code}`;
    }
  });

  $('btn-join-code').addEventListener('click', () => enterRoomByCode($('input-room-code').value));
  $('btn-refresh-rooms').addEventListener('click', () => {
    SoundFX.click();
    socket.emit('rooms:get', {}, (res) => {
      if (res?.rooms) {
        allRooms = res.rooms;
        renderRoomList();
      }
    });
  });

  socket.on('rooms:list', (list) => {
    allRooms = list || [];
    renderRoomList();
    checkResumeBanner();
  });

  function checkResumeBanner() {
    const saved = window.HubSession.load();
    const banner = $('resume-banner');
    if (!saved?.code) {
      banner.classList.add('hidden');
      return;
    }
    const found = allRooms.find((r) => r.code === saved.code);
    if (!found) {
      banner.classList.add('hidden');
      return;
    }
    $('resume-banner-text').textContent = `${found.roomName} (#${found.code})`;
    banner.classList.remove('hidden');
    $('btn-resume-room').onclick = () => {
      window.location.href = `${found.playPath || `/play/${found.gameId}`}?room=${found.code}`;
    };
    $('btn-dismiss-resume').onclick = () => {
      window.HubSession.clear();
      banner.classList.add('hidden');
    };
  }

  // ========== INIT ==========
  (async function init() {
    // Handle direct invite link /?room=XXXX -> redirect straight to the room's game page!
    const params = new URLSearchParams(window.location.search);
    const inviteRoom = (params.get('room') || '').toUpperCase();

    try {
      const r = await fetch('/api/games');
      const data = await r.json();
      if (data.ok && Array.isArray(data.games)) {
        games = data.games;
        if (!games.some((g) => g.id === selectedGameId) && games[0]) {
          selectedGameId = games[0].id;
        }
        renderGameCatalog();
        renderFilterTabs();
        selectGame(selectedGameId);
      }
    } catch (_) {}

    if (authToken) {
      try {
        const r = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await r.json();
        if (data.ok && data.user) currentUser = data.user;
        else {
          authToken = '';
          window.HubSession.setAuthToken('');
        }
      } catch (_) {}
    }
    renderAuthUI();

    const saved = window.HubSession.load();
    if (saved?.name && !$('input-player-name').value) {
      $('input-player-name').value = saved.name;
    }

    socket.emit('rooms:get', {}, (res) => {
      if (res?.rooms) {
        allRooms = res.rooms;
        renderRoomList();
        checkResumeBanner();
        if (inviteRoom) {
          const match = allRooms.find((rm) => rm.code === inviteRoom);
          if (match) {
            window.location.href = `${match.playPath || `/play/${match.gameId}`}?room=${match.code}`;
          } else {
            $('input-room-code').value = inviteRoom;
            showToast(`ไม่พบห้องรหัส ${inviteRoom}`, true);
          }
        }
      }
    });
  })();
})();
