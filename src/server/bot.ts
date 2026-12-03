// Computer players: one simple, fair policy. It reads only the board (public) and the bot's own cash.
import {
  current, playerById, canBuild, canSell, canMortgage, canRedeem, liquidity, ownsFullSet, validateTrade, tradable,
  type Action, type GameState, type Player,
} from '../shared/engine.ts';
import { TILES, SETS, DEEDS, CUSTOMS_FINE, redeemCost } from '../shared/board.ts';

const KEEP = 100; // cash a bot keeps after buying or bidding
const BUILD_KEEP = 150; // cash a bot keeps after building
const REDEEM_KEEP = 300; // cash a bot keeps after redeeming a mortgage

const price = (t: number) => TILES[t].price!;
/** Getting `adding` (which includes `tile`) would give `pid` the whole colour set of `tile`. */
function completesSet(s: GameState, pid: string, tile: number, adding = [tile]) {
  const set = TILES[tile].set;
  return !!set && SETS[set].tiles.every(t => adding.includes(t) || s.props[t].owner === pid);
}

/** The next move of any computer player, or null when no bot has anything to do. */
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
  return p.bot && !p.bankrupt ? { pid: p.id, action: turnMove(s, p) } : null;
}

function turnMove(s: GameState, p: Player): Action {
  switch (s.phase) {
    case 'preRoll':
      if (!p.detained) return { t: 'roll' };
      return p.cash >= CUSTOMS_FINE + 200 ? { t: 'payFine' } : { t: 'rollDoubles' };
    case 'buy': {
      const t = s.pendingBuy!;
      return p.cash - price(t) >= KEEP || (completesSet(s, p.id, t) && p.cash >= price(t)) ? { t: 'buy' } : { t: 'skip' };
    }
    case 'debt': {
      const owed = s.debt!.amount;
      if (p.cash >= owed) return { t: 'settleDebt' };
      if (liquidity(s, p.id) < owed) return { t: 'concede' };
      const mine = (ok: (t: number) => boolean) => DEEDS.filter(ok).sort((a, b) => price(a) - price(b))[0];
      // mortgage deeds outside complete sets first, then sell buildings, then mortgage the rest
      const loose = mine(t => canMortgage(s, p.id, t).ok && !(TILES[t].set && ownsFullSet(s, p.id, TILES[t].set!)));
      if (loose !== undefined) return { t: 'mortgage', tile: loose };
      const built = [...DEEDS].reverse().find(t => canSell(s, p.id, t).ok);
      if (built !== undefined) return { t: 'sell', tile: built };
      const any = mine(t => canMortgage(s, p.id, t).ok);
      return any !== undefined ? { t: 'mortgage', tile: any } : { t: 'concede' };
    }
    default: { // postRoll
      if (s.canRollAgain) return { t: 'roll' };
      const redeem = DEEDS.find(t => canRedeem(s, p.id, t).ok && p.cash - redeemCost(t) >= REDEEM_KEEP);
      if (redeem !== undefined) return { t: 'redeem', tile: redeem };
      const offer = setOffer(s, p);
      if (offer) return offer;
      const build = [...DEEDS].reverse().find(t => canBuild(s, p.id, t).ok && p.cash - SETS[TILES[t].set!].upgrade >= BUILD_KEEP);
      if (build !== undefined) return { t: 'build', tile: build };
      return { t: 'endTurn' };
    }
  }
}

/** Bid about 10% of the price above the high bid, up to the price (1.5× if it completes a set), keeping a reserve. */
function bidFor(s: GameState, b: Player): number | null {
  const a = s.auction!;
  if (a.bidder === b.id) return null;
  const worth = Math.floor(price(a.tile) * (completesSet(s, b.id, a.tile) ? 1.5 : 1));
  const amount = Math.min(worth, b.cash - KEEP, a.high + Math.max(1, Math.round(price(a.tile) / 10)));
  return amount > a.high ? amount : null;
}

/**
 * One deed short of a colour set that another computer holds: offer it SET_PRICE × the price in cash.
 * Without these sales, games with many computers never complete a set and never end.
 * Only to computers (people are not pestered) and at most one offer per turn (a refusal cannot loop).
 */
const SET_PRICE = 3;
function setOffer(s: GameState, p: Player): Action | null {
  if (s.trade || s.log.slice(s.log.findLastIndex(e => e.kind === 'turn')).some(e => e.kind === 'trade')) return null;
  for (const set of Object.values(SETS)) {
    const missing = set.tiles.filter(t => s.props[t].owner !== p.id);
    if (missing.length !== 1) continue;
    const t = missing[0], seller = playerById(s, s.props[t].owner);
    const cash = price(t) * SET_PRICE;
    if (seller?.bot && !seller.bankrupt && tradable(s, seller.id, t).ok && p.cash - cash >= BUILD_KEEP + set.upgrade) {
      return { t: 'proposeTrade', to: seller.id, giveCash: cash, giveTiles: [], getCash: 0, getTiles: [t] };
    }
  }
  return null;
}

/** Accept only clearly good deals; hand someone a complete colour set only for SET_PRICE × its value. */
function tradeReply(s: GameState, me: Player): Action {
  const tr = s.trade!;
  const reject: Action = { t: 'rejectTrade', tradeId: tr.id };
  try { validateTrade(s, tr.from, tr.to, tr.giveCash, tr.giveTiles, tr.getCash, tr.getTiles); } catch { return reject; }
  const handsSet = tr.getTiles.some(t => completesSet(s, tr.from, t, tr.getTiles));
  const gain = tr.giveCash + tr.giveTiles.reduce((v, t) => v + price(t) * (completesSet(s, me.id, t, tr.giveTiles) ? 1.5 : 1), 0);
  const loss = tr.getCash + tr.getTiles.reduce((v, t) => v + price(t), 0);
  return gain >= loss * (handsSet ? SET_PRICE : 1.25) && (!tr.getCash || me.cash - tr.getCash >= KEEP) ? { t: 'acceptTrade', tradeId: tr.id } : reject;
}
