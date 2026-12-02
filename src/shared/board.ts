// Board, deed and money data shared by the rules engine, the server and the 3D client.
// All money is stored in whole units of 1,000 soʻm; formatSom applies the multiplier exactly once.

export type SetId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K';
export type TileKind =
  | 'gate' | 'property' | 'station' | 'utility' | 'news' | 'post' | 'tax' | 'customs' | 'break' | 'toCustoms';

export interface Tile {
  id: number;
  label: string; // two-digit board ID, e.g. "07"
  name: string;
  kind: TileKind;
  set?: SetId;
  price?: number;
  tax?: number;
}

export interface SetInfo {
  id: SetId;
  district: string;
  color: string;
  rents: number[]; // levels 0..5
  upgrade: number;
  tiles: number[];
  emblem: string; // district silhouette shown on the tile and deed
}

export const START_CASH = 670;
export const GATE_PAY = 200;
export const CUSTOMS_FINE = 50;
export const STATION_PRICE = 200;
export const UTILITY_PRICE = 150;
export const STATION_RENT = [0, 25, 50, 100, 200];
export const UTILITY_MULT = [0, 4, 10];
export const MAX_LEVEL = 5;

// Bank loans: whole units, one open loan at a time, two per game.
export const LOAN_MIN = 10;
export const LOAN_MAX = 300;
export const LOAN_LIMIT = 2;
export const LOAN_MAX_LAPS = 3;
export const LOAN_RATE = 5; // % added per lap chosen
export const LOAN_PENALTY = 50; // % added when a loan is not repaid in time
/** What the player repays for a loan of `amount` over `laps` laps (5% per lap, rounded up). */
export const loanRepay = (amount: number, laps: number) => Math.floor((amount * (100 + LOAN_RATE * laps) + 99) / 100);
/** What the bank collects when the last lap ends unpaid: the loan plus 50%, rounded up. */
export const loanOverdue = (amount: number) => Math.floor((amount * (100 + LOAN_PENALTY) + 99) / 100);

// Sets are lettered clockwise from Caravan Gate.
export const SETS: Record<SetId, SetInfo> = {
  A: { id: 'A', district: 'Xiva', color: '#9a5b34', rents: [3, 15, 45, 90, 160, 240], upgrade: 50, tiles: [1, 3], emblem: 'carved column' },
  B: { id: 'B', district: 'Nukus', color: '#5f7787', rents: [5, 22, 65, 165, 255, 370], upgrade: 50, tiles: [4, 5], emblem: 'felt yurt' },
  C: { id: 'C', district: 'Rishton', color: '#2557b8', rents: [6, 30, 85, 240, 350, 500], upgrade: 50, tiles: [8, 10, 11], emblem: 'blue ceramic bowl' },
  D: { id: 'D', district: 'Qoʻqon', color: '#c0682a', rents: [10, 50, 150, 400, 560, 700], upgrade: 100, tiles: [13, 15, 16], emblem: 'copper ewer' },
  E: { id: 'E', district: 'Margʻilon', color: '#c23477', rents: [14, 70, 200, 500, 680, 850], upgrade: 100, tiles: [17, 19, 20], emblem: 'spool of atlas silk' },
  F: { id: 'F', district: 'Fargʻona', color: '#cf3a2c', rents: [16, 80, 225, 560, 740, 915], upgrade: 100, tiles: [21, 22, 23], emblem: 'brass astrolabe' },
  G: { id: 'G', district: 'Buxoro', color: '#d39b16', rents: [18, 90, 250, 620, 800, 980], upgrade: 150, tiles: [25, 27, 28], emblem: 'turquoise dome' },
  H: { id: 'H', district: 'Shahrisabz', color: '#4c8b36', rents: [22, 110, 320, 720, 900, 1100], upgrade: 150, tiles: [31, 32, 34], emblem: 'pomegranate tree' },
  I: { id: 'I', district: 'Samarqand', color: '#13979c', rents: [28, 140, 390, 850, 1050, 1250], upgrade: 200, tiles: [37, 38, 40], emblem: 'round non bread' },
  J: { id: 'J', district: 'Namangan', color: '#7c4bb0', rents: [32, 160, 440, 950, 1170, 1400], upgrade: 200, tiles: [41, 43, 44], emblem: 'tulip garden' },
  K: { id: 'K', district: 'Toshkent', color: '#3a3191', rents: [40, 180, 500, 1050, 1300, 1550], upgrade: 200, tiles: [45, 47], emblem: 'open book' },
};

const P = (id: number, name: string, set: SetId, price: number): Tile => ({ id, label: lbl(id), name, kind: 'property', set, price });
const T = (id: number, name: string, kind: TileKind, extra: Partial<Tile> = {}): Tile => ({ id, label: lbl(id), name, kind, ...extra });
function lbl(id: number) { return String(id).padStart(2, '0'); }

