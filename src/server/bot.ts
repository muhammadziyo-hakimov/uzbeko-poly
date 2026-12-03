// Computer players: a fair policy. It reads only the board (public) and the bot's own cash.
import {
  current, playerById, canBuild, canSell, canMortgage, canRedeem, canTakeLoan, canRepayLoan, liquidity, ownsFullSet,
  validateTrade, tradable, minBid, rentFor, loanSpacesLeft,
  type Action, type GameState, type Player,
} from '../shared/engine.ts';
import { TILES, SETS, DEEDS, STATIONS, UTILITIES, CUSTOMS_FINE, LOAN_MIN, LOAN_MAX, LOAN_MAX_LAPS, redeemCost, wrap } from '../shared/board.ts';

const MIN_KEEP = 60; // cash a bot always tries to keep after spending
const MAX_KEEP = 150; // cap: a single hall on the board must not stop a bot from ever buying or building
const SET_PRICE = 3; // handing someone a complete set (without getting one back) costs this × the price

const price = (t: number) => TILES[t].price!;
const level = (s: GameState, t: number) => s.props[t].level;

/** Getting `adding` (which includes `tile`) would give `pid` the whole colour set of `tile`. */
function completesSet(s: GameState, pid: string, tile: number, adding = [tile]) {
  const set = TILES[tile].set;
  return !!set && SETS[set].tiles.every(t => adding.includes(t) || s.props[t].owner === pid);
}

/** What a deed is worth to `pid`: more if it completes their set, blocks another player's set or builds a station chain. */
function worth(s: GameState, pid: string, tile: number, adding = [tile]) {
  const t = TILES[tile];
  const mine = (ids: number[]) => ids.filter(x => s.props[x].owner === pid && !adding.includes(x)).length;
  if (t.kind === 'station') return price(tile) * (1 + 0.25 * mine(STATIONS));
  if (t.kind === 'utility') return price(tile) * (mine(UTILITIES) ? 1.2 : 0.8);
  const others = SETS[t.set!].tiles.filter(x => !adding.includes(x));
  if (others.every(x => s.props[x].owner === pid)) return price(tile) * 2;
  const rival = s.props[others[0]].owner;
  if (rival && rival !== pid && others.every(x => s.props[x].owner === rival)) return price(tile) * 1.6;
  return price(tile) * (mine(others) ? 1.25 : 1);
}

/** The most the bot could owe on its next roll (rent or tax 2–12 spaces ahead), kept in cash, within limits. */
function reserve(s: GameState, p: Player) {
  let worst = 0;
  for (let d = 2; d <= 12; d++) {
    const t = TILES[wrap(p.pos + d)];
    const owner = s.props[t.id]?.owner;
    worst = Math.max(worst, t.kind === 'tax' ? t.tax! : owner && owner !== p.id ? rentFor(s, t.id, d).amount : 0);
  }
  return Math.min(MAX_KEEP, Math.max(MIN_KEEP, worst));
}

/** The next move of any computer player, or null when no bot has anything to do (or it waits for an answer). */
export function botMove(s: GameState): { pid: string; action: Action } | null {
  if (s.paused || s.phase === 'lobby' || s.phase === 'gameOver') return null;
  const to = s.trade && playerById(s, s.trade.to);
  if (to?.bot && (s.phase === 'preRoll' || s.phase === 'postRoll')) return { pid: to.id, action: tradeReply(s, to) };
  if (s.phase === 'auction') {
    for (const b of s.players) {
      const amount = b.bot && !b.bankrupt ? bidFor(s, b) : null;
      if (amount) return { pid: b.id, action: { t: 'bid', amount } };
    }
    return null;
  }
  const p = s.phase === 'debt' ? playerById(s, s.debt!.debtor)! : current(s);
  const action = p.bot && !p.bankrupt ? turnMove(s, p) : null;
  return action ? { pid: p.id, action } : null;
}

