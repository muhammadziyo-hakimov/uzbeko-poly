// Pure rules engine: (state, action, ctx) -> new state + ordered events. No I/O.
// The server is the only caller that commits results; the client only reads helpers.

import {
  TILES, SETS, START_CASH, GATE_PAY, CUSTOMS_FINE, STATION_RENT, UTILITY_MULT, CUSTOMS_TILE, MAX_LEVEL,
  STATIONS, UTILITIES, DEEDS, BOARD_SIZE, wrap, mortgageValue, redeemCost, formatSom, type SetId,
  LOAN_MIN, LOAN_MAX, LOAN_LIMIT, LOAN_MAX_LAPS, loanRepay, loanOverdue,
} from './board.ts';
import { CARD_BY_ID, deckCards, DECK_NAMES, type DeckId } from './cards.ts';
import { PIECE_BY_ID, PIECES, isPieceId, type PieceId } from './pieces.ts';

export type Phase = 'lobby' | 'preRoll' | 'buy' | 'auction' | 'debt' | 'postRoll' | 'gameOver';

export interface Player {
  id: string;
  name: string;
  piece: PieceId;
  cash: number;
  pos: number;
  detained: boolean;
  jailTries: number;
  bankrupt: boolean;
  connected: boolean;
  ready: boolean;
  loan: Loan | null;
  loansTaken: number;
  /** A computer player: the server plays its turns (see server/bot.ts). Always ready and connected. */
  bot?: boolean;
}

/**
 * A bank loan. `progress` counts spaces walked forward since the loan was taken (backward moves subtract);
 * every BOARD_SIZE spaces is one lap back to the space where it was taken. Jumps to Customs keep the lap count.
 */
export interface Loan { n: number; amount: number; laps: number; repay: number; tile: number; progress: number }

export interface PropState { owner: string | null; mortgaged: boolean; level: number }
export interface Timer { kind: Phase; deadline: number | null; remaining: number | null; duration: number }
export interface Deck { draw: string[]; discard: string[] }
export type Cont = { k: 'post' } | { k: 'jailMove'; total: number };
export interface Debt { debtor: string; creditor: string | null; amount: number; reason: string; then: Cont }
export interface Auction { tile: number; high: number; bidder: string | null; bids: number }
export interface Trade {
  id: string; from: string; to: string;
  giveCash: number; giveTiles: number[]; getCash: number; getTiles: number[];
  deadline: number | null; remaining: number | null;
}
export interface LogEntry { n: number; seq: number; text: string; kind: string; pid?: string }
export interface Standing { pid: string; place: number; netWorth: number; bankrupt: boolean }
export interface Dice { d1: number; d2: number; by: string; n: number }
export interface Settings { turnMs: number; buyMs: number; auctionMs: number; debtMs: number; tradeMs: number }

/** Bumped when saved rooms need converting (board size, new fields). */
export const STATE_VERSION = 2;

export interface GameState {
  v: number;
  code: string;
  seq: number;
  /** Counts rule actions and timeouts only (not presence changes); click guards compare against this. */
  act: number;
  phase: Phase;
  createdAt: number;
  updatedAt: number;
  hostId: string | null;
  players: Player[]; // turn order once the game starts
  turn: number;
  props: Record<number, PropState>;
  dice: Dice | null;
  rolls: number;
  doublesCount: number;
  canRollAgain: boolean;
  landingRoll: number;
  pendingBuy: number | null;
  auction: Auction | null;
  debt: Debt | null;
  trade: Trade | null;
  decks: Record<DeckId, Deck>;
  lastCard: { deck: DeckId; id: string; by: string; n: number } | null;
  timer: Timer | null;
  paused: boolean;
  /** Set when the host paused the game on purpose: only the host's resume restarts it (not a reconnect). */
  pausedBy?: string | null;
  log: LogEntry[];
  logN: number;
  winner: string | null;
  decisive: string | null;
  standings: Standing[] | null;
  bankruptOrder: string[];
  settings: Settings;
  rng: number; // secret: seeded PRNG state
  game: number; // match counter (rematches)
}

export type Action =
  | { t: 'profile'; name?: string; piece?: PieceId }
  | { t: 'ready'; ready: boolean }
  | { t: 'start' }
  | { t: 'leave' }
  | { t: 'kick'; pid: string }
  | { t: 'addBot' }
  | { t: 'pause' }
  | { t: 'resume' }
  | { t: 'roll' }
  | { t: 'rollDoubles' }
  | { t: 'payFine' }
  | { t: 'buy' }
  | { t: 'decline' }
  | { t: 'skip' }
  | { t: 'bid'; amount: number }
  | { t: 'build'; tile: number }
  | { t: 'sell'; tile: number }
  | { t: 'mortgage'; tile: number }
  | { t: 'redeem'; tile: number }
  | { t: 'proposeTrade'; to: string; giveCash: number; giveTiles: number[]; getCash: number; getTiles: number[] }
  | { t: 'cancelTrade' }
  | { t: 'acceptTrade'; tradeId: string }
  | { t: 'rejectTrade'; tradeId: string }
  | { t: 'settleDebt' }
  | { t: 'concede' }
  | { t: 'endTurn' }
  | { t: 'takeLoan'; amount: number; laps: number }
  | { t: 'repayLoan' }
  | { t: 'rematch' };

export type GameEvent =
  | { t: 'dice'; pid: string; d1: number; d2: number; n: number }
  | { t: 'move'; pid: string; from: number; to: number; steps: number; mode: 'walk' | 'jump' }
  | { t: 'money'; pid: string; delta: number; why: string }
  | { t: 'card'; pid: string; deck: DeckId; id: string }
  | { t: 'owner'; tile: number; owner: string | null }
  | { t: 'level'; tile: number; level: number }
  | { t: 'customs'; pid: string }
  | { t: 'bankrupt'; pid: string; creditor: string | null }
  | { t: 'gameOver'; winner: string }
  | { t: 'start' }
  | { t: 'turn'; pid: string }
  | { t: 'note'; text: string };

export interface Ctx {
  now: number;
  /** Optional deterministic dice for tests; otherwise the seeded RNG in state is used. */
  dice?: () => [number, number];
}

export class RuleError extends Error {}
const fail = (msg: string): never => { throw new RuleError(msg); };

export const DEFAULT_SETTINGS: Settings = { turnMs: 45000, buyMs: 30000, auctionMs: 15000, debtMs: 90000, tradeMs: 45000 };
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
const LOG_KEEP = 120;
/** Flow actions that must be based on the latest committed state (guards double clicks). */
export const SEQ_GUARDED: Action['t'][] = ['roll', 'rollDoubles', 'payFine', 'buy', 'decline', 'skip', 'endTurn', 'settleDebt', 'concede', 'start', 'rematch', 'takeLoan', 'repayLoan', 'addBot'];

