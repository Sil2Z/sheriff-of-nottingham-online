const { GOODS, LEGAL_GOOD_IDS, PHASES } = require('./gameData');

const BOT_QUIPS = {
  honest: [
    'ของแท้แน่นอนครับท่านผู้ตรวจการ เปิดดูได้เลย!',
    'ผมพ่อค้าสุจริต ไม่เคยขนของเถื่อนเลยนะ',
    'ถ้าเปิดตรวจแล้วเจอของแท้ อย่าลืมจ่ายค่าปรับให้ผมด้วยล่ะ!',
  ],
  smuggle: [
    'ช่วยปล่อยผ่านเถอะครับท่าน ผมมีสินน้ำใจให้เล็กน้อย',
    'ไม่มีอะไรน่าสงสัยเลยครับ แค่ของธรรมดาๆ เอง',
    'วันนี้รีบเข้าเมืองครับ ถือว่าช่วยกันนะท่าน',
  ],
  sheriffInspect: [
    'ท่าทางมีพิรุธนัก! เปิดถุงให้ข้าดูเดี๋ยวนี้!',
    'ข้าไม่เชื่อคำพูดเจ้าหรอก ขอตรวจหน่อย!',
    'ถุงหนักแปลกๆ นะ... เปิดดูซิ!',
  ],
  sheriffPass: [
    'เอาเถอะ เห็นแก่ความซื่อสัตย์ (หรือสินบน) ข้าปล่อยผ่าน!',
    'ผ่านไปได้ แต่อย่าให้ข้าจับได้รอบหน้านะ!',
  ],
};

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Check if any bot needs to act in the room and perform one natural step.
 * Returns true if an action was taken (so the server broadcasts updated state).
 */