function turnMove(s: GameState, p: Player): Action | null {
  const keep = reserve(s, p);
  switch (s.phase) {
    case 'preRoll': {
      // an unpaid loan is collected (+50%) during the move that ends its last lap: repay first, raising cash if needed
      if (p.loan && loanSpacesLeft(p.loan) <= 12) {
        if (canRepayLoan(s, p.id).ok) return { t: 'repayLoan' };
        if (liquidity(s, p.id) >= p.loan.repay) { const r = raise(s, p, p.loan.repay - p.cash, false); if (r) return r; }
      }
      if (!p.detained) return { t: 'roll' };
      // paying beats sitting out: in 400 simulated games, waiting at Customs late in the game lost more often
      return p.cash - CUSTOMS_FINE >= keep ? { t: 'payFine' } : { t: 'rollDoubles' };
    }
    case 'buy': {
      const t = s.pendingBuy!;
      const key = worth(s, p.id, t) >= price(t) * 1.5; // completes our set or blocks someone else's
      return p.cash - price(t) >= (key ? 0 : keep) ? { t: 'buy' } : { t: 'skip' };
    }
    case 'debt': {
      const owed = s.debt!.amount;
      if (p.cash >= owed) return { t: 'settleDebt' };
      if (liquidity(s, p.id) + (canTakeLoan(s, p.id).ok ? LOAN_MAX : 0) < owed) return { t: 'concede' };
      return raise(s, p, owed - p.cash, true) ?? { t: 'concede' };
    }
    default: { // postRoll
      if (s.trade?.from === p.id) return null; // wait for the answer to our own offer
      if (s.canRollAgain) return { t: 'roll' };
      if (p.loan && canRepayLoan(s, p.id).ok && p.cash - p.loan.repay >= keep) return { t: 'repayLoan' };
      const offer = tradeOffer(s, p, keep);
      if (offer) return offer;
      // Build evenly across all sets (every set to 3 before any to 4), best rent rise per cost first. Level 3 is where
      // rent jumps, so up to it the bot builds on half its reserve and mortgages spare deeds to pay for it.
      const rise = (t: number) => { const set = SETS[TILES[t].set!]; return (set.rents[level(s, t) + 1] - set.rents[level(s, t)]) / set.upgrade; };
      const rich = { ...s, players: s.players.map(x => (x.id === p.id ? { ...x, cash: Infinity } : x)) };
      const next = DEEDS.filter(t => canBuild(rich, p.id, t).ok).sort((a, b) => level(s, a) - level(s, b) || rise(b) - rise(a))[0];
      const rush = next !== undefined && level(s, next) < 3;
      if (next !== undefined && p.cash - SETS[TILES[next].set!].upgrade >= (rush ? keep / 2 : keep)) return { t: 'build', tile: next };
      const spare = rush && looseDeed(s, p);
      if (spare !== false && spare !== undefined) return { t: 'mortgage', tile: spare };
      const inSet = (t: number) => !!TILES[t].set && ownsFullSet(s, p.id, TILES[t].set!);
      const redeem = !rush && DEEDS.filter(t => canRedeem(s, p.id, t).ok && p.cash - redeemCost(t) >= keep + 100)
        .sort((a, b) => +inSet(b) - +inSet(a) || price(a) - price(b))[0];
      if (redeem !== false && redeem !== undefined) return { t: 'redeem', tile: redeem };
      return { t: 'endTurn' };
    }
  }
}

/** One step towards `need` more cash: mortgage loose deeds, then borrow, then sell buildings, then mortgage the rest. */
const cheapest = (s: GameState, p: Player, ok: (t: number) => boolean) => DEEDS.filter(ok).sort((a, b) => worth(s, p.id, a) - worth(s, p.id, b))[0];
/** The least useful deed the bot can mortgage outside its complete sets. */
const looseDeed = (s: GameState, p: Player) => cheapest(s, p, t => canMortgage(s, p.id, t).ok && !(TILES[t].set && ownsFullSet(s, p.id, TILES[t].set!)));