// ---------- RNG ----------
function nextRand(s: GameState) {
  // mulberry32
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle<T>(s: GameState, arr: T[]) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(s) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function rollDice(s: GameState, ctx: Ctx): [number, number] {
  if (ctx.dice) return ctx.dice();
  return [1 + Math.floor(nextRand(s) * 6), 1 + Math.floor(nextRand(s) * 6)];
}

// ---------- creation ----------
export function createGame(code: string, now: number, seed: number, settings: Partial<Settings> = {}): GameState {
  const props: Record<number, PropState> = {};
  for (const id of DEEDS) props[id] = { owner: null, mortgaged: false, level: 0 };
  return {
    v: STATE_VERSION, code, seq: 0, act: 0, phase: 'lobby', createdAt: now, updatedAt: now, hostId: null, players: [], turn: 0, props,
    dice: null, rolls: 0, doublesCount: 0, canRollAgain: false, landingRoll: 0, pendingBuy: null, auction: null,
    debt: null, trade: null, decks: { news: { draw: deckCards('news'), discard: [] }, post: { draw: deckCards('post'), discard: [] } },
    lastCard: null, timer: null, paused: false, pausedBy: null, log: [], logN: 0, winner: null, decisive: null, standings: null,
    bankruptOrder: [], settings: { ...DEFAULT_SETTINGS, ...settings }, rng: seed | 0, game: 0,
  };
}

export function addPlayer(s0: GameState, id: string, name: string, piece: PieceId | undefined, now: number): GameState {
  const s = structuredClone(s0);
  seat(s, id, name, piece);
  if (!s.hostId) s.hostId = id;
  return commit(s, now);
}

function seat(s: GameState, id: string, name: string, piece: PieceId | undefined, bot = false) {
  if (s.phase !== 'lobby') fail('The game has already started.');
  if (s.players.length >= MAX_PLAYERS) fail('The table is full.');
  if (s.players.some(p => p.id === id)) fail('Already seated.');
  const taken = new Set(s.players.map(p => p.piece));
  const chosen = piece && !taken.has(piece) ? piece : PIECES.find(p => !taken.has(p.id))!.id;
  s.players.push({ id, name: cleanName(name) || PIECE_BY_ID[chosen].defaultName, piece: chosen, cash: START_CASH, pos: 0, detained: false, jailTries: 0, bankrupt: false, connected: true, ready: bot, loan: null, loansTaken: 0, ...(bot ? { bot } : {}) });
  addLog(s, `${s.players.at(-1)!.name} sat down at the table.`, 'lobby', id);
}

export function setConnected(s0: GameState, pid: string, connected: boolean, now: number): GameState {
  const s = structuredClone(s0);
  const p = s.players.find(x => x.id === pid);
  if (!p || p.connected === connected) return s0;
  p.connected = connected;
  return commit(s, now);
}

/** Hand host controls to the first connected seated player. */
export function transferHost(s0: GameState, now: number): GameState {
  const s = structuredClone(s0);
  const next = s.players.find(p => p.connected && !p.bankrupt && !p.bot && p.id !== s.hostId) ?? null;
  if (!next) return s0;
  s.hostId = next.id;
  addLog(s, `${next.name} is now the host.`, 'lobby', next.id);
  return commit(s, now);
}

function cleanName(n: unknown) {
  return typeof n === 'string' ? n.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) : '';
}

// ---------- helpers ----------
export const current = (s: GameState) => s.players[s.turn];
export const playerById = (s: GameState, id: string | null | undefined) => s.players.find(p => p.id === id);
const P = (s: GameState, id: string) => playerById(s, id) ?? fail('Unknown player.');
export const solvent = (s: GameState) => s.players.filter(p => !p.bankrupt);
const name = (s: GameState, id: string | null) => (id ? playerById(s, id)?.name ?? '?' : 'the bank');
const tn = (id: number) => TILES[id].name;

function addLog(s: GameState, text: string, kind: string, pid?: string) {
  s.logN += 1;
  s.log.push({ n: s.logN, seq: s.seq + 1, text, kind, pid });
  if (s.log.length > LOG_KEEP) s.log.splice(0, s.log.length - LOG_KEEP);
}

function commit(s: GameState, now: number, rule = false) {
  s.seq += 1;
  if (rule) s.act = (s.act ?? 0) + 1;
  s.updatedAt = now;
  return s;
}

function money(s: GameState, ev: GameEvent[], p: Player, delta: number, why: string) {
  if (!delta) return;
  p.cash += delta;
  ev.push({ t: 'money', pid: p.id, delta, why });
}

function setPhase(s: GameState, phase: Phase, now: number) {
  s.phase = phase;
  const d = phase === 'preRoll' || phase === 'postRoll' ? s.settings.turnMs
    : phase === 'buy' ? s.settings.buyMs
    : phase === 'auction' ? s.settings.auctionMs
    : phase === 'debt' ? s.settings.debtMs : 0;
  s.timer = d ? { kind: phase, deadline: s.paused ? null : now + d, remaining: s.paused ? d : null, duration: d } : null;
}

export function setOf(tile: number): SetId | undefined { return TILES[tile].set; }
export function ownsFullSet(s: GameState, pid: string, set: SetId) { return SETS[set].tiles.every(t => s.props[t].owner === pid); }
const setActive = (s: GameState, set: SetId) => SETS[set].tiles.every(t => !s.props[t].mortgaged);
const setBuildings = (s: GameState, set: SetId) => SETS[set].tiles.reduce((a, t) => a + s.props[t].level, 0);

export function rentFor(s: GameState, tile: number, roll: number): { amount: number; calc: string } {
  const t = TILES[tile];
  const ps = s.props[tile];
  if (!ps || !ps.owner || ps.mortgaged) return { amount: 0, calc: ps?.mortgaged ? 'Mortgaged deeds earn no rent.' : 'Unowned.' };
  if (t.kind === 'property') {
    const set = SETS[t.set!];
    if (ps.level > 0) {
      const amt = set.rents[ps.level];
      return { amount: amt, calc: ps.level === MAX_LEVEL ? `Covered bazaar hall: ${formatSom(amt)}` : `${ps.level} market stall${ps.level > 1 ? 's' : ''}: ${formatSom(amt)}` };
    }
    const base = set.rents[0];
    if (ownsFullSet(s, ps.owner, t.set!) && setActive(s, t.set!)) {
      return { amount: base * 2, calc: `Bare site ${formatSom(base)} × 2 for the complete ${set.district} set = ${formatSom(base * 2)}` };
    }
    return { amount: base, calc: `Bare site rent: ${formatSom(base)}` };
  }
  if (t.kind === 'station') {
    const n = STATIONS.filter(id => s.props[id].owner === ps.owner && !s.props[id].mortgaged).length;
    return { amount: STATION_RENT[n], calc: `Owner has ${n} active station${n > 1 ? 's' : ''}: ${formatSom(STATION_RENT[n])}` };
  }
  if (t.kind === 'utility') {
    const n = UTILITIES.filter(id => s.props[id].owner === ps.owner && !s.props[id].mortgaged).length;
    const m = UTILITY_MULT[n];
    return { amount: roll * m, calc: `Roll ${roll} × ${m} (${n === 2 ? 'both utilities' : 'one active utility'}) = ${formatSom(roll * m)}` };
  }
  return { amount: 0, calc: '' };
}

export function netWorth(s: GameState, pid: string) {
  const p = playerById(s, pid);
  if (!p) return 0;
  let w = p.cash;
  for (const id of DEEDS) {
    const ps = s.props[id];
    if (ps.owner !== pid) continue;
    w += ps.mortgaged ? mortgageValue(id) : TILES[id].price!;
    const set = TILES[id].set;
    if (set) w += ps.level * SETS[set].upgrade;
  }
  if (p.loan) w -= p.loan.repay;
  return w;
}

/** Cash the player could raise by selling every building and mortgaging every deed. */
export function liquidity(s: GameState, pid: string) {
  const p = P(s, pid);
  let w = p.cash;
  for (const id of DEEDS) {
    const ps = s.props[id];
    if (ps.owner !== pid) continue;
    const set = TILES[id].set;
    if (set) w += (ps.level * SETS[set].upgrade) / 2;
    if (!ps.mortgaged) w += mortgageValue(id);
  }
  return Math.floor(w);
}

type Check = { ok: true } | { ok: false; why: string };
const no = (why: string): Check => ({ ok: false, why });
const yes: Check = { ok: true };

function canManage(s: GameState, pid: string, kind: 'raise' | 'spend', what = 'deeds'): Check {
  const p = playerById(s, pid);
  if (!p || p.bankrupt) return no('Not in the game.');
  if (s.phase === 'debt') {
    if (s.debt?.debtor !== pid) return no('Only the player in debt can act now.');
    return kind === 'raise' ? yes : no('Raise money first: only sales and mortgages are allowed while in debt.');
  }
  if (s.phase !== 'preRoll' && s.phase !== 'postRoll') return no(`Manage ${what} before your roll or after your landing is resolved.`);
  if (current(s).id !== pid) return no(`You can manage ${what} on your own turn.`);
  return yes;
}

/** Bank loans: one open at a time, two per game, taken on your own turn or while raising money for a debt. */
export function canTakeLoan(s: GameState, pid: string, amount?: number, laps?: number): Check {
  const m = canManage(s, pid, 'raise', 'loans'); if (!m.ok) return m;
  const p = P(s, pid);
  if (p.loan) return no('Repay your open loan first: one loan at a time.');
  if (p.loansTaken >= LOAN_LIMIT) return no(`You have used both bank loans for this game.`);
  if (amount !== undefined && (!Number.isInteger(amount) || amount < LOAN_MIN || amount > LOAN_MAX)) return no(`Borrow between ${formatSom(LOAN_MIN)} and ${formatSom(LOAN_MAX)}.`);
  if (laps !== undefined && (!Number.isInteger(laps) || laps < 1 || laps > LOAN_MAX_LAPS)) return no(`Choose 1 to ${LOAN_MAX_LAPS} laps.`);
  return yes;
}

