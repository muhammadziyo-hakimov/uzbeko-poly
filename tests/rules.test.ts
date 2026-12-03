// Rules engine tests with deterministic dice and decks. Run: npm test
// Positions refer to the 48-space board (corners 00, 12, 24, 36). Tables start players on CASH (1,500) for round arithmetic.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, Table, T0, CASH } from './helpers.ts';
import { createGame, addPlayer, applyAction, pauseTimers, resumeTimers, restorePaused, publicView, applyTimeout, rentFor, netWorth, loanSpacesLeft, migrateState, STATE_VERSION } from '../src/shared/engine.ts';
import { SETS, DEEDS, TILES, START_CASH, BOARD_SIZE, wrap } from '../src/shared/board.ts';
import { CARDS } from '../src/shared/cards.ts';

const t2 = () => new Table(newGame(2));
const t3 = () => new Table(newGame(3));
const moneyWhy = (t: Table, why: string) => t.events.filter(e => e.t === 'money' && e.why === why).length;

describe('start', () => {
  test('everyone starts with 670,000 soʻm on Caravan Gate', () => {
    const t = new Table(newGame(2, null));
    for (const p of t.s.players) { assert.equal(p.cash, START_CASH); assert.equal(p.cash, 670); assert.equal(p.pos, 0); assert.equal(p.loan, null); assert.equal(p.loansTaken, 0); }
    assert.equal(t.phase, 'preRoll');
  });
  test('seat order is randomised once at start', () => {
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      let s = createGame('X', T0, seed);
      for (let i = 0; i < 4; i++) s = addPlayer(s, `p${i}`, `P${i}`, undefined, T0);
      s.players.forEach(p => (p.ready = true));
      s = applyAction(s, 'p0', { t: 'start' }, { now: T0 }).state;
      firsts.add(s.players[0].id);
    }
    assert.ok(firsts.size > 1);
  });
  test('only the host starts, and all guests must be ready', () => {
    let s = createGame('X', T0, 1);
    s = addPlayer(s, 'a', 'A', undefined, T0);
    s = addPlayer(s, 'b', 'B', undefined, T0);
    assert.throws(() => applyAction(s, 'b', { t: 'start' }, { now: T0 }), /host/);
    assert.throws(() => applyAction(s, 'a', { t: 'start' }, { now: T0 }), /ready/);
  });
  test('a piece can be reserved by exactly one seat', () => {
    let s = createGame('X', T0, 1);
    s = addPlayer(s, 'a', 'A', 'teapot', T0);
    s = addPlayer(s, 'b', 'B', 'teapot', T0);
    assert.notEqual(s.players[1].piece, 'teapot');
    assert.throws(() => applyAction(s, 'b', { t: 'profile', piece: 'teapot' }, { now: T0 }), /reserved/);
  });
});

describe('movement and Caravan Gate', () => {
  test('landing exactly on Gate pays 200 once', () => {
    const t = t2().at('p0', 43).act('p0', { t: 'roll' }, [2, 3]);
    assert.equal(t.p('p0').pos, 0); assert.equal(t.p('p0').cash, 1700); assert.equal(moneyWhy(t, 'Passed Caravan Gate'), 1);
  });
  test('passing Gate pays 200', () => {
    const t = t2().at('p0', 46).act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.p('p0').pos, 1); assert.equal(t.p('p0').cash, 1700); assert.equal(t.phase, 'buy');
  });
  test('Early caravan advances to Gate and pays exactly once', () => {
    const t = t2().at('p0', 5); t.s.decks.post.draw = ['p1', 'p2'];
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 0); assert.equal(t.p('p0').cash, 1700); assert.equal(moneyWhy(t, 'Passed Caravan Gate'), 1);
  });
  test('Rail delivery advances to the next station: 09 -> 18, 26 -> 30, 35 -> 42', () => {
    for (const [from, post, station] of [[5, 9, 18], [22, 26, 30], [31, 35, 42]]) {
      const t = t2().at('p0', from); t.s.decks.post.draw = ['p2'];
      t.act('p0', { t: 'roll' }, [1, 3]);
      assert.equal(t.events.find(e => e.t === 'move')!.to, post);
      assert.equal(t.p('p0').pos, station); assert.equal(t.phase, 'buy'); assert.equal(t.s.pendingBuy, station); assert.equal(t.p('p0').cash, 1500);
    }
  });
  test('Missed turning moves back three spaces without Gate pay: 09 -> 06, 26 -> 23', () => {
    let t = t2().at('p0', 5); t.s.decks.post.draw = ['p4'];
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 6); assert.equal(t.phase, 'buy'); assert.equal(t.p('p0').cash, 1500);
    t = t2().at('p0', 22); t.s.decks.post.draw = ['p4'];
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 23); assert.equal(t.phase, 'buy'); assert.equal(t.p('p0').cash, 1500);
  });
  test('Missed turning from 35 lands on an owned deed and pays rent', () => {
    const t = t2().own('p1', 32).at('p0', 31); t.s.decks.post.draw = ['p4'];
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 32); assert.equal(t.p('p0').cash, 1478); assert.equal(t.p('p1').cash, 1522);
  });
  test('Paper order advances to 37 and Book fair to 45, without Gate pay', () => {
    let t = t2().at('p0', 31); t.s.decks.post.draw = ['p3'];
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 37); assert.equal(t.p('p0').cash, 1500); assert.equal(t.phase, 'buy');
    t = t2().at('p0', 5); t.s.decks.post.draw = ['p8'];
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 45); assert.equal(t.p('p0').cash, 1500); assert.equal(t.phase, 'buy');
  });
  test('Report to Customs sends to 12 without Gate pay and ends the turn', () => {
    const t = t2().at('p0', 32).act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 12); assert.ok(t.p('p0').detained); assert.equal(t.p('p0').cash, 1500); assert.equal(t.cur, 'p1');
  });
  test('Customs summons card detains and ends the turn even after doubles', () => {
    const t = t2().at('p0', 7); t.s.decks.post.draw = ['p5'];
    t.act('p0', { t: 'roll' }, [1, 1]);
    assert.ok(t.p('p0').detained); assert.equal(t.p('p0').pos, 12); assert.equal(t.cur, 'p1'); assert.equal(t.s.doublesCount, 0);
  });
  test('landing on 12 normally is just visiting', () => {
    const t = t2().at('p0', 8).act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 12); assert.ok(!t.p('p0').detained); assert.equal(t.phase, 'postRoll');
  });
});

