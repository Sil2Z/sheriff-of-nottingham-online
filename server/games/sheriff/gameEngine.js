const crypto = require('crypto');
const {
  GOODS,
  LEGAL_GOOD_IDS,
  MERCHANT_STYLES,
  PHASES,
  BOT_NAMES,
  createDeck,
  shuffle,
} = require('./gameData');

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

class GameRoom {
  constructor(code, hostName, socketId, roomName = '', hostUser = null) {
    this.gameId = 'sheriff';
    this.gameName = 'ผู้ตรวจการแห่งนอตทิงแฮม';
    this.code = code;
    this.phase = PHASES.LOBBY;
    this.players = [];
    this.hostId = null;
    this.createdAt = Date.now();
    this.onGameOver = null;
    this._resultsRecorded = false;

    this.deck = [];
    this.discardLeft = [];
    this.discardRight = [];

    this.round = 0;
    this.totalRounds = 0;
    this.sheriffIndex = 0;

    // Market phase tracking
    this.marketOrder = [];
    this.marketTurnIndex = 0;
    this.marketState = null; // { playerId, step: 'select' | 'draw' | 'drop', pendingDiscards: [], cardsToDraw: 0 }

    // Inspection phase tracking
    this.activeMerchantId = null;
    this.currentBribe = null; // { fromId, gold, promisedStandGoods: {}, note, status: 'pending' | 'accepted' | 'rejected' }
    this.currentDemand = null; // { fromSheriffId, toMerchantId, gold, note }
    this.lastInspectionResult = null;
    this.roundSummary = null;

    // Chat & Activity Log
    this.chat = [];
    this.log = [];

    // Final results
    this.finalScores = null;

    // Add host player
    const host = this.addPlayer(hostName, socketId, false, hostUser);
    this.hostId = host.id;
    const cleanRoomName = String(roomName || '').trim().slice(0, 32);
    this.roomName = cleanRoomName || `ห้องของ ${host.name}`;
  }

  getPublicSummary() {
    const host = this.getPlayer(this.hostId);
    return {
      code: this.code,
      gameId: this.gameId,
      gameName: this.gameName,
      playPath: '/play/sheriff',
      roomName: this.roomName,
      hostName: host?.name || 'หัวหน้าห้อง',
      phase: this.phase,
      playerCount: this.players.length,
      maxPlayers: 5,
      humanCount: this.players.filter((p) => !p.isBot).length,
      botCount: this.players.filter((p) => p.isBot).length,
      canJoin: this.phase === PHASES.LOBBY && this.players.length < 5,
      round: this.round,
      totalRounds: this.totalRounds,
      createdAt: this.createdAt,
    };
  }

  addLog(text, type = 'info') {
    this.log.push({
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      type,
      timestamp: Date.now(),
    });
    if (this.log.length > 80) this.log.shift();
  }