export function canRepayLoan(s: GameState, pid: string): Check {
  const p = playerById(s, pid);
  if (!p?.loan) return no('You have no open loan.');
  const m = canManage(s, pid, 'spend', 'loans'); if (!m.ok) return m;
  if (p.cash < p.loan.repay) return no(`Repaying costs ${formatSom(p.loan.repay)}.`);
  return yes;
}

/** Spaces left before an open loan's last lap ends (the loan is collected when this reaches 0). */
export const loanSpacesLeft = (l: Loan) => l.laps * BOARD_SIZE - l.progress;

export function canBuild(s: GameState, pid: string, tile: number): Check {
  const m = canManage(s, pid, 'spend'); if (!m.ok) return m;
  const t = TILES[tile]; const ps = s.props[tile];
  if (t.kind !== 'property' || !ps) return no('Only district deeds take upgrades.');
  if (ps.owner !== pid) return no('You do not own this deed.');
  const set = t.set!;
  if (!ownsFullSet(s, pid, set)) return no(`You need every ${SETS[set].district} deed.`);
  if (!setActive(s, set)) return no('Every deed in the set must be unmortgaged.');
  if (ps.level >= MAX_LEVEL) return no('Already a covered bazaar hall.');
  const min = Math.min(...SETS[set].tiles.map(x => s.props[x].level));
  if (ps.level > min) return no('Build evenly: upgrade the other deeds in this set first.');
  if (P(s, pid).cash < SETS[set].upgrade) return no(`An upgrade costs ${formatSom(SETS[set].upgrade)}.`);
  return yes;
}

export function canSell(s: GameState, pid: string, tile: number): Check {
  const m = canManage(s, pid, 'raise'); if (!m.ok) return m;
  const t = TILES[tile]; const ps = s.props[tile];
  if (t.kind !== 'property' || !ps) return no('No buildings here.');
  if (ps.owner !== pid) return no('You do not own this deed.');
  if (ps.level === 0) return no('No buildings to sell.');
  const max = Math.max(...SETS[t.set!].tiles.map(x => s.props[x].level));
  if (ps.level < max) return no('Sell evenly: sell from the most built-up deed in this set first.');
  return yes;
}

export function canMortgage(s: GameState, pid: string, tile: number): Check {
  const m = canManage(s, pid, 'raise'); if (!m.ok) return m;
  const ps = s.props[tile];
  if (!ps) return no('Not a deed.');
  if (ps.owner !== pid) return no('You do not own this deed.');
  if (ps.mortgaged) return no('Already mortgaged.');
  const set = TILES[tile].set;
  if (set && setBuildings(s, set) > 0) return no('Sell every building in this set first.');
  return yes;
}

export function canRedeem(s: GameState, pid: string, tile: number): Check {
  const m = canManage(s, pid, 'spend'); if (!m.ok) return m;
  const ps = s.props[tile];
  if (!ps || ps.owner !== pid) return no('You do not own this deed.');
  if (!ps.mortgaged) return no('Not mortgaged.');
  if (P(s, pid).cash < redeemCost(tile)) return no(`Redemption costs ${formatSom(redeemCost(tile))}.`);
  return yes;
}

/** Tiles a trade may include: active deeds whose colour set has no buildings. */
export function tradable(s: GameState, pid: string, tile: number): Check {
  const ps = s.props[tile];
  if (!ps || ps.owner !== pid) return no('Not owned by that player.');
  if (ps.mortgaged) return no('Mortgaged deeds cannot be traded.');
  const set = TILES[tile].set;
  if (set && setBuildings(s, set) > 0) return no('Sets with buildings cannot be traded.');
  return yes;
}

// ---------- main entry ----------
export function applyAction(s0: GameState, pid: string | null, a: Action, ctx: Ctx): { state: GameState; events: GameEvent[] } {
  const s = structuredClone(s0);
  const ev: GameEvent[] = [];
  if (!pid) fail('Spectators cannot act.');
  const me = P(s, pid!);
  if (me.bankrupt && a.t !== 'rematch' && a.t !== 'pause' && a.t !== 'resume') fail('You are out of this match.');
  if (s.pausedBy && a.t !== 'resume') fail(`The game is paused by ${name(s, s.pausedBy)}.`);
  handle(s, me, a, ctx, ev);
  return { state: commit(s, ctx.now, true), events: ev };
}

function requireTurn(s: GameState, p: Player, ...phases: Phase[]) {
  if (!phases.includes(s.phase)) fail(`Not allowed during ${s.phase}.`);
  if (current(s).id !== p.id) fail('It is not your turn.');
}