function raise(s: GameState, p: Player, need: number, borrow: boolean): Action | null {
  const loose = looseDeed(s, p);
  if (loose !== undefined) return { t: 'mortgage', tile: loose };
  // a loan costs 5% a lap; selling a building loses half of what it cost
  if (borrow && canTakeLoan(s, p.id).ok) return { t: 'takeLoan', amount: Math.min(LOAN_MAX, Math.max(LOAN_MIN, need)), laps: LOAN_MAX_LAPS };
  const built = DEEDS.filter(t => canSell(s, p.id, t).ok).sort((a, b) => price(a) - price(b))[0];
  if (built !== undefined) return { t: 'sell', tile: built };
  const any = cheapest(s, p, t => canMortgage(s, p.id, t).ok);
  return any !== undefined ? { t: 'mortgage', tile: any } : null;
}

/** Bid about 10% of the price at a time, up to what the deed is worth to this bot, keeping its reserve. */
function bidFor(s: GameState, b: Player): number | null {
  const a = s.auction!;
  if (a.bidder === b.id) return null;
  const max = Math.min(Math.floor(worth(s, b.id, a.tile)), b.cash - reserve(s, b));
  const amount = Math.min(max, Math.max(minBid(a), a.high + Math.max(1, Math.round(price(a.tile) / 10))));
  return amount >= minBid(a) ? amount : null;
}

/**
 * At most one offer per turn, for the deed that completes one of our sets:
 * - a swap where the other player also completes a set (to anyone; a person is asked only once, while connected),
 *   adding 2× the price difference in cash when their deed costs more;
 * - otherwise, from another computer only, SET_PRICE × its price in cash (without these, big tables never end).
 */
function tradeOffer(s: GameState, p: Player, keep: number): Action | null {
  if (s.trade || s.log.slice(s.log.findLastIndex(e => e.kind === 'turn')).some(e => e.kind === 'trade')) return null;
  for (const set of Object.values(SETS)) {
    const missing = set.tiles.filter(t => s.props[t].owner !== p.id);
    if (missing.length !== 1) continue;
    const want = missing[0], q = playerById(s, s.props[want].owner);
    if (!q || q.bankrupt || !tradable(s, q.id, want).ok) continue;
    const asked = s.log.some(e => e.kind === 'trade' && e.pid === p.id && e.text.includes(`offered ${q.name} `));
    if (q.bot || (q.connected && !asked)) {
      const give = DEEDS.find(t => TILES[t].set !== TILES[want].set && s.props[t].owner === p.id && tradable(s, p.id, t).ok && completesSet(s, q.id, t));
      const cash = give === undefined ? 0 : 2 * Math.max(0, price(want) - price(give));
      if (give !== undefined && p.cash - cash >= keep) return { t: 'proposeTrade', to: q.id, giveCash: cash, giveTiles: [give], getCash: 0, getTiles: [want] };
    }
    const cash = price(want) * SET_PRICE;
    if (q.bot && p.cash - cash >= keep + set.upgrade) return { t: 'proposeTrade', to: q.id, giveCash: cash, giveTiles: [], getCash: 0, getTiles: [want] };
  }
  return null;
}

/** Accept clearly good deals, fair set-for-set swaps, and hand over a complete set only for SET_PRICE × its price. */
function tradeReply(s: GameState, me: Player): Action {
  const tr = s.trade!;
  const reject: Action = { t: 'rejectTrade', tradeId: tr.id };
  try { validateTrade(s, tr.from, tr.to, tr.giveCash, tr.giveTiles, tr.getCash, tr.getTiles); } catch { return reject; }
  const handsSet = (t: number) => completesSet(s, tr.from, t, tr.getTiles);
  const swap = tr.giveTiles.some(t => completesSet(s, me.id, t, tr.giveTiles));
  const gain = tr.giveCash + tr.giveTiles.reduce((v, t) => v + worth(s, me.id, t, tr.giveTiles), 0);
  const loss = tr.getCash + tr.getTiles.reduce((v, t) => v + (handsSet(t) ? price(t) * (swap ? 2 : SET_PRICE) : worth(s, me.id, t)), 0);
  const fair = gain >= (tr.getTiles.some(handsSet) ? loss : loss * 1.25);
  return fair && (!tr.getCash || me.cash - tr.getCash >= MIN_KEEP) ? { t: 'acceptTrade', tradeId: tr.id } : reject;
}
