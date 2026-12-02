// Board labels, deed values and money display must match the written spec exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TILES, SETS, STATIONS, UTILITIES, STATION_PRICE, UTILITY_PRICE, STATION_RENT, BOARD_SIZE, CUSTOMS_TILE, WATER_TILE,
  formatSom, redeemCost, mortgageValue, START_CASH, GATE_PAY, loanRepay, loanOverdue, wrap,
} from '../src/shared/board.ts';
import { CARDS } from '../src/shared/cards.ts';
import { PIECES } from '../src/shared/pieces.ts';

const SPEC_ORDER = `
00  Caravan Gate                 01  Xiva Woodcarver [A]
02  Mahalla News                 03  Xiva Rug Stall [A]
04  Nukus Yurt Makers [B]        05  Nukus Art Museum [B]
06  Xiva Station                 07  Market Permit
08  Rishton Clay Yard [C]        09  Silk Road Post
10  Rishton Glaze Studio [C]     11  Rishton Potters’ Row [C]
12  Customs Courtyard            13  Qoʻqon Saddle Shop [D]
14  Canal Waterworks             15  Qoʻqon Copper Lane [D]
16  Qoʻqon Workshop Court [D]    17  Margʻilon Dye House [E]
18  Buxoro Station               19  Margʻilon Loom Lane [E]
20  Margʻilon Atlas Arcade [E]   21  Fargʻona Chinar Boulevard [F]
22  Fargʻona Grand Bazaar [F]    23  Fargʻona Astrolabe Square [F]
24  Choyxona Break               25  Buxoro Embroidery Stall [G]
26  Silk Road Post               27  Buxoro Spice Row [G]
28  Buxoro Jewelers’ Court [G]   29  Mahalla News
30  Samarqand Station            31  Shahrisabz Garden Shop [H]
32  Shahrisabz Fruit Market [H]  33  Valley Powerworks
34  Shahrisabz Orchard Court [H] 35  Silk Road Post
36  Report to Customs            37  Samarqand Paper Mill [I]
38  Samarqand Mosaic Studio [I]  39  Mahalla News
40  Samarqand Bakers’ Row [I]    41  Namangan Flower Garden [J]
42  Toshkent Station             43  Namangan Skullcap Stall [J]
44  Namangan Knife Forge [J]     45  Toshkent Book Arcade [K]
46  City Maintenance             47  Toshkent Design Square [K]`;

const SPEC_DEEDS = `
A   / 60,60          / 3,15,45,90,160,240          / 50
B   / 80,90          / 5,22,65,165,255,370         / 50
C   / 100,100,120    / 6,30,85,240,350,500         / 50
D   / 140,140,160    / 10,50,150,400,560,700       / 100
E   / 180,180,200    / 14,70,200,500,680,850       / 100
F   / 200,200,220    / 16,80,225,560,740,915       / 100
G   / 220,220,240    / 18,90,250,620,800,980       / 150
H   / 260,260,280    / 22,110,320,720,900,1100     / 150
I   / 300,300,320    / 28,140,390,850,1050,1250    / 200
J   / 320,320,340    / 32,160,440,950,1170,1400    / 200
K   / 350,400        / 40,180,500,1050,1300,1550   / 200`;

function parseOrder() {
  const out: { id: string; name: string; set?: string }[] = [];
  for (const m of SPEC_ORDER.matchAll(/(\d\d)  (.+?)(?: \[([A-K])\])?(?=\s+\d\d  |\n|$)/g)) {
    out.push({ id: m[1], name: m[2].trim(), set: m[3] });
  }
  return out.sort((a, b) => +a.id - +b.id);
}

test('48 unique tile IDs in clockwise order 00..47, corners every 12', () => {
  assert.equal(TILES.length, 48); assert.equal(BOARD_SIZE, 48);
  assert.equal(new Set(TILES.map(t => t.label)).size, 48);
  TILES.forEach((t, i) => { assert.equal(t.id, i); assert.equal(t.label, String(i).padStart(2, '0')); });
  assert.deepEqual([0, 12, 24, 36].map(c => TILES[c].kind), ['gate', 'customs', 'break', 'toCustoms']);
  assert.equal(CUSTOMS_TILE, 12); assert.equal(WATER_TILE, 14);
  assert.equal(wrap(-1), 47); assert.equal(wrap(48), 0); assert.equal(wrap(50), 2);
});

