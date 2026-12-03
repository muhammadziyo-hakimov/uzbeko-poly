// Computer players: lobby rules and full games played only by bots.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { T0 } from './helpers.ts';
import { createGame, addPlayer, applyAction, applyTimeout, nextDeadline, transferHost, restorePaused, setConnected, MAX_PLAYERS, type GameState } from '../src/shared/engine.ts';
import { botMove } from '../src/server/bot.ts';

const at = { now: T0 };
const act = (s: GameState, pid: string, a: Parameters<typeof applyAction>[2]) => applyAction(s, pid, a, at).state;
function lobby(bots: number) {
  let s = addPlayer(createGame('BOTS', T0, 7), 'h', 'Host', undefined, T0);
  for (let i = 0; i < bots; i++) s = act(s, 'h', { t: 'addBot' });
  return s;
}

describe('computer players in the lobby', () => {
  test('the host adds ready computers up to a full table; others cannot', () => {
    let s = lobby(1);
    assert.deepEqual(s.players.map(p => [p.name, !!p.bot, p.ready, p.connected]), [['Host', false, false, true], ['Computer 1', true, true, true]]);
    s = addPlayer(s, 'g', 'Guest', undefined, T0);
    assert.throws(() => act(s, 'g', { t: 'addBot' }), /Only the host/);
    while (s.players.length < MAX_PLAYERS) s = act(s, 'h', { t: 'addBot' });
    assert.throws(() => act(s, 'h', { t: 'addBot' }), /full/);
    assert.equal(new Set(s.players.map(p => p.piece)).size, MAX_PLAYERS);
  });

  test('one person plus one computer can start; the host can remove a computer', () => {
    let s = act(lobby(2), 'h', { t: 'kick', pid: 'bot-1' });
    assert.deepEqual(s.players.map(p => p.name), ['Host', 'Computer 2']);
    s = act(s, 'h', { t: 'addBot' });
    assert.equal(s.players[2].name, 'Computer 1');
    s = act(s, 'h', { t: 'start' });
    assert.equal(s.phase, 'preRoll');
  });

  test('a computer never becomes host, and stays ready and connected after a rematch or restart', () => {
    let s = act(lobby(2), 'h', { t: 'leave' });
    assert.equal(s.hostId, null);
    s = addPlayer(s, 'g', 'Guest', undefined, T0);
    assert.equal(s.hostId, 'g');
    s = setConnected(s, 'g', false, T0);
    assert.equal(transferHost(s, T0).hostId, 'g');
    s = restorePaused(s);
    assert.deepEqual(s.players.map(p => p.connected), [true, true, false]);
  });
});

/** Play a whole game where every seat is a computer; timeouts fire only when no bot wants to move. */
function botsOnly(seed: number, n: number) {
  let s = createGame('SIM', T0, seed);
  s = addPlayer(s, 'h', 'Host', undefined, T0);
  for (let i = 1; i < n; i++) s = act(s, 'h', { t: 'addBot' });
  s = act(s, 'h', { t: 'start' });
  for (const p of s.players) p.bot = true;
  let now = T0, moves = 0;
  const stuck: string[] = [];
  while (s.phase !== 'gameOver' && moves < 60000) {
    const m = botMove(s);
    if (m) { now += 10; s = applyAction(s, m.pid, m.action, { now }).state; moves++; continue; }
    if (s.phase !== 'auction') stuck.push(s.phase);
    now = nextDeadline(s)!;
    s = applyTimeout(s, { now })!.state;
  }
  return { s, moves, stuck };
}

