(() => {
  const socket = io();

  const GOODS = {
    apple: { id: 'apple', name: 'แอปเปิ้ล', type: 'legal', value: 2, penalty: 2, emoji: '🍎' },
    cheese: { id: 'cheese', name: 'ชีส', type: 'legal', value: 3, penalty: 2, emoji: '🧀' },
    bread: { id: 'bread', name: 'ขนมปัง', type: 'legal', value: 3, penalty: 2, emoji: '🍞' },
    chicken: { id: 'chicken', name: 'ไก่', type: 'legal', value: 4, penalty: 2, emoji: '🍗' },
    pepper: { id: 'pepper', name: 'พริกไทย', type: 'contraband', value: 6, penalty: 4, emoji: '🌶️' },
    mead: { id: 'mead', name: 'เหล้าน้ำผึ้ง', type: 'contraband', value: 7, penalty: 4, emoji: '🍯' },
    silk: { id: 'silk', name: 'ผ้าไหม', type: 'contraband', value: 8, penalty: 4, emoji: '🧣' },
    crossbow: { id: 'crossbow', name: 'หน้าไม้', type: 'contraband', value: 9, penalty: 4, emoji: '🏹' },
  };
  const LEGAL_GOOD_IDS = ['apple', 'cheese', 'bread', 'chicken'];

  const PHASE_LABELS = {
    lobby: 'ห้องรอเล่น',
    market: '1. ตลาดแลกเปลี่ยน',
    load_bag: '2. จัดสินค้าใส่ถุง',
    declaration: '3. ประกาศสินค้า',
    inspection: '4. ตรวจค้น & สินบน',
    round_end: 'สรุปจบรอบ',
    game_over: 'จบเกม',
  };

  let myPlayerId = null;
  let myRoomCode = null;
  let state = null;
  let selectedCardUids = new Set();
  let lastInspectionTimestamp = 0;
  let lastPhase = null;
  let lastSeenChatCount = 0;
  let unreadChatCount = 0;
  let isMobileSidebarOpen = false;
  let authToken = localStorage.getItem('son_auth_token') || '';
  let currentUser = null;

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function showScreen(name) {
    ['home', 'lobby', 'game'].forEach((s) => {
      $(`screen-${s}`).classList.toggle('active', s === name);
    });
    document.body.classList.toggle('in-game', name === 'game');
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

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function waitForSocketConnect(timeoutMs = 6000) {
    return new Promise((resolve) => {
      if (socket.connected) {
        resolve(true);
        return;
      }
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        socket.off('connect', onConn);
        resolve(ok);
      };
      const onConn = () => finish(true);
      const t = setTimeout(() => finish(false), timeoutMs);
      socket.once('connect', onConn);
      if (socket.disconnected) socket.connect();
    });
  }

  function emitAck(event, payload = {}) {
    return new Promise(async (resolve) => {
      if (!socket.connected) {
        const ok = await waitForSocketConnect(6000);
        if (!ok) {
          showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองอีกครั้ง', true);
          resolve(null);
          return;
        }
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        showToast('การเชื่อมต่อช้า กำลังซิงค์ข้อมูลห้องใหม่...', true);
        if (myRoomCode) socket.emit('room:sync');
        resolve(null);
      }, 8000);

      socket.emit(event, payload, (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!res || !res.ok) {
          showToast(res?.error || 'เกิดข้อผิดพลาด', true);
          resolve(null);
        } else {
          resolve(res);
        }
      });
    });
  }

  function saveSession(code, token, name) {
    window.HubSession.save({ gameId: 'sheriff', code, token, name });
  }

  function loadSession() {
    const s = window.HubSession.load();
    return s && (!s.gameId || s.gameId === 'sheriff') ? s : null;
  }

  function clearSession() {
    window.HubSession.clear();
  }

  function renderCardHTML(card, { selectable = false, selected = false, compact = false } = {}) {
    const g = GOODS[card.goodId];
    if (!g) return '';
    return `
      <div class="game-card ${g.type} ${selectable ? 'selectable' : ''} ${selected ? 'selected' : ''} ${compact ? 'compact' : ''}" data-uid="${card.uid}">
        <div class="card-top">
          <span class="card-val">${GameIcons.ui('coin')} ${g.value}</span>
          <span class="card-pen">ปรับ ${g.penalty}</span>
        </div>
        <div class="card-art-frame">${GameIcons.good(card.goodId)}</div>
        <div class="card-footer">
          <div class="card-name">${g.name}</div>
          <div class="card-type-tag">${g.type === 'legal' ? 'ถูกกฎหมาย' : 'ของเถื่อน'}</div>
        </div>
      </div>
    `;
  }

  // Hydrate static UI icon placeholders
  document.querySelectorAll('[data-ui-icon]').forEach((el) => {
    el.innerHTML = GameIcons.ui(el.dataset.uiIcon);
  });

  // ========== AUTH & LEADERBOARD ==========
  function renderAuthPanel() {
    const guestBar = $('auth-guest-bar');
    const memberBar = $('auth-member-bar');
    if (!guestBar || !memberBar) return;

    if (currentUser) {
      guestBar.classList.add('hidden');
      memberBar.classList.remove('hidden');
      $('member-display-name').textContent = currentUser.displayName;
      $('member-username-label').textContent = `@${currentUser.username}`;
      $('stat-games').textContent = currentUser.gamesPlayed ?? 0;
      $('stat-wins').textContent = currentUser.wins ?? 0;
      $('stat-best').textContent = currentUser.bestScore ?? 0;
      if (!$('input-name').value.trim()) {
        $('input-name').value = currentUser.displayName;
      }
    } else {
      guestBar.classList.remove('hidden');
      memberBar.classList.add('hidden');
    }
  }

  function setAuthTab(tab) {
    const isLogin = tab === 'login';
    $('tab-btn-login')?.classList.toggle('active', isLogin);
    $('tab-btn-register')?.classList.toggle('active', !isLogin);
    $('form-login')?.classList.toggle('hidden', !isLogin);
    $('form-register')?.classList.toggle('hidden', isLogin);
  }

  function openAuthModal(tab = 'login') {
    setAuthTab(tab);
    $('modal-auth')?.classList.remove('hidden');
  }

  $('btn-open-login')?.addEventListener('click', () => openAuthModal('login'));
  $('btn-open-register')?.addEventListener('click', () => openAuthModal('register'));
  $('btn-close-auth')?.addEventListener('click', () => $('modal-auth')?.classList.add('hidden'));
  $('tab-btn-login')?.addEventListener('click', () => setAuthTab('login'));
  $('tab-btn-register')?.addEventListener('click', () => setAuthTab('register'));
  $('modal-auth')?.addEventListener('click', (e) => {
    if (e.target === $('modal-auth')) $('modal-auth').classList.add('hidden');
  });

  $('form-login')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('login-username').value.trim();
    const password = $('login-password').value;
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'เข้าสู่ระบบไม่สำเร็จ');
      authToken = data.token;
      currentUser = data.user;
      localStorage.setItem('son_auth_token', authToken);
      $('input-name').value = currentUser.displayName;
      $('login-password').value = '';
      $('modal-auth').classList.add('hidden');
      renderAuthPanel();
      SoundFX.truth();
      showToast(`ยินดีต้อนรับกลับ, ${currentUser.displayName}!`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('form-register')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('reg-username').value.trim();
    const displayName = $('reg-display-name').value.trim();
    const password = $('reg-password').value;
    const password2 = $('reg-password2').value;
    if (password !== password2) {
      showToast('รหัสผ่านทั้งสองช่องไม่ตรงกัน', true);
      return;
    }
    try {
      const r = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, displayName, password }),
      });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'สมัครสมาชิกไม่สำเร็จ');
      authToken = data.token;
      currentUser = data.user;
      localStorage.setItem('son_auth_token', authToken);
      $('input-name').value = currentUser.displayName;
      $('reg-password').value = '';
      $('reg-password2').value = '';
      $('modal-auth').classList.add('hidden');
      renderAuthPanel();
      SoundFX.fanfare();
      showToast(`สมัครสมาชิกสำเร็จ! ยินดีต้อนรับ ${currentUser.displayName}`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('btn-logout')?.addEventListener('click', () => {
    authToken = '';
    currentUser = null;
    localStorage.removeItem('son_auth_token');
    renderAuthPanel();
    SoundFX.click();
    showToast('ออกจากระบบแล้ว');
  });

  $('btn-open-leaderboard')?.addEventListener('click', async () => {
    SoundFX.click();
    $('modal-leaderboard')?.classList.remove('hidden');
    $('leaderboard-list').innerHTML = '<div class="hint-text">กำลังโหลดอันดับ...</div>';
    try {
      const r = await fetch('/api/leaderboard');
      const data = await r.json();
      if (!data.ok || !data.leaderboard?.length) {
        $('leaderboard-list').innerHTML = '<div class="room-empty-state">ยังไม่มีข้อมูลสมาชิกที่เล่นจบเกม — สมัครสมาชิกแล้วมาเป็นคนแรกเลย!</div>';
        return;
      }
      const medals = ['🥇', '🥈', '🥉'];
      $('leaderboard-list').innerHTML = data.leaderboard
        .map(
          (u, i) => `
          <div class="lb-row ${i === 0 ? 'top-1' : ''}">
            <div class="lb-rank">${medals[i] || `#${i + 1}`}</div>
            <div>
              <strong>${escapeHtml(u.displayName)}</strong> <span class="hint-text">@${escapeHtml(u.username)}</span>
              <div class="hint-text">🎮 เล่น ${u.gamesPlayed} เกม • 🪙 ทองสะสม ${u.totalGold}</div>
            </div>
            <div class="lb-stats">
              <div>🏆 ชนะ ${u.wins}</div>
              <div>⭐ สูงสุด ${u.bestScore}</div>
            </div>
          </div>
        `
        )
        .join('');
    } catch (_) {
      $('leaderboard-list').innerHTML = '<div class="hint-text">โหลดข้อมูลไม่สำเร็จ</div>';
    }
  });
  $('btn-close-leaderboard')?.addEventListener('click', () => $('modal-leaderboard')?.classList.add('hidden'));
  $('modal-leaderboard')?.addEventListener('click', (e) => {
    if (e.target === $('modal-leaderboard')) $('modal-leaderboard').classList.add('hidden');
  });

  socket.on('auth:userUpdated', ({ user }) => {
    if (user && currentUser && user.id === currentUser.id) {
      currentUser = user;
      renderAuthPanel();
    }
  });

  // ========== HOME & LOBBY EVENTS ==========
  $('btn-create-room')?.addEventListener('click', async () => {
    const playerName = $('input-name')?.value.trim() || currentUser?.displayName || 'เจ้าเมือง';
    const roomName = $('input-room-name')?.value.trim() || '';
    SoundFX.click();
    const res = await emitAck('room:create', { gameId: 'sheriff', playerName, roomName, authToken });
    if (res) {
      myPlayerId = res.playerId;
      myRoomCode = res.code;
      saveSession(res.code, res.token, playerName);
      window.history.replaceState({}, '', `/play/sheriff?room=${res.code}`);
    }
  });

  async function joinRoomByCode(code) {
    const playerName = $('input-name')?.value.trim() || currentUser?.displayName || 'พ่อค้า';
    const cleanCode = String(code || '').trim().toUpperCase();
    if (cleanCode.length < 4) {
      showToast('กรุณากรอกรหัสห้อง 4 ตัวอักษร', true);
      return;
    }
    SoundFX.click();
    const res = await emitAck('room:join', { code: cleanCode, playerName, authToken });
    if (res) {
      myPlayerId = res.playerId;
      myRoomCode = res.code;
      saveSession(res.code, res.token, playerName);
      window.history.replaceState({}, '', `/play/sheriff?room=${res.code}`);
    }
  }

  $('btn-join-room')?.addEventListener('click', () => {
    joinRoomByCode($('input-room-code')?.value);
  });

  $('btn-refresh-rooms')?.addEventListener('click', () => {
    SoundFX.click();
    socket.emit('rooms:get', {}, (res) => {
      if (res?.rooms) renderRoomBrowser(res.rooms);
    });
  });

  function renderRoomBrowser(roomList) {
    const container = $('room-list-container');
    if (!container) return;

    if (!roomList || roomList.length === 0) {
      container.innerHTML = `
        <div class="room-empty-state">
          <div style="font-size:2rem;">🏰</div>
          <strong>ยังไม่มีห้องที่เปิดอยู่ในขณะนี้</strong>
          <span>กรอกชื่อของคุณแล้วกด "สร้างห้องใหม่" เพื่อให้เพื่อนกดเข้าได้เลย!</span>
        </div>
      `;
      return;
    }

    container.innerHTML = roomList
      .map((r) => {
        let statusClass = 'open';
        let statusText = '🟢 รอผู้เล่น';
        if (r.phase !== 'lobby') {
          statusClass = 'playing';
          statusText = `⚔️ กำลังเล่น (รอบ ${r.round}/${r.totalRounds})`;
        } else if (r.playerCount >= r.maxPlayers) {
          statusClass = 'full';
          statusText = '🔴 ห้องเต็มแล้ว';
        }

        const botBadge = r.botCount > 0 ? ` • 🤖 บอท ${r.botCount}` : '';
        return `
          <div class="room-item-card ${r.canJoin ? 'joinable' : ''}">
            <div class="room-item-info">
              <div class="room-item-title-row">
                <span class="room-item-name">${escapeHtml(r.roomName)}</span>
                <span class="room-item-code">#${escapeHtml(r.code)}</span>
              </div>
              <div class="room-item-meta">
                <span class="room-status-dot ${statusClass}">${statusText}</span>
                <span>👥 ${r.playerCount}/${r.maxPlayers} คน${botBadge}</span>
                <span>👑 ${escapeHtml(r.hostName)}</span>
              </div>
            </div>
            <button class="btn ${r.canJoin ? 'btn-gold' : 'btn-secondary'} btn-sm btn-pick-room"
                    data-code="${escapeHtml(r.code)}" ${r.canJoin ? '' : 'disabled'}>
              ${r.canJoin ? 'เข้าห้องนี้ →' : r.phase !== 'lobby' ? 'กำลังเล่น' : 'เต็ม'}
            </button>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.btn-pick-room').forEach((btn) => {
      btn.addEventListener('click', () => {
        joinRoomByCode(btn.dataset.code);
      });
    });
  }

  socket.on('rooms:list', (roomList) => {
    renderRoomBrowser(roomList);
  });

  $('btn-copy-link').addEventListener('click', async () => {
    let baseOrigin = window.location.origin;
    if (/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)) {
      try {
        const r = await fetch('/api/health');
        const data = await r.json();
        if (data?.publicUrl) baseOrigin = data.publicUrl;
      } catch (_) {}
    }
    const url = `${baseOrigin}/?room=${myRoomCode}`;
    navigator.clipboard?.writeText(url).then(
      () => showToast(`คัดลอกลิงก์ห้อง ${myRoomCode} แล้ว! ส่งให้เพื่อนได้เลย`),
      () => showToast(`รหัสห้องคือ: ${myRoomCode}`)
    );
  });

  $('btn-add-bot').addEventListener('click', () => {
    SoundFX.click();
    emitAck('room:addBot');
  });

  $('btn-start-game').addEventListener('click', () => {
    SoundFX.fanfare();
    emitAck('game:start');
  });

  async function leaveCurrentRoom(needConfirm = false) {
    if (needConfirm && !window.confirm('ต้องการออกจากห้องเกมนี้หรือไม่? (หากเกมยังไม่จบ บอทจะเข้ามาเล่นแทนคุณ)')) {
      return;
    }
    SoundFX.click();
    await emitAck('room:leave');
    clearSession();
    myPlayerId = null;
    myRoomCode = null;
    state = null;
    selectedCardUids.clear();
    setMobileSidebar(false);
    $('modal-gameover').classList.add('hidden');
    window.location.href = '/';
  }

  $('btn-leave-room')?.addEventListener('click', () => leaveCurrentRoom(false));
  $('btn-leave-game')?.addEventListener('click', () => leaveCurrentRoom(true));
  $('btn-leave-gameover')?.addEventListener('click', () => leaveCurrentRoom(false));

  $('btn-restart-lobby')?.addEventListener('click', () => {
    SoundFX.click();
    emitAck('game:restart');
  });

  // Rules Modal
  const openRules = () => $('modal-rules').classList.remove('hidden');
  const closeRules = () => $('modal-rules').classList.add('hidden');
  $('btn-open-rules-home')?.addEventListener('click', openRules);
  $('btn-open-rules-lobby')?.addEventListener('click', openRules);
  $('btn-open-rules-game')?.addEventListener('click', openRules);
  $('btn-close-rules').addEventListener('click', closeRules);
  $('modal-rules').addEventListener('click', (e) => {
    if (e.target === $('modal-rules')) closeRules();
  });

  // Sound toggle
  $('btn-toggle-sound').addEventListener('click', () => {
    const on = SoundFX.toggle();
    $('btn-toggle-sound').innerHTML = `<span class="btn-icon">${GameIcons.ui(on ? 'soundOn' : 'soundOff')}</span>`;
  });

  // Mobile Chat Drawer toggle
  function setMobileSidebar(open) {
    isMobileSidebarOpen = open;
    $('game-sidebar').classList.toggle('open', open);
    $('sidebar-backdrop').classList.toggle('hidden', !open);
    if (open) {
      unreadChatCount = 0;
      updateMobileChatBadge();
    }
  }
  function updateMobileChatBadge() {
    const badge = $('mobile-chat-badge');
    if (!badge) return;
    if (unreadChatCount > 0) {
      badge.textContent = unreadChatCount > 9 ? '9+' : String(unreadChatCount);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
  $('btn-mobile-chat')?.addEventListener('click', () => setMobileSidebar(true));
  $('btn-close-sidebar')?.addEventListener('click', () => setMobileSidebar(false));
  $('sidebar-backdrop')?.addEventListener('click', () => setMobileSidebar(false));

  // Rotate prompt dismiss & Fullscreen toggle
  $('btn-dismiss-rotate')?.addEventListener('click', () => {
    $('rotate-overlay')?.classList.add('dismissed');
  });
  $('btn-fullscreen')?.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        if (screen.orientation?.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen();
      }
    } catch (_) {
      showToast('เบราว์เซอร์นี้ไม่รองรับโหมดเต็มจออัตโนมัติ ให้หมุนจอมือถือเป็นแนวนอนได้เลยครับ');
    }
  });

  // Sidebar Tabs
  document.querySelectorAll('.sidebar-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.sidebar-panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      $(`tab-${tab.dataset.tab}`).classList.add('active');
    });
  });

  // Chat Forms
  const bindChatForm = (formId, inputId) => {
    $(formId).addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $(inputId).value.trim();
      if (!text) return;
      $(inputId).value = '';
      emitAck('chat:send', { text });
    });
  };
  bindChatForm('lobby-chat-form', 'lobby-chat-input');
  bindChatForm('game-chat-form', 'game-chat-input');

  document.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      emitAck('chat:send', { text: chip.dataset.phrase });
    });
  });

  // ========== SOCKET STATE LISTENER ==========
  socket.on('game:state', (newState) => {
    const prevPhase = state?.phase;
    state = newState;

    // Clear card selection when phase changes
    if (prevPhase !== state.phase) {
      selectedCardUids.clear();
      if (state.phase === 'game_over') SoundFX.fanfare();
      lastPhase = state.phase;
    }

    // Play inspection SFX when a new result arrives
    if (
      state.lastInspectionResult &&
      state.lastInspectionResult.timestamp !== lastInspectionTimestamp
    ) {
      lastInspectionTimestamp = state.lastInspectionResult.timestamp;
      if (state.lastInspectionResult.type === 'caught') SoundFX.caught();
      else if (state.lastInspectionResult.type === 'truth') SoundFX.truth();
      else if (state.lastInspectionResult.type === 'passed') SoundFX.coin();
    }

    // Track unread chat messages for mobile badge
    const totalChat = state.chat?.length || 0;
    if (state.phase !== 'lobby' && totalChat > lastSeenChatCount) {
      const diff = totalChat - lastSeenChatCount;
      if (!isMobileSidebarOpen && lastSeenChatCount > 0) {
        unreadChatCount += diff;
        updateMobileChatBadge();
      }
    }
    lastSeenChatCount = totalChat;

    if (state.phase === 'lobby') {
      $('modal-gameover').classList.add('hidden');
      showScreen('lobby');
      renderLobby();
    } else {
      showScreen('game');
      renderGame();
      if (state.phase === 'game_over') {
        renderGameOver();
      } else {
        $('modal-gameover').classList.add('hidden');
      }
    }
  });

  socket.on('game:error', ({ error }) => showToast(error, true));

  // Auto-rejoin room after brief network drops, mobile lock screen, or app switching
  let hasConnectedBefore = false;
  socket.on('connect', async () => {
    $('reconnect-banner')?.classList.add('hidden');
    if (!hasConnectedBefore) {
      hasConnectedBefore = true;
      return;
    }
    const saved = loadSession();
    if (saved?.code && saved?.token) {
      const res = await emitAck('room:join', {
        code: saved.code,
        playerName: saved.name,
        token: saved.token,
        authToken,
      });
      if (res) {
        myPlayerId = res.playerId;
        myRoomCode = res.code;
      } else {
        clearSession();
      }
    } else {
      socket.emit('rooms:get');
    }
  });

  socket.on('disconnect', () => {
    $('reconnect-banner')?.classList.remove('hidden');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (!socket.connected) {
        socket.connect();
      } else if (myRoomCode) {
        socket.emit('room:sync');
      } else {
        socket.emit('rooms:get');
      }
    }
  });

  // Live chat append without re-rendering center board / wiping bribe inputs
  socket.on('chat:message', (msg) => {
    if (!state || !msg) return;
    state.chat = state.chat || [];
    if (state.chat.some((m) => m.id === msg.id)) return;
    state.chat.push(msg);
    if (state.chat.length > 100) state.chat.shift();

    if (state.phase === 'lobby') {
      renderChatList($('lobby-chat-messages'), state.chat);
    } else {
      renderChatList($('game-chat-messages'), state.chat);
      if (!isMobileSidebarOpen) {
        unreadChatCount++;
        updateMobileChatBadge();
      }
    }
    lastSeenChatCount = state.chat.length;
  });

  // ========== RENDER LOBBY ==========
  function renderLobby() {
    $('lobby-room-code').textContent = state.code;
    if ($('lobby-room-title')) {
      $('lobby-room-title').textContent = state.roomName || 'ผู้ตรวจการแห่งนอตทิงแฮม';
    }
    $('lobby-player-count').textContent = state.players.length;

    const isHost = state.hostId === myPlayerId;
    const listEl = $('lobby-players-list');
    listEl.innerHTML = state.players
      .map((p) => {
        const kickBtn =
          isHost && p.id !== myPlayerId
            ? `<button class="btn btn-ghost btn-sm btn-kick" data-id="${p.id}">ลบออก</button>`
            : '';
        return `
          <div class="lobby-player-item">
            <div class="lobby-player-left">
              <span class="player-dot" style="background:${p.style.color}"></span>
              <strong>${escapeHtml(p.name)}</strong>
              ${p.isHost ? '<span class="tag-pill gold">👑 หัวหน้าห้อง</span>' : ''}
              ${p.isMember ? '<span class="tag-pill gold">⭐ สมาชิก</span>' : ''}
              ${p.isBot ? '<span class="tag-pill">🤖 บอท AI</span>' : ''}
              ${p.id === myPlayerId ? '<span class="tag-pill">คุณ</span>' : ''}
            </div>
            <div>${kickBtn}</div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.btn-kick').forEach((btn) => {
      btn.addEventListener('click', () => {
        emitAck('room:removePlayer', { targetId: btn.dataset.id });
      });
    });

    $('lobby-host-controls').classList.toggle('hidden', !isHost);
    $('lobby-wait-msg').classList.toggle('hidden', isHost);
    $('btn-add-bot').disabled = state.players.length >= 5;
    $('btn-start-game').disabled = state.players.length < 3 || state.players.length > 5;

    renderChatList($('lobby-chat-messages'), state.chat);
  }

  function renderChatList(container, messages) {
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
    container.innerHTML = messages
      .map(
        (m) => `
        <div class="chat-msg">
          <span class="chat-author" style="color:${m.color}">${escapeHtml(m.playerName)}:</span>
          <span>${escapeHtml(m.text)}</span>
        </div>
      `
      )
      .join('');
    if (nearBottom) container.scrollTop = container.scrollHeight;
  }

  // ========== RENDER GAME ==========
  function renderGame() {
    const me = state.players.find((p) => p.id === myPlayerId);
    const sheriff = state.players.find((p) => p.id === state.sheriffId);
    if (!me) return;

    $('game-room-code').textContent = state.code;
    $('game-round').textContent = `${state.round}/${state.totalRounds}`;
    $('game-phase-pill').textContent = PHASE_LABELS[state.phase] || state.phase;

    // Top status banner
    $('game-status-banner').textContent = getStatusBannerText(me, sheriff);

    // Players strip
    renderPlayersStrip(me);

    // Center stage
    renderCenterStage(me, sheriff);

    // Last inspection reveal banner
    renderInspectionBanner();

    // Player dock
    renderPlayerDock(me);

    // Chat & Log
    renderChatList($('game-chat-messages'), state.chat);
    const logEl = $('game-log-list');
    logEl.innerHTML = state.log
      .slice()
      .reverse()
      .map((l) => `<div class="log-item ${l.type}">${escapeHtml(l.text)}</div>`)
      .join('');
  }

  function getStatusBannerText(me, sheriff) {
    if (state.phase === 'market') {
      const activeP = state.players.find((p) => p.id === state.marketState?.playerId);
      if (activeP?.id === me.id) return 'ถึงตาคุณแลกเปลี่ยนการ์ดในตลาด!';
      return `รอ ${activeP?.name || '...'} แลกเปลี่ยนการ์ดในตลาด`;
    }
    if (state.phase === 'load_bag') {
      if (me.isSheriff) return 'คุณคือผู้ตรวจการ! รอพ่อค้าจัดสินค้าใส่ถุง...';
      return me.bagSealed ? 'ปิดถุงแล้ว รอพ่อค้าคนอื่น...' : 'เลือกสินค้า 1–5 ชิ้นใส่ถุงผ้าของคุณ';
    }
    if (state.phase === 'declaration') {
      if (me.isSheriff) return 'รอพ่อค้าทุกคนประกาศสินค้าในถุง...';
      return me.declaration ? 'ประกาศสินค้าแล้ว รอพ่อค้าคนอื่น...' : 'ประกาศชนิดสินค้าต่อหน้าผู้ตรวจการ (โกหกได้!)';
    }
    if (state.phase === 'inspection') {
      const activeM = state.players.find((p) => p.id === state.activeMerchantId);
      if (me.isSheriff) return `คุณคือผู้ตรวจการ! กำลังเจรจากับ ${activeM?.name || '-'}`;
      if (activeM?.id === me.id) return 'ผู้ตรวจการกำลังเพ่งเล็งถุงของคุณ! เจรจาหรือเสนอสินบนได้เลย';
      return `ผู้ตรวจการ (${sheriff?.name}) กำลังตรวจค้น ${activeM?.name || '-'}`;
    }
    if (state.phase === 'round_end') {
      return `จบรอบที่ ${state.round}/${state.totalRounds} เรียบร้อยแล้ว`;
    }
    return 'จบเกม!';
  }

  function renderPlayersStrip(me) {
    const canSheriffSwitch = state.phase === 'inspection' && me.isSheriff;
    const strip = $('players-strip');
    // Show opponents as Merchant Stalls around the top rim of the tabletop (your own stall is at the bottom edge)
    const opponents = state.players.filter((p) => p.id !== myPlayerId);
    strip.innerHTML = opponents
      .map((p) => {
        const isActiveTurn =
          (state.phase === 'market' && state.marketState?.playerId === p.id) ||
          (state.phase === 'inspection' && state.activeMerchantId === p.id);
        const clickable = canSheriffSwitch && !p.isSheriff && p.inspectedStatus === null;

        let statusHtml = '';
        if (p.isSheriff) {
          statusHtml = `<div class="tile-status declared">⚖️ ผู้ตรวจการรอบนี้</div>`;
        } else if (p.inspectedStatus === 'passed') {
          statusHtml = `<div class="tile-status passed">✅ ผ่านเข้าเมืองแล้ว</div>`;
        } else if (p.inspectedStatus === 'truth') {
          statusHtml = `<div class="tile-status truth">😇 ตรวจแล้ว: พูดความจริง!</div>`;
        } else if (p.inspectedStatus === 'caught') {
          statusHtml = `<div class="tile-status caught">🚨 ถูกจับได้! โดนยึดของ</div>`;
        } else if (p.declaration) {
          const g = GOODS[p.declaration.goodId];
          statusHtml = `<div class="tile-status declared">📢 "${g.emoji} ${g.name} ${p.declaration.count} ชิ้น"</div>`;
        } else if (p.bagSealed) {
          statusHtml = `<div class="tile-status">💼 ปิดถุงแล้ว (${p.bagCount} ชิ้น)</div>`;
        } else if (state.phase === 'market' && state.marketState?.playerId === p.id) {
          statusHtml = `<div class="tile-status declared">🛒 กำลังเลือกการ์ด...</div>`;
        } else {
          statusHtml = `<div class="tile-status">🃏 การ์ดในมือ: ${p.handCount}</div>`;
        }

        const standHtml = LEGAL_GOOD_IDS.map((gid) => {
          const cnt = p.legalStandCounts[gid] || 0;
          return cnt > 0 ? `<span class="mini-good">${GameIcons.good(gid, 'xs')}${cnt}</span>` : '';
        }).join('');
        const contraHtml =
          p.contrabandCount > 0
            ? `<span class="mini-good contraband">${GameIcons.ui('contraband')}×${p.contrabandCount}</span>`
            : '';

        return `
          <div class="player-tile merchant-stall ${p.isSheriff ? 'is-sheriff' : ''} ${isActiveTurn ? 'is-active-turn' : ''} ${clickable ? 'clickable' : ''}" style="--stall-color:${p.style.color}" data-pid="${p.id}">
            <div class="tile-top">
              <div class="tile-name">
                <span class="player-dot" style="background:${p.style.color}"></span>
                ${escapeHtml(p.name)}
              </div>
              <div class="tile-gold">${GameIcons.ui('coin')} ${p.gold}</div>
            </div>
            <div class="tile-stand">
              ${standHtml || '<span class="mini-good">แผงว่าง</span>'}
              ${contraHtml}
            </div>
            ${statusHtml}
          </div>
        `;
      })
      .join('');

    if (canSheriffSwitch) {
      strip.querySelectorAll('.player-tile.clickable').forEach((el) => {
        el.addEventListener('click', () => {
          SoundFX.click();
          emitAck('inspect:selectMerchant', { merchantId: el.dataset.pid });
        });
      });
    }
  }

  function renderCenterStage(me, sheriff) {
    const stage = $('center-stage');

    // ---- PHASE 1: MARKET ----
    if (state.phase === 'market') {
      const ms = state.marketState;
      const isMyTurn = ms?.playerId === me.id;
      const activeP = state.players.find((p) => p.id === ms?.playerId);
      const canDraw = isMyTurn && ms.step === 'draw';
      const canDrop = isMyTurn && ms.step === 'drop';

      let instruction = `รอ ${activeP?.name || '...'} แลกเปลี่ยนการ์ดในตลาด`;
      if (isMyTurn) {
        if (ms.step === 'select') instruction = 'เลือกการ์ดในมือ 0–5 ใบที่อยากทิ้ง แล้วกดปุ่มยืนยัน (หรือกดข้ามตลาด)';
        else if (ms.step === 'draw') instruction = `คลิกจั่วการ์ดอีก ${ms.cardsToDraw} ใบ จากกองจั่วกลาง หรือกองทิ้งซ้าย/ขวา`;
        else if (ms.step === 'drop') instruction = `คลิกเลือกกองทิ้งซ้าย หรือกองทิ้งขวา เพื่อวางการ์ดที่ทิ้ง ${ms.pendingDiscardCount} ใบ`;
      }

      const leftCardHtml = state.discardLeftTop
        ? renderCardHTML(state.discardLeftTop, { compact: true })
        : '<div class="hint-text">ว่าง</div>';
      const rightCardHtml = state.discardRightTop
        ? renderCardHTML(state.discardRightTop, { compact: true })
        : '<div class="hint-text">ว่าง</div>';

      stage.innerHTML = `
        <div class="stage-title">🛒 ตลาดแลกเปลี่ยนสินค้า</div>
        <div class="stage-desc">${escapeHtml(instruction)}</div>
        <div class="market-piles">
          <div class="pile-box ${canDraw && state.discardLeftCount > 0 ? 'actionable' : ''} ${canDrop ? 'actionable' : ''}" id="pile-left">
            <span class="pile-label">กองทิ้งซ้าย</span>
            ${leftCardHtml}
            <span class="pile-count">${state.discardLeftCount} ใบ ${canDrop ? '• คลิกเพื่อทิ้งที่นี่' : ''}</span>
          </div>
          <div class="pile-box ${canDraw ? 'actionable' : ''}" id="pile-deck">
            <span class="pile-label">กองจั่วกลาง</span>
            <div class="deck-visual"><img src="/assets/sheriff-crest.jpg" alt="Deck" class="deck-crest-img" /></div>
            <span class="pile-count">เหลือ ${state.deckCount} ใบ</span>
          </div>
          <div class="pile-box ${canDraw && state.discardRightCount > 0 ? 'actionable' : ''} ${canDrop ? 'actionable' : ''}" id="pile-right">
            <span class="pile-label">กองทิ้งขวา</span>
            ${rightCardHtml}
            <span class="pile-count">${state.discardRightCount} ใบ ${canDrop ? '• คลิกเพื่อทิ้งที่นี่' : ''}</span>
          </div>
        </div>
      `;

      if (canDraw) {
        $('pile-deck').addEventListener('click', () => {
          SoundFX.card();
          emitAck('market:draw', { source: 'deck' });
        });
        if (state.discardLeftCount > 0) {
          $('pile-left').addEventListener('click', () => {
            SoundFX.card();
            emitAck('market:draw', { source: 'left' });
          });
        }
        if (state.discardRightCount > 0) {
          $('pile-right').addEventListener('click', () => {
            SoundFX.card();
            emitAck('market:draw', { source: 'right' });
          });
        }
      } else if (canDrop) {
        $('pile-left').addEventListener('click', () => {
          SoundFX.card();
          emitAck('market:dropDiscards', { pile: 'left' });
        });
        $('pile-right').addEventListener('click', () => {
          SoundFX.card();
          emitAck('market:dropDiscards', { pile: 'right' });
        });
      }
      return;
    }

    // ---- PHASE 2: LOAD BAG ----
    if (state.phase === 'load_bag') {
      const sealedCount = state.players.filter((p) => !p.isSheriff && p.bagSealed).length;
      const totalMerchants = state.players.length - 1;
      stage.innerHTML = `
        <div class="stage-title">💼 ช่วงจัดสินค้าใส่ถุงผ้า (${sealedCount}/${totalMerchants} คนพร้อมแล้ว)</div>
        <div class="stage-desc">
          ${
            me.isSheriff
              ? 'คุณคือผู้ตรวจการรอบนี้! สังเกตท่าทีของเหล่าพ่อค้าให้ดี ใครกำลังแอบยัดของเถื่อนลงถุง...'
              : me.bagSealed
                ? `คุณปิดถุงสินค้าเรียบร้อยแล้ว (${me.bagCount} ชิ้น) รอพ่อค้าคนอื่นสักครู่...`
                : 'คลิกเลือกการ์ดในมือด้านล่าง 1–5 ใบเพื่อใส่ถุงผ้า (สามารถแอบใส่ของเถื่อนปนได้!) แล้วกดปุ่ม "ปิดถุงสินค้า"'
          }
        </div>
        ${
          me.bagSealed && me.bag?.length
            ? `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px;">
                ${me.bag.map((c) => renderCardHTML(c, { compact: true })).join('')}
              </div>`
            : ''
        }
      `;
      return;
    }

    // ---- PHASE 3: DECLARATION ----
    if (state.phase === 'declaration') {
      if (me.isSheriff) {
        stage.innerHTML = `
          <div class="stage-title">📢 รอเหล่าพ่อค้าประกาศสินค้า</div>
          <div class="stage-desc">พ่อค้าทุกคนต้องประกาศจำนวนสินค้าตามจริง แต่สามารถโกหกชนิดสินค้าได้!</div>
        `;
        return;
      }
      if (me.declaration) {
        const g = GOODS[me.declaration.goodId];
        stage.innerHTML = `
          <div class="stage-title">📢 คุณประกาศไปแล้ว: "${g.emoji} ${g.name} ${me.declaration.count} ชิ้น"</div>
          <div class="stage-desc">รอพ่อค้าคนอื่นประกาศให้ครบเพื่อเข้าสู่ช่วงตรวจค้น...</div>
        `;
        return;
      }

      const bagSummary = (me.bag || []).map((c) => `${GOODS[c.goodId].emoji}${GOODS[c.goodId].name}`).join(', ');
      stage.innerHTML = `
        <div class="stage-title">📢 ประกาศสินค้าในถุงของคุณ (${me.bagCount} ชิ้น)</div>
        <div class="stage-desc">ของจริงในถุงคุณ: <strong>${bagSummary}</strong> — เลือกว่าจะบอกผู้ตรวจการว่าเป็นสินค้าถูกกฎหมายชนิดไหน:</div>
        <div class="declare-grid">
          ${LEGAL_GOOD_IDS.map((gid) => {
            const g = GOODS[gid];
            return `
              <button class="declare-option" data-good="${gid}">
                <span class="declare-art">${GameIcons.good(gid)}</span>
                <strong>${g.name} ${me.bagCount} ชิ้น</strong>
              </button>
            `;
          }).join('')}
        </div>
      `;
      stage.querySelectorAll('.declare-option').forEach((btn) => {
        btn.addEventListener('click', () => {
          SoundFX.click();
          emitAck('bag:declare', { goodId: btn.dataset.good });
        });
      });
      return;
    }

    // ---- PHASE 4: INSPECTION & BRIBERY ----
    if (state.phase === 'inspection') {
      const activeM = state.players.find((p) => p.id === state.activeMerchantId);
      if (!activeM) return;

      const decGood = GOODS[activeM.declaration.goodId];
      const bribe = state.currentBribe && state.currentBribe.fromId === activeM.id ? state.currentBribe : null;
      const demand = state.currentDemand && state.currentDemand.toMerchantId === activeM.id ? state.currentDemand : null;

      let bribeSummaryHtml = '';
      if (bribe) {
        const parts = [];
        if (bribe.gold > 0) parts.push(`🪙 ${bribe.gold} เหรียญ`);
        for (const [gid, qty] of Object.entries(bribe.promisedStandGoods || {})) {
          if (qty > 0) parts.push(`${GOODS[gid].emoji} ${GOODS[gid].name} ×${qty}`);
        }
        bribeSummaryHtml = `
          <div class="offer-box">
            <strong>💰 ข้อเสนอสินบนจาก ${escapeHtml(activeM.name)}:</strong><br/>
            ${parts.join(' + ') || 'ข้อตกลงปากเปล่า'}
            ${bribe.note ? `<div style="margin-top:4px;color:#ffe082;">"${escapeHtml(bribe.note)}"</div>` : ''}
          </div>
        `;
      }

      let demandHtml = '';
      if (demand) {
        demandHtml = `
          <div class="demand-box">
            <strong>⚖️ ผู้ตรวจการเรียกร้องสินบน:</strong> 🪙 ${demand.gold} เหรียญทอง
            ${demand.note ? `<div style="margin-top:4px;">"${escapeHtml(demand.note)}"</div>` : ''}
          </div>
        `;
      }

      // Build Right-Side Negotiation Panel based on Role
      let rightPanelHtml = '';
      if (me.isSheriff) {
        rightPanelHtml = `
          <div class="negotiation-panel">
            <strong>⚖️ การตัดสินใจของผู้ตรวจการ</strong>
            <div class="hint-text">คุณสามารถเรียกร้องสินบน รับสินบนแล้วปล่อยผ่าน หรือสั่งเปิดตรวจถุงได้ทันที (คลิกที่กรอบชื่อพ่อค้าด้านบนเพื่อสลับคนได้)</div>
            <div class="bribe-row">
              <span>เรียกสินบน:</span>
              <input id="input-demand-gold" type="number" min="1" max="100" value="${demand?.gold || 5}" />
              <div class="quick-gold-row">
                <button type="button" class="quick-gold-btn demand-preset" data-val="3">3🪙</button>
                <button type="button" class="quick-gold-btn demand-preset" data-val="5">5🪙</button>
                <button type="button" class="quick-gold-btn demand-preset" data-val="8">8🪙</button>
                <button type="button" class="quick-gold-btn demand-preset" data-val="12">12🪙</button>
              </div>
            </div>
            <div class="bribe-row">
              <input id="input-demand-note" type="text" placeholder="คำขู่/ข้อความ (ไม่บังคับ)" style="flex:1;" />
              <button id="btn-send-demand" class="btn btn-secondary btn-sm">ส่งคำเรียกร้อง</button>
            </div>
            <div class="sheriff-actions-grid">
              ${
                bribe
                  ? `<button id="btn-accept-bribe" class="btn btn-gold">🤝 รับสินบนและปล่อยผ่าน</button>`
                  : ''
              }
              <button id="btn-pass-free" class="btn btn-primary">✅ ปล่อยผ่าน${bribe ? ' (ไม่รับสินบน)' : ''}</button>
              <button id="btn-open-bag" class="btn btn-danger">🔍 เปิดตรวจถุง!</button>
            </div>
          </div>
        `;
      } else if (activeM.id === me.id) {
        const myBagReminder = (me.bag || []).map((c) => `${GOODS[c.goodId].emoji}${GOODS[c.goodId].name}`).join(', ');
        const standChipsHtml = LEGAL_GOOD_IDS.filter((gid) => (me.legalStandCounts[gid] || 0) > 0)
          .map(
            (gid) => `
            <label class="bribe-good-chip">
              ${GOODS[gid].emoji} ${GOODS[gid].name} (มี ${me.legalStandCounts[gid]})
              <input type="number" class="bribe-good-input" data-good="${gid}" min="0" max="${me.legalStandCounts[gid]}" value="0" />
            </label>
          `
          )
          .join('');

        rightPanelHtml = `
          <div class="negotiation-panel">
            <strong>💰 เจรจาและเสนอสินบนให้ผู้ตรวจการ</strong>
            <div class="hint-text">ของจริงในถุงคุณ: <strong>${myBagReminder}</strong></div>
            <div class="bribe-row">
              <span>เสนอเหรียญ:</span>
              <input id="input-bribe-gold" type="number" min="0" max="${me.gold}" value="${demand ? Math.min(me.gold, demand.gold) : Math.min(me.gold, 4)}" />
              <div class="quick-gold-row">
                <button type="button" class="quick-gold-btn bribe-preset" data-add="2">+2🪙</button>
                <button type="button" class="quick-gold-btn bribe-preset" data-add="5">+5🪙</button>
                <button type="button" class="quick-gold-btn bribe-preset" data-add="10">+10🪙</button>
                <button type="button" class="quick-gold-btn bribe-preset" data-add="0">ล้าง</button>
              </div>
            </div>
            <div class="bribe-row">
              <input id="input-bribe-note" type="text" placeholder="ข้อความหว่านล้อม (ไม่บังคับ)..." style="flex:1;" />
            </div>
            ${standChipsHtml ? `<div class="bribe-goods-row">${standChipsHtml}</div>` : ''}
            <div class="sheriff-actions-grid">
              <button id="btn-send-bribe" class="btn btn-gold">💰 ส่งข้อเสนอสินบน</button>
              ${
                demand && me.gold >= demand.gold
                  ? `<button id="btn-pay-demand" class="btn btn-secondary">🤝 ยอมจ่ายตามขอ (${demand.gold} เหรียญ)</button>`
                  : ''
              }
            </div>
          </div>
        `;
      } else {
        rightPanelHtml = `
          <div class="negotiation-panel">
            <strong>👀 กำลังรับชมการเจรจา</strong>
            <div class="hint-text">ผู้ตรวจการ (${escapeHtml(sheriff.name)}) กำลังเจรจากับ ${escapeHtml(activeM.name)} — คุณสามารถพิมพ์แชทปั่นหัวหรือยุผู้ตรวจการได้ในช่องแชทด้านขวา!</div>
          </div>
        `;
      }

      stage.innerHTML = `
        <div class="stage-title">⚖️ ด่านตรวจเมืองนอตทิงแฮม</div>
        <div class="inspection-arena">
          <div class="merchant-spotlight">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="player-dot" style="background:${activeM.style.color}"></span>
              <strong style="font-size:1.05rem;">${escapeHtml(activeM.name)}</strong>
              <span class="hint-text">(มี 🪙 ${activeM.gold} เหรียญ)</span>
            </div>
            <div class="bag-badge">
              ${GameIcons.ui('bag')} ประกาศว่า: ${GameIcons.good(activeM.declaration.goodId, 'sm')} ${decGood.name} ${activeM.declaration.count} ชิ้น
            </div>
            ${bribeSummaryHtml}
            ${demandHtml}
          </div>
          ${rightPanelHtml}
        </div>
      `;

      // Wire buttons
      if (me.isSheriff) {
        stage.querySelectorAll('.demand-preset').forEach((btn) => {
          btn.addEventListener('click', () => {
            $('input-demand-gold').value = btn.dataset.val;
            SoundFX.click();
          });
        });
        $('btn-send-demand')?.addEventListener('click', () => {
          SoundFX.click();
          emitAck('bribe:demand', {
            gold: Number($('input-demand-gold').value) || 0,
            note: $('input-demand-note').value,
          });
        });
        $('btn-accept-bribe')?.addEventListener('click', () => {
          emitAck('inspect:pass', { merchantId: activeM.id, acceptBribe: true });
        });
        $('btn-pass-free')?.addEventListener('click', () => {
          emitAck('inspect:pass', { merchantId: activeM.id, acceptBribe: false });
        });
        $('btn-open-bag')?.addEventListener('click', () => {
          emitAck('inspect:openBag', { merchantId: activeM.id });
        });
      } else if (activeM.id === me.id) {
        stage.querySelectorAll('.bribe-preset').forEach((btn) => {
          btn.addEventListener('click', () => {
            const inp = $('input-bribe-gold');
            const add = Number(btn.dataset.add);
            if (add === 0) inp.value = 0;
            else inp.value = Math.min(me.gold, (Number(inp.value) || 0) + add);
            SoundFX.click();
          });
        });
        $('btn-send-bribe')?.addEventListener('click', () => {
          const promisedStandGoods = {};
          stage.querySelectorAll('.bribe-good-input').forEach((inp) => {
            const val = Number(inp.value) || 0;
            if (val > 0) promisedStandGoods[inp.dataset.good] = val;
          });
          SoundFX.coin();
          emitAck('bribe:offer', {
            gold: Number($('input-bribe-gold').value) || 0,
            promisedStandGoods,
            note: $('input-bribe-note').value,
          });
        });
        $('btn-pay-demand')?.addEventListener('click', () => {
          SoundFX.coin();
          emitAck('bribe:offer', {
            gold: demand.gold,
            promisedStandGoods: {},
            note: 'ตกลงครับท่าน จ่ายให้ตามที่ขอเลย!',
          });
        });
      }
      return;
    }

    // ---- PHASE 5: ROUND END ----
    if (state.phase === 'round_end') {
      const canAdvance = me.id === state.hostId || me.isSheriff;
      const isFinalRound = state.round >= state.totalRounds;
      stage.innerHTML = `
        <div class="stage-title">🔔 จบรอบที่ ${state.round} จาก ${state.totalRounds}</div>
        <div class="stage-desc">ตรวจค้นพ่อค้าครบทุกคนแล้ว! ${isFinalRound ? 'เตรียมพบกับผลคะแนนสุดท้ายและโบนัส King/Queen!' : 'รอบถัดไปทุกคนจะจั่วการ์ดคืนจนครบ 6 ใบ และเปลี่ยนผู้ตรวจการคนต่อไป'}</div>
        <div style="margin-top:8px;">
          ${
            canAdvance
              ? `<button id="btn-next-round" class="btn btn-gold btn-lg">${isFinalRound ? '🏆 ดูผลคะแนนสุดท้าย' : '➡️ เริ่มรอบถัดไป'}</button>`
              : `<span class="hint-text">รอหัวหน้าห้องหรือผู้ตรวจการกดไปรอบถัดไป...</span>`
          }
        </div>
      `;
      $('btn-next-round')?.addEventListener('click', () => {
        SoundFX.click();
        emitAck('round:next');
      });
    }
  }

  function renderInspectionBanner() {
    const banner = $('inspection-banner');
    const res = state.lastInspectionResult;
    if (!res) {
      banner.classList.add('hidden');
      return;
    }
    banner.className = `inspection-banner ${res.type}`;
    banner.classList.remove('hidden');

    if (res.type === 'passed') {
      const bribeTxt =
        res.bribePaidGold > 0 || res.bribePaidGoods?.length
          ? ` (จ่ายสินบน 🪙 ${res.bribePaidGold}${res.bribePaidGoods?.length ? ` + สินค้า ${res.bribePaidGoods.length} ชิ้น` : ''})`
          : '';
      banner.innerHTML = `
        <div><strong>✅ ${escapeHtml(res.merchantName)}</strong> ผ่านด่านเข้าเมืองแล้ว (${res.bagCount} ชิ้น)${bribeTxt}</div>
      `;
    } else if (res.type === 'truth') {
      const cardsHtml = (res.cards || [])
        .map((c) => `<span class="reveal-pill ${c.type}">${GameIcons.good(c.goodId, 'xs')} ${GOODS[c.goodId].name}</span>`)
        .join('');
      banner.innerHTML = `
        <div><strong>😇 เปิดถุง ${escapeHtml(res.merchantName)}: พูดความจริง!</strong> ผู้ตรวจการจ่ายค่าชดเชย ${GameIcons.ui('coin')} ${res.penaltyPaid} เหรียญ</div>
        <div class="reveal-cards-inline">${cardsHtml}</div>
      `;
    } else if (res.type === 'caught') {
      const cardsHtml = (res.cards || [])
        .map((c) => `<span class="reveal-pill ${c.type}">${GameIcons.good(c.goodId, 'xs')} ${GOODS[c.goodId].name}</span>`)
        .join('');
      banner.innerHTML = `
        <div><strong>🚨 เปิดถุง ${escapeHtml(res.merchantName)}: จับได้คาหนังคาเขา!</strong> ยึดของ ${res.confiscated.length} ชิ้น • เสียค่าปรับ ${GameIcons.ui('coin')} ${res.penaltyPaid} เหรียญ</div>
        <div class="reveal-cards-inline">${cardsHtml}</div>
      `;
    }
  }

  function renderPlayerDock(me) {
    const roleBadge = $('my-role-badge');
    roleBadge.textContent = me.isSheriff ? '⚖️ ผู้ตรวจการ' : '💼 พ่อค้า';
    roleBadge.classList.toggle('sheriff', me.isSheriff);

    $('my-name').textContent = me.name;
    $('my-gold').textContent = me.gold;

    // Stand summary
    const legalParts = LEGAL_GOOD_IDS.map((gid) => {
      const c = me.legalStandCounts[gid] || 0;
      return `<span class="mini-good">${GameIcons.good(gid, 'xs')} ${c}</span>`;
    }).join('');
    const contraIcons = (me.contrabandCards || []).map((c) => GameIcons.good(c.goodId, 'xs')).join('');
    $('my-stand-summary').innerHTML = `
      <span class="hint-text">แผงของคุณ:</span> ${legalParts}
      ${me.contrabandCount > 0 ? `<span class="mini-good contraband">ของเถื่อน: ${contraIcons} (${me.contrabandCount})</span>` : ''}
    `;

    // Determine if hand cards are selectable
    const isMarketSelect =
      state.phase === 'market' &&
      state.marketState?.playerId === me.id &&
      state.marketState?.step === 'select';
    const isLoadBag = state.phase === 'load_bag' && !me.isSheriff && !me.bagSealed;
    const selectable = isMarketSelect || isLoadBag;

    // Clean up stale selections
    const handUids = new Set((me.hand || []).map((c) => c.uid));
    for (const uid of [...selectedCardUids]) {
      if (!handUids.has(uid)) selectedCardUids.delete(uid);
    }

    // Hand Action Bar
    const actionBar = $('hand-action-bar');
    if (isMarketSelect) {
      actionBar.classList.remove('hidden');
      actionBar.innerHTML = `
        <span>เลือกการ์ดที่จะทิ้งเพื่อแลกใหม่ (<strong>${selectedCardUids.size}/5</strong> ใบ)</span>
        <div style="display:flex;gap:8px;">
          <button id="btn-market-skip" class="btn btn-secondary btn-sm">ข้ามตลาด</button>
          <button id="btn-market-confirm" class="btn btn-gold btn-sm" ${selectedCardUids.size === 0 ? 'disabled' : ''}>แลกเปลี่ยน ${selectedCardUids.size} ใบ</button>
        </div>
      `;
      $('btn-market-skip').addEventListener('click', () => {
        SoundFX.click();
        selectedCardUids.clear();
        emitAck('market:skip');
      });
      $('btn-market-confirm').addEventListener('click', () => {
        SoundFX.card();
        const uids = [...selectedCardUids];
        selectedCardUids.clear();
        emitAck('market:selectDiscards', { cardUids: uids });
      });
    } else if (isLoadBag) {
      actionBar.classList.remove('hidden');
      actionBar.innerHTML = `
        <span>เลือกสินค้าใส่ถุงผ้า 1–5 ชิ้น (เลือกแล้ว <strong>${selectedCardUids.size}/5</strong>)</span>
        <button id="btn-seal-bag" class="btn btn-gold btn-sm" ${selectedCardUids.size < 1 || selectedCardUids.size > 5 ? 'disabled' : ''}>💼 ปิดถุงสินค้า (${selectedCardUids.size} ชิ้น)</button>
      `;
      $('btn-seal-bag').addEventListener('click', () => {
        SoundFX.card();
        const uids = [...selectedCardUids];
        selectedCardUids.clear();
        emitAck('bag:load', { cardUids: uids });
      });
    } else {
      actionBar.classList.add('hidden');
    }

    // Render hand cards
    const handEl = $('my-hand');
    handEl.innerHTML = (me.hand || [])
      .map((c) =>
        renderCardHTML(c, {
          selectable,
          selected: selectedCardUids.has(c.uid),
        })
      )
      .join('');

    if (selectable) {
      handEl.querySelectorAll('.game-card').forEach((cardEl) => {
        cardEl.addEventListener('click', () => {
          const uid = cardEl.dataset.uid;
          if (selectedCardUids.has(uid)) {
            selectedCardUids.delete(uid);
          } else {
            if (selectedCardUids.size >= 5) {
              showToast('เลือกได้สูงสุด 5 ใบ', true);
              return;
            }
            selectedCardUids.add(uid);
          }
          SoundFX.click();
          renderPlayerDock(me);
        });
      });
    }
  }

  // ========== RENDER GAME OVER ==========
  function renderGameOver() {
    const fs = state.finalScores;
    if (!fs) return;
    $('modal-gameover').classList.remove('hidden');
    $('winner-subtitle').textContent = `ขอแสดงความยินดีกับ ${fs.winner.name} (${fs.winner.total} คะแนน)!`;

    const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
    $('gameover-rankings').innerHTML = fs.rankings
      .map((r, idx) => {
        const contraIcons = r.contrabandCards.map((id) => GOODS[id].emoji).join('');
        return `
          <div class="rank-row ${idx === 0 ? 'rank-1' : ''}">
            <div class="rank-num">${medals[idx] || idx + 1}</div>
            <div>
              <strong>${escapeHtml(r.name)}</strong> ${r.isBot ? '<span class="tag-pill">บอท</span>' : ''}
              <div class="rank-breakdown">
                🪙 เงิน ${r.gold} • 🥬 ถูกกฎหมาย ${r.legalValue} (${r.legalCount} ชิ้น) • 🕵️ ของเถื่อน ${r.contrabandValue} ${contraIcons} • 👑 โบนัส ${r.bonus}
              </div>
            </div>
            <div class="rank-total">${r.total}</div>
          </div>
        `;
      })
      .join('');

    const bonusLines = LEGAL_GOOD_IDS.map((gid) => {
      const d = fs.kingQueenDetails[gid];
      const g = GOODS[gid];
      const kings = d.kings.map((k) => `${escapeHtml(k.playerName)} (${k.count} ชิ้น, +${k.bonus})`).join(', ') || '-';
      const queens = d.queens.map((q) => `${escapeHtml(q.playerName)} (${q.count} ชิ้น, +${q.bonus})`).join(', ') || '-';
      return `<div>${g.emoji} <strong>${g.name}</strong> — 👑 King: ${kings} | 👸 Queen: ${queens}</div>`;
    }).join('');
    $('gameover-bonuses').innerHTML = `<strong style="color:var(--gold-bright);">👑 สรุปโบนัส King & Queen</strong><div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">${bonusLines}</div>`;

    const isHost = state.hostId === myPlayerId;
    $('btn-restart-lobby').classList.toggle('hidden', !isHost);
    $('restart-wait-msg').classList.toggle('hidden', isHost);
  }

  // ========== INITIAL AUTO-RECONNECT FROM HUB OR INVITE LINK ==========
  (async function init() {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = (params.get('room') || '').toUpperCase();
    const saved = loadSession();
    const connText = $('connecting-text');

    if (authToken) {
      try {
        const r = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await r.json();
        if (data.ok && data.user) {
          currentUser = data.user;
        } else {
          authToken = '';
          window.HubSession.setAuthToken('');
        }
      } catch (_) {}
    }

    const targetCode = urlRoom || saved?.code || '';
    if (!targetCode) {
      window.location.href = '/';
      return;
    }

    if (connText) connText.textContent = `กำลังเชื่อมต่อเข้าห้อง ${targetCode}...`;

    const res = await emitAck('room:join', {
      code: targetCode,
      playerName: saved?.name || currentUser?.displayName || 'พ่อค้า',
      token: saved && saved.code === targetCode ? saved.token : undefined,
      authToken,
    });

    if (res) {
      myPlayerId = res.playerId;
      myRoomCode = res.code;
      saveSession(res.code, res.token, saved?.name || currentUser?.displayName || 'พ่อค้า');
    } else {
      clearSession();
      if (connText) connText.textContent = 'ไม่พบห้องนี้ หรือเกมจบไปแล้ว กำลังพากลับหน้าหลัก...';
      setTimeout(() => { window.location.href = '/'; }, 1600);
    }
  })();
})();