function handle(s: GameState, p: Player, a: Action, ctx: Ctx, ev: GameEvent[]) {
  const now = ctx.now;
  switch (a.t) {
    case 'profile': {
      if (s.phase !== 'lobby') fail('Profiles are fixed once the game starts.');
      if (a.name !== undefined) {
        const n = cleanName(a.name);
        if (!n) fail('Nickname cannot be empty.');
        p.name = n;
      }
      if (a.piece !== undefined) {
        if (!isPieceId(a.piece)) fail('Unknown piece.');
        const holder = s.players.find(x => x.piece === a.piece && x.id !== p.id);
        if (holder) fail(`${holder.name} already reserved that piece.`);
        p.piece = a.piece;
        p.ready = false;
      }
      return;
    }
    case 'ready': {
      if (s.phase !== 'lobby') fail('Not in the lobby.');
      p.ready = !!a.ready;
      return;
    }
    case 'leave': {
      if (s.phase !== 'lobby') fail('Leaving is only possible in the lobby.');
      s.players = s.players.filter(x => x.id !== p.id);
      addLog(s, `${p.name} left the table.`, 'lobby', p.id);
      if (s.hostId === p.id) {
        // never a computer: with no people left the next person to sit down becomes host
        const next = s.players.find(x => x.connected && !x.bot) ?? s.players.find(x => !x.bot);
        s.hostId = next?.id ?? null;
        if (next) addLog(s, `${next.name} is now the host.`, 'lobby', next.id);
      }
      return;
    }
    case 'kick': {
      if (s.phase !== 'lobby') fail('Seats can only be cleared in the lobby.');
      if (s.hostId !== p.id) fail('Only the host can clear a seat.');
      const target = playerById(s, a.pid);
      if (!target || target.id === p.id) fail('Choose another seat.');
      if (target!.connected && !target!.bot) fail('That player is still connected.');
      s.players = s.players.filter(x => x.id !== target!.id);
      addLog(s, target!.bot ? `${p.name} removed ${target!.name}.` : `${p.name} cleared ${target!.name}'s empty seat.`, 'lobby', p.id);
      return;
    }
    case 'addBot': {
      if (s.hostId !== p.id) fail('Only the host can add computer players.');
      let n = 1;
      while (s.players.some(x => x.name === `Computer ${n}`)) n++;
      seat(s, `bot-${s.seq}`, `Computer ${n}`, undefined, true);
      return;
    }
    case 'start': {
      if (s.phase !== 'lobby') fail('Already started.');
      if (s.hostId !== p.id) fail('Only the host can start.');
      if (s.players.length < MIN_PLAYERS) fail('At least two players are needed.');
      const waiting = s.players.filter(x => x.id !== p.id && !x.ready);
      if (waiting.length) fail(`Waiting for ${waiting.map(x => x.name).join(', ')} to be ready.`);
      startGame(s, now, ev);
      return;
    }
    case 'rematch': {
      if (s.phase !== 'gameOver') fail('The match is still running.');
      if (s.hostId !== p.id) fail('Only the host can start a rematch.');
      resetToLobby(s);
      addLog(s, 'Rematch! Everyone is back on the benches.', 'lobby', p.id);
      return;
    }
    case 'pause': {
      if (s.phase === 'lobby' || s.phase === 'gameOver') fail('There is no game to pause.');
      if (s.hostId !== p.id) fail('Only the host can pause the game.');
      if (s.paused) fail('The game is already paused.');
      freeze(s, now);
      s.pausedBy = p.id;
      addLog(s, `${p.name} paused the game.`, 'pause', p.id);
      return;
    }
    case 'resume': {
      if (!s.pausedBy) fail('The game is not paused.');
      if (s.hostId !== p.id) fail('Only the host can resume the game.');
      s.pausedBy = null;
      thaw(s, now);
      addLog(s, `${p.name} resumed the game.`, 'pause', p.id);
      return;
    }
    case 'roll': {
      if (s.phase === 'preRoll') {
        requireTurn(s, p, 'preRoll');
        if (p.detained) fail('You are detained: pay the fine or roll for doubles.');
      } else {
        requireTurn(s, p, 'postRoll');
        if (!s.canRollAgain) fail('No roll left this turn.');
      }
      regularRoll(s, p, ctx, ev);
      return;
    }
    case 'rollDoubles': {
      requireTurn(s, p, 'preRoll');
      if (!p.detained) fail('You are not detained.');
      jailRoll(s, p, ctx, ev);
      return;
    }
    case 'payFine': {
      requireTurn(s, p, 'preRoll');
      if (!p.detained) fail('You are not detained.');
      if (p.cash < CUSTOMS_FINE) fail(`The fine is ${formatSom(CUSTOMS_FINE)}. Raise money first.`);
      money(s, ev, p, -CUSTOMS_FINE, 'Customs fine');
      p.detained = false; p.jailTries = 0;
      addLog(s, `${p.name} paid the ${formatSom(CUSTOMS_FINE)} customs fine and is free to roll.`, 'customs', p.id);
      setPhase(s, 'preRoll', now);
      return;
    }
    case 'buy': {
      requireTurn(s, p, 'buy');
      const tile = s.pendingBuy ?? fail('Nothing to buy.');
      const price = TILES[tile].price!;
      if (p.cash < price) fail('Not enough cash.');
      money(s, ev, p, -price, `Bought ${tn(tile)}`);
      s.props[tile].owner = p.id;
      ev.push({ t: 'owner', tile, owner: p.id });
      addLog(s, `${p.name} bought ${tn(tile)} for ${formatSom(price)}.`, 'buy', p.id);
      s.pendingBuy = null;
      settle(s, p, now, ev);
      return;
    }
    case 'decline': {
      requireTurn(s, p, 'buy');
      const tile = s.pendingBuy ?? fail('Nothing to decline.');
      addLog(s, `${p.name} passed on ${tn(tile)}. Auction opens!`, 'auction', p.id);
      startAuction(s, tile, now);
      return;
    }
    case 'skip': {
      requireTurn(s, p, 'buy');
      const tile = s.pendingBuy ?? fail('Nothing to skip.');
      addLog(s, `${p.name} skipped ${tn(tile)}. It stays with the bank.`, 'buy', p.id);
      s.pendingBuy = null;
      settle(s, p, now, ev);
      return;
    }
    case 'bid': {
      if (s.phase !== 'auction' || !s.auction) fail('No auction is running.');
      if (!s.timer || s.timer.deadline === null || now >= s.timer.deadline) fail('The auction has closed.');
      const amt = a.amount;
      if (!Number.isInteger(amt) || amt < 1) fail('Bids are whole units of at least 1.');
      if (!s.auction!.bidder && amt < minBid(s.auction!)) fail(`The opening bid is at least ${formatSom(minBid(s.auction!))}: half the price.`);
      if (amt <= s.auction!.high) fail(`Bid more than ${formatSom(s.auction!.high)}.`);
      if (amt > p.cash) fail('You cannot bid more cash than you hold.');
      s.auction!.high = amt; s.auction!.bidder = p.id; s.auction!.bids += 1;
      s.timer!.deadline = now + s.settings.auctionMs;
      addLog(s, `${p.name} bids ${formatSom(amt)}.`, 'bid', p.id);
      return;
    }
    case 'build': {
      const c = canBuild(s, p.id, a.tile); if (!c.ok) fail(c.why);
      const set = SETS[TILES[a.tile].set!];
      money(s, ev, p, -set.upgrade, `Upgrade on ${tn(a.tile)}`);
      const lv = ++s.props[a.tile].level;
      ev.push({ t: 'level', tile: a.tile, level: lv });
      addLog(s, `${p.name} built ${lv === MAX_LEVEL ? 'a covered bazaar hall' : `stall ${lv}`} on ${tn(a.tile)} (${formatSom(set.upgrade)}).`, 'build', p.id);
      bumpTimer(s, now);
      return;
    }
    case 'sell': {
      const c = canSell(s, p.id, a.tile); if (!c.ok) fail(c.why);
      const set = SETS[TILES[a.tile].set!];
      const lv = --s.props[a.tile].level;
      money(s, ev, p, set.upgrade / 2, `Sold upgrade on ${tn(a.tile)}`);
      ev.push({ t: 'level', tile: a.tile, level: lv });
      addLog(s, `${p.name} sold an upgrade on ${tn(a.tile)} for ${formatSom(set.upgrade / 2)}.`, 'sell', p.id);
      bumpTimer(s, now);
      return;
    }
    case 'mortgage': {
      const c = canMortgage(s, p.id, a.tile); if (!c.ok) fail(c.why);
      s.props[a.tile].mortgaged = true;
      money(s, ev, p, mortgageValue(a.tile), `Mortgaged ${tn(a.tile)}`);
      addLog(s, `${p.name} mortgaged ${tn(a.tile)} for ${formatSom(mortgageValue(a.tile))}.`, 'mortgage', p.id);
      bumpTimer(s, now);
      return;
    }
    case 'redeem': {
      const c = canRedeem(s, p.id, a.tile); if (!c.ok) fail(c.why);
      const cost = redeemCost(a.tile);
      s.props[a.tile].mortgaged = false;
      money(s, ev, p, -cost, `Redeemed ${tn(a.tile)}`);
      addLog(s, `${p.name} redeemed ${tn(a.tile)} for ${formatSom(cost)}.`, 'mortgage', p.id);
      bumpTimer(s, now);
      return;
    }
    case 'proposeTrade': {
      requireTurn(s, p, 'preRoll', 'postRoll');
      if (s.trade) fail('You already have an open offer.');
      const to = playerById(s, a.to);
      if (!to || to.bankrupt || to.id === p.id) fail('Choose another player in the game.');
      const t = validateTrade(s, p.id, to!.id, a.giveCash, a.giveTiles, a.getCash, a.getTiles, false);
      s.trade = { id: `${s.seq + 1}-${p.id.slice(0, 4)}`, from: p.id, to: to!.id, ...t, deadline: s.paused ? null : now + s.settings.tradeMs, remaining: s.paused ? s.settings.tradeMs : null };
      if (s.timer && s.timer.deadline !== null) s.timer.deadline = Math.max(s.timer.deadline, now + s.settings.tradeMs + 5000);
      addLog(s, `${p.name} offered ${to!.name} a trade: ${describeTrade(s, s.trade)}.`, 'trade', p.id);
      return;
    }
    case 'cancelTrade': {
      if (!s.trade || s.trade.from !== p.id) fail('No offer of yours is open.');
      addLog(s, `${p.name} withdrew the trade offer.`, 'trade', p.id);
      s.trade = null;
      return;
    }
    case 'rejectTrade': {
      if (!s.trade || s.trade.to !== p.id || s.trade.id !== a.tradeId) fail('That offer is no longer open.');
      addLog(s, `${p.name} declined the trade.`, 'trade', p.id);
      s.trade = null;
      return;
    }
    case 'acceptTrade': {
      const tr = s.trade;
      if (!tr || tr.to !== p.id || tr.id !== a.tradeId) fail('That offer is no longer open.');
      if (s.phase !== 'preRoll' && s.phase !== 'postRoll') fail('Trades can be accepted once the current landing is resolved.');
      validateTrade(s, tr!.from, tr!.to, tr!.giveCash, tr!.giveTiles, tr!.getCash, tr!.getTiles);
      const from = P(s, tr!.from), to = p;
      money(s, ev, from, tr!.getCash - tr!.giveCash, 'Trade');
      money(s, ev, to, tr!.giveCash - tr!.getCash, 'Trade');
      for (const t of tr!.giveTiles) { s.props[t].owner = to.id; ev.push({ t: 'owner', tile: t, owner: to.id }); }
      for (const t of tr!.getTiles) { s.props[t].owner = from.id; ev.push({ t: 'owner', tile: t, owner: from.id }); }
      addLog(s, `Deal! ${to.name} accepted ${from.name}'s trade: ${describeTrade(s, tr!)}.`, 'trade', to.id);
      s.trade = null;
      return;
    }
    case 'settleDebt': {
      const d = s.debt;
      if (s.phase !== 'debt' || !d || d.debtor !== p.id) fail('You have no debt to settle.');
      if (p.cash < d!.amount) fail(`You still need ${formatSom(d!.amount - p.cash)} more.`);
      settleDebt(s, p, ctx, ev);
      return;
    }
    case 'concede': {
      if (s.phase !== 'debt' || s.debt?.debtor !== p.id) fail('You can only concede when you cannot pay a debt.');
      bankrupt(s, p, now, ev);
      return;
    }
    case 'takeLoan': {
      const c = canTakeLoan(s, p.id, a.amount, a.laps); if (!c.ok) fail(c.why);
      const repay = loanRepay(a.amount, a.laps);
      p.loansTaken += 1;
      p.loan = { n: p.loansTaken, amount: a.amount, laps: a.laps, repay, tile: p.pos, progress: 0 };
      money(s, ev, p, a.amount, 'Bank loan');
      addLog(s, `${p.name} took bank loan ${p.loansTaken} of ${LOAN_LIMIT}: ${formatSom(a.amount)} for ${a.laps} lap${a.laps > 1 ? 's' : ''}. Repay ${formatSom(repay)} before completing ${a.laps === 1 ? 'a lap' : `${a.laps} laps`} back to ${TILES[p.pos].label} ${tn(p.pos)}.`, 'loan', p.id);
      bumpTimer(s, now);
      return;
    }
    case 'repayLoan': {
      const c = canRepayLoan(s, p.id); if (!c.ok) fail(c.why);
      const l = p.loan!;
      money(s, ev, p, -l.repay, 'Loan repaid');
      p.loan = null;
      addLog(s, `${p.name} repaid the bank loan: ${formatSom(l.repay)} (${formatSom(l.amount)} + ${formatSom(l.repay - l.amount)} interest).`, 'loan', p.id);
      bumpTimer(s, now);
      return;
    }
    case 'endTurn': {
      requireTurn(s, p, 'postRoll');
      if (s.canRollAgain) fail('You rolled doubles: roll again first.');
      nextTurn(s, now, ev);
      return;
    }
    default:
      fail('Unknown action.');
  }
}

