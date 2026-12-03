// Authoritative room manager: validates intentions, applies the rules engine, persists, then broadcasts.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import {
  createGame, addPlayer, applyAction, applyTimeout, setConnected, transferHost, pauseTimers, resumeTimers, restorePaused,
  publicView, nextDeadline, migrateState, RuleError, SEQ_GUARDED, type Action, type GameState, type GameEvent, type Settings,
} from '../shared/engine.ts';
import { TILES as BOARD, DEEDS } from '../shared/board.ts';
import { animMs } from '../shared/timing.ts';
import { isPieceId } from '../shared/pieces.ts';
import { CODE_ALPHABET, CODE_LENGTH, REACTIONS, type ActRes, type StateMsg } from '../shared/protocol.ts';
import type { Store, Secrets } from './db.ts';
import { botMove } from './bot.ts';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const ACTION_KEEP = 500;
const HOST_GRACE_MS = 20000;
const BOT_THINK_MS = 900; // pause after the animations before a computer player moves

/** `state` goes to one socket: each seat gets its own view (other players' cash is hidden). */
export interface Broadcaster { state(socketId: string, msg: StateMsg): void; reaction(code: string, pid: string, text: string): void }

/** Decision timers start when the browsers have finished showing the dice, the walk and any card. */
function allowForAnimation(s: GameState, events: GameEvent[]) {
  const ms = animMs(events);
  if (ms && s.timer && s.timer.deadline !== null) s.timer.deadline += ms;
}

/** Rules context; test hooks may queue fixed dice. */
function ctxFor(room: Room, now: number) {
  const forced = room.secrets.forcedDice;
  return { now, dice: forced?.length ? () => forced.shift()! : undefined };
}

export class Room {
  state: GameState;
  secrets: Secrets;
  sockets = new Map<string, string | null>(); // socket id -> player id (null = spectator)
  hostTimer: NodeJS.Timeout | null = null;
  lastReaction = new Map<string, number>();
  botAt = 0; // earliest time a computer player may move
  constructor(state: GameState, secrets: Secrets) { this.state = state; this.secrets = secrets; }
  connectedPids() { return new Set([...this.sockets.values()].filter((x): x is string => !!x)); }
}

export class RoomManager {
  rooms = new Map<string, Room>();
  store: Store; out: Broadcaster; settings: Partial<Settings>;
  constructor(store: Store, out: Broadcaster, settings: Partial<Settings> = {}) { this.store = store; this.out = out; this.settings = settings; }

  newCode() {
    for (let i = 0; i < 50; i++) {
      let c = '';
      for (let j = 0; j < CODE_LENGTH; j++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(c) && !this.store.exists(c)) return c;
    }
    throw new Error('Could not allocate a room code');
  }

  create(): string {
    const code = this.newCode();
    const room = new Room(createGame(code, Date.now(), randomInt(2 ** 31), this.settings), { tokens: {}, actionIds: [] });
    this.rooms.set(code, room);
    this.store.save(room.state, room.secrets);
    return code;
  }

  get(code: string): Room | null {
    let r = this.rooms.get(code);
    if (r) return r;
    const row = this.store.load(code);
    if (!row) return null;
    // Loaded after a restart (or after being unloaded): nobody is connected yet, so timers stay paused.
    // Rooms saved by an older version are converted first (a game in progress returns to the lobby).
    r = new Room(restorePaused(migrateState(row.state)), row.secrets);
    r.state.settings = { ...r.state.settings, ...this.settings };
    this.rooms.set(code, r);
    return r;
  }

  commit(room: Room, next: GameState, events: GameEvent[], actionId?: string) {
    room.state = next;
    if (actionId) {
      room.secrets.actionIds.push(actionId);
      if (room.secrets.actionIds.length > ACTION_KEEP) room.secrets.actionIds.splice(0, room.secrets.actionIds.length - ACTION_KEEP);
    }
    this.store.save(next, room.secrets);
    const now = Date.now();
    room.botAt = now + animMs(events) + BOT_THINK_MS;
    for (const [socketId, pid] of room.sockets) this.out.state(socketId, { state: publicView(next, pid), events, now });
  }