describe('doubles and Customs', () => {
  test('doubles grant another roll; third consecutive doubles goes to Customs before moving', () => {
    const t = t2().at('p0', 1).own('p0', 5, 11);
    t.act('p0', { t: 'roll' }, [2, 2]);
    assert.equal(t.p('p0').pos, 5); assert.ok(t.s.canRollAgain);
    t.fails('p0', { t: 'endTurn' }, /roll again/);
    t.act('p0', { t: 'roll' }, [3, 3]);
    assert.equal(t.p('p0').pos, 11);
    t.act('p0', { t: 'roll' }, [4, 4]);
    assert.equal(t.p('p0').pos, 12); assert.ok(t.p('p0').detained);
    assert.equal(t.cur, 'p1'); assert.equal(t.s.doublesCount, 0);
  });
  test('paying 50 before rolling gives a regular turn (doubles chain normally)', () => {
    const t = t2().at('p0', 12); t.p('p0').detained = true;
    t.fails('p0', { t: 'roll' }, /detained/);
    t.act('p0', { t: 'payFine' });
    assert.equal(t.p('p0').cash, 1450); assert.ok(!t.p('p0').detained); assert.equal(t.phase, 'preRoll');
    t.act('p0', { t: 'roll' }, [3, 3]);
    assert.equal(t.p('p0').pos, 18); assert.ok(t.s.canRollAgain);
  });
  test('doubles release the player and move with no bonus roll', () => {
    const t = t2().at('p0', 12); t.p('p0').detained = true;
    t.act('p0', { t: 'rollDoubles' }, [2, 2]);
    assert.equal(t.p('p0').pos, 16); assert.ok(!t.p('p0').detained); assert.equal(t.phase, 'buy');
    t.act('p0', { t: 'buy' });
    assert.equal(t.phase, 'postRoll'); assert.ok(!t.s.canRollAgain);
    t.act('p0', { t: 'endTurn' }); assert.equal(t.cur, 'p1');
  });
  test('failed attempts stay detained; third failure pays 50 then moves', () => {
    const t = t2().at('p0', 12); t.p('p0').detained = true;
    t.act('p0', { t: 'rollDoubles' }, [1, 2]);
    assert.equal(t.p('p0').jailTries, 1); assert.equal(t.p('p0').pos, 12); assert.equal(t.phase, 'postRoll');
    t.p('p0').jailTries = 2; t.s.phase = 'preRoll';
    t.act('p0', { t: 'rollDoubles' }, [1, 2]);
    assert.equal(t.p('p0').cash, 1450); assert.equal(t.p('p0').pos, 15); assert.ok(!t.p('p0').detained); assert.equal(t.phase, 'buy');
  });
  test('third failure without cash opens debt, then moves after settling', () => {
    const t = t2().at('p0', 12).cash('p0', 20).own('p0', 1); t.p('p0').detained = true; t.p('p0').jailTries = 2;
    t.act('p0', { t: 'rollDoubles' }, [1, 2]);
    assert.equal(t.phase, 'debt'); assert.equal(t.s.debt!.amount, 50); assert.equal(t.p('p0').pos, 12);
    t.fails('p0', { t: 'settleDebt' }, /more/);
    t.act('p0', { t: 'mortgage', tile: 1 });
    assert.equal(t.p('p0').cash, 50);
    t.act('p0', { t: 'settleDebt' });
    assert.equal(t.p('p0').cash, 0); assert.equal(t.p('p0').pos, 15); assert.equal(t.phase, 'buy', 'short of cash: still a choice');
    t.fails('p0', { t: 'buy' }, /Not enough/);
  });
  test('a detained owner still earns rent', () => {
    const t = t2().own('p1', 3).at('p0', 0); t.p('p1').detained = true; t.p('p1').pos = 12;
    t.act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.p('p1').cash, 1503); assert.equal(t.p('p0').cash, 1497);
  });
});