function bumpTimer(s: GameState, now: number) {
  // Managing deeds counts as activity: refresh the idle timer for the management phases.
  if (s.timer && s.timer.deadline !== null && (s.phase === 'preRoll' || s.phase === 'postRoll')) {
    s.timer.deadline = Math.max(s.timer.deadline, now + 15000);
  }
}

/** `checkTo` is off while proposing: the proposer must not learn the other player's cash. Acceptance checks both sides. */
export function validateTrade(s: GameState, from: string, to: string, giveCash: number, giveTiles: number[], getCash: number, getTiles: number[], checkTo = true) {
  const ints = [giveCash, getCash];
  if (!ints.every(n => Number.isInteger(n) && n >= 0)) fail('Cash must be whole units of zero or more.');
  if (!Array.isArray(giveTiles) || !Array.isArray(getTiles)) fail('Bad deed list.');
  const gT = [...new Set(giveTiles)].sort((x, y) => x - y), rT = [...new Set(getTiles)].sort((x, y) => x - y);
  if (!gT.length && !rT.length && !giveCash && !getCash) fail('A trade must exchange something.');
  for (const t of gT) { const c = tradable(s, from, t); if (!c.ok) fail(`${tn(t)}: ${c.why}`); }
  for (const t of rT) { const c = tradable(s, to, t); if (!c.ok) fail(`${tn(t)}: ${c.why}`); }
  if (P(s, from).cash < giveCash) fail(`${name(s, from)} does not have that much cash.`);
  if (checkTo && P(s, to).cash < getCash) fail(`${name(s, to)} does not have that much cash.`);
  return { giveCash, giveTiles: gT, getCash, getTiles: rT };
}

export function describeTrade(s: GameState, t: Pick<Trade, 'from' | 'to' | 'giveCash' | 'giveTiles' | 'getCash' | 'getTiles'>) {
  const side = (cash: number, tiles: number[]) => [...tiles.map(tn), ...(cash ? [formatSom(cash)] : [])].join(' + ') || 'nothing';
  return `${name(s, t.from)} gives ${side(t.giveCash, t.giveTiles)}; ${name(s, t.to)} gives ${side(t.getCash, t.getTiles)}`;
}

// ---------- turn flow ----------
function startGame(s: GameState, now: number, ev: GameEvent[]) {
  shuffle(s, s.players);
  for (const x of s.players) Object.assign(x, { cash: START_CASH, pos: 0, detained: false, jailTries: 0, bankrupt: false, loan: null, loansTaken: 0 });
  s.decks = { news: { draw: shuffle(s, deckCards('news')), discard: [] }, post: { draw: shuffle(s, deckCards('post')), discard: [] } };
  s.game += 1;
  s.turn = 0;
  ev.push({ t: 'start' });
  addLog(s, `The game begins! Turn order: ${s.players.map(x => x.name).join(' → ')}.`, 'start');
  beginTurn(s, now, ev);
}

function beginTurn(s: GameState, now: number, ev: GameEvent[]) {
  s.doublesCount = 0; s.canRollAgain = false; s.pendingBuy = null; s.auction = null; s.debt = null;
  const p = current(s);
  ev.push({ t: 'turn', pid: p.id });
  addLog(s, `${p.name}'s turn${p.detained ? ' (detained at Customs)' : ''}.`, 'turn', p.id);
  setPhase(s, 'preRoll', now);
}

function nextTurn(s: GameState, now: number, ev: GameEvent[]) {
  if (s.trade) { addLog(s, 'The open trade offer expired with the turn.', 'trade'); s.trade = null; }
  if (solvent(s).length <= 1) return;
  let i = s.turn;
  do { i = (i + 1) % s.players.length; } while (s.players[i].bankrupt);
  s.turn = i;
  beginTurn(s, now, ev);
}

function regularRoll(s: GameState, p: Player, ctx: Ctx, ev: GameEvent[]) {
  const [d1, d2] = rollDice(s, ctx);
  s.rolls += 1;
  s.dice = { d1, d2, by: p.id, n: s.rolls };
  ev.push({ t: 'dice', pid: p.id, d1, d2, n: s.rolls });
  const dbl = d1 === d2;
  addLog(s, `${p.name} rolled ${d1} + ${d2} = ${d1 + d2}${dbl ? ' (doubles!)' : ''}.`, 'dice', p.id);
  if (dbl) s.doublesCount += 1;
  if (dbl && s.doublesCount >= 3) {
    addLog(s, `Third doubles in a row: ${p.name} goes directly to Customs.`, 'customs', p.id);
    sendToCustoms(s, p, ev);
    nextTurn(s, ctx.now, ev);
    return;
  }
  s.canRollAgain = dbl;
  s.landingRoll = d1 + d2;
  moveBy(s, p, d1 + d2, ev, ctx.now);
  afterMove(s, p, ctx, ev);
}

function jailRoll(s: GameState, p: Player, ctx: Ctx, ev: GameEvent[]) {
  const [d1, d2] = rollDice(s, ctx);
  s.rolls += 1;
  s.dice = { d1, d2, by: p.id, n: s.rolls };
  ev.push({ t: 'dice', pid: p.id, d1, d2, n: s.rolls });
  s.canRollAgain = false;
  s.landingRoll = d1 + d2;
  if (d1 === d2) {
    p.detained = false; p.jailTries = 0;
    addLog(s, `${p.name} rolled doubles (${d1} + ${d2}) and leaves Customs. No bonus roll.`, 'customs', p.id);
    moveBy(s, p, d1 + d2, ev, ctx.now);
    afterMove(s, p, ctx, ev);
    return;
  }
  p.jailTries += 1;
  addLog(s, `${p.name} rolled ${d1} + ${d2}: no doubles (attempt ${p.jailTries} of 3).`, 'customs', p.id);
  if (p.jailTries >= 3) {
    addLog(s, `Third failed attempt: ${p.name} owes the ${formatSom(CUSTOMS_FINE)} fine, then moves ${d1 + d2}.`, 'customs', p.id);
    if (charge(s, p, null, CUSTOMS_FINE, 'Customs fine', { k: 'jailMove', total: d1 + d2 }, ctx.now, ev)) {
      releaseAndMove(s, p, d1 + d2, ctx, ev);
    }
    return;
  }
  setPhase(s, 'postRoll', ctx.now);
}

