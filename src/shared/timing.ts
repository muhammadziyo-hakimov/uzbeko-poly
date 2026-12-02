// How long the browser takes to show each rules event, in order. The client plays updates on this timeline
// (dice, then the walk, then the card, then the rest), and the server adds the same time to decision timers
// so nobody loses seconds while pieces are still moving.
import type { GameEvent } from './engine.ts';

export const DICE_MS = 1150; // tumble (1 s) plus a short settle
export const STEP_MS = 250; // one space of walking
export const SETTLE_MS = 300; // stepping into the resting spot on the last space
export const JUMP_MS = 1200; // the hop to Customs
export const CARD_MS = 1700; // the card flips over and can be read before its effect happens

/** Time the event holds the timeline before the next event is shown. */
export function holdMs(e: GameEvent): number {
  switch (e.t) {
    case 'dice': return DICE_MS;
    case 'move': return e.mode === 'jump' ? JUMP_MS : Math.abs(e.steps) * STEP_MS + SETTLE_MS;
    case 'card': return CARD_MS;
    default: return 0;
  }
}

/** When each event is shown (ms from the start of the update) and how long the whole update takes. */
export function timeline(events: GameEvent[]): { beats: { at: number; event: GameEvent }[]; total: number } {
  let t = 0;
  const beats = events.map(event => { const at = t; t += holdMs(event); return { at, event }; });
  return { beats, total: t };
}

export const animMs = (events: GameEvent[]) => timeline(events).total;