describe('buying and auctions', () => {
  test('buy an unowned deed', () => {
    const t = t2().act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.phase, 'buy');
    t.fails('p1', { t: 'buy' }, /not your turn/);
    t.act('p0', { t: 'buy' });
    assert.equal(t.s.props[3].owner, 'p0'); assert.equal(t.p('p0').cash, 1440);
  });
  test('skip leaves the deed with the bank: no auction, no payment, the turn goes on', () => {
    const t = t2().act('p0', { t: 'roll' }, [1, 2]);
    t.fails('p1', { t: 'skip' }, /not your turn/);
    t.act('p0', { t: 'skip' });
    assert.equal(t.phase, 'postRoll'); assert.equal(t.s.auction, null); assert.equal(t.s.pendingBuy, null);
    assert.equal(t.s.props[3].owner, null); assert.equal(t.p('p0').cash, 1500);
    t.fails('p0', { t: 'skip' }, /.+/);
  });
  test('decline opens an auction for everyone; opening bid half the price, bids must rise, be backed by cash; 15 s resets on each bid', () => {
    const t = t2().act('p0', { t: 'roll' }, [1, 2]).act('p0', { t: 'decline' });
    assert.equal(t.phase, 'auction'); assert.equal(t.s.auction!.tile, 3);
    t.fails('p1', { t: 'bid', amount: 0 }, /at least 1/);
    t.fails('p1', { t: 'bid', amount: 29 }, /opening bid is at least 30,000/);
    t.act('p0', { t: 'bid', amount: 30 });
    t.fails('p1', { t: 'bid', amount: 30 }, /more than/);
    t.fails('p1', { t: 'bid', amount: 30.5 }, /whole/);
    t.fails('p1', { t: 'bid', amount: 1501 }, /cash/);
    t.act('p1', { t: 'bid', amount: 31 });
    assert.equal(t.wait(14000), null);
    t.act('p0', { t: 'bid', amount: 40 });
    assert.equal(t.wait(14000), null, 'clock restarted by the new bid');
    assert.ok(t.wait(1001));
    assert.equal(t.s.props[3].owner, 'p0'); assert.equal(t.p('p0').cash, 1460); assert.equal(t.p('p1').cash, 1500);
    assert.equal(t.phase, 'postRoll');
    t.fails('p1', { t: 'bid', amount: 50 }, /No auction/);
  });
  test('a late bid after the deadline is rejected', () => {
    const t = t2().act('p0', { t: 'roll' }, [1, 2]).act('p0', { t: 'decline' });
    t.now += 15001;
    t.fails('p1', { t: 'bid', amount: 30 }, /closed/);
  });
  test('zero bids leave the deed with the bank', () => {
    const t = t2().act('p0', { t: 'roll' }, [1, 2]).act('p0', { t: 'decline' });
    t.wait(15000);
    assert.equal(t.s.props[3].owner, null); assert.equal(t.phase, 'postRoll');
  });
  test('an expired purchase timer starts an auction', () => {
    const t = t2().act('p0', { t: 'roll' }, [1, 2]);
    t.wait(t.s.settings.buyMs);
    assert.equal(t.phase, 'auction');
  });
  test('short of cash, the player still chooses: buy is refused, skip or auction work', () => {
    let t = t2().cash('p0', 50).act('p0', { t: 'roll' }, [3, 3]);
    assert.equal(t.phase, 'buy'); t.fails('p0', { t: 'buy' }, /Not enough/);
    t.act('p0', { t: 'skip' });
    assert.equal(t.s.props[6].owner, null); assert.equal(t.phase, 'postRoll');
    t = t2().cash('p0', 50).act('p0', { t: 'roll' }, [3, 3]).act('p0', { t: 'decline' });
    assert.equal(t.phase, 'auction'); assert.equal(t.s.auction!.tile, 6);
  });
  test('auction keeps the doubles roll for the current player', () => {
    const t = t2().act('p0', { t: 'roll' }, [3, 3]).act('p0', { t: 'decline' }).act('p1', { t: 'bid', amount: 100 });
    t.wait(15000);
    assert.equal(t.s.props[6].owner, 'p1'); assert.equal(t.cur, 'p0'); assert.ok(t.s.canRollAgain);
  });
});

describe('rent', () => {
  const land = (t: Table, from: number, d: [number, number]) => t.at('p0', from).act('p0', { t: 'roll' }, d);
  test('bare site, complete set doubling, mortgaged deeds', () => {
    let t = land(t2().own('p1', 17), 14, [1, 2]);
    assert.equal(t.p('p0').cash, 1486);
    t = land(t2().own('p1', 17, 19, 20), 14, [1, 2]);
    assert.equal(t.p('p0').cash, 1472);
    t = t2().own('p1', 17, 19, 20); t.s.props[19].mortgaged = true; land(t, 14, [1, 2]);
    assert.equal(t.p('p0').cash, 1486, 'set with a mortgaged deed does not double');
    t = t2().own('p1', 17, 19, 20); t.s.props[19].mortgaged = true; land(t, 16, [1, 2]);
    assert.equal(t.p('p0').cash, 1500, 'mortgaged deed earns nothing');
  });
  test('upgrade levels and covered bazaar hall', () => {
    const t = t2().own('p1', 17, 19, 20); for (const id of [17, 19, 20]) t.s.props[id].level = 3;
    land(t, 14, [1, 2]); assert.equal(t.p('p0').cash, 1000);
    const h = t2().own('p1', 45, 47); h.s.props[47].level = 5; h.s.props[45].level = 4;
    land(h, 44, [1, 2]);
    assert.equal(h.phase, 'debt'); assert.equal(h.s.debt!.amount, 1550);
  });
  test('station rent counts only active stations', () => {
    let t = land(t2().own('p1', 6, 18), 3, [1, 2]);
    assert.equal(t.p('p0').cash, 1450);
    t = t2().own('p1', 6, 18, 30, 42); t.s.props[30].mortgaged = true; land(t, 3, [1, 2]);
    assert.equal(t.p('p0').cash, 1400);
    t = t2().own('p1', 6, 18, 30, 42); land(t, 3, [1, 2]);
    assert.equal(t.p('p0').cash, 1300);
  });
  test('utility rent is the landing roll times 4 or 10', () => {
    let t = land(t2().own('p1', 14), 7, [3, 4]);
    assert.equal(t.p('p0').cash, 1472);
    t = land(t2().own('p1', 14, 33), 7, [3, 4]);
    assert.equal(t.p('p0').cash, 1430);
    t = t2().own('p1', 14, 33); t.s.props[33].mortgaged = true; land(t, 7, [3, 4]);
    assert.equal(t.p('p0').cash, 1472);
  });
  test('rent calculation is shown in the log', () => {
    const t = land(t2().own('p1', 17, 19, 20), 14, [1, 2]);
    assert.ok(t.s.log.some(l => l.text.includes('× 2 for the complete Margʻilon set')));
  });
  test('the new districts charge rent: Nukus, Fargʻona and Namangan', () => {
    let t = land(t2().own('p1', 4, 5), 1, [1, 2]);
    assert.equal(t.p('p1').cash, 1510, 'Nukus set doubles 5');
    t = land(t2().own('p1', 21, 22, 23), 19, [1, 2]);
    assert.equal(t.p('p1').cash, 1532, 'Fargʻona set doubles 16');
    t = land(t2().own('p1', 43), 40, [1, 2]);
    assert.equal(t.p('p1').cash, 1532, 'Namangan bare site 32');
  });
});