test('tile names and sets match the spec exactly (including ʻ and ’)', () => {
  const spec = parseOrder();
  assert.equal(spec.length, 48);
  for (const row of spec) {
    const t = TILES[+row.id];
    assert.equal(t.name, row.name, `tile ${row.id}`);
    assert.equal(t.set, row.set, `set of ${row.id}`);
  }
  assert.ok(TILES[13].name.includes('ʻ'));
  assert.ok(TILES[11].name.includes('’'));
});

test('deed schedule matches the spec; Fargʻona has three spaces', () => {
  for (const line of SPEC_DEEDS.trim().split('\n')) {
    const [id, prices, rents, upg] = line.split('/').map(x => x.trim());
    const set = SETS[id as keyof typeof SETS];
    assert.deepEqual(set.tiles.map(t => TILES[t].price), prices.split(',').map(Number), `prices ${id}`);
    assert.deepEqual(set.rents, rents.split(',').map(Number), `rents ${id}`);
    assert.equal(set.upgrade, Number(upg), `upgrade ${id}`);
    for (const t of set.tiles) assert.equal(TILES[t].set, id);
  }
  assert.equal(Object.keys(SETS).length, 11);
  assert.deepEqual(SETS.F.tiles.map(t => TILES[t].name.split(' ')[0]), ['Fargʻona', 'Fargʻona', 'Fargʻona']);
  assert.deepEqual(STATIONS, [6, 18, 30, 42]);
  assert.deepEqual(UTILITIES, [14, 33]);
  for (const s of STATIONS) assert.equal(TILES[s].price, STATION_PRICE);
  for (const u of UTILITIES) assert.equal(TILES[u].price, UTILITY_PRICE);
  assert.equal(STATION_PRICE, 200); assert.equal(UTILITY_PRICE, 150);
  assert.deepEqual(STATION_RENT.slice(1), [25, 50, 100, 200]);
  assert.equal(TILES[7].tax, 200); assert.equal(TILES[46].tax, 100);
  assert.equal(START_CASH, 670); assert.equal(GATE_PAY, 200);
});

test('money is stored in units and the multiplier is applied once', () => {
  assert.equal(formatSom(670), '670,000 soʻm');
  assert.equal(formatSom(1500), '1,500,000 soʻm');
  assert.equal(formatSom(3), '3,000 soʻm');
  assert.equal(formatSom(0), '0 soʻm');
});

test('mortgage and redemption arithmetic', () => {
  assert.equal(mortgageValue(45), 175); assert.equal(redeemCost(45), 193);
  assert.equal(mortgageValue(14), 75); assert.equal(redeemCost(14), 83);
  assert.equal(mortgageValue(6), 100); assert.equal(redeemCost(6), 110);
  assert.equal(mortgageValue(1), 30); assert.equal(redeemCost(1), 33);
});

test('loan repayment: 5% per lap, overdue: +50%, both rounded up to a whole unit', () => {
  assert.equal(loanRepay(300, 1), 315); assert.equal(loanRepay(300, 2), 330); assert.equal(loanRepay(300, 3), 345);
  assert.equal(loanRepay(100, 1), 105); assert.equal(loanRepay(15, 1), 16); assert.equal(loanRepay(10, 3), 12);
  assert.equal(loanOverdue(300), 450); assert.equal(loanOverdue(15), 23); assert.equal(loanOverdue(10), 15);
});

test('two eight-card decks with the brief wording', () => {
  assert.equal(CARDS.filter(c => c.deck === 'news').length, 8);
  assert.equal(CARDS.filter(c => c.deck === 'post').length, 8);
  const byTitle = Object.fromEntries(CARDS.map(c => [c.title, c.effectText]));
  assert.equal(byTitle['Navroʻz craft fair'], 'Receive 100.');
  assert.equal(byTitle['Workshop roof repairs'], 'Pay 20 per stall and 80 per hall you own.');
  assert.equal(byTitle['Early caravan'], 'Advance to Gate and collect 200 once.');
  assert.equal(byTitle['Missed turning'], 'Move back three spaces.');
  assert.deepEqual(CARDS.filter(c => c.effect.k === 'advanceTo').map(c => (c.effect as any).tile), [0, 37, 45]);
});

test('six distinct pieces with distinct colours and symbols', () => {
  assert.equal(PIECES.length, 6);
  assert.equal(new Set(PIECES.map(p => p.color)).size, 6);
  assert.equal(new Set(PIECES.map(p => p.symbol)).size, 6);
});