// 48 spaces: corners at 00, 12, 24, 36; eleven spaces along each side; a station in the middle of each side.
export const TILES: Tile[] = [
  T(0, 'Caravan Gate', 'gate'),
  P(1, 'Xiva Woodcarver', 'A', 60),
  T(2, 'Mahalla News', 'news'),
  P(3, 'Xiva Rug Stall', 'A', 60),
  P(4, 'Nukus Yurt Makers', 'B', 80),
  P(5, 'Nukus Art Museum', 'B', 90),
  T(6, 'Xiva Station', 'station', { price: STATION_PRICE }),
  T(7, 'Market Permit', 'tax', { tax: 200 }),
  P(8, 'Rishton Clay Yard', 'C', 100),
  T(9, 'Silk Road Post', 'post'),
  P(10, 'Rishton Glaze Studio', 'C', 100),
  P(11, 'Rishton Potters’ Row', 'C', 120),
  T(12, 'Customs Courtyard', 'customs'),
  P(13, 'Qoʻqon Saddle Shop', 'D', 140),
  T(14, 'Canal Waterworks', 'utility', { price: UTILITY_PRICE }),
  P(15, 'Qoʻqon Copper Lane', 'D', 140),
  P(16, 'Qoʻqon Workshop Court', 'D', 160),
  P(17, 'Margʻilon Dye House', 'E', 180),
  T(18, 'Buxoro Station', 'station', { price: STATION_PRICE }),
  P(19, 'Margʻilon Loom Lane', 'E', 180),
  P(20, 'Margʻilon Atlas Arcade', 'E', 200),
  P(21, 'Fargʻona Chinar Boulevard', 'F', 200),
  P(22, 'Fargʻona Grand Bazaar', 'F', 200),
  P(23, 'Fargʻona Astrolabe Square', 'F', 220),
  T(24, 'Choyxona Break', 'break'),
  P(25, 'Buxoro Embroidery Stall', 'G', 220),
  T(26, 'Silk Road Post', 'post'),
  P(27, 'Buxoro Spice Row', 'G', 220),
  P(28, 'Buxoro Jewelers’ Court', 'G', 240),
  T(29, 'Mahalla News', 'news'),
  T(30, 'Samarqand Station', 'station', { price: STATION_PRICE }),
  P(31, 'Shahrisabz Garden Shop', 'H', 260),
  P(32, 'Shahrisabz Fruit Market', 'H', 260),
  T(33, 'Valley Powerworks', 'utility', { price: UTILITY_PRICE }),
  P(34, 'Shahrisabz Orchard Court', 'H', 280),
  T(35, 'Silk Road Post', 'post'),
  T(36, 'Report to Customs', 'toCustoms'),
  P(37, 'Samarqand Paper Mill', 'I', 300),
  P(38, 'Samarqand Mosaic Studio', 'I', 300),
  T(39, 'Mahalla News', 'news'),
  P(40, 'Samarqand Bakers’ Row', 'I', 320),
  P(41, 'Namangan Flower Garden', 'J', 320),
  T(42, 'Toshkent Station', 'station', { price: STATION_PRICE }),
  P(43, 'Namangan Skullcap Stall', 'J', 320),
  P(44, 'Namangan Knife Forge', 'J', 340),
  P(45, 'Toshkent Book Arcade', 'K', 350),
  T(46, 'City Maintenance', 'tax', { tax: 100 }),
  P(47, 'Toshkent Design Square', 'K', 400),
];

export const BOARD_SIZE = TILES.length;
export const SIDE_TILES = BOARD_SIZE / 4; // a corner plus the spaces up to the next corner
export const CUSTOMS_TILE = TILES.findIndex(t => t.kind === 'customs');
export const STATIONS = TILES.filter(t => t.kind === 'station').map(t => t.id);
export const UTILITIES = TILES.filter(t => t.kind === 'utility').map(t => t.id);
export const WATER_TILE = UTILITIES[0];
export const DEEDS = TILES.filter(t => t.price !== undefined).map(t => t.id);
/** Board position after moving `n` spaces (negative = backwards). */
export const wrap = (n: number) => ((n % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
export const tileByName = (name: string) => {
  const t = TILES.find(x => x.name === name);
  if (!t) throw new Error(`No space named ${name}`);
  return t.id;
};

export function isDeed(id: number) { return TILES[id]?.price !== undefined; }
export function mortgageValue(id: number) { return Math.floor((TILES[id].price ?? 0) / 2); }
/** Principal plus 10%, rounded up to the next whole unit. */
export function redeemCost(id: number) { const m = mortgageValue(id); return Math.floor((m * 11 + 9) / 10); }

const NUM = new Intl.NumberFormat('en-US');
/** Units of 1,000 soʻm -> display string, e.g. 670 -> "670,000 soʻm". */
export function formatSom(units: number) {
  const v = Math.round(units) * 1000;
  return `${v < 0 ? '−' : ''}${NUM.format(Math.abs(v))} soʻm`;
}
/** Compact form for tight spaces, e.g. 1500 -> "1.5M", 60 -> "60K". */
export function formatShort(units: number) {
  const v = Math.abs(units);
  const s = v >= 1000 ? `${+(v / 1000).toFixed(v % 100 === 0 ? 1 : 2)}M` : `${v}K`;
  return (units < 0 ? '−' : '') + s;
}

export function tileName(id: number) { return `${TILES[id].label} ${TILES[id].name}`; }