describe('building, selling, mortgages', () => {
  test('building needs the whole set, active deeds, even levels; level 5 is a hall', () => {
    const t = t2().own('p0', 1);
    t.fails('p0', { t: 'build', tile: 1 }, /every Xiva deed/);
    t.own('p0', 3); t.s.props[3].mortgaged = true;
    t.fails('p0', { t: 'build', tile: 1 }, /unmortgaged/);
    t.s.props[3].mortgaged = false;
    t.act('p0', { t: 'build', tile: 1 });
    assert.equal(t.s.props[1].level, 1); assert.equal(t.p('p0').cash, 1450);
    t.fails('p0', { t: 'build', tile: 1 }, /evenly/);
    for (let i = 0; i < 4; i++) { t.act('p0', { t: 'build', tile: 3 }); t.act('p0', { t: 'build', tile: 1 }); }
    assert.equal(t.s.props[1].level, 5); assert.equal(t.s.props[3].level, 4);
    t.act('p0', { t: 'build', tile: 3 });
    t.fails('p0', { t: 'build', tile: 3 }, /hall/);
    assert.equal(t.p('p0').cash, 1000);
    t.fails('p1', { t: 'build', tile: 3 }, /own turn|own/);
  });
  test('selling is even and refunds half', () => {
    const t = t2().own('p0', 1, 3); t.s.props[1].level = 2; t.s.props[3].level = 1;
    t.fails('p0', { t: 'sell', tile: 3 }, /evenly/);
    t.act('p0', { t: 'sell', tile: 1 });
    assert.equal(t.p('p0').cash, 1525); assert.equal(t.s.props[1].level, 1);
  });
  test('mortgage needs an unbuilt set; redemption costs principal + 10% rounded up', () => {
    const t = t2().own('p0', 1, 3); t.s.props[1].level = 1;
    t.fails('p0', { t: 'mortgage', tile: 3 }, /Sell every building/);
    t.act('p0', { t: 'sell', tile: 1 }).act('p0', { t: 'mortgage', tile: 3 });
    assert.equal(t.p('p0').cash, 1555); assert.ok(t.s.props[3].mortgaged);
    t.fails('p0', { t: 'mortgage', tile: 3 }, /Already/);
    t.act('p0', { t: 'redeem', tile: 3 });
    assert.equal(t.p('p0').cash, 1522); assert.ok(!t.s.props[3].mortgaged);
  });
  test('management is available before a roll and after resolving a landing, not mid-decision', () => {
    const t = t2().own('p0', 1, 3);
    t.act('p0', { t: 'build', tile: 1 });
    t.act('p0', { t: 'roll' }, [3, 3]);
    assert.equal(t.phase, 'buy');
    t.fails('p0', { t: 'build', tile: 3 }, /before your roll/);
    t.act('p0', { t: 'buy' }).act('p0', { t: 'build', tile: 3 });
    assert.equal(t.s.props[3].level, 1);
  });
});

describe('cards', () => {
  const draw = (deck: 'news' | 'post', id: string, setup?: (t: Table) => void) => {
    const t = t2();
    t.s.decks[deck].draw = [id];
    setup?.(t);
    t.at('p0', deck === 'news' ? 0 : 5).act('p0', { t: 'roll' }, deck === 'news' ? [1, 1] : [1, 3]);
    return t;
  };
  const expected: Record<string, number> = { n1: 1600, n2: 1460, n3: 1560, n4: 1450, n5: 1580, n6: 1470, n7: 1620, p6: 1550, p7: 1475 };
  for (const [id, cash] of Object.entries(expected)) {
    test(`${id} ${CARDS.find(c => c.id === id)!.title}`, () => {
      const t = draw(id[0] === 'n' ? 'news' : 'post', id);
      assert.equal(t.p('p0').cash, cash);
      assert.equal(t.s.lastCard!.id, id);
    });
  }
  test('n8 Workshop roof repairs: 20 per stall, 80 per hall', () => {
    const t = draw('news', 'n8', t => { t.own('p0', 8, 10, 11); t.s.props[8].level = 4; t.s.props[10].level = 4; t.s.props[11].level = 5; });
    assert.equal(t.p('p0').cash, 1500 - (8 * 20 + 80));
  });
  test('p5 Customs summons detains', () => {
    const t = draw('post', 'p5');
    assert.ok(t.p('p0').detained); assert.equal(t.p('p0').pos, 12);
  });
  test('the deck draws from the top, discards, and reshuffles only when exhausted', () => {
    const t = t2();
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      t.s.turn = 0; t.s.phase = 'preRoll'; t.s.doublesCount = 0; t.at('p0', 0);
      t.act('p0', { t: 'roll' }, [1, 1]);
      seen.push(t.s.lastCard!.id);
      if (t.phase === 'debt') { t.s.debt = null; }
      assert.equal(t.s.decks.news.draw.length, 7 - i);
      assert.equal(t.s.decks.news.discard.length, i + 1);
    }
    assert.deepEqual(seen, ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8']);
    t.s.turn = 0; t.s.phase = 'preRoll'; t.s.doublesCount = 0; t.at('p0', 0);
    t.act('p0', { t: 'roll' }, [1, 1]);
    assert.equal(t.s.decks.news.draw.length, 7); assert.equal(t.s.decks.news.discard.length, 1);
    assert.ok(t.s.log.some(l => l.text.includes('reshuffled')));
  });
});

