import assert from 'node:assert/strict';
import { createGame, addPlayer, applyAction, applyTimeout, type Action, type GameState, type GameEvent } from '../src/shared/engine.ts';
import { deckCards } from '../src/shared/cards.ts';

export const T0 = 1_000_000;
/** Round balance the arithmetic tests start from; the real START_CASH is checked in the 'start' tests. */
export const CASH = 1500;

/** A started game with players p0..p(n-1) in that turn order and decks in printed order. */
export function newGame(n = 2, cash: number | null = CASH): GameState {
  let s = createGame('TEST', T0, 42);
  for (let i = 0; i < n; i++) s = addPlayer(s, `p${i}`, `P${i}`, undefined, T0);
  for (const p of s.players) p.ready = true;
  s = applyAction(s, 'p0', { t: 'start' }, { now: T0 }).state;
  s.players.sort((a, b) => a.id.localeCompare(b.id));
  s.turn = 0;
  if (cash !== null) for (const p of s.players) p.cash = cash;
  s.decks = { news: { draw: deckCards('news'), discard: [] }, post: { draw: deckCards('post'), discard: [] } };
  return s;
}

export class Table {
  s: GameState;
  now = T0;
  dice: [number, number][] = [];
  events: GameEvent[] = [];
  constructor(s: GameState) { this.s = s; }
  ctx() { return { now: this.now, dice: () => { const d = this.dice.shift(); if (!d) throw new Error('dice queue empty'); return d; } }; }
  act(pid: string, a: Action, ...dice: [number, number][]) {
    this.dice.push(...dice);
    const r = applyAction(this.s, pid, a, this.ctx());
    this.s = r.state; this.events = r.events;
    assert.equal(this.dice.length, 0, 'all queued dice should be used');
    return this;
  }
  fails(pid: string, a: Action, re?: RegExp) {
    assert.throws(() => applyAction(this.s, pid, a, this.ctx()), re ?? /./);
    return this;
  }
  /** Advance the clock and apply any due timeout. */
  wait(ms: number, ...dice: [number, number][]) {
    this.now += ms;
    this.dice.push(...dice);
    const r = applyTimeout(this.s, this.ctx());
    if (r) { this.s = r.state; this.events = r.events; }
    return r;
  }
  p(id: string) { return this.s.players.find(p => p.id === id)!; }
  own(pid: string, ...tiles: number[]) { for (const t of tiles) this.s.props[t].owner = pid; return this; }
  at(pid: string, pos: number) { this.p(pid).pos = pos; return this; }
  cash(pid: string, c: number) { this.p(pid).cash = c; return this; }
  get phase() { return this.s.phase; }
  get cur() { return this.s.players[this.s.turn].id; }
}