  /** Resolve a reconnect credential to a seat. */
  identify(room: Room, token: string | null | undefined): string | null {
    if (!token || typeof token !== 'string') return null;
    const pid = room.secrets.tokens[hash(token)];
    return pid && room.state.players.some(p => p.id === pid) ? pid : null;
  }

  attach(room: Room, socketId: string, pid: string | null) {
    room.sockets.set(socketId, pid);
    if (!pid) return;
    let s = setConnected(room.state, pid, true, Date.now());
    if (s.paused) s = resumeTimers(s, Date.now());
    if (s !== room.state) this.commit(room, s, []);
    if (room.state.hostId === pid && room.hostTimer) { clearTimeout(room.hostTimer); room.hostTimer = null; }
  }

  detach(room: Room, socketId: string) {
    const pid = room.sockets.get(socketId);
    room.sockets.delete(socketId);
    if (!pid || room.connectedPids().has(pid)) return;
    let s = setConnected(room.state, pid, false, Date.now());
    // Pause when no person is watching: while computers still play, a bankrupt person watching counts too.
    const people = s.players.filter(p => !p.bot && (!p.bankrupt || s.players.some(b => b.bot && !b.bankrupt)));
    if (people.every(p => !p.connected) && s.phase !== 'lobby' && s.phase !== 'gameOver') s = pauseTimers(s, Date.now());
    if (s !== room.state) this.commit(room, s, []);
    if (room.state.hostId === pid) {
      if (room.hostTimer) clearTimeout(room.hostTimer);
      room.hostTimer = setTimeout(() => {
        room.hostTimer = null;
        const host = room.state.players.find(p => p.id === room.state.hostId);
        if (host && !host.connected) {
          const t = transferHost(room.state, Date.now());
          if (t !== room.state) this.commit(room, t, []);
        }
      }, HOST_GRACE_MS);
    }
  }

  /** Take a seat. Idempotent per reconnect key: repeating a join (e.g. after a dropped reply) returns the same seat. */
  join(room: Room, socketId: string, name: string, piece: unknown, token: string): { pid: string } {
    const existing = this.identify(room, token);
    if (existing) { this.attach(room, socketId, existing); return { pid: existing }; }
    const pid = randomBytes(6).toString('hex');
    const next = addPlayer(room.state, pid, name, isPieceId(piece) ? piece : undefined, Date.now());
    room.secrets.tokens[hash(token)] = pid;
    room.sockets.set(socketId, pid);
    this.commit(room, next, []);
    return { pid };
  }

  act(room: Room, pid: string | null, actionId: unknown, baseSeq: unknown, raw: unknown): ActRes {
    if (!pid) return { ok: false, error: 'Join the table to play.' };
    if (typeof actionId !== 'string' || actionId.length < 8 || actionId.length > 64) return { ok: false, error: 'Bad request.' };
    if (room.secrets.actionIds.includes(actionId)) return { ok: true, duplicate: true, seq: room.state.seq };
    const action = sanitizeAction(raw);
    if (!action) return { ok: false, error: 'Unknown action.' };
    if (SEQ_GUARDED.includes(action.t) && baseSeq !== room.state.act) {
      return { ok: false, error: 'The table changed before your click arrived. Check the board and try again.' };
    }
    try {
      const r = applyAction(room.state, pid, action, ctxFor(room, Date.now()));
      allowForAnimation(r.state, r.events);
      if (action.t === 'leave') this.dropTokens(room, pid);
      if (action.t === 'kick') this.dropTokens(room, action.pid);
      this.commit(room, r.state, r.events, actionId);
      return { ok: true, seq: r.state.seq };
    } catch (e) {
      if (e instanceof RuleError) return { ok: false, error: e.message };
      console.error('[act] unexpected error', room.state.code, action.t, e);
      return { ok: false, error: 'That action could not be completed.' };
    }
  }

  dropTokens(room: Room, pid: string) {
    for (const [h, p] of Object.entries(room.secrets.tokens)) if (p === pid) delete room.secrets.tokens[h];
  }