describe('trades', () => {
  test('cash-and-deed trade is shown, accepted by the recipient and swapped atomically', () => {
    const t = t2().own('p0', 1).own('p1', 8);
    t.fails('p1', { t: 'proposeTrade', to: 'p0', giveCash: 0, giveTiles: [8], getCash: 0, getTiles: [1] }, /not your turn/);
    t.act('p0', { t: 'proposeTrade', to: 'p1', giveCash: 100, giveTiles: [1], getCash: 0, getTiles: [8] });
    assert.ok(t.s.trade);
    t.fails('p0', { t: 'acceptTrade', tradeId: t.s.trade!.id }, /no longer open/);
    t.act('p1', { t: 'acceptTrade', tradeId: t.s.trade!.id });
    assert.equal(t.s.props[1].owner, 'p1'); assert.equal(t.s.props[8].owner, 'p0');
    assert.equal(t.p('p0').cash, 1400); assert.equal(t.p('p1').cash, 1600); assert.equal(t.s.trade, null);
  });
  test('only active deeds from unimproved sets', () => {
    const t = t2().own('p0', 1, 3, 8); t.s.props[8].mortgaged = true;
    t.fails('p0', { t: 'proposeTrade', to: 'p1', giveCash: 0, giveTiles: [8], getCash: 10, getTiles: [] }, /Mortgaged/);
    t.s.props[1].level = 1;
    t.fails('p0', { t: 'proposeTrade', to: 'p1', giveCash: 0, giveTiles: [3], getCash: 10, getTiles: [] }, /buildings/);
  });
  test('a proposal does not reveal the other player\'s cash; acceptance checks both sides', () => {
    const t = t2().cash('p1', 40);
    t.act('p0', { t: 'proposeTrade', to: 'p1', giveCash: 0, giveTiles: [], getCash: 100, getTiles: [] });
    t.fails('p1', { t: 'acceptTrade', tradeId: t.s.trade!.id }, /does not have that much cash/);
  });
  test('acceptance revalidates ownership and funds', () => {
    const t = t2().own('p0', 1, 3);
    t.act('p0', { t: 'proposeTrade', to: 'p1', giveCash: 1480, giveTiles: [], getCash: 0, getTiles: [] });
    t.act('p0', { t: 'build', tile: 1 });
    t.fails('p1', { t: 'acceptTrade', tradeId: t.s.trade!.id }, /does not have that much cash/);
  });
  test('open offers expire when the turn ends, or on their own timer', () => {
    const t = t2().own('p0', 1);
    t.act('p0', { t: 'proposeTrade', to: 'p1', giveCash: 0, giveTiles: [1], getCash: 50, getTiles: [] });
    t.act('p0', { t: 'roll' }, [1, 2]).act('p0', { t: 'buy' }).act('p0', { t: 'endTurn' });
    assert.equal(t.s.trade, null);
    const u = t2().own('p0', 1);
    u.act('p0', { t: 'proposeTrade', to: 'p1', giveCash: 0, giveTiles: [1], getCash: 50, getTiles: [] });
    u.wait(u.s.settings.tradeMs);
    assert.equal(u.s.trade, null); assert.equal(u.phase, 'preRoll');
  });
  test('cannot accept while an auction is running', () => {
    const t = t2().own('p0', 1);
    t.act('p0', { t: 'proposeTrade', to: 'p1', giveCash: 0, giveTiles: [1], getCash: 50, getTiles: [] });
    t.act('p0', { t: 'roll' }, [1, 2]).act('p0', { t: 'decline' });
    t.fails('p1', { t: 'acceptTrade', tradeId: t.s.trade!.id }, /resolved/);
  });
});

describe('debt, bankruptcy and victory', () => {
  test('a debtor can raise money and settle', () => {
    const t = t2().own('p1', 45, 47).cash('p0', 300).own('p0', 8, 10); t.s.props[47].level = 2;
    t.at('p0', 44).act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.phase, 'debt'); assert.equal(t.s.debt!.amount, 500); assert.equal(t.s.debt!.creditor, 'p1');
    assert.ok(!t.s.log.at(-1)!.text.includes('300,000'), 'the debt message does not reveal the balance');
    t.fails('p0', { t: 'build', tile: 8 }, /Raise money|own turn|before/);
    t.fails('p0', { t: 'endTurn' });
    t.act('p0', { t: 'mortgage', tile: 8 }).act('p0', { t: 'mortgage', tile: 10 });
    assert.equal(t.p('p0').cash, 400);
    t.fails('p0', { t: 'settleDebt' }, /more/);
    t.cash('p0', 500).act('p0', { t: 'settleDebt' });
    assert.equal(t.p('p0').cash, 0); assert.equal(t.p('p1').cash, 2000); assert.equal(t.phase, 'postRoll');
  });
  test('bankruptcy to a player: buildings liquidated at half, cash and deeds pass with mortgage status; last solvent wins', () => {
    const t = t2().own('p1', 45, 47).cash('p0', 100).own('p0', 1, 3, 6); t.s.props[47].level = 5; t.s.props[45].level = 4;
    t.s.props[1].level = 2; t.s.props[3].level = 2; t.s.props[6].mortgaged = true;
    t.at('p0', 44).act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.phase, 'debt');
    t.act('p0', { t: 'concede' });
    assert.ok(t.p('p0').bankrupt);
    assert.equal(t.p('p1').cash, 1500 + 100 + 4 * 25);
    assert.equal(t.s.props[1].owner, 'p1'); assert.equal(t.s.props[1].level, 0);
    assert.equal(t.s.props[6].owner, 'p1'); assert.ok(t.s.props[6].mortgaged);
    assert.equal(t.phase, 'gameOver'); assert.equal(t.s.winner, 'p1');
    assert.match(t.s.decisive!, /could not pay 1,550,000 soʻm to P1/);
    assert.deepEqual(t.s.standings!.map(x => x.pid), ['p1', 'p0']);
    t.act('p0', { t: 'rematch' });
    assert.equal(t.phase, 'lobby'); assert.equal(t.p('p0').cash, START_CASH); assert.ok(!t.p('p0').bankrupt); assert.equal(t.s.props[1].owner, null);
  });
  test('bankruptcy to the bank returns deeds cleared and releases the turn', () => {
    const t = t3().cash('p0', 50).own('p0', 8, 10); t.s.props[10].mortgaged = true;
    t.act('p0', { t: 'mortgage', tile: 8 }).cash('p0', 10);
    t.act('p0', { t: 'proposeTrade', to: 'p2', giveCash: 0, giveTiles: [], getCash: 5, getTiles: [] });
    t.at('p0', 4).act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.phase, 'debt'); assert.equal(t.s.debt!.creditor, null);
    t.act('p0', { t: 'concede' });
    assert.equal(t.s.props[8].owner, null); assert.ok(!t.s.props[8].mortgaged); assert.ok(!t.s.props[10].mortgaged);
    assert.equal(t.s.trade, null); assert.equal(t.cur, 'p1'); assert.equal(t.phase, 'preRoll');
  });
  test('debt timer: legal sales and mortgages in a fixed order, then settle', () => {
    const t = t2().own('p1', 45, 47).cash('p0', 10).own('p0', 1, 3, 8);
    t.s.props[1].level = 1; t.s.props[3].level = 1;
    t.at('p0', 43).act('p0', { t: 'roll' }, [2, 2]);
    assert.equal(t.phase, 'debt'); assert.equal(t.s.debt!.amount, 80);
    t.wait(t.s.settings.debtMs);
    assert.equal(t.s.props[3].level, 0); assert.equal(t.s.props[1].level, 0);
    assert.ok(t.s.props[1].mortgaged); assert.ok(!t.s.props[3].mortgaged); assert.ok(!t.s.props[8].mortgaged);
    assert.equal(t.p('p0').cash, 10); assert.equal(t.phase, 'postRoll'); assert.ok(t.s.canRollAgain);
  });
  test('debt timer: bankrupt when liquidation cannot cover', () => {
    const t = t3().own('p1', 45, 47).cash('p0', 10); t.s.props[47].level = 1; t.s.props[45].level = 1;
    t.at('p0', 44).act('p0', { t: 'roll' }, [1, 2]);
    t.wait(t.s.settings.debtMs);
    assert.ok(t.p('p0').bankrupt); assert.equal(t.p('p1').cash, 1510); assert.equal(t.cur, 'p1');
  });
});