describe('games played only by computers', () => {
  for (const [seed, n] of [[1, 2], [2, 3], [3, 4], [4, 6], [5, 4]]) {
    test(`seed ${seed}, ${n} players: every move is legal and someone wins`, () => {
      const { s, stuck } = botsOnly(seed, n);
      assert.deepEqual(stuck, [], 'a bot should never leave its own turn to the timer');
      assert.equal(s.phase, 'gameOver');
      assert.ok(s.winner);
    });
  }

  test('a computer buys what it can afford and answers trades fairly', () => {
    let s = lobby(1);
    s = act(s, 'h', { t: 'start' });
    const bot = s.players.find(p => p.bot)!;
    s.turn = s.players.indexOf(bot); s.phase = 'buy'; s.pendingBuy = 1;
    assert.deepEqual(botMove(s), { pid: bot.id, action: { t: 'buy' } });
    bot.cash = 100;
    assert.deepEqual(botMove(s)!.action, { t: 'skip' });
    // a person offers cash for a 60 deed: 1 is refused, 100 (over 1.25×) accepted
    s.phase = 'preRoll'; s.pendingBuy = null; s.props[1].owner = bot.id; bot.cash = 500;
    s.trade = { id: 'x', from: 'h', to: bot.id, giveCash: 1, giveTiles: [], getCash: 0, getTiles: [1], deadline: null, remaining: null };
    assert.equal(botMove(s)!.action.t, 'rejectTrade');
    s.trade.giveCash = 100;
    assert.equal(botMove(s)!.action.t, 'acceptTrade');
    // the deed would complete the person's set: only 3× its price will do
    s.props[3].owner = 'h';
    assert.equal(botMove(s)!.action.t, 'rejectTrade');
    s.trade.giveCash = 180;
    assert.equal(botMove(s)!.action.t, 'acceptTrade');
  });

  test('a computer one deed short of a set offers 3× cash to another computer only, once per turn', () => {
    let s = lobby(2);
    s = act(s, 'h', { t: 'start' });
    const [b1, b2] = s.players.filter(p => p.bot);
    s.turn = s.players.indexOf(b1); s.phase = 'postRoll'; b1.cash = 600;
    s.props[1].owner = b1.id; s.props[3].owner = b2.id;
    assert.deepEqual(botMove(s)!.action, { t: 'proposeTrade', to: b2.id, giveCash: 180, giveTiles: [], getCash: 0, getTiles: [3] });
    s = applyAction(s, b1.id, botMove(s)!.action, at).state;
    s = applyAction(s, b2.id, { t: 'rejectTrade', tradeId: s.trade!.id }, at).state;
    assert.equal(botMove(s)!.action.t, 'endTurn');
    s.log.push({ n: 0, seq: 0, text: '', kind: 'turn' }); s.props[3].owner = 'h';
    assert.equal(botMove(s)!.action.t, 'endTurn');
  });

  test('a computer offers a person a set-for-set swap once, and waits for the answer', () => {
    let s = act(lobby(1), 'h', { t: 'start' });
    const b = s.players.find(p => p.bot)!;
    s.turn = s.players.indexOf(b); s.phase = 'postRoll'; b.cash = 600;
    s.props[1].owner = b.id; s.props[3].owner = 'h'; // set A: the bot needs 3
    s.props[4].owner = 'h'; s.props[5].owner = b.id; // set B: the person needs 5
    assert.deepEqual(botMove(s)!.action, { t: 'proposeTrade', to: 'h', giveCash: 0, giveTiles: [5], getCash: 0, getTiles: [3] });
    s = applyAction(s, b.id, botMove(s)!.action, at).state;
    assert.equal(botMove(s), null, 'the bot waits instead of ending its turn');
    s = act(s, 'h', { t: 'rejectTrade', tradeId: s.trade!.id });
    s.log.push({ n: 0, seq: 0, text: '', kind: 'turn' });
    assert.equal(botMove(s)!.action.t, 'endTurn', 'a person is not asked again');
  });

  test('with a complete set, a computer mortgages a spare deed to build up to level 3', () => {
    let s = act(lobby(1), 'h', { t: 'start' });
    const b = s.players.find(p => p.bot)!;
    s.turn = s.players.indexOf(b); s.phase = 'postRoll'; b.cash = 40;
    s.props[1].owner = b.id; s.props[3].owner = b.id; s.props[6].owner = b.id; // set A + a station
    assert.deepEqual(botMove(s)!.action, { t: 'mortgage', tile: 6 });
    s = applyAction(s, b.id, botMove(s)!.action, at).state;
    assert.equal(botMove(s)!.action.t, 'build');
  });
});