function runBotStep(room) {
  if (!room || room.phase === PHASES.LOBBY || room.phase === PHASES.GAME_OVER) {
    return false;
  }

  // 1. MARKET PHASE
  if (room.phase === PHASES.MARKET && room.marketState) {
    const bot = room.getPlayer(room.marketState.playerId);
    if (!bot || !bot.isBot) return false;

    if (room.marketState.step === 'select') {
      // Keep contraband and most abundant legal good; discard up to 2 weakest legal goods
      const counts = {};
      for (const c of bot.hand) {
        if (c.type === 'legal') counts[c.goodId] = (counts[c.goodId] || 0) + 1;
      }
      const bestLegal = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
      const discards = bot.hand
        .filter((c) => c.type === 'legal' && c.goodId !== bestLegal)
        .slice(0, 2);

      if (discards.length === 0 || Math.random() < 0.35) {
        room.marketSkip(bot.id);
      } else {
        room.marketSelectDiscards(bot.id, discards.map((c) => c.uid));
      }
      return true;
    }

    if (room.marketState.step === 'draw') {
      // Draw from discard if top card is contraband or matches best legal, else deck
      const leftTop = room.discardLeft[room.discardLeft.length - 1];
      const rightTop = room.discardRight[room.discardRight.length - 1];
      if (leftTop && leftTop.type === 'contraband' && Math.random() < 0.6) {
        room.marketDraw(bot.id, 'left');
      } else if (rightTop && rightTop.type === 'contraband' && Math.random() < 0.6) {
        room.marketDraw(bot.id, 'right');
      } else {
        room.marketDraw(bot.id, 'deck');
      }
      return true;
    }

    if (room.marketState.step === 'drop') {
      room.marketDropDiscards(bot.id, Math.random() < 0.5 ? 'left' : 'right');
      return true;
    }
  }

  // 2. LOAD BAG PHASE
  if (room.phase === PHASES.LOAD_BAG) {
    const unsealedBot = room.getMerchants().find((m) => m.isBot && !m.bagSealed);
    if (!unsealedBot) return false;

    const contraband = unsealedBot.hand.filter((c) => c.type === 'contraband');
    const legal = unsealedBot.hand.filter((c) => c.type === 'legal');

    // Group legal cards by goodId
    const byGood = {};
    for (const c of legal) {
      byGood[c.goodId] = byGood[c.goodId] || [];
      byGood[c.goodId].push(c);
    }
    const sortedLegalGroups = Object.values(byGood).sort((a, b) => b.length - a.length);
    const bestGroup = sortedLegalGroups[0] || [];

    let chosen = [];
    const wantSmuggle = contraband.length > 0 && Math.random() < 0.55;

    if (wantSmuggle) {
      // Mix 1-2 contraband with best legal group
      chosen.push(...contraband.slice(0, Math.min(2, contraband.length)));
      chosen.push(...bestGroup.slice(0, Math.max(0, 4 - chosen.length)));
    } else if (bestGroup.length > 0) {
      chosen.push(...bestGroup.slice(0, 5));
    } else {
      chosen.push(...unsealedBot.hand.slice(0, Math.min(3, unsealedBot.hand.length)));
    }

    if (chosen.length === 0 && unsealedBot.hand.length > 0) {
      chosen = [unsealedBot.hand[0]];
    }

    room.loadBag(unsealedBot.id, chosen.map((c) => c.uid));
    return true;
  }

  // 3. DECLARATION PHASE
  if (room.phase === PHASES.DECLARATION) {
    const undeclaredBot = room.getMerchants().find((m) => m.isBot && !m.declaration);
    if (!undeclaredBot) return false;

    // Pick the most frequent legal good in bag, or random legal good if all contraband
    const counts = {};
    for (const c of undeclaredBot.bag) {
      if (c.type === 'legal') counts[c.goodId] = (counts[c.goodId] || 0) + 1;
    }
    const bestLegal = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const declaredGood = bestLegal || pickRandom(LEGAL_GOOD_IDS);
    room.declareGoods(undeclaredBot.id, declaredGood);
    return true;
  }

  // 4. INSPECTION PHASE
  if (room.phase === PHASES.INSPECTION) {
    const sheriff = room.getSheriff();
    const activeMerchant = room.getPlayer(room.activeMerchantId);
    if (!activeMerchant) return false;

    // Case A: Active merchant is a BOT and Sheriff is HUMAN -> Bot offers a bribe if smuggling or demanded
    if (activeMerchant.isBot && !sheriff.isBot) {
      const hasContraband = activeMerchant.bag.some(
        (c) => c.goodId !== activeMerchant.declaration.goodId
      );

      if (room.currentDemand && room.currentDemand.toMerchantId === activeMerchant.id && !room.currentBribe) {
        const demanded = room.currentDemand.gold;
        if (hasContraband && demanded <= Math.min(activeMerchant.gold, 12)) {
          room.offerBribe(activeMerchant.id, {
            gold: demanded,
            note: 'ตกลงครับท่าน จ่ายให้ตามขอเลย!',
          });
          return true;
        } else if (hasContraband && activeMerchant.gold >= 4) {
          const counter = Math.min(activeMerchant.gold, Math.max(3, Math.floor(demanded * 0.6)));
          room.offerBribe(activeMerchant.id, {
            gold: counter,
            note: `ลดหน่อยนะครับท่าน ไหวแค่ ${counter} เหรียญ`,
          });
          return true;
        } else if (!hasContraband) {
          room.addChat(activeMerchant.id, pickRandom(BOT_QUIPS.honest));
          // Clear demand so bot doesn't loop
          room.currentDemand = null;
          return true;
        }
      }

      // Proactive bribe once if smuggling
      if (hasContraband && !room.currentBribe && !activeMerchant._botOfferedThisRound) {
        activeMerchant._botOfferedThisRound = true;
        const offerGold = Math.min(activeMerchant.gold, 3 + Math.floor(Math.random() * 5));
        if (offerGold > 0) {
          room.offerBribe(activeMerchant.id, {
            gold: offerGold,
            note: pickRandom(BOT_QUIPS.smuggle),
          });
          return true;
        }
      }
      return false;
    }

    // Case B: Sheriff is a BOT -> Wait slightly for human merchant to negotiate, or decide
    if (sheriff.isBot) {
      // If merchant is human and hasn't offered a bribe yet and bot hasn't waited, let's give human a chance via demand or wait
      if (!activeMerchant.isBot && !room.currentBribe && !room.currentDemand && !activeMerchant._botDemanded) {
        activeMerchant._botDemanded = true;
        const askGold = 4 + Math.floor(Math.random() * 5);
        room.demandBribe(sheriff.id, {
          gold: askGold,
          note: 'ส่งสินบนมาให้ข้าสักหน่อย แล้วข้าจะพิจารณาปล่อยผ่าน',
        });
        return true;
      }

      // If merchant is human and still hasn't responded to demand, wait for a few ticks
      if (!activeMerchant.isBot && !room.currentBribe) {
        activeMerchant._botWaitTicks = (activeMerchant._botWaitTicks || 0) + 1;
        if (activeMerchant._botWaitTicks < 5) {
          return false; // Give human ~7.5 seconds to offer bribe or ignore
        }
      }

      // Evaluate whether to accept bribe, pass, or inspect
      const bribe = room.currentBribe;
      const bagSize = activeMerchant.bag.length;

      if (bribe && bribe.fromId === activeMerchant.id) {
        const bribeValue =
          bribe.gold +
          Object.entries(bribe.promisedStandGoods || {}).reduce(
            (s, [gId, q]) => s + (GOODS[gId]?.value || 0) * q,
            0
          );
        // Accept generous bribes
        if (bribeValue >= 5 || (bribeValue >= 3 && Math.random() < 0.65)) {
          room.addChat(sheriff.id, pickRandom(BOT_QUIPS.sheriffPass));
          room.resolveMerchantPass(sheriff.id, activeMerchant.id, true);
          return true;
        }
      }

      // Higher chance to inspect large bags (4-5 cards) or random suspicion
      const inspectChance = bagSize >= 4 ? 0.58 : bagSize === 3 ? 0.42 : 0.25;
      if (Math.random() < inspectChance) {
        room.addChat(sheriff.id, pickRandom(BOT_QUIPS.sheriffInspect));
        room.resolveMerchantInspect(sheriff.id, activeMerchant.id);
      } else {
        room.addChat(sheriff.id, pickRandom(BOT_QUIPS.sheriffPass));
        room.resolveMerchantPass(sheriff.id, activeMerchant.id, Boolean(bribe));
      }
      return true;
    }
  }

  return false;
}

module.exports = { runBotStep };