describe('bank loans', () => {
  test('limits: 10–300, 1–3 laps, own turn, one at a time, two per game; 5% per lap', () => {
    const t = t2();
    t.fails('p0', { t: 'takeLoan', amount: 301, laps: 1 }, /between/);
    t.fails('p0', { t: 'takeLoan', amount: 9, laps: 1 }, /between/);
    t.fails('p0', { t: 'takeLoan', amount: 50.5, laps: 1 }, /between/);
    t.fails('p0', { t: 'takeLoan', amount: 100, laps: 4 }, /1 to 3 laps/);
    t.fails('p0', { t: 'takeLoan', amount: 100, laps: 0 }, /1 to 3 laps/);
    t.fails('p1', { t: 'takeLoan', amount: 100, laps: 1 }, /own turn/);
    t.act('p0', { t: 'takeLoan', amount: 300, laps: 3 });
    assert.equal(t.p('p0').cash, 1800);
    assert.deepEqual(t.p('p0').loan, { n: 1, amount: 300, laps: 3, repay: 345, tile: 0, progress: 0 });
    assert.equal(netWorth(t.s, 'p0'), 1800 - 345);
    assert.equal(loanSpacesLeft(t.p('p0').loan!), 3 * BOARD_SIZE);
    t.fails('p0', { t: 'takeLoan', amount: 50, laps: 1 }, /one loan at a time/);
    t.act('p0', { t: 'repayLoan' });
    assert.equal(t.p('p0').cash, 1455); assert.equal(t.p('p0').loan, null);
    t.fails('p0', { t: 'repayLoan' }, /no open loan/);
    t.act('p0', { t: 'takeLoan', amount: 100, laps: 1 });
    assert.equal(t.p('p0').loan!.repay, 105); assert.equal(t.p('p0').loan!.n, 2);
    t.act('p0', { t: 'repayLoan' });
    t.fails('p0', { t: 'takeLoan', amount: 100, laps: 1 }, /both bank loans/);
    assert.equal(t.p('p0').loansTaken, 2); assert.equal(t.p('p0').cash, 1450);
  });
  test('repaying needs the full amount on your own turn; while in debt you may borrow but not repay', () => {
    const t = t2().own('p1', 45, 47).cash('p0', 10);
    t.at('p0', 44).act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.phase, 'debt'); assert.equal(t.s.debt!.amount, 80);
    t.act('p0', { t: 'takeLoan', amount: 100, laps: 2 });
    assert.equal(t.p('p0').loan!.tile, 47);
    t.fails('p0', { t: 'repayLoan' }, /Raise money first/);
    t.act('p0', { t: 'settleDebt' });
    assert.equal(t.p('p0').cash, 30); assert.equal(t.phase, 'postRoll');
    t.fails('p0', { t: 'repayLoan' }, /Repaying costs 110,000/);
    t.act('p0', { t: 'endTurn' });
    t.cash('p0', 500);
    t.fails('p0', { t: 'repayLoan' }, /own turn/);
  });
  test('laps are counted in walked spaces; a lap ends on reaching the borrowing space; unpaid: loan + 50% from cash', () => {
    const t = t2().at('p0', 10).own('p0', 15);
    t.act('p0', { t: 'takeLoan', amount: 100, laps: 1 });
    t.act('p0', { t: 'roll' }, [2, 3]);
    assert.equal(t.p('p0').loan!.progress, 5); assert.equal(loanSpacesLeft(t.p('p0').loan!), 43);
    // 45 spaces later the piece stands three short of the borrowing space
    t.at('p0', 7); t.p('p0').loan!.progress = 45; t.s.phase = 'preRoll';
    t.act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(t.p('p0').pos, 10); assert.equal(t.p('p0').loan, null);
    assert.equal(moneyWhy(t, 'Overdue loan'), 1);
    assert.equal(t.p('p0').cash, 1600 - 150); assert.equal(t.phase, 'buy', 'the landing still happens');
    assert.ok(t.s.log.some(l => l.text.includes('overdue loan is settled')));
  });
  test('passing the borrowing space also ends the lap; repaying in time costs only the interest', () => {
    const t = t2().at('p0', 7); t.p('p0').loan = { n: 1, amount: 200, laps: 2, repay: 220, tile: 10, progress: 93 }; t.p('p0').loansTaken = 1;
    t.act('p0', { t: 'roll' }, [3, 4]);
    assert.equal(t.p('p0').pos, 14); assert.equal(t.p('p0').loan, null); assert.equal(t.p('p0').cash, 1500 - 300);
    const u = t2().at('p0', 7); u.p('p0').loan = { n: 1, amount: 200, laps: 2, repay: 220, tile: 10, progress: 93 };
    u.act('p0', { t: 'repayLoan' }).act('p0', { t: 'roll' }, [3, 4]);
    assert.equal(u.p('p0').cash, 1500 - 220); assert.equal(moneyWhy(u, 'Overdue loan'), 0);
  });
  test('short of cash: all cash, then the cheapest deeds; change from the last deed is paid back', () => {
    const t = t2().at('p0', 47).cash('p0', 100).own('p0', 1, 3, 8, 45);
    t.p('p0').loan = { n: 1, amount: 300, laps: 1, repay: 315, tile: 0, progress: 47 }; t.p('p0').loansTaken = 1;
    t.act('p0', { t: 'roll' }, [2, 3]);
    // Gate pays 200 first (cash 300); 450 owed: 300 cash, Xiva 60 + 60, then Rishton Clay Yard (100) with 70 change
    assert.equal(t.p('p0').cash, 70); assert.equal(t.p('p0').loan, null); assert.ok(!t.p('p0').bankrupt);
    for (const id of [1, 3, 8]) assert.equal(t.s.props[id].owner, null, `seized ${id}`);
    assert.equal(t.s.props[45].owner, 'p0', 'the most valuable deed is kept');
    assert.equal(moneyWhy(t, 'Change from the bank'), 1);
    assert.equal(t.p('p0').pos, 4); assert.equal(t.phase, 'buy', 'short of cash: still a choice');
  });
  test('buildings are sold at half price before a built deed is taken; mortgaged deeds count at their equity', () => {
    const t = t2().at('p0', 20).cash('p0', 0).own('p0', 1, 3, 8, 45);
    t.s.props[1].level = 2; t.s.props[3].level = 2; t.s.props[8].mortgaged = true;
    t.p('p0').loan = { n: 1, amount: 200, laps: 1, repay: 210, tile: 20, progress: 45 }; t.p('p0').loansTaken = 1;
    t.act('p0', { t: 'roll' }, [1, 2]);
    // 300 owed: mortgaged 08 (worth 50), Xiva stalls (4 × 25), 01 (60), 03 (60), then 45 (350) with 320 change
    assert.equal(t.s.props[8].owner, null); assert.ok(!t.s.props[8].mortgaged);
    for (const id of [1, 3]) { assert.equal(t.s.props[id].owner, null); assert.equal(t.s.props[id].level, 0); }
    assert.equal(t.s.props[45].owner, null);
    assert.equal(t.p('p0').cash, 320); assert.equal(t.phase, 'buy');
  });
  test('bankrupt when cash and deeds cannot cover; the turn passes on', () => {
    const t = t3().at('p0', 20).cash('p0', 50).own('p0', 8);
    t.p('p0').loan = { n: 1, amount: 300, laps: 1, repay: 315, tile: 20, progress: 45 }; t.p('p0').loansTaken = 1;
    t.act('p0', { t: 'roll' }, [1, 2]);
    assert.ok(t.p('p0').bankrupt); assert.equal(t.p('p0').loan, null);
    assert.equal(t.s.props[8].owner, null); assert.equal(t.cur, 'p1'); assert.equal(t.phase, 'preRoll');
    const u = t2().at('p0', 20).cash('p0', 0);
    u.p('p0').loan = { n: 1, amount: 300, laps: 1, repay: 315, tile: 20, progress: 45 };
    u.act('p0', { t: 'roll' }, [1, 2]);
    assert.equal(u.phase, 'gameOver'); assert.equal(u.s.winner, 'p1');
  });
  test('a card advance can end the lap: Gate pays, then the bank collects', () => {
    const t = t2().at('p0', 31); t.s.decks.post.draw = ['p1'];
    t.p('p0').loan = { n: 1, amount: 100, laps: 1, repay: 105, tile: 0, progress: 31 };
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 0); assert.equal(t.p('p0').loan, null); assert.equal(t.p('p0').cash, 1500 + 200 - 150);
  });
  test('a jump to Customs keeps completed laps; walking backwards counts down', () => {
    const t = t2().at('p0', 32); t.p('p0').loan = { n: 1, amount: 100, laps: 2, repay: 110, tile: 5, progress: 75 };
    t.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(t.p('p0').pos, 12); assert.equal(t.p('p0').loan!.progress, BOARD_SIZE + 7);
    const u = t2().at('p0', 5); u.s.decks.post.draw = ['p4']; u.p('p0').loan = { n: 1, amount: 100, laps: 1, repay: 105, tile: 5, progress: 0 };
    u.act('p0', { t: 'roll' }, [1, 3]);
    assert.equal(u.p('p0').pos, 6); assert.equal(u.p('p0').loan!.progress, 1);
  });
  test('bankruptcy and rematch clear loans', () => {
    const t = t2().own('p1', 45, 47).cash('p0', 10); t.s.props[47].level = 5;
    t.p('p0').loan = { n: 1, amount: 100, laps: 3, repay: 115, tile: 0, progress: 44 }; t.p('p0').loansTaken = 1;
    t.at('p0', 44).act('p0', { t: 'roll' }, [1, 2]).act('p0', { t: 'concede' });
    assert.equal(t.p('p0').loan, null);
    t.act('p0', { t: 'rematch' });
    assert.equal(t.p('p0').loansTaken, 0);
  });
});