  react(room: Room, pid: string | null, text: unknown) {
    if (!pid || !REACTIONS.includes(text as any)) return;
    const now = Date.now();
    if (now - (room.lastReaction.get(pid) ?? 0) < 1200) return;
    room.lastReaction.set(pid, now);
    this.out.reaction(room.state.code, pid, text as string);
  }

  /** Fire due idle timers; drop rooms nobody has watched for a while (they stay in the database). */
  tick() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      const d = nextDeadline(room.state);
      if (d !== null && d <= now) {
        try {
          const r = applyTimeout(room.state, ctxFor(room, now));
          if (r) { allowForAnimation(r.state, r.events); this.commit(room, r.state, r.events); }
        } catch (e) {
          console.error('[tick] timeout failed', room.state.code, e);
        }
      }
      if (now >= room.botAt) this.botStep(room, now);
      if (!room.sockets.size && now - room.state.updatedAt > 30 * 60000) this.rooms.delete(room.state.code);
    }
  }

  /** Let one computer player make its move. On a failure the phase timer resolves the turn instead. */
  botStep(room: Room, now: number) {
    const m = botMove(room.state);
    if (!m) return;
    try {
      const r = applyAction(room.state, m.pid, m.action, ctxFor(room, now));
      allowForAnimation(r.state, r.events);
      this.commit(room, r.state, r.events);
    } catch (e) {
      console.error('[bot] move failed', room.state.code, m.action.t, e);
      room.botAt = now + 5000;
    }
  }

  // ---- test hooks (only when ALLOW_TEST_HOOKS=1) ----
  testDice(room: Room, dice: [number, number][]) { room.secrets.forcedDice = dice; }
  testPatch(room: Room, patch: (s: GameState) => void) {
    const s = structuredClone(room.state);
    patch(s);
    s.seq += 1; s.updatedAt = Date.now();
    this.commit(room, s, []);
  }
}

const INT = (x: unknown) => typeof x === 'number' && Number.isInteger(x);
const TILE = (x: unknown) => INT(x) && (x as number) >= 0 && (x as number) < BOARD.length;
const TILES = (x: unknown) => Array.isArray(x) && x.length <= DEEDS.length && x.every(TILE);
const CASH = (x: unknown) => INT(x) && (x as number) >= 0 && (x as number) <= 10_000_000;

/** Validate the shape of a client intention before it reaches the rules engine. */
export function sanitizeAction(a: any): Action | null {
  if (!a || typeof a !== 'object' || typeof a.t !== 'string') return null;
  switch (a.t) {
    case 'profile': return { t: 'profile', ...(typeof a.name === 'string' ? { name: a.name.slice(0, 40) } : {}), ...(isPieceId(a.piece) ? { piece: a.piece } : {}) };
    case 'ready': return { t: 'ready', ready: !!a.ready };
    case 'kick': return typeof a.pid === 'string' ? { t: 'kick', pid: a.pid } : null;
    case 'bid': return INT(a.amount) ? { t: 'bid', amount: a.amount } : null;
    case 'takeLoan': return INT(a.amount) && INT(a.laps) ? { t: 'takeLoan', amount: a.amount, laps: a.laps } : null;
    case 'build': case 'sell': case 'mortgage': case 'redeem': return TILE(a.tile) ? { t: a.t, tile: a.tile } : null;
    case 'proposeTrade':
      return typeof a.to === 'string' && CASH(a.giveCash) && CASH(a.getCash) && TILES(a.giveTiles) && TILES(a.getTiles)
        ? { t: 'proposeTrade', to: a.to, giveCash: a.giveCash, getCash: a.getCash, giveTiles: a.giveTiles, getTiles: a.getTiles } : null;
    case 'acceptTrade': case 'rejectTrade': return typeof a.tradeId === 'string' ? { t: a.t, tradeId: a.tradeId } : null;
    case 'start': case 'leave': case 'addBot': case 'pause': case 'resume': case 'roll': case 'rollDoubles': case 'payFine': case 'buy': case 'decline': case 'skip':
    case 'cancelTrade': case 'settleDebt': case 'concede': case 'endTurn': case 'rematch': case 'repayLoan':
      return { t: a.t };
    default: return null;
  }
}
