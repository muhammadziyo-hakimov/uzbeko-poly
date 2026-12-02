// The browser shows each update in order: dice, then the walk, then any card, then the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, Table } from './helpers.ts';
import { timeline, animMs, DICE_MS, STEP_MS, SETTLE_MS, CARD_MS, JUMP_MS } from '../src/shared/timing.ts';

test('dice, then the walk, then the card, then its money', () => {
  const t = new Table(newGame(2)).at('p0', 5); t.s.decks.post.draw = ['p6'];
  t.act('p0', { t: 'roll' }, [1, 3]);
  const { beats, total } = timeline(t.events);
  const at = (k: string) => beats.find(b => b.event.t === k)!.at;
  const walk = DICE_MS + 4 * STEP_MS + SETTLE_MS;
  assert.equal(at('dice'), 0);
  assert.equal(at('move'), DICE_MS);
  assert.equal(at('card'), walk);
  assert.equal(at('money'), walk + CARD_MS);
  assert.equal(total, walk + CARD_MS);
  assert.deepEqual(beats.map(b => b.at), [...beats.map(b => b.at)].sort((a, b) => a - b), 'never out of order');
});

test('a jump to Customs and updates without movement', () => {
  const t = new Table(newGame(2)).at('p0', 32).act('p0', { t: 'roll' }, [1, 3]);
  assert.equal(animMs(t.events), DICE_MS + 4 * STEP_MS + SETTLE_MS + JUMP_MS);
  const u = new Table(newGame(2)).own('p0', 1, 3).act('p0', { t: 'build', tile: 1 });
  assert.equal(animMs(u.events), 0);
});