describe('timers', () => {
  test('idle turn auto-rolls; idle management ends the turn', () => {
    const t = t2().own('p0', 4, 10);
    t.wait(t.s.settings.turnMs, [2, 2]);
    assert.equal(t.p('p0').pos, 4); assert.equal(t.phase, 'postRoll'); assert.ok(t.s.canRollAgain);
    t.wait(t.s.settings.turnMs, [1, 5]);
    assert.equal(t.p('p0').pos, 10);
    t.wait(t.s.settings.turnMs);
    assert.equal(t.cur, 'p1');
  });
  test('pausing saves remaining durations and resuming restores them', () => {
    const t = t2();
    t.now += 10000;
    t.s = pauseTimers(t.s, t.now);
    assert.equal(t.s.timer!.remaining, t.s.settings.turnMs - 10000);
    assert.equal(t.wait(10 * 60000), null);
    t.s = resumeTimers(t.s, t.now);
    assert.equal(t.wait(t.s.settings.turnMs - 10001), null);
    assert.ok(t.wait(1, [1, 2]));
  });
  test('restart restores paused timers from the last commit', () => {
    const t = t2();
    const s = restorePaused({ ...t.s, updatedAt: T0 + 5000 });
    assert.ok(s.paused); assert.equal(s.timer!.remaining, t.s.settings.turnMs - 5000);
    assert.ok(s.players.every(p => !p.connected));
    assert.equal(applyTimeout(s, { now: T0 + 999999 }), null);
  });
});

