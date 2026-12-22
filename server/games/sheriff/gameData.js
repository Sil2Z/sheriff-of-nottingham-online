/**
 * Game Data & Constants for Sheriff of Nottingham (ผู้ตรวจการแห่งนอตทิงแฮม)
 * Standard Classic Rules (3-5 Players)
 */

const GOODS = {
  apple: {
    id: 'apple',
    name: 'แอปเปิ้ล',
    nameEn: 'Apples',
    type: 'legal',
    value: 2,
    penalty: 2,
    count: 48,
    kingBonus: 20,
    queenBonus: 10,
    emoji: '🍎',
    color: '#2e7d32',
    accent: '#ef5350',
  },
  cheese: {
    id: 'cheese',
    name: 'ชีส',
    nameEn: 'Cheese',
    type: 'legal',
    value: 3,
    penalty: 2,
    count: 36,
    kingBonus: 15,
    queenBonus: 10,
    emoji: '🧀',
    color: '#2e7d32',
    accent: '#fbc02d',
  },
  bread: {
    id: 'bread',
    name: 'ขนมปัง',
    nameEn: 'Bread',
    type: 'legal',
    value: 3,
    penalty: 2,
    count: 36,
    kingBonus: 15,
    queenBonus: 10,
    emoji: '🍞',
    color: '#2e7d32',
    accent: '#d89b52',
  },
  chicken: {
    id: 'chicken',
    name: 'ไก่',
    nameEn: 'Chickens',
    type: 'legal',
    value: 4,
    penalty: 2,
    count: 24,
    kingBonus: 10,
    queenBonus: 5,
    emoji: '🍗',
    color: '#2e7d32',
    accent: '#ff8a65',
  },
  pepper: {
    id: 'pepper',
    name: 'พริกไทย',
    nameEn: 'Pepper',
    type: 'contraband',
    value: 6,
    penalty: 4,
    count: 22,
    emoji: '🌶️',
    color: '#b71c1c',
    accent: '#ff5252',
  },
  mead: {
    id: 'mead',
    name: 'เหล้าน้ำผึ้ง',
    nameEn: 'Mead',
    type: 'contraband',
    value: 7,
    penalty: 4,
    count: 21,
    emoji: '🍯',
    color: '#b71c1c',
    accent: '#ffb300',
  },
  silk: {
    id: 'silk',
    name: 'ผ้าไหม',
    nameEn: 'Silk',
    type: 'contraband',
    value: 8,
    penalty: 4,
    count: 12,
    emoji: '🧣',
    color: '#b71c1c',
    accent: '#ab47bc',
  },
  crossbow: {
    id: 'crossbow',
    name: 'หน้าไม้',
    nameEn: 'Crossbow',
    type: 'contraband',
    value: 9,
    penalty: 4,
    count: 5,
    emoji: '🏹',
    color: '#b71c1c',
    accent: '#78909c',
  },
};

const LEGAL_GOOD_IDS = ['apple', 'cheese', 'bread', 'chicken'];
const CONTRABAND_IDS = ['pepper', 'mead', 'silk', 'crossbow'];

const MERCHANT_STYLES = [
  { id: 'red', name: 'พ่อค้าผ้าคลุมแดง', color: '#c62828', badge: '🔴' },
  { id: 'blue', name: 'พ่อค้าผ้าคลุมน้ำเงิน', color: '#1565c0', badge: '🔵' },
  { id: 'green', name: 'พ่อค้าผ้าคลุมเขียว', color: '#2e7d32', badge: '🟢' },
  { id: 'amber', name: 'พ่อค้าผ้าคลุมทอง', color: '#c67c00', badge: '🟡' },
  { id: 'purple', name: 'พ่อค้าผ้าคลุมม่วง', color: '#6a1b9a', badge: '🟣' },
];

const PHASES = {
  LOBBY: 'lobby',
  MARKET: 'market',
  LOAD_BAG: 'load_bag',
  DECLARATION: 'declaration',
  INSPECTION: 'inspection',
  ROUND_END: 'round_end',
  GAME_OVER: 'game_over',
};

const BOT_NAMES = [
  'บอทโรบิน',
  'บอทลิตเติ้ลจอห์น',
  'บอทแมเรียน',
  'บอทหลวงพ่อทัค',
  'บอทเจ้าชายจอห์น',
];

function createDeck() {
  const deck = [];
  let uid = 1;
  for (const good of Object.values(GOODS)) {
    for (let i = 0; i < good.count; i++) {
      deck.push({
        uid: `card_${uid++}`,
        goodId: good.id,
        type: good.type,
        value: good.value,
        penalty: good.penalty,
      });
    }
  }
  return shuffle(deck);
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
  GOODS,
  LEGAL_GOOD_IDS,
  CONTRABAND_IDS,
  MERCHANT_STYLES,
  PHASES,
  BOT_NAMES,
  createDeck,
  shuffle,
};