function releaseAndMove(s: GameState, p: Player, total: number, ctx: Ctx, ev: GameEvent[]) {
  p.detained = false; p.jailTries = 0;
  s.canRollAgain = false;
  s.landingRoll = total;
  moveBy(s, p, total, ev, ctx.now);
  afterMove(s, p, ctx, ev);
}

function sendToCustoms(s: GameState, p: Player, ev: GameEvent[]) {
  ev.push({ t: 'move', pid: p.id, from: p.pos, to: CUSTOMS_TILE, steps: 0, mode: 'jump' });
  p.pos = CUSTOMS_TILE; p.detained = true; p.jailTries = 0;
  // a jump is not a walk: the loan keeps its completed laps (never fewer than 0) and only its place within the lap changes
  if (p.loan) p.loan.progress = Math.max(0, Math.floor(p.loan.progress / BOARD_SIZE)) * BOARD_SIZE + wrap(CUSTOMS_TILE - p.loan.tile);
  s.doublesCount = 0; s.canRollAgain = false;
  ev.push({ t: 'customs', pid: p.id });
}

function moveBy(s: GameState, p: Player, steps: number, ev: GameEvent[], now: number) {
  const from = p.pos;
  const to = wrap(from + steps);
  ev.push({ t: 'move', pid: p.id, from, to, steps, mode: 'walk' });
  p.pos = to;
  if (steps > 0 && from + steps >= BOARD_SIZE) {
    money(s, ev, p, GATE_PAY, 'Passed Caravan Gate');
    addLog(s, `${p.name} ${to === 0 ? 'landed on' : 'passed'} Caravan Gate and collected ${formatSom(GATE_PAY)}.`, 'gate', p.id);
  }
  if (p.loan) {
    p.loan.progress += steps;
    if (p.loan.progress >= p.loan.laps * BOARD_SIZE) collectOverdueLoan(s, p, now, ev);
  }
}

function moveForwardTo(s: GameState, p: Player, tile: number, ev: GameEvent[], now: number) {
  const steps = wrap(tile - p.pos) || BOARD_SIZE;
  moveBy(s, p, steps, ev, now);
}

/**
 * The last lap ended with the loan unpaid: the bank collects the loan + 50% at once. Cash first; then deeds,
 * cheapest first (ties: lowest space), each worth its printed price (half if mortgaged). Buildings on that
 * deed's set are sold to the bank at half price first. Change is paid back; if everything is not enough, bankruptcy.
 */
function collectOverdueLoan(s: GameState, p: Player, now: number, ev: GameEvent[]) {
  const l = p.loan!;
  p.loan = null;
  const total = loanOverdue(l.amount);
  let owed = total;
  addLog(s, `${p.name} completed the loan's last lap without repaying it: the bank collects ${formatSom(total)} (the ${formatSom(l.amount)} loan + 50%).`, 'loan', p.id);
  const cash = Math.min(p.cash, owed);
  if (cash > 0) { money(s, ev, p, -cash, 'Overdue loan'); owed -= cash; }
  const value = (id: number) => TILES[id].price! - (s.props[id].mortgaged ? mortgageValue(id) : 0);
  while (owed > 0) {
    const id = DEEDS.filter(d => s.props[d].owner === p.id).sort((a, b) => value(a) - value(b) || a - b)[0];
    if (id === undefined) break;
    const set = TILES[id].set;
    if (set && setBuildings(s, set) > 0) {
      let raised = 0;
      for (const t of SETS[set].tiles) {
        const lv = s.props[t].level;
        if (!lv) continue;
        raised += (lv * SETS[set].upgrade) / 2;
        s.props[t].level = 0;
        ev.push({ t: 'level', tile: t, level: 0 });
      }
      const used = Math.min(raised, owed);
      owed -= used;
      if (raised > used) money(s, ev, p, raised - used, 'Change from the bank');
      addLog(s, `The bank sold ${p.name}'s ${SETS[set].district} buildings for ${formatSom(raised)}${raised > used ? ` and paid back ${formatSom(raised - used)}` : ''}.`, 'loan', p.id);
      continue;
    }
    const v = value(id);
    s.props[id] = { owner: null, mortgaged: false, level: 0 };
    ev.push({ t: 'owner', tile: id, owner: null });
    if (v >= owed) {
      const change = v - owed;
      owed = 0;
      if (change) money(s, ev, p, change, 'Change from the bank');
      addLog(s, `The bank took ${tn(id)} (worth ${formatSom(v)})${change ? ` and paid ${p.name} ${formatSom(change)} in change` : ''}.`, 'loan', p.id);
    } else {
      owed -= v;
      addLog(s, `The bank took ${tn(id)} (worth ${formatSom(v)}).`, 'loan', p.id);
    }
  }
  if (owed > 0) bankrupt(s, p, now, ev, { debtor: p.id, creditor: null, amount: owed, reason: 'overdue bank loan', then: { k: 'post' } });
  else addLog(s, `${p.name}'s overdue loan is settled.`, 'loan', p.id);
}

/** Resolve the landing; then either wait for a decision or settle the turn step. */
function afterMove(s: GameState, p: Player, ctx: Ctx, ev: GameEvent[]) {
  if (p.bankrupt) return; // an overdue loan ended this player's game during the move (the turn has moved on)
  const r = resolveLanding(s, p, ctx, ev, 0);
  if (r === 'done') settle(s, p, ctx.now, ev);
  else if (r === 'detained') nextTurn(s, ctx.now, ev);
}

/** 'out': the player went bankrupt during a card move; the turn or game has already moved on. */
type LandResult = 'done' | 'wait' | 'detained' | 'out';

function resolveLanding(s: GameState, p: Player, ctx: Ctx, ev: GameEvent[], depth: number): LandResult {
  if (p.bankrupt) return 'out';
  const now = ctx.now;
  const t = TILES[p.pos];
  addLog(s, `${p.name} landed on ${t.label} ${t.name}.`, 'land', p.id);
  switch (t.kind) {
    case 'gate': case 'break': case 'customs':
      if (t.kind === 'customs') addLog(s, `${p.name} is just visiting Customs.`, 'land', p.id);
      return 'done';
    case 'toCustoms':
      addLog(s, `${p.name} must report to Customs.`, 'customs', p.id);
      sendToCustoms(s, p, ev);
      return 'detained';
    case 'tax':
      addLog(s, `${t.name}: pay ${formatSom(t.tax!)}.`, 'tax', p.id);
      return charge(s, p, null, t.tax!, t.name, { k: 'post' }, now, ev) ? 'done' : 'wait';
    case 'news': case 'post':
      return drawCard(s, p, t.kind, ctx, ev, depth);
    default: {
      const ps = s.props[t.id];
      if (!ps.owner) {
        if (p.cash < t.price!) {
          addLog(s, `${p.name} cannot afford ${t.name} (${formatSom(t.price!)}). Auction opens!`, 'auction', p.id);
          startAuction(s, t.id, now);
        } else {
          s.pendingBuy = t.id;
          setPhase(s, 'buy', now);
        }
        return 'wait';
      }
      if (ps.owner === p.id) return 'done';
      const r = rentFor(s, t.id, s.landingRoll);
      if (r.amount === 0) {
        addLog(s, `${t.name} is mortgaged: no rent.`, 'rent', p.id);
        return 'done';
      }
      const owner = P(s, ps.owner);
      addLog(s, `Rent to ${owner.name}: ${r.calc}`, 'rent', p.id);
      return charge(s, p, owner.id, r.amount, `Rent for ${t.name}`, { k: 'post' }, now, ev) ? 'done' : 'wait';
    }
  }
}

