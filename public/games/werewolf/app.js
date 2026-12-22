(() => {
  const $ = (id) => document.getElementById(id);

  const ROLES_TH = {
    werewolf: { name: 'หมาป่า', emoji: '🐺', desc: 'ร่วมมือกับฝูงเลือกเหยื่อตอนกลางคืน และเนียนตัวตอนกลางวัน' },
    seer: { name: 'ผู้หยั่งรู้', emoji: '🔮', desc: 'กลางคืนส่อง 1 คนเพื่อรู้ว่าเป็นฝ่ายหมาป่าหรือชาวบ้าน' },
    doctor: { name: 'บอดี้การ์ด / หมอ', emoji: '🛡️', desc: 'กลางคืนปกป้อง 1 คนจากการถูกฆ่า (ห้ามซ้ำคนเดิม 2 คืนติด)' },
    hunter: { name: 'นายพราน', emoji: '🏹', desc: 'เมื่อตายสามารถยิงผู้เล่นอื่นตายตามได้ 1 คนทันที' },
    villager: { name: 'ชาวบ้าน', emoji: '🧑‍🌾', desc: 'ช่วยกันจับพิรุธและโหวตหาหมาป่าในตอนกลางวัน' },
  };

  const PHASE_LABELS = {
    lobby: 'ห้องรอเล่น',
    role_reveal: '🎴 เปิดดูบทบาทลับ',
    night: '🌙 กลางคืน',
    day_announce: '🌅 ประกาศผลเมื่อคืน',
    hunter_revenge: '🏹 นายพรานลั่นไก!',
    day_discuss: '💬 พูดคุยหาหมาป่า',
    day_vote: '⚖️ โหวตจับผู้ร้าย',
    game_over: '🏆 จบเกม',
  };

  let myPlayerId = null;
  let myRoomCode = null;
  let state = null;
  let roleRevealed = false;
  let activeChannel = 'public';
  let timerInterval = null;
  let unreadCount = 0;
  let sidebarOpen = false;
  let authToken = window.HubSession.getAuthToken();

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, isError = false) {
    const el = document.createElement('div');
    el.className = `toast ${isError ? 'error' : ''}`;
    el.textContent = msg;
    $('toast-container').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 250); }, 3200);
  }

  function showScreen(name) {
    ['loading', 'lobby', 'game'].forEach((s) => $(`screen-${s}`).classList.toggle('active', s === name));
  }

  const { socket, emitAck } = window.HubSocket.create({
    onToast: showToast,
    getBannerEl: () => $('reconnect-banner'),
    getRoomCode: () => myRoomCode,
    onReconnect: async () => {
      const saved = window.HubSession.load();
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
        }
      }
    },
  });

  // Live countdown timer
  function updateTimerDisplay() {
    const el = $('timer-badge');
    if (!el || !state?.phaseEndsAt) {
      if (el) el.textContent = '⏱️ --';
      return;
    }
    const left = Math.max(0, Math.ceil((state.phaseEndsAt - Date.now()) / 1000));
    el.textContent = `⏱️ ${left} วิ`;
  }
  timerInterval = setInterval(updateTimerDisplay, 500);

  // Mobile sidebar
  function setSidebarOpen(open) {
    sidebarOpen = open;
    $('ww-sidebar').classList.toggle('open', open);
    $('sidebar-backdrop').classList.toggle('hidden', !open);
    if (open) {
      unreadCount = 0;
      $('mobile-unread').classList.add('hidden');
    }
  }
  $('btn-mobile-chat').addEventListener('click', () => setSidebarOpen(true));
  $('btn-close-sidebar').addEventListener('click', () => setSidebarOpen(false));
  $('sidebar-backdrop').addEventListener('click', () => setSidebarOpen(false));

  // Role card toggle (anti-peek!)
  function renderRoleCard(me) {
    const role = me?.role ? ROLES_TH[me.role] : null;
    const card = $('my-role-card');
    card.classList.toggle('role-werewolf', roleRevealed && me?.role === 'werewolf');
    $('my-alive-badge').textContent = me?.alive ? 'มีชีวิต' : '💀 เสียชีวิต';
    if (roleRevealed && role) {
      $('my-role-emoji').textContent = role.emoji;
      $('my-role-name').textContent = `บทบาทของคุณ: ${role.name}`;
      $('my-role-desc').textContent = role.desc;
      $('btn-toggle-role').textContent = '🙈 ซ่อน';
    } else {
      $('my-role-emoji').textContent = '❓';
      $('my-role-name').textContent = 'แตะเพื่อดูบทบาทลับของคุณ';
      $('my-role-desc').textContent = 'กันเพื่อนแอบมองจอ แตะเพื่อเปิดดูและแตะซ้ำเพื่อซ่อนได้ตลอด';
      $('btn-toggle-role').textContent = '👁️ แสดง';
    }

    const histBox = $('seer-history-box');
    if (me?.role === 'seer' && state.seerHistory?.length) {
      histBox.classList.remove('hidden');
      histBox.innerHTML = '🔮 <strong>ผลการส่องของคุณ:</strong> ' + state.seerHistory
        .map((h) => `คืน ${h.round}: <strong>${escapeHtml(h.targetName)}</strong> = ${h.team === 'werewolves' ? '🐺 หมาป่า!' : '🧑‍🌾 ชาวบ้าน'}`)
        .join(' • ');
    } else {
      histBox.classList.add('hidden');
    }
  }
  $('my-role-card').addEventListener('click', () => {
    roleRevealed = !roleRevealed;
    SoundFX.click();
    const me = state?.players?.find((p) => p.id === myPlayerId);
    if (me) renderRoleCard(me);
  });

  // Lobby & Nav buttons
  $('btn-add-bot').addEventListener('click', () => { SoundFX.click(); emitAck('room:addBot'); });
  $('btn-start-game').addEventListener('click', () => { SoundFX.fanfare(); emitAck('game:start'); });
  $('btn-restart').addEventListener('click', () => { SoundFX.click(); emitAck('game:restart'); });
  $('btn-toggle-sound').addEventListener('click', () => {
    $('btn-toggle-sound').textContent = SoundFX.toggle() ? '🔊' : '🔇';
  });
  $('btn-copy-link').addEventListener('click', () => {
    const url = `${window.location.origin}/?room=${myRoomCode}`;
    navigator.clipboard?.writeText(url).then(
      () => showToast(`คัดลอกลิงก์เชิญห้อง ${myRoomCode} แล้ว!`),
      () => showToast(`รหัสห้องคือ: ${myRoomCode}`)
    );
  });

  async function leaveRoom(confirmNeeded = false) {
    if (confirmNeeded && !window.confirm('ต้องการออกจากเกมแวร์วูฟหรือไม่? (บอทจะเข้ามาเล่นแทน)')) return;
    await emitAck('room:leave');
    window.HubSession.clear();
    clearInterval(timerInterval);
    window.location.href = '/';
  }
  $('btn-leave-lobby').addEventListener('click', () => leaveRoom(false));
  $('btn-leave-game').addEventListener('click', () => leaveRoom(true));
  $('btn-go-hub').addEventListener('click', () => leaveRoom(false));

  // Rules modal
  const openRules = () => $('modal-rules').classList.remove('hidden');
  $('btn-open-rules-lobby').addEventListener('click', openRules);
  $('btn-open-rules-game').addEventListener('click', openRules);
  $('btn-close-rules').addEventListener('click', () => $('modal-rules').classList.add('hidden'));
  $('modal-rules').addEventListener('click', (e) => {
    if (e.target === $('modal-rules')) $('modal-rules').classList.add('hidden');
  });

  // Chat channel tabs
  document.querySelectorAll('.channel-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeChannel = btn.dataset.ch;
      document.querySelectorAll('.channel-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isLog = activeChannel === 'log';
      $('chat-panel').classList.toggle('active', !isLog);
      $('log-panel').classList.toggle('active', isLog);
      if (!isLog) renderActiveChat();
    });
  });

  function renderChatMessages(container, list) {
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
    container.innerHTML = (list || [])
      .map((m) => `
        <div class="chat-msg ${m.channel || ''}">
          <strong style="color:${m.color}">${escapeHtml(m.playerName)}:</strong> ${escapeHtml(m.text)}
        </div>
      `)
      .join('');
    if (nearBottom) container.scrollTop = container.scrollHeight;
  }

  function renderActiveChat() {
    if (!state) return;
    const ch = activeChannel === 'log' ? 'public' : activeChannel;
    const list = state.chat?.[ch] || [];
    renderChatMessages($('game-chat-list'), list);
  }

  $('lobby-chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('lobby-chat-input').value.trim();
    if (!text) return;
    $('lobby-chat-input').value = '';
    emitAck('chat:send', { text, channel: 'public' });
  });
  $('game-chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('game-chat-input').value.trim();
    if (!text) return;
    $('game-chat-input').value = '';
    const ch = activeChannel === 'log' ? 'public' : activeChannel;
    emitAck('chat:send', { text, channel: ch });
  });

  // ========== SOCKET EVENTS ==========
  socket.on('game:state', (newState) => {
    const prevPhase = state?.phase;
    state = newState;
    document.body.className = `phase-${state.phase}`;

    if (state.phase === 'role_reveal' && prevPhase !== 'role_reveal') {
      roleRevealed = true;
      SoundFX.card();
    } else if (state.phase === 'night' && prevPhase === 'role_reveal') {
      roleRevealed = false;
    } else if (state.phase === 'game_over' && prevPhase !== 'game_over') {
      SoundFX.fanfare();
    }

    if (state.phase === 'lobby') {
      $('modal-gameover').classList.add('hidden');
      showScreen('lobby');
      renderLobby();
    } else {
      showScreen('game');
      renderGame();
      if (state.phase === 'game_over') renderGameOver();
      else $('modal-gameover').classList.add('hidden');
    }
    updateTimerDisplay();
  });

  socket.on('chat:message', (msg) => {
    if (!state || !msg) return;
    const ch = msg.channel || 'public';
    state.chat[ch] = state.chat[ch] || [];
    if (state.chat[ch].some((m) => m.id === msg.id)) return;
    state.chat[ch].push(msg);
    if (state.phase === 'lobby') {
      renderChatMessages($('lobby-chat-list'), state.chat.public);
    } else {
      if (activeChannel === ch) renderActiveChat();
      if (!sidebarOpen) {
        unreadCount++;
        $('mobile-unread').textContent = unreadCount > 9 ? '9+' : String(unreadCount);
        $('mobile-unread').classList.remove('hidden');
      }
    }
  });

  // ========== RENDER LOBBY ==========
  function renderLobby() {
    $('lobby-room-title').textContent = state.roomName || 'หมู่บ้านหมาป่า';
    $('lobby-room-code').textContent = state.code;
    $('lobby-count').textContent = state.players.length;
    const isHost = state.hostId === myPlayerId;

    $('lobby-players').innerHTML = state.players
      .map((p) => `
        <div class="lobby-player">
          <div style="display:flex;align-items:center;gap:7px;min-width:0;">
            <span class="p-dot" style="background:${p.color}"></span>
            <strong>${escapeHtml(p.name)}</strong>
            ${p.isHost ? '<span class="tag-pill gold">👑</span>' : ''}
            ${p.isBot ? '<span class="tag-pill">🤖</span>' : ''}
            ${p.isMember ? '<span class="tag-pill purple">⭐</span>' : ''}
          </div>
          ${isHost && p.id !== myPlayerId ? `<button class="btn btn-ghost btn-sm btn-kick" data-id="${p.id}">✕</button>` : ''}
        </div>
      `)
      .join('');
    $('lobby-players').querySelectorAll('.btn-kick').forEach((btn) => {
      btn.addEventListener('click', () => emitAck('room:removePlayer', { targetId: btn.dataset.id }));
    });

    $('lobby-host-controls').classList.toggle('hidden', !isHost);
    $('lobby-wait-msg').classList.toggle('hidden', isHost);
    $('btn-add-bot').disabled = state.players.length >= 12;
    $('btn-start-game').disabled = state.players.length < 5 || state.players.length > 12;

    renderChatMessages($('lobby-chat-list'), state.chat.public);
  }

  // ========== RENDER GAME ==========
  function renderGame() {
    const me = state.players.find((p) => p.id === myPlayerId);
    if (!me) return;

    $('phase-badge').textContent = `${PHASE_LABELS[state.phase] || state.phase} • รอบ ${state.round}`;
    renderRoleCard(me);

    // Channel tab visibility (STRICT!)
    const canSeeWolf = me.role === 'werewolf' || state.phase === 'game_over';
    const canSeeDead = !me.alive || state.phase === 'game_over';
    document.querySelector('.channel-tab[data-ch="werewolf"]').classList.toggle('hidden', !canSeeWolf);
    document.querySelector('.channel-tab[data-ch="dead"]').classList.toggle('hidden', !canSeeDead);

    // Auto-switch wolf to secret chat at night
    if (state.phase === 'night' && me.role === 'werewolf' && me.alive && activeChannel === 'public') {
      activeChannel = 'werewolf';
      document.querySelectorAll('.channel-tab').forEach((b) => b.classList.toggle('active', b.dataset.ch === 'werewolf'));
    }

    // Status & Phase Action Box
    const actionBox = $('phase-action-box');
    const isHost = state.hostId === myPlayerId;
    if (state.phase === 'role_reveal') {
      $('topbar-status').textContent = 'จดจำบทบาทลับของคุณให้ดี เกมกำลังจะเริ่มในอีกสักครู่!';
      actionBox.innerHTML = '<div><strong>🎴 เปิดดูบทบาทของคุณด้านบน</strong> — แตะที่การ์ดเพื่อซ่อนเมื่อจำได้แล้ว</div>';
    } else if (state.phase === 'night') {
      $('topbar-status').textContent = '🌙 ยามค่ำคืน — ผู้มีพลังพิเศษเลือกเป้าหมาย';
      if (!me.alive) {
        actionBox.innerHTML = '<div>👻 คุณเสียชีวิตแล้ว รอชมเหตุการณ์ในยามเช้า (คุยกับวิญญาณได้ในแท็บ 👻)</div>';
      } else if (me.role === 'werewolf') {
        actionBox.innerHTML = `<div>🐺 <strong>ตาของหมาป่า:</strong> ${state.myNightTarget ? 'เลือกเหยื่อแล้ว (เปลี่ยนใจได้ก่อนหมดเวลา)' : 'แตะเลือกเหยื่อที่จะขย้ำคืนนี้!'}</div>`;
      } else if (me.role === 'seer') {
        actionBox.innerHTML = `<div>🔮 <strong>ตาของผู้หยั่งรู้:</strong> ${state.myNightTarget ? 'ส่องฝ่ายเรียบร้อยแล้ว ดูผลด้านบนได้เลย' : 'แตะเลือกผู้เล่น 1 คนเพื่อส่องฝ่าย'}</div>`;
      } else if (me.role === 'doctor') {
        actionBox.innerHTML = `<div>🛡️ <strong>ตาของบอดี้การ์ด:</strong> ${state.myNightTarget ? 'เลือกปกป้องเรียบร้อยแล้ว' : 'แตะเลือกผู้เล่น 1 คนที่จะปกป้อง (ห้ามซ้ำคืนก่อน)'}</div>`;
      } else {
        actionBox.innerHTML = '<div>😴 คุณเป็นชาวบ้าน นอนหลับให้สนิทรอเช้าวันใหม่...</div>';
      }
    } else if (state.phase === 'day_announce') {
      $('topbar-status').textContent = '🌅 ประกาศเหตุการณ์เมื่อคืน';
      actionBox.innerHTML = `<div><strong>${escapeHtml(state.lastAnnouncement?.text || 'เช้าวันใหม่เริ่มต้นขึ้นแล้ว!')}</strong></div>`;
    } else if (state.phase === 'hunter_revenge') {
      const isMeHunter = state.pendingHunterId === myPlayerId;
      $('topbar-status').textContent = isMeHunter ? '🏹 คุณถูกฆ่า! เลือกยิงใครสักคนก่อนสิ้นใจ!' : '🏹 นายพรานกำลังเล็งปืนยิงสั่งลา...';
      actionBox.innerHTML = isMeHunter
        ? '<div><strong>💥 แตะปุ่ม "ยิง!" ที่การ์ดผู้เล่นที่ต้องการ</strong></div>'
        : '<div>รอสักครู่ นายพรานกำลังตัดสินใจลั่นไก...</div>';
    } else if (state.phase === 'day_discuss') {
      $('topbar-status').textContent = '💬 ช่วงพูดคุย — ถกเถียงจับผิดหมาป่า';
      actionBox.innerHTML = `
        <div><strong>${escapeHtml(state.lastAnnouncement?.text || 'พูดคุยหาตัวผู้ต้องสงสัย!')}</strong></div>
        ${me.alive ? `<button id="btn-skip-discuss" class="btn btn-gold btn-sm">${isHost ? 'ข้ามไปโหวตเลย →' : `ขอข้ามไปโหวต (${state.skipDiscussCount})`}</button>` : ''}
      `;
      $('btn-skip-discuss')?.addEventListener('click', () => emitAck('werewolf:skipDiscuss'));
    } else if (state.phase === 'day_vote') {
      $('topbar-status').textContent = '⚖️ ช่วงโหวต — เลือกผู้ต้องสงสัย';
      actionBox.innerHTML = `
        <div><strong>${state.myDayVote ? 'คุณโหวตแล้ว (เปลี่ยนได้ก่อนหมดเวลา)' : 'แตะเลือกผู้เล่นที่จะโหวตออกจากหมู่บ้าน'}</strong></div>
        ${me.alive ? `<button id="btn-vote-skip" class="btn btn-secondary btn-sm">ข้ามโหวต (${state.voteTally?.skip || 0})</button>` : ''}
      `;
      $('btn-vote-skip')?.addEventListener('click', () => emitAck('werewolf:vote', { targetId: 'skip' }));
    }

    // Village Players Grid
    const grid = $('village-grid');
    grid.innerHTML = state.players
      .map((p) => {
        const isMe = p.id === myPlayerId;
        const voteCount = state.phase === 'day_vote' ? (state.voteTally?.[p.id] || 0) : 0;
        const roleTag = p.role ? `<span class="tag-pill">${ROLES_TH[p.role].emoji} ${ROLES_TH[p.role].name}</span>` : '';
        const mateTag = p.isWolfMate ? '<span class="tag-pill" style="background:rgba(239,68,68,0.3);color:#fca5a5;">🐺 พวกหมาป่า</span>' : '';
        const isTargeted = state.myNightTarget === p.id || state.myDayVote === p.id;

        let actionBtn = '';
        if (state.phase === 'night' && me.alive && p.alive) {
          if (me.role === 'werewolf' && !isMe && !p.isWolfMate) {
            actionBtn = `<button class="btn btn-danger btn-sm btn-act" data-act="night" data-id="${p.id}">🐺 เลือกขย้ำ</button>`;
          } else if (me.role === 'seer' && !isMe && !state.myNightTarget) {
            actionBtn = `<button class="btn btn-wolf btn-sm btn-act" data-act="night" data-id="${p.id}">🔮 ส่องฝ่าย</button>`;
          } else if (me.role === 'doctor' && p.id !== state.lastDoctorTarget) {
            actionBtn = `<button class="btn btn-primary btn-sm btn-act" data-act="night" data-id="${p.id}">🛡️ ปกป้อง</button>`;
          }
        } else if (state.phase === 'day_vote' && me.alive && p.alive && !isMe) {
          actionBtn = `<button class="btn btn-gold btn-sm btn-act" data-act="vote" data-id="${p.id}">⚖️ โหวตคนนี้</button>`;
        } else if (state.phase === 'hunter_revenge' && state.pendingHunterId === myPlayerId && p.alive && !isMe) {
          actionBtn = `<button class="btn btn-danger btn-sm btn-act" data-act="shoot" data-id="${p.id}">💥 ยิง!</button>`;
        }

        return `
          <div class="villager-card ${p.alive ? '' : 'dead'} ${p.isWolfMate ? 'wolf-mate' : ''} ${isTargeted ? 'targeted' : ''}">
            <div class="v-head">
              <div class="v-name"><span class="p-dot" style="background:${p.color}"></span> ${escapeHtml(p.name)}${isMe ? ' (คุณ)' : ''}</div>
              ${p.alive ? '' : '<span>💀</span>'}
            </div>
            <div class="v-status">
              ${p.alive ? 'ยังมีชีวิต' : `เสียชีวิต (รอบ ${p.deathRound || '?'})`}
              ${roleTag} ${mateTag}
            </div>
            ${voteCount > 0 ? `<div class="v-votes">โหวต: ${voteCount} เสียง</div>` : ''}
            ${actionBtn}
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.btn-act').forEach((btn) => {
      btn.addEventListener('click', () => {
        const { act, id } = btn.dataset;
        SoundFX.click();
        if (act === 'night') emitAck('werewolf:nightAction', { targetId: id });
        else if (act === 'vote') emitAck('werewolf:vote', { targetId: id });
        else if (act === 'shoot') emitAck('werewolf:hunterShoot', { targetId: id });
      });
    });

    renderActiveChat();
    $('game-log-list').innerHTML = (state.log || [])
      .slice()
      .reverse()
      .map((l) => `<div class="log-item ${l.type}">${escapeHtml(l.text)}</div>`)
      .join('');
  }

  function renderGameOver() {
    $('modal-gameover').classList.remove('hidden');
    const isVillageWin = state.winner === 'villagers';
    $('go-icon').textContent = isVillageWin ? '🎉' : '🐺';
    $('go-title').textContent = isVillageWin ? 'ฝ่ายชาวบ้านเป็นผู้ชนะ!' : 'ฝ่ายหมาป่าเป็นผู้ชนะ!';
    $('go-reason').textContent = state.winReason || '';

    $('go-roles-list').innerHTML = state.players
      .map((p) => {
        const r = ROLES_TH[p.role] || { emoji: '❓', name: p.role };
        return `
          <div class="go-row">
            <div><span class="p-dot" style="background:${p.color};display:inline-block;margin-right:8px;"></span><strong>${escapeHtml(p.name)}</strong> ${p.alive ? '' : '<span class="hint-text">(💀 ตาย)</span>'}</div>
            <span class="tag-pill ${p.role === 'werewolf' ? 'purple' : 'gold'}">${r.emoji} ${r.name}</span>
          </div>
        `;
      })
      .join('');

    const isHost = state.hostId === myPlayerId;
    $('btn-restart').classList.toggle('hidden', !isHost);
    $('go-wait-msg').classList.toggle('hidden', isHost);
  }

  // ========== INIT ==========
  (async function init() {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = (params.get('room') || '').toUpperCase();
    const saved = window.HubSession.load();
    const targetCode = urlRoom || saved?.code || '';
    if (!targetCode) {
      window.location.href = '/';
      return;
    }
    const res = await emitAck('room:join', {
      code: targetCode,
      playerName: saved?.name || 'ชาวบ้าน',
      token: saved && saved.code === targetCode ? saved.token : undefined,
      authToken,
    });
    if (res) {
      myPlayerId = res.playerId;
      myRoomCode = res.code;
      window.HubSession.save({
        gameId: 'werewolf',
        code: res.code,
        token: res.token,
        name: saved?.name || 'ชาวบ้าน',
      });
    } else {
      window.HubSession.clear();
      $('ww-connecting-text').textContent = 'ไม่พบห้องนี้ กำลังพากลับหน้าหลัก...';
      setTimeout(() => { window.location.href = '/'; }, 1600);
    }
  })();
})();