  addChat(playerId, text) {
    const player = this.getPlayer(playerId);
    if (!player) return null;
    const clean = String(text || '').trim().slice(0, 240);
    if (!clean) return null;
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: player.id,
      playerName: player.name,
      color: player.style.color,
      isBot: player.isBot,
      text: clean,
      timestamp: Date.now(),
    };
    this.chat.push(msg);
    if (this.chat.length > 100) this.chat.shift();
    return msg;
  }

  addPlayer(name, socketId, isBot = false, userInfo = null) {
    if (this.phase !== PHASES.LOBBY) {
      throw new Error('เกมเริ่มไปแล้ว ไม่สามารถเข้าร่วมได้');
    }
    if (this.players.length >= 5) {
      throw new Error('ห้องเต็มแล้ว (สูงสุด 5 คน)');
    }
    const usedStyles = new Set(this.players.map((p) => p.style.id));
    const style = MERCHANT_STYLES.find((s) => !usedStyles.has(s.id)) || MERCHANT_STYLES[0];
    const id = `p_${crypto.randomBytes(4).toString('hex')}`;
    const token = crypto.randomBytes(12).toString('hex');

    const player = {
      id,
      token,
      socketId,
      userId: userInfo?.id || null,
      isMember: Boolean(userInfo?.id),
      name: String(name || 'พ่อค้า').trim().slice(0, 20) || 'พ่อค้า',
      isBot,
      connected: true,
      style,
      gold: 50,
      hand: [],
      stand: [], // cards that passed into market stand
      bag: [],
      bagSealed: false,
      declaration: null, // { goodId, count }
      inspectedStatus: null, // null | 'passed' | 'truth' | 'caught'
    };

    this.players.push(player);
    this.addLog(`${player.name}${isBot ? ' (บอท)' : ''} เข้าร่วมห้อง`, 'system');
    return player;
  }

  addBot() {
    const usedNames = new Set(this.players.map((p) => p.name));
    const botName = BOT_NAMES.find((n) => !usedNames.has(n)) || `บอทพ่อค้า ${this.players.length + 1}`;
    return this.addPlayer(botName, null, true);
  }

  removePlayer(playerId) {
    if (this.phase !== PHASES.LOBBY) return false;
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
    if (!p.name.includes('(บอท)')) {
      p.name = `${p.name} (บอท)`;
    }
    this.addLog(`${p.name} ออกจากเกม — บอท AI เข้ามาเล่นแทนต่อ`, 'system');

    if (this.hostId === playerId) {
      const nextHuman = this.players.find((pl) => !pl.isBot && pl.connected);
      this.hostId = nextHuman ? nextHuman.id : (this.players[0]?.id || null);
    }

    const anyHumanLeft = this.players.some((pl) => !pl.isBot);
    return { roomEmpty: !anyHumanLeft };
  }

  getPlayer(playerId) {
    return this.players.find((p) => p.id === playerId) || null;
  }

  getPlayerByToken(token) {
    return this.players.find((p) => p.token === token) || null;
  }

  getPlayerBySocket(socketId) {
    return this.players.find((p) => p.socketId === socketId) || null;
  }

  getSheriff() {
    return this.players[this.sheriffIndex] || null;
  }

  getMerchants() {
    const sheriff = this.getSheriff();
    return this.players.filter((p) => p.id !== sheriff?.id);
  }

  drawFromDeck() {
    if (this.deck.length === 0) {
      const recycle = [];
      if (this.discardLeft.length > 1) {
        recycle.push(...this.discardLeft.splice(0, this.discardLeft.length - 1));
      }
      if (this.discardRight.length > 1) {
        recycle.push(...this.discardRight.splice(0, this.discardRight.length - 1));
      }
      if (recycle.length === 0) {
        // Fallback if both piles only have 1 card
        recycle.push(...this.discardLeft.splice(0), ...this.discardRight.splice(0));
      }
      this.deck = shuffle(recycle);
      this.addLog('สับกองทิ้งกลับเข้ากองจั่วใหม่', 'system');
    }
    return this.deck.pop() || null;
  }

  startGame(requesterId) {
    if (requesterId !== this.hostId) {
      throw new Error('เฉพาะหัวหน้าห้องเท่านั้นที่เริ่มเกมได้');
    }
    if (this.players.length < 3 || this.players.length > 5) {
      throw new Error('ต้องมีผู้เล่น 3 ถึง 5 คนจึงจะเริ่มเกมได้');
    }

    this._resultsRecorded = false;
    this.deck = createDeck();
    this.discardLeft = [];
    this.discardRight = [];

    // 5 face-up cards in each discard pile
    for (let i = 0; i < 5; i++) {
      this.discardLeft.push(this.drawFromDeck());
      this.discardRight.push(this.drawFromDeck());
    }

    // Reset players & deal 6 cards
    for (const p of this.players) {
      p.gold = 50;
      p.hand = [];
      p.stand = [];
      p.bag = [];
      p.bagSealed = false;
      p.declaration = null;
      p.inspectedStatus = null;
      for (let i = 0; i < 6; i++) {
        p.hand.push(this.drawFromDeck());
      }
    }

    // Standard rounds: 3 players -> 3x each (9 rounds), 4-5 players -> 2x each (8 or 10 rounds)
    const sheriffTurnsEach = this.players.length === 3 ? 3 : 2;
    this.totalRounds = this.players.length * sheriffTurnsEach;
    this.round = 1;
    this.sheriffIndex = Math.floor(Math.random() * this.players.length);
    this.finalScores = null;

    this.addLog(`เริ่มเกมผู้ตรวจการแห่งนอตทิงแฮม! ทั้งหมด ${this.totalRounds} รอบ`, 'highlight');
    this.startRoundPhases();
  }

  startRoundPhases() {
    const sheriff = this.getSheriff();
    this.lastInspectionResult = null;
    this.roundSummary = null;
    this.currentBribe = null;
    this.currentDemand = null;
    this.activeMerchantId = null;

    for (const p of this.players) {
      p.bag = [];
      p.bagSealed = false;
      p.declaration = null;
      p.inspectedStatus = null;
    }

    // Clockwise order starting left of Sheriff
    this.marketOrder = [];
    for (let offset = 1; offset < this.players.length; offset++) {
      const idx = (this.sheriffIndex + offset) % this.players.length;
      this.marketOrder.push(this.players[idx].id);
    }
    this.marketTurnIndex = 0;
    this.phase = PHASES.MARKET;
    this.initMarketTurn();
    this.addLog(`รอบที่ ${this.round}/${this.totalRounds} — ${sheriff.name} เป็นผู้ตรวจการ!`, 'highlight');
  }

  initMarketTurn() {
    if (this.marketTurnIndex >= this.marketOrder.length) {
      this.marketState = null;
      this.phase = PHASES.LOAD_BAG;
      this.addLog('เข้าสู่ช่วงจัดสินค้าใส่ถุง พ่อค้าทุกคนเลือกสินค้า 1–5 ชิ้น', 'info');
      return;
    }
    const playerId = this.marketOrder[this.marketTurnIndex];
    this.marketState = {
      playerId,
      step: 'select', // 'select' -> 'draw' -> 'drop'
      pendingDiscards: [],
      cardsToDraw: 0,
    };
  }

  marketSkip(playerId) {
    if (this.phase !== PHASES.MARKET || this.marketState?.playerId !== playerId) {
      throw new Error('ไม่ใช่ตาแลกเปลี่ยนการ์ดของคุณ');
    }
    if (this.marketState.step !== 'select') {
      throw new Error('คุณเลือกการ์ดทิ้งไปแล้ว กรุณาจั่วและทิ้งให้เสร็จ');
    }
    const p = this.getPlayer(playerId);
    this.addLog(`${p.name} ข้ามตลาด (ไม่แลกเปลี่ยนการ์ด)`, 'info');
    this.marketTurnIndex++;
    this.initMarketTurn();
  }

  marketSelectDiscards(playerId, cardUids) {
    if (this.phase !== PHASES.MARKET || this.marketState?.playerId !== playerId) {
      throw new Error('ไม่ใช่ตาแลกเปลี่ยนการ์ดของคุณ');
    }
    if (this.marketState.step !== 'select') {
      throw new Error('ขั้นตอนไม่ถูกต้อง');
    }
    const p = this.getPlayer(playerId);
    const uniqueUids = [...new Set(cardUids || [])];
    if (uniqueUids.length === 0) {
      return this.marketSkip(playerId);
    }
    if (uniqueUids.length > 5) {
      throw new Error('แลกเปลี่ยนได้สูงสุด 5 ใบต่อรอบ');
    }

    const picked = [];
    for (const uid of uniqueUids) {
      const idx = p.hand.findIndex((c) => c.uid === uid);
      if (idx === -1) throw new Error('ไม่พบการ์ดในมือ');
      picked.push(p.hand.splice(idx, 1)[0]);
    }

    this.marketState.pendingDiscards = picked;
    this.marketState.cardsToDraw = picked.length;
    this.marketState.step = 'draw';
  }

  marketDraw(playerId, source) {
    if (this.phase !== PHASES.MARKET || this.marketState?.playerId !== playerId) {
      throw new Error('ไม่ใช่ตาแลกเปลี่ยนการ์ดของคุณ');
    }
    if (this.marketState.step !== 'draw' || this.marketState.cardsToDraw <= 0) {
      throw new Error('ยังไม่ได้อยู่ในขั้นตอนจั่วการ์ด');
    }
    const p = this.getPlayer(playerId);
    let card = null;
    if (source === 'left') {
      if (this.discardLeft.length === 0) throw new Error('กองทิ้งซ้ายว่างอยู่');
      card = this.discardLeft.pop();
    } else if (source === 'right') {
      if (this.discardRight.length === 0) throw new Error('กองทิ้งขวาว่างอยู่');
      card = this.discardRight.pop();
    } else {
      card = this.drawFromDeck();
    }
    if (!card) throw new Error('ไม่เหลือการ์ดให้จั่ว');

    p.hand.push(card);
    this.marketState.cardsToDraw--;

    if (this.marketState.cardsToDraw === 0) {
      this.marketState.step = 'drop';
    }
    return card;
  }

  marketDropDiscards(playerId, pile) {
    if (this.phase !== PHASES.MARKET || this.marketState?.playerId !== playerId) {
      throw new Error('ไม่ใช่ตาแลกเปลี่ยนการ์ดของคุณ');
    }
    if (this.marketState.step !== 'drop') {
      throw new Error('กรุณาจั่วการ์ดให้ครบก่อนวางการ์ดทิ้ง');
    }
    const p = this.getPlayer(playerId);
    const targetPile = pile === 'right' ? this.discardRight : this.discardLeft;
    const count = this.marketState.pendingDiscards.length;
    for (const c of this.marketState.pendingDiscards) {
      targetPile.push(c);
    }
    this.addLog(
      `${p.name} แลกเปลี่ยนการ์ด ${count} ใบ (ทิ้งลงกอง${pile === 'right' ? 'ขวา' : 'ซ้าย'})`,
      'info'
    );
    this.marketTurnIndex++;
    this.initMarketTurn();
  }

  loadBag(playerId, cardUids) {
    if (this.phase !== PHASES.LOAD_BAG) {
      throw new Error('ไม่ได้อยู่ในช่วงจัดสินค้าใส่ถุง');
    }
    const sheriff = this.getSheriff();
    if (playerId === sheriff.id) {
      throw new Error('ผู้ตรวจการไม่ต้องจัดถุงสินค้า');
    }
    const p = this.getPlayer(playerId);
    if (!p || p.bagSealed) {
      throw new Error('คุณปิดถุงสินค้าไปแล้ว');
    }
    const uniqueUids = [...new Set(cardUids || [])];
    if (uniqueUids.length < 1 || uniqueUids.length > 5) {
      throw new Error('ต้องใส่สินค้าในถุงอย่างน้อย 1 ชิ้น และไม่เกิน 5 ชิ้น');
    }

    const bagCards = [];
    for (const uid of uniqueUids) {
      const idx = p.hand.findIndex((c) => c.uid === uid);
      if (idx === -1) throw new Error('ไม่พบการ์ดในมือ');
      bagCards.push(p.hand.splice(idx, 1)[0]);
    }
    p.bag = bagCards;
    p.bagSealed = true;
    this.addLog(`${p.name} ปิดถุงสินค้าเรียบร้อยแล้ว (${bagCards.length} ชิ้น)`, 'info');

    // Check if all merchants sealed their bags
    const allSealed = this.getMerchants().every((m) => m.bagSealed);
    if (allSealed) {
      this.phase = PHASES.DECLARATION;
      this.addLog('พ่อค้าทุกคนปิดถุงครบแล้ว! เข้าสู่ช่วงประกาศสินค้า', 'highlight');
    }
  }

  declareGoods(playerId, goodId) {
    if (this.phase !== PHASES.DECLARATION) {
      throw new Error('ไม่ได้อยู่ในช่วงประกาศสินค้า');
    }
    if (!LEGAL_GOOD_IDS.includes(goodId)) {
      throw new Error('สามารถประกาศได้เฉพาะสินค้าถูกกฎหมายเท่านั้น (แอปเปิ้ล, ชีส, ขนมปัง, ไก่)');
    }
    const p = this.getPlayer(playerId);
    if (!p || p.id === this.getSheriff().id) {
      throw new Error('ผู้ตรวจการไม่ต้องประกาศสินค้า');
    }
    if (p.declaration) {
      throw new Error('คุณประกาศสินค้าไปแล้ว');
    }
    p.declaration = {
      goodId,
      count: p.bag.length,
    };
    const goodInfo = GOODS[goodId];
    this.addLog(
      `${p.name} ประกาศว่า: "${goodInfo.name} ${p.bag.length} ชิ้น" ${goodInfo.emoji}`,
      'declaration'
    );

    const allDeclared = this.getMerchants().every((m) => m.declaration !== null);
    if (allDeclared) {
      this.phase = PHASES.INSPECTION;
      this.selectNextActiveMerchant();
      this.addLog('เข้าสู่ช่วงตรวจค้นและเจรจาติดสินบน!', 'highlight');
    }
  }

  selectNextActiveMerchant() {
    const nextId = this.marketOrder.find((id) => {
      const m = this.getPlayer(id);
      return m && m.inspectedStatus === null;
    });
    this.activeMerchantId = nextId || null;
    this.currentBribe = null;
    this.currentDemand = null;
  }

  selectMerchantToInspect(sheriffId, merchantId) {
    if (this.phase !== PHASES.INSPECTION) throw new Error('ไม่ได้อยู่ในช่วงตรวจค้น');
    if (this.getSheriff().id !== sheriffId) throw new Error('เฉพาะผู้ตรวจการเท่านั้น');
    const m = this.getPlayer(merchantId);
    if (!m || m.id === sheriffId || m.inspectedStatus !== null) {
      throw new Error('ไม่สามารถเลือกพ่อค้าคนนี้ได้');
    }
    this.activeMerchantId = merchantId;
    this.currentBribe = null;
    this.currentDemand = null;
  }

  offerBribe(merchantId, { gold = 0, promisedStandGoods = {}, note = '' }) {
    if (this.phase !== PHASES.INSPECTION) throw new Error('ไม่ได้อยู่ในช่วงเจรจา');
    if (this.activeMerchantId !== merchantId) {
      throw new Error('ยังไม่ถึงคิวเจรจาของคุณ');
    }
    const m = this.getPlayer(merchantId);
    const bribeGold = Math.max(0, Math.floor(Number(gold) || 0));
    if (bribeGold > m.gold) {
      throw new Error(`คุณมีเงินไม่พอ (มี ${m.gold} เหรียญ)`);
    }

    // Validate promised stand goods
    const cleanStandGoods = {};
    let totalGoodsPromised = 0;
    for (const gId of LEGAL_GOOD_IDS) {
      const qty = Math.max(0, Math.floor(Number(promisedStandGoods?.[gId]) || 0));
      if (qty > 0) {
        const ownedCount = m.stand.filter((c) => c.goodId === gId).length;
        if (qty > ownedCount) {
          throw new Error(`คุณมี ${GOODS[gId].name} บนแผงไม่พอ (มี ${ownedCount} ชิ้น)`);
        }
        cleanStandGoods[gId] = qty;
        totalGoodsPromised += qty;
      }
    }

    if (bribeGold === 0 && totalGoodsPromised === 0 && !String(note).trim()) {
      throw new Error('กรุณาระบุจำนวนเหรียญ สินค้า หรือข้อความเสนอสินบน');
    }

    this.currentBribe = {
      fromId: m.id,
      fromName: m.name,
      gold: bribeGold,
      promisedStandGoods: cleanStandGoods,
      note: String(note || '').trim().slice(0, 140),
      status: 'pending',
    };

    const parts = [];
    if (bribeGold > 0) parts.push(`${bribeGold} เหรียญทอง`);
    for (const [gId, qty] of Object.entries(cleanStandGoods)) {
      parts.push(`${GOODS[gId].name} ${qty} ชิ้น`);
    }
    const offerText = parts.length > 0 ? parts.join(' + ') : 'ข้อตกลงปากเปล่า';
    this.addLog(`💰 ${m.name} เสนอสินบน: ${offerText}${this.currentBribe.note ? ` ("${this.currentBribe.note}")` : ''}`, 'bribe');
  }

  demandBribe(sheriffId, { gold = 0, note = '' }) {
    if (this.phase !== PHASES.INSPECTION) throw new Error('ไม่ได้อยู่ในช่วงเจรจา');
    if (this.getSheriff().id !== sheriffId) throw new Error('เฉพาะผู้ตรวจการเท่านั้น');
    const m = this.getPlayer(this.activeMerchantId);
    if (!m) throw new Error('ไม่มีพ่อค้าที่กำลังเจรจา');

    const demandGold = Math.max(0, Math.floor(Number(gold) || 0));
    this.currentDemand = {
      fromSheriffId: sheriffId,
      toMerchantId: m.id,
      gold: demandGold,
      note: String(note || '').trim().slice(0, 140),
    };
    this.addLog(
      `⚖️ ผู้ตรวจการเรียกร้องสินบนจาก ${m.name}: ${demandGold} เหรียญทอง${this.currentDemand.note ? ` ("${this.currentDemand.note}")` : ''}`,
      'bribe'
    );
  }

  resolveMerchantPass(sheriffId, merchantId, acceptBribe = false) {
    if (this.phase !== PHASES.INSPECTION) throw new Error('ไม่ได้อยู่ในช่วงตรวจค้น');
    const sheriff = this.getSheriff();
    if (sheriff.id !== sheriffId) throw new Error('เฉพาะผู้ตรวจการเท่านั้น');
    const m = this.getPlayer(merchantId || this.activeMerchantId);
    if (!m || m.id === sheriff.id || m.inspectedStatus !== null) {
      throw new Error('พ่อค้าคนนี้ได้รับการตัดสินไปแล้ว');
    }

    let bribePaidGold = 0;
    const bribePaidGoods = [];

    if (acceptBribe && this.currentBribe && this.currentBribe.fromId === m.id) {
      bribePaidGold = Math.min(m.gold, this.currentBribe.gold);
      m.gold -= bribePaidGold;
      sheriff.gold += bribePaidGold;

      for (const [gId, qty] of Object.entries(this.currentBribe.promisedStandGoods || {})) {
        for (let i = 0; i < qty; i++) {
          const idx = m.stand.findIndex((c) => c.goodId === gId);
          if (idx !== -1) {
            const moved = m.stand.splice(idx, 1)[0];
            sheriff.stand.push(moved);
            bribePaidGoods.push(moved);
          }
        }
      }
    }

    // Move all bag cards to merchant's stand (contraband remains secret to others)
    const bagCount = m.bag.length;
    m.stand.push(...m.bag);
    m.bag = [];
    m.inspectedStatus = 'passed';

    this.lastInspectionResult = {
      type: 'passed',
      merchantId: m.id,
      merchantName: m.name,
      sheriffName: sheriff.name,
      declaration: m.declaration,
      bagCount,
      bribePaidGold,
      bribePaidGoods: bribePaidGoods.map((c) => c.goodId),
      timestamp: Date.now(),
    };

    const bribeNote =
      bribePaidGold > 0 || bribePaidGoods.length > 0
        ? ` (รับสินบน ${bribePaidGold} เหรียญ${bribePaidGoods.length ? ` + สินค้า ${bribePaidGoods.length} ชิ้น` : ''})`
        : ' (ไม่รับสินบน)';

    this.addLog(`✅ ผู้ตรวจการปล่อย ${m.name} ผ่านเข้าเมือง${bribeNote}`, 'pass');
    this.advanceAfterMerchantResolution();
  }

  resolveMerchantInspect(sheriffId, merchantId) {
    if (this.phase !== PHASES.INSPECTION) throw new Error('ไม่ได้อยู่ในช่วงตรวจค้น');
    const sheriff = this.getSheriff();
    if (sheriff.id !== sheriffId) throw new Error('เฉพาะผู้ตรวจการเท่านั้น');
    const m = this.getPlayer(merchantId || this.activeMerchantId);
    if (!m || m.id === sheriff.id || m.inspectedStatus !== null) {
      throw new Error('พ่อค้าคนนี้ได้รับการตัดสินไปแล้ว');
    }

    const declaredGoodId = m.declaration.goodId;
    const bagSnapshot = [...m.bag];
    const matched = bagSnapshot.filter((c) => c.goodId === declaredGoodId);
    const confiscated = bagSnapshot.filter((c) => c.goodId !== declaredGoodId);

    if (confiscated.length === 0) {
      // Merchant told the TRUTH! Sheriff pays penalty of all cards in bag
      const rawPenalty = matched.reduce((sum, c) => sum + c.penalty, 0);
      const actualPaid = Math.min(sheriff.gold, rawPenalty);
      sheriff.gold -= actualPaid;
      m.gold += actualPaid;
      m.stand.push(...matched);
      m.bag = [];
      m.inspectedStatus = 'truth';

      this.lastInspectionResult = {
        type: 'truth',
        merchantId: m.id,
        merchantName: m.name,
        sheriffName: sheriff.name,
        declaration: m.declaration,
        cards: bagSnapshot,
        matched,
        confiscated: [],
        penaltyPaid: actualPaid,
        timestamp: Date.now(),
      };

      this.addLog(
        `😇 เปิดถุง ${m.name}: พูดความจริงทั้งหมด! ผู้ตรวจการต้องจ่ายค่าชดเชย ${actualPaid} เหรียญทอง`,
        'truth'
      );
    } else {
      // Merchant LIED! Confiscate non-matching cards, merchant pays penalty
      const rawPenalty = confiscated.reduce((sum, c) => sum + c.penalty, 0);
      const actualPaid = Math.min(m.gold, rawPenalty);
      m.gold -= actualPaid;
      sheriff.gold += actualPaid;

      // Matched legal goods still pass to stand
      m.stand.push(...matched);
      // Confiscated cards go to discard piles
      confiscated.forEach((c, idx) => {
        if (idx % 2 === 0) this.discardLeft.push(c);
        else this.discardRight.push(c);
      });
      m.bag = [];
      m.inspectedStatus = 'caught';

      this.lastInspectionResult = {
        type: 'caught',
        merchantId: m.id,
        merchantName: m.name,
        sheriffName: sheriff.name,
        declaration: m.declaration,
        cards: bagSnapshot,
        matched,
        confiscated,
        penaltyPaid: actualPaid,
        timestamp: Date.now(),
      };

      this.addLog(
        `🚨 เปิดถุง ${m.name}: จับได้ว่าลักลอบ! ถูกยึด ${confiscated.length} ชิ้น และเสียค่าปรับ ${actualPaid} เหรียญทอง`,
        'caught'
      );
    }

    this.advanceAfterMerchantResolution();
  }

  advanceAfterMerchantResolution() {
    this.currentBribe = null;
    this.currentDemand = null;

    const remaining = this.getMerchants().filter((m) => m.inspectedStatus === null);
    if (remaining.length > 0) {
      this.selectNextActiveMerchant();
    } else {
      this.activeMerchantId = null;
      this.phase = PHASES.ROUND_END;
      this.roundSummary = {
        round: this.round,
        totalRounds: this.totalRounds,
        sheriffName: this.getSheriff().name,
      };
      this.addLog(`จบรอบที่ ${this.round}/${this.totalRounds}`, 'highlight');
    }
  }

  proceedNextRound(requesterId) {
    if (this.phase !== PHASES.ROUND_END) throw new Error('ยังไม่ถึงช่วงจบรอบ');
    // Allow host or sheriff to click next round
    if (requesterId !== this.hostId && requesterId !== this.getSheriff().id) {
      throw new Error('รอหัวหน้าห้องหรือผู้ตรวจการกดเริ่มรอบถัดไป');
    }

    if (this.round >= this.totalRounds) {
      this.finishGame();
      return;
    }

    // Replenish every player's hand back to 6 cards
    for (const p of this.players) {
      while (p.hand.length < 6) {
        const c = this.drawFromDeck();
        if (!c) break;
        p.hand.push(c);
      }
    }

    this.round++;
    this.sheriffIndex = (this.sheriffIndex + 1) % this.players.length;
    this.startRoundPhases();
  }

  finishGame() {
    this.phase = PHASES.GAME_OVER;

    // Calculate King & Queen bonuses for each legal good
    const bonusesByPlayer = {};
    const kingQueenDetails = {};
    for (const p of this.players) {
      bonusesByPlayer[p.id] = 0;
    }

    for (const goodId of LEGAL_GOOD_IDS) {
      const good = GOODS[goodId];
      const counts = this.players.map((p) => ({
        playerId: p.id,
        playerName: p.name,
        count: p.stand.filter((c) => c.goodId === goodId).length,
      }));
      counts.sort((a, b) => b.count - a.count);

      const detail = { goodId, goodName: good.name, kings: [], queens: [] };
      const maxCount = counts[0]?.count || 0;

      if (maxCount > 0) {
        const kings = counts.filter((c) => c.count === maxCount);
        if (kings.length === 1) {
          bonusesByPlayer[kings[0].playerId] += good.kingBonus;
          detail.kings.push({ ...kings[0], bonus: good.kingBonus });

          const remaining = counts.filter((c) => c.count < maxCount && c.count > 0);
          if (remaining.length > 0) {
            const secondCount = remaining[0].count;
            const queens = remaining.filter((c) => c.count === secondCount);
            const splitQueen = Math.floor(good.queenBonus / queens.length);
            for (const q of queens) {
              bonusesByPlayer[q.playerId] += splitQueen;
              detail.queens.push({ ...q, bonus: splitQueen });
            }
          }
        } else {
          // Tie for King: split King + Queen bonus evenly, no Queen awarded
          const splitKing = Math.floor((good.kingBonus + good.queenBonus) / kings.length);
          for (const k of kings) {
            bonusesByPlayer[k.playerId] += splitKing;
            detail.kings.push({ ...k, bonus: splitKing });
          }
        }
      }
      kingQueenDetails[goodId] = detail;
    }

    const rankings = this.players.map((p) => {
      const legalCards = p.stand.filter((c) => c.type === 'legal');
      const contrabandCards = p.stand.filter((c) => c.type === 'contraband');
      const legalValue = legalCards.reduce((s, c) => s + c.value, 0);
      const contrabandValue = contrabandCards.reduce((s, c) => s + c.value, 0);
      const bonus = bonusesByPlayer[p.id] || 0;
      const total = p.gold + legalValue + contrabandValue + bonus;

      return {
        playerId: p.id,
        name: p.name,
        style: p.style,
        isBot: p.isBot,
        gold: p.gold,
        legalCount: legalCards.length,
        legalValue,
        contrabandCount: contrabandCards.length,
        contrabandValue,
        contrabandCards: contrabandCards.map((c) => c.goodId),
        bonus,
        total,
      };
    });

    rankings.sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.legalCount !== a.legalCount) return b.legalCount - a.legalCount;
      return b.contrabandCount - a.contrabandCount;
    });

    this.finalScores = {
      rankings,
      kingQueenDetails,
      winner: rankings[0],
    };

    this.addLog(`🏆 จบเกม! ผู้ชนะคือ ${rankings[0].name} ด้วยคะแนน ${rankings[0].total} แต้ม!`, 'highlight');

    if (!this._resultsRecorded && typeof this.onGameOver === 'function') {
      this._resultsRecorded = true;
      this.onGameOver(this);
    }
  }

  restartToLobby(requesterId) {
    if (requesterId !== this.hostId) {
      throw new Error('เฉพาะหัวหน้าห้องเท่านั้นที่รีเซ็ตเกมได้');
    }
    this.phase = PHASES.LOBBY;
    this.round = 0;
    this.finalScores = null;
    this.lastInspectionResult = null;
    this.roundSummary = null;
    this.addLog('กลับสู่ห้องรอเล่นเพื่อเริ่มเกมใหม่', 'system');
  }

  getResultsForStats() {
    if (!this.finalScores?.rankings?.length) return [];
    const winnerId = this.finalScores.rankings[0].playerId;
    const out = [];
    for (const r of this.finalScores.rankings) {
      const player = this.getPlayer(r.playerId);
      if (!player || !player.userId || player.isBot) continue;
      out.push({
        userId: player.userId,
        playerId: player.id,
        isWin: r.playerId === winnerId,
        score: r.total,
        gold: r.gold,
        extra: {},
      });
    }
    return out;
  }

  destroy() {
    // Sheriff has no background timers to clear
  }

  /**
   * Build sanitized state for a specific player (hides other players' hands, bags, and contraband)
   */
  getStateForPlayer(viewerId) {
    const sheriff = this.getSheriff();
    const isGameOver = this.phase === PHASES.GAME_OVER;

    const playersView = this.players.map((p) => {
      const isMe = p.id === viewerId;
      const legalStandCounts = { apple: 0, cheese: 0, bread: 0, chicken: 0 };
      const contrabandStand = [];
      for (const c of p.stand) {
        if (c.type === 'legal') legalStandCounts[c.goodId]++;
        else contrabandStand.push(c);
      }

      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        isMember: p.isMember,
        connected: p.connected,
        style: p.style,
        gold: p.gold,
        isHost: p.id === this.hostId,
        isSheriff: sheriff?.id === p.id,
        handCount: p.hand.length,
        hand: isMe ? p.hand : undefined,
        bagCount: p.bag.length,
        bag: isMe ? p.bag : undefined,
        bagSealed: p.bagSealed,
        declaration: p.declaration,
        inspectedStatus: p.inspectedStatus,
        legalStandCounts,
        contrabandCount: contrabandStand.length,
        contrabandCards: isMe || isGameOver ? contrabandStand : undefined,
      };
    });

    return {
      code: this.code,
      gameId: this.gameId,
      gameName: this.gameName,
      roomName: this.roomName,
      phase: this.phase,
      hostId: this.hostId,
      round: this.round,
      totalRounds: this.totalRounds,
      sheriffId: sheriff?.id || null,
      deckCount: this.deck.length,
      discardLeftTop: this.discardLeft[this.discardLeft.length - 1] || null,
      discardLeftCount: this.discardLeft.length,
      discardRightTop: this.discardRight[this.discardRight.length - 1] || null,
      discardRightCount: this.discardRight.length,
      marketState: this.marketState
        ? {
            playerId: this.marketState.playerId,
            step: this.marketState.step,
            cardsToDraw: this.marketState.cardsToDraw,
            pendingDiscardCount: this.marketState.pendingDiscards.length,
          }
        : null,
      activeMerchantId: this.activeMerchantId,
      currentBribe: this.currentBribe,
      currentDemand: this.currentDemand,
      lastInspectionResult: this.lastInspectionResult,
      roundSummary: this.roundSummary,
      finalScores: this.finalScores,
      players: playersView,
      chat: this.chat.slice(-40),
      log: this.log.slice(-30),
    };
  }
}

module.exports = {
  GameRoom,
  generateRoomCode,
};