function drawCard(s: GameState, p: Player, deck: DeckId, ctx: Ctx, ev: GameEvent[], depth: number): LandResult {
  const d = s.decks[deck];
  if (!d.draw.length) {
    d.draw = shuffle(s, d.discard);
    d.discard = [];
    addLog(s, `The ${DECK_NAMES[deck]} deck is reshuffled.`, 'card');
  }
  const id = d.draw.shift()!;
  d.discard.push(id);
  const c = CARD_BY_ID[id];
  s.lastCard = { deck, id, by: p.id, n: (s.lastCard?.n ?? 0) + 1 };
  ev.push({ t: 'card', pid: p.id, deck, id });
  addLog(s, `${p.name} drew ${DECK_NAMES[deck]}: “${c.title}” — ${c.effectText}`, 'card', p.id);
  const e = c.effect;
  const now = ctx.now;
  switch (e.k) {
    case 'gain': money(s, ev, p, e.n, c.title); return 'done';
    case 'pay': return charge(s, p, null, e.n, c.title, { k: 'post' }, now, ev) ? 'done' : 'wait';
    case 'repairs': {
      let stalls = 0, halls = 0;
      for (const id2 of DEEDS) {
        const ps = s.props[id2];
        if (ps.owner !== p.id) continue;
        if (ps.level === MAX_LEVEL) halls += 1; else stalls += ps.level;
      }
      const cost = stalls * e.stall + halls * e.hall;
      addLog(s, `${p.name} owns ${stalls} stall${stalls === 1 ? '' : 's'} and ${halls} hall${halls === 1 ? '' : 's'}: repairs cost ${formatSom(cost)}.`, 'card', p.id);
      if (!cost) return 'done';
      return charge(s, p, null, cost, c.title, { k: 'post' }, now, ev) ? 'done' : 'wait';
    }
    case 'advanceTo': moveForwardTo(s, p, e.tile, ev, now); return resolveLanding(s, p, ctx, ev, depth + 1);
    case 'nextStation': {
      const target = STATIONS.find(x => x > p.pos) ?? STATIONS[0];
      moveForwardTo(s, p, target, ev, now);
      return resolveLanding(s, p, ctx, ev, depth + 1);
    }
    case 'back': moveBy(s, p, -e.n, ev, now); return resolveLanding(s, p, ctx, ev, depth + 1);
    case 'toCustoms':
      sendToCustoms(s, p, ev);
      return 'detained';
  }
}

/** Pay now if possible (returns true); otherwise open the debt phase (returns false). */
function charge(s: GameState, p: Player, creditor: string | null, amount: number, reason: string, then: Cont, now: number, ev: GameEvent[]) {
  if (p.cash >= amount) {
    transfer(s, p, creditor, amount, reason, ev);
    return true;
  }
  s.debt = { debtor: p.id, creditor, amount, reason, then };
  addLog(s, `${p.name} owes ${formatSom(amount)} to ${name(s, creditor)} (${reason}) and must raise the cash: sell, mortgage, take a loan, or concede.`, 'debt', p.id);
  setPhase(s, 'debt', now);
  return false;
}

function transfer(s: GameState, p: Player, creditor: string | null, amount: number, reason: string, ev: GameEvent[]) {
  money(s, ev, p, -amount, reason);
  if (creditor) {
    const c = P(s, creditor);
    money(s, ev, c, amount, reason);
    addLog(s, `${p.name} paid ${c.name} ${formatSom(amount)} (${reason}).`, 'pay', p.id);
  } else {
    addLog(s, `${p.name} paid ${formatSom(amount)} to the bank (${reason}).`, 'pay', p.id);
  }
}

function settleDebt(s: GameState, p: Player, ctx: Ctx, ev: GameEvent[]) {
  const d = s.debt!;
  transfer(s, p, d.creditor, d.amount, d.reason, ev);
  s.debt = null;
  if (d.then.k === 'jailMove') releaseAndMove(s, p, d.then.total, ctx, ev);
  else settle(s, p, ctx.now, ev);
}

/** After a landing is fully resolved: management phase (with a pending doubles roll if earned). */
function settle(s: GameState, p: Player, now: number, _ev: GameEvent[]) {
  s.pendingBuy = null;
  s.auction = null;
  setPhase(s, 'postRoll', now);
}

/** The lowest bid allowed now: half the printed price to open, then anything above the high bid. */
export const minBid = (a: Auction) => (a.bidder ? a.high + 1 : Math.ceil(TILES[a.tile].price! / 2));

function startAuction(s: GameState, tile: number, now: number) {
  s.pendingBuy = null;
  s.auction = { tile, high: 0, bidder: null, bids: 0 };
  setPhase(s, 'auction', now);
}

function closeAuction(s: GameState, now: number, ev: GameEvent[]) {
  const a = s.auction!;
  if (a.bidder) {
    const w = P(s, a.bidder);
    if (w.cash < a.high) fail('Winner cannot cover the bid.'); // unreachable: cash cannot change during an auction
    money(s, ev, w, -a.high, `Won auction for ${tn(a.tile)}`);
    s.props[a.tile].owner = w.id;
    ev.push({ t: 'owner', tile: a.tile, owner: w.id });
    addLog(s, `Sold! ${w.name} wins ${tn(a.tile)} for ${formatSom(a.high)}.`, 'auction', w.id);
  } else {
    addLog(s, `No bids: ${tn(a.tile)} stays with the bank.`, 'auction');
  }
  s.auction = null;
  settle(s, current(s), now, ev);
}

// ---------- debt & bankruptcy ----------
/** Fixed order: sell upgrades from the highest level first (ties: highest space number), then mortgage deeds from the lowest space number. */
export const AUTO_LIQUIDATION_ORDER = 'Sell upgrades from the most built-up deed first (ties: highest space number), then mortgage deeds from the lowest space number, stopping once the debt is covered.';

function autoLiquidate(s: GameState, p: Player, now: number, ev: GameEvent[]) {
  const d = s.debt!;
  while (p.cash < d.amount) {
    const built = DEEDS.filter(id => s.props[id].owner === p.id && s.props[id].level > 0)
      .sort((x, y) => s.props[y].level - s.props[x].level || y - x);
    if (built.length) {
      const id = built[0];
      const set = SETS[TILES[id].set!];
      s.props[id].level -= 1;
      money(s, ev, p, set.upgrade / 2, `Auto-sold upgrade on ${tn(id)}`);
      ev.push({ t: 'level', tile: id, level: s.props[id].level });
      addLog(s, `Timer: sold an upgrade on ${tn(id)} for ${formatSom(set.upgrade / 2)}.`, 'sell', p.id);
      continue;
    }
    const m = DEEDS.find(id => s.props[id].owner === p.id && !s.props[id].mortgaged);
    if (m === undefined) break;
    s.props[m].mortgaged = true;
    money(s, ev, p, mortgageValue(m), `Auto-mortgaged ${tn(m)}`);
    addLog(s, `Timer: mortgaged ${tn(m)} for ${formatSom(mortgageValue(m))}.`, 'mortgage', p.id);
  }
}