describe('what each browser sees', () => {
  test('public view hides deck order and RNG state', () => {
    const v = publicView(newGame(2), null) as any;
    assert.equal(v.rng, undefined);
    assert.equal(v.decks.news.draw, 8);
    assert.ok(!JSON.stringify(v).includes('"n1"'));
  });
  test('each seat sees only its own cash until the game is over', () => {
    const s = newGame(3);
    s.players[0].cash = 111; s.players[2].cash = 333;
    assert.deepEqual(publicView(s, 'p1').players.map(p => p.cash), [null, 1500, null]);
    assert.ok(!JSON.stringify(publicView(s, 'p1')).includes('333'));
    assert.ok(publicView(s, null).players.every(p => p.cash === null), 'spectators see no balances');
    assert.deepEqual(publicView(s, null, true).players.map(p => p.cash), [111, 1500, 333]);
    s.phase = 'gameOver';
    assert.deepEqual(publicView(s, 'p1').players.map(p => p.cash), [111, 1500, 333]);
  });
  test('money events carry amounts, never balances', () => {
    const t = t2().act('p0', { t: 'roll' }, [1, 2]).act('p0', { t: 'buy' });
    const m = t.events.filter(e => e.t === 'money');
    assert.ok(m.length > 0 && m.every(e => !('cash' in e)));
  });
  test('rooms saved by an older version return to the lobby on the new board', () => {
    const s = newGame(2) as any;
    delete s.v; for (const p of s.players) { delete p.loan; delete p.loansTaken; p.pos = 39; }
    const m = migrateState(s);
    assert.equal(m.v, STATE_VERSION); assert.equal(m.phase, 'lobby');
    assert.ok(m.players.every(p => p.cash === START_CASH && p.pos === 0 && p.loan === null && p.loansTaken === 0));
    assert.equal(Object.keys(m.props).length, DEEDS.length);
    assert.ok(m.log.at(-1)!.text.includes('back in the lobby'));
    assert.equal(migrateState(m), m, 'current rooms are untouched');
  });
});

describe('every deed', () => {
  test('rent ladder for all 30 district deeds at every level, bare and complete-set', () => {
    assert.equal(Object.values(SETS).reduce((n, s) => n + s.tiles.length, 0), 30);
    for (const [setId, set] of Object.entries(SETS)) {
      for (const tile of set.tiles) {
        const t = t2();
        t.own('p1', tile);
        assert.equal(rentFor(t.s, tile, 7).amount, set.rents[0], `bare ${tile}`);
        t.own('p1', ...set.tiles);
        assert.equal(rentFor(t.s, tile, 7).amount, set.rents[0] * 2, `complete set ${tile}`);
        for (let lv = 1; lv <= 5; lv++) {
          for (const x of set.tiles) t.s.props[x].level = lv;
          assert.equal(rentFor(t.s, tile, 7).amount, set.rents[lv], `${setId} ${tile} level ${lv}`);
        }
        // landing really charges it
        for (const x of set.tiles) t.s.props[x].level = 0;
        t.at('p0', wrap(tile - 3));
        t.act('p0', { t: 'roll' }, [1, 2]);
        assert.equal(t.p('p1').cash, CASH + set.rents[0] * 2, `charged on ${tile}`);
      }
    }
  });
  test('stations 25/50/100/200 by active count; utilities x4 / x10 for every roll', () => {
    const stations = [6, 18, 30, 42];
    for (let n = 1; n <= 4; n++) {
      const t = t2(); t.own('p1', ...stations.slice(0, n));
      for (const s of stations.slice(0, n)) assert.equal(rentFor(t.s, s, 7).amount, [25, 50, 100, 200][n - 1]);
    }
    for (let roll = 2; roll <= 12; roll++) {
      const t = t2(); t.own('p1', 14);
      assert.equal(rentFor(t.s, 14, roll).amount, roll * 4);
      t.own('p1', 33);
      assert.equal(rentFor(t.s, 33, roll).amount, roll * 10);
    }
  });
  test('every deed can be bought at its printed price and mortgaged for half', () => {
    let bought = 0;
    for (const id of DEEDS) {
      const t = t2();
      const from = wrap(id - 3);
      t.at('p0', from).act('p0', { t: 'roll' }, [1, 2]);
      const pass = from + 3 >= BOARD_SIZE ? 200 : 0;
      assert.equal(t.phase, 'buy', `offered ${id}`);
      t.act('p0', { t: 'buy' });
      assert.equal(t.p('p0').cash, CASH + pass - TILES[id].price!, `buy ${id}`);
      t.act('p0', { t: 'mortgage', tile: id });
      assert.equal(t.p('p0').cash, CASH + pass - TILES[id].price! + Math.floor(TILES[id].price! / 2), `mortgage ${id}`);
      bought++;
    }
    assert.equal(bought, DEEDS.length);
  });
});

describe('host pause', () => {
  test('only the host pauses; everything waits, including the clock, until the host resumes', () => {
    const t = new Table(newGame(2));
    t.fails('p1', { t: 'pause' }, /Only the host/);
    t.now += 5000;
    t.act('p0', { t: 'pause' });
    assert.equal(t.s.pausedBy, 'p0'); assert.equal(t.s.timer!.deadline, null);
    t.fails('p0', { t: 'roll' }, /paused by P0/);
    t.fails('p0', { t: 'pause' }, /paused/);
    assert.equal(t.wait(10 * 60000), null, 'no timeout while paused');
    // a reconnect does not undo the host's pause
    assert.equal(resumeTimers(t.s, t.now), t.s);
    t.fails('p1', { t: 'resume' }, /Only the host/);
    t.act('p0', { t: 'resume' });
    assert.equal(t.s.pausedBy, null);
    assert.equal(t.s.timer!.deadline, t.now + t.s.settings.turnMs - 5000, 'the clock keeps the time that was left');
    t.act('p0', { t: 'roll' }, [1, 2]);
    t.fails('p0', { t: 'resume' }, /not paused/);
  });
});