function bankrupt(s: GameState, p: Player, now: number, ev: GameEvent[], d: Debt | null = s.debt) {
  const creditor = d?.creditor ?? null;
  // Liquidate remaining buildings at half cost.
  for (const id of DEEDS) {
    const ps = s.props[id];
    if (ps.owner !== p.id || !ps.level) continue;
    const refund = (ps.level * SETS[TILES[id].set!].upgrade) / 2;
    ps.level = 0;
    money(s, ev, p, refund, `Liquidated buildings on ${tn(id)}`);
    ev.push({ t: 'level', tile: id, level: 0 });
  }
  const owned = DEEDS.filter(id => s.props[id].owner === p.id);
  const cash = p.cash;
  if (creditor) {
    const c = P(s, creditor);
    money(s, ev, p, -cash, 'Bankruptcy');
    money(s, ev, c, cash, `Bankruptcy of ${p.name}`);
    for (const id of owned) { s.props[id].owner = c.id; ev.push({ t: 'owner', tile: id, owner: c.id }); }
  } else {
    money(s, ev, p, -cash, 'Bankruptcy');
    for (const id of owned) { s.props[id] = { owner: null, mortgaged: false, level: 0 }; ev.push({ t: 'owner', tile: id, owner: null }); }
  }
  const text = d
    ? `${p.name} could not pay ${formatSom(d.amount)} to ${name(s, creditor)} (${d.reason}) and went bankrupt. ${creditor ? `${name(s, creditor)} receives ${formatSom(cash)} and ${owned.length} deed${owned.length === 1 ? '' : 's'}.` : `${owned.length} deed${owned.length === 1 ? '' : 's'} return to the bank.`}`
    : `${p.name} went bankrupt.`;
  addLog(s, text, 'bankrupt', p.id);
  p.bankrupt = true; p.detained = false; p.cash = 0; p.loan = null;
  s.bankruptOrder.push(p.id);
  ev.push({ t: 'bankrupt', pid: p.id, creditor });
  if (s.trade && (s.trade.from === p.id || s.trade.to === p.id)) { s.trade = null; addLog(s, 'Their open trade offer was cancelled.', 'trade'); }
  s.debt = null;
  const left = solvent(s);
  if (left.length === 1) {
    const w = left[0];
    s.winner = w.id;
    s.decisive = text;
    s.phase = 'gameOver';
    s.timer = null;
    s.pendingBuy = null; s.auction = null; s.trade = null;
    const order = [w.id, ...[...s.bankruptOrder].reverse()];
    s.standings = order.map((pid, i) => ({ pid, place: i + 1, netWorth: netWorth(s, pid), bankrupt: pid !== w.id }));
    ev.push({ t: 'gameOver', winner: w.id });
    addLog(s, `${w.name} is the last solvent player and wins Mahalla Maydoni!`, 'win', w.id);
    return;
  }
  if (current(s).id === p.id) nextTurn(s, now, ev);
}

// ---------- timers ----------
export function nextDeadline(s: GameState): number | null {
  if (s.paused) return null;
  const xs = [s.timer?.deadline, s.trade?.deadline].filter((x): x is number => typeof x === 'number');
  return xs.length ? Math.min(...xs) : null;
}

/** Apply whichever idle timeout has expired. Returns null when nothing is due. */
export function applyTimeout(s0: GameState, ctx: Ctx): { state: GameState; events: GameEvent[] } | null {
  if (s0.paused) return null;
  const now = ctx.now;
  const tradeDue = s0.trade?.deadline != null && s0.trade.deadline <= now;
  const phaseDue = s0.timer?.deadline != null && s0.timer.deadline <= now;
  if (!tradeDue && !phaseDue) return null;
  const s = structuredClone(s0);
  const ev: GameEvent[] = [];
  if (tradeDue) {
    addLog(s, `The trade offer to ${name(s, s.trade!.to)} expired unanswered.`, 'trade');
    s.trade = null;
  } else {
    const p = current(s);
    switch (s.phase) {
      case 'preRoll':
        addLog(s, `${p.name} was idle: rolling automatically.`, 'timer', p.id);
        if (p.detained) jailRoll(s, p, ctx, ev); else regularRoll(s, p, ctx, ev);
        break;
      case 'postRoll':
        if (s.canRollAgain) { addLog(s, `${p.name} was idle: rolling the doubles roll automatically.`, 'timer', p.id); regularRoll(s, p, ctx, ev); }
        else { addLog(s, `${p.name} was idle: turn ended.`, 'timer', p.id); nextTurn(s, now, ev); }
        break;
      case 'buy':
        addLog(s, `The purchase timer expired. Auction opens for ${tn(s.pendingBuy!)}!`, 'auction', p.id);
        startAuction(s, s.pendingBuy!, now);
        break;
      case 'auction':
        closeAuction(s, now, ev);
        break;
      case 'debt': {
        const d = s.debt!;
        const debtor = P(s, d.debtor);
        addLog(s, `${debtor.name}'s debt timer ran out. ${AUTO_LIQUIDATION_ORDER}`, 'timer', debtor.id);
        autoLiquidate(s, debtor, now, ev);
        if (debtor.cash >= d.amount) settleDebt(s, debtor, ctx, ev);
        else bankrupt(s, debtor, now, ev);
        break;
      }
      default:
        s.timer = null;
    }
  }
  return { state: commit(s, now, true), events: ev };
}

function freeze(s: GameState, now: number) {
  s.paused = true;
  for (const t of [s.timer, s.trade]) {
    if (t && t.deadline !== null) { t.remaining = Math.max(1000, t.deadline - now); t.deadline = null; }
  }
}

function thaw(s: GameState, now: number) {
  s.paused = false;
  for (const t of [s.timer, s.trade]) {
    if (t && t.remaining !== null) { t.deadline = now + t.remaining; t.remaining = null; }
  }
}

export function pauseTimers(s0: GameState, now: number): GameState {
  if (s0.paused) return s0;
  const s = structuredClone(s0);
  freeze(s, now);
  addLog(s, 'Everyone stepped away: timers are paused.', 'timer');
  return commit(s, now);
}

/** A person came back. A pause the host chose stays until the host resumes. */
export function resumeTimers(s0: GameState, now: number): GameState {
  if (!s0.paused || s0.pausedBy) return s0;
  const s = structuredClone(s0);
  thaw(s, now);
  if (s.phase !== 'lobby' && s.phase !== 'gameOver') addLog(s, 'A player is back: timers resume.', 'timer');
  return commit(s, now);
}

/** After a server restart, rooms load paused with the remaining time they had at their last commit. */
export function restorePaused(s0: GameState): GameState {
  const s = structuredClone(s0);
  s.act ??= s.seq;
  for (const pl of s.players) pl.connected = !!pl.bot;
  if (s.paused) return s;
  s.paused = true;
  for (const t of [s.timer, s.trade]) {
    if (t && t.deadline !== null) { t.remaining = Math.max(5000, t.deadline - s.updatedAt); t.deadline = null; }
  }
  return s;
}

// ---------- public view ----------
/** Other players' cash is null in a seat's view: balances are private until the game is over. */
export type PublicPlayer = Omit<Player, 'cash'> & { cash: number | null };
export type PublicState = Omit<GameState, 'rng' | 'decks' | 'players'> & { players: PublicPlayer[]; decks: Record<DeckId, { draw: number; discard: number }> };

/**
 * What one browser may see. `viewer` is the seat's player id (null for spectators): deck order, the RNG and
 * every other player's cash stay on the server. `reveal` (test hooks only) shows all balances.
 */
export function publicView(s: GameState, viewer: string | null, reveal = false): PublicState {
  const { rng: _rng, decks, players, ...rest } = s;
  const open = reveal || s.phase === 'gameOver';
  return {
    ...rest,
    players: players.map(p => (open || p.id === viewer ? p : { ...p, cash: null })),
    decks: { news: { draw: decks.news.draw.length, discard: decks.news.discard.length }, post: { draw: decks.post.draw.length, discard: decks.post.discard.length } },
  };
}

function resetToLobby(s: GameState) {
  for (const x of s.players) Object.assign(x, { cash: START_CASH, pos: 0, detained: false, jailTries: 0, bankrupt: false, ready: !!x.bot, loan: null, loansTaken: 0 });
  s.props = {};
  for (const id of DEEDS) s.props[id] = { owner: null, mortgaged: false, level: 0 };
  Object.assign(s, { phase: 'lobby', turn: 0, dice: null, doublesCount: 0, canRollAgain: false, landingRoll: 0, pendingBuy: null, auction: null, debt: null, trade: null, lastCard: null, timer: null, pausedBy: null, winner: null, decisive: null, standings: null, bankruptOrder: [] });
  s.decks = { news: { draw: deckCards('news'), discard: [] }, post: { draw: deckCards('post'), discard: [] } };
}

/** Convert a room saved by an older version. A game in progress cannot continue on the new board, so it returns to the lobby. */
export function migrateState(old: GameState): GameState {
  if (old.v === STATE_VERSION) return old;
  const s = structuredClone(old);
  const wasPlaying = s.phase !== 'lobby';
  s.v = STATE_VERSION;
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  resetToLobby(s);
  if (wasPlaying) addLog(s, 'Mahalla Maydoni was updated (a bigger board and bank loans), so this table is back in the lobby. Get ready and start again.', 'lobby');
  return s;
}
