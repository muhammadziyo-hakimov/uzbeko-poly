// Deed card, portfolio, space index and trading.
import { useMemo, useState } from 'react';
import { useStore } from '../store.ts';
import { act } from '../net.ts';
import { TILES, SETS, STATION_RENT, DEEDS, BOARD_SIZE, WATER_TILE, wrap, mortgageValue, redeemCost, type SetId } from '../../shared/board.ts';
import { canBuild, canSell, canMortgage, canRedeem, tradable, rentFor, netWorth, describeTrade, type GameState } from '../../shared/engine.ts';
import { Emblem } from './art.tsx';
import { Modal, PlayerTag, som, useMe, SomInput, TimerRing } from './common.tsx';

const asState = (s: unknown) => s as GameState; // helpers only read public fields

function emblemKind(id: number) {
  const t = TILES[id];
  return t.kind === 'utility' ? (id === WATER_TILE ? 'utility-water' : 'utility-power') : t.kind;
}

function DeedActions({ id, quiet = false }: { id: number; quiet?: boolean }) {
  const s = useStore(st => st.state)!;
  const me = useMe();
  if (!me || s.props[id]?.owner !== me.id) return null;
  const gs = asState(s);
  const t = TILES[id];
  const btn = (label: string, chk: { ok: boolean; why?: string }, a: Parameters<typeof act>[0]) => (
    <button className="btn small" disabled={!chk.ok} title={chk.ok ? label : (chk as any).why} onClick={() => act(a)}>{label}</button>
  );
  // explain only the actions this deed actually offers
  const checks = [...(t.kind === 'property' ? [canBuild(gs, me.id, id), canSell(gs, me.id, id)] : []), s.props[id].mortgaged ? canRedeem(gs, me.id, id) : canMortgage(gs, me.id, id)];
  const why = checks.find(c => !c.ok) as { why: string } | undefined;
  return (
    <div className="deed-actions">
      {t.kind === 'property' && btn(`Build (${som(SETS[t.set!].upgrade)})`, canBuild(gs, me.id, id), { t: 'build', tile: id })}
      {t.kind === 'property' && btn(`Sell upgrade (+${som(SETS[t.set!].upgrade / 2)})`, canSell(gs, me.id, id), { t: 'sell', tile: id })}
      {s.props[id].mortgaged
        ? btn(`Redeem (${som(redeemCost(id))})`, canRedeem(gs, me.id, id), { t: 'redeem', tile: id })
        : btn(`Mortgage (+${som(mortgageValue(id))})`, canMortgage(gs, me.id, id), { t: 'mortgage', tile: id })}
      {why && !quiet && <p className="hint">{why.why}</p>}
    </div>
  );
}

export function DeedBody({ id }: { id: number }) {
  const s = useStore(st => st.state);
  const t = TILES[id];
  const ps = s?.props[id];
  const owner = ps?.owner ? s!.players.find(p => p.id === ps.owner) : null;
  const set = t.set ? SETS[t.set] : null;
  const live = s && ps?.owner ? rentFor(asState(s), id, s.dice ? s.dice.d1 + s.dice.d2 : 7) : null;
  const level = ps?.level ?? 0;
  return (
    <div className="deed paper">
      <div className="deed-head" style={{ background: set?.color ?? (t.kind === 'station' ? '#26306e' : t.kind === 'utility' ? '#1aa3a6' : '#5b3a22') }}>
        <span className="deed-id">{t.label}</span>
        <span className="deed-emblem"><Emblem set={t.set} kind={emblemKind(id)} /></span>
        <div>
          <div className="deed-district">{set ? `${set.district} · set ${t.set} · ${set.emblem}` : t.kind === 'station' ? 'Railway station' : t.kind === 'utility' ? 'Utility' : 'Space'}</div>
          <h2>{t.name}</h2>
        </div>
      </div>
      {t.price !== undefined ? (
        <>
          <div className="deed-status">
            <span>Owner: {owner ? <PlayerTag p={owner} /> : 'Bank (for sale)'}</span>
            <span>{ps?.mortgaged ? <b className="warn">Mortgaged — earns no rent</b> : owner ? 'Active' : ''}</span>
            {t.kind === 'property' && <span>Upgrades: {level === 0 ? 'bare site' : level === 5 ? 'covered bazaar hall' : `${level} market stall${level > 1 ? 's' : ''}`}</span>}
          </div>
          <table className="rent">
            <tbody>
              <tr><th>Buy price</th><td>{som(t.price)}</td></tr>
              {t.kind === 'property' && set && <>
                <tr className={level === 0 ? 'now' : ''}><th>Rent, bare site</th><td>{som(set.rents[0])}</td></tr>
                <tr><th>…complete active set</th><td>{som(set.rents[0] * 2)}</td></tr>
                {[1, 2, 3, 4].map(n => <tr key={n} className={level === n ? 'now' : ''}><th>With {n} stall{n > 1 ? 's' : ''}</th><td>{som(set.rents[n])}</td></tr>)}
                <tr className={level === 5 ? 'now' : ''}><th>Covered bazaar hall</th><td>{som(set.rents[5])}</td></tr>
                <tr><th>Each upgrade costs</th><td>{som(set.upgrade)}</td></tr>
              </>}
              {t.kind === 'station' && [1, 2, 3, 4].map(n => <tr key={n}><th>Owner has {n} active station{n > 1 ? 's' : ''}</th><td>{som(STATION_RENT[n])}</td></tr>)}
              {t.kind === 'utility' && <>
                <tr><th>One active utility</th><td>roll × 4 (×1,000 soʻm)</td></tr>
                <tr><th>Both utilities</th><td>roll × 10 (×1,000 soʻm)</td></tr>
              </>}
              <tr><th>Mortgage value</th><td>{som(mortgageValue(id))}</td></tr>
              <tr><th>Redeem for</th><td>{som(redeemCost(id))}</td></tr>
            </tbody>
          </table>
          {live && <p className="calc">Rent now: {live.calc}</p>}
          <DeedActions id={id} />
        </>
      ) : (
        <p className="deed-text">{describeSpace(id)}</p>
      )}
    </div>
  );
}

function describeSpace(id: number) {
  const t = TILES[id];
  switch (t.kind) {
    case 'gate': return 'Collect 200,000 soʻm each time you pass or land here — once per crossing.';
    case 'customs': return 'Landing here normally means you are just visiting. Detained players wait in the courtyard: pay 50,000 soʻm before rolling, or try for doubles (three tries).';
    case 'break': return 'Choyxona Break: a free stop. Pour some tea.';
    case 'toCustoms': return 'Go directly to Customs Courtyard. Do not pass Caravan Gate and do not collect 200,000 soʻm. Your turn ends.';
    case 'tax': return `${t.name}: pay ${som(t.tax!)} to the bank.`;
    case 'news': return 'Draw the top Mahalla News card and follow it.';
    case 'post': return 'Draw the top Silk Road Post card and follow it.';
    default: return '';
  }
}

export function DeedModal() {
  const id = useStore(s => s.deed);
  if (id === null) return null;
  const close = () => useStore.setState({ deed: null });
  return (
    <Modal title={`Space ${TILES[id].label} ${TILES[id].name}`} onClose={close} className="deed-modal">
      <DeedBody id={id} />
      <div className="deed-nav">
        <button className="btn ghost small" onClick={() => useStore.setState({ deed: wrap(id - 1) })} aria-label="Previous space">◀ {TILES[wrap(id - 1)].label}</button>
        <button className="btn ghost small" onClick={() => useStore.setState({ deed: wrap(id + 1) })} aria-label="Next space">{TILES[wrap(id + 1)].label} ▶</button>
      </div>
    </Modal>
  );
}

export function Portfolio() {
  const s = useStore(st => st.state);
  const me = useMe();
  if (!s || !me) return <p>Join a seat to manage deeds.</p>;
  const mine = DEEDS.filter(id => s.props[id].owner === me.id);
  const myTurn = (s.phase === 'debt' && s.debt?.debtor === me.id) || (s.players[s.turn]?.id === me.id && (s.phase === 'preRoll' || s.phase === 'postRoll'));
  const groups = new Map<string, number[]>();
  for (const id of mine) { const k = TILES[id].set ?? TILES[id].kind; groups.set(k, [...(groups.get(k) ?? []), id]); }
  return (
    <div className="portfolio">
      <p className="worth">Cash {som(me.cash)} · Net worth {som(netWorth(asState(s), me.id))}</p>
      {mine.length === 0 && <p className="hint">You do not own any deeds yet.</p>}
      {mine.length > 0 && !myTurn && <p className="hint">You can build, sell, mortgage or redeem on your own turn: before you roll, or after your landing is resolved.</p>}
      {[...groups.entries()].map(([k, ids]) => (
        <div key={k} className="pf-group">
          <h4 style={{ borderColor: SETS[k as SetId]?.color ?? '#26306e' }}>{SETS[k as SetId] ? `${SETS[k as SetId].district} (${k}) ${ids.length}/${SETS[k as SetId].tiles.length}` : k === 'station' ? 'Stations' : 'Utilities'}</h4>
          {ids.map(id => (
            <div key={id} className="pf-row">
              <button className="link" onClick={() => useStore.setState({ deed: id })}>{TILES[id].label} {TILES[id].name}</button>
              <span className="pf-state">{s.props[id].mortgaged ? 'mortgaged' : s.props[id].level === 5 ? 'hall' : s.props[id].level ? `${'▮'.repeat(s.props[id].level)} stalls` : ''}</span>
              <DeedActions id={id} quiet={!myTurn} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function SpacesList() {
  const s = useStore(st => st.state);
  return (
    <ol className="spaces" aria-label={`All ${BOARD_SIZE} spaces`}>
      {TILES.map(t => {
        const owner = s?.props[t.id]?.owner ? s.players.find(p => p.id === s.props[t.id].owner) : null;
        const here = s?.players.filter(p => !p.bankrupt && p.pos === t.id && s.phase !== 'lobby') ?? [];
        return (
          <li key={t.id}>
            <button className="space-row" onClick={() => useStore.setState({ deed: t.id })} onFocus={() => useStore.setState({ hoverTile: t.id })}>
              <span className="sw" style={{ background: t.set ? SETS[t.set].color : 'transparent' }} />
              <span className="sid">{t.label}</span>
              <span className="sname">{t.name}</span>
              {owner && <PlayerTag p={owner} short />}
              {here.map(p => <PlayerTag key={p.id} p={p} short />)}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function TradePanel() {
  const s = useStore(st => st.state)!;
  const me = useMe();
  const others = s.players.filter(p => !p.bankrupt && p.id !== me?.id);
  const [to, setTo] = useState(others[0]?.id ?? '');
  const [give, setGive] = useState<number[]>([]);
  const [get, setGet] = useState<number[]>([]);
  const [giveCash, setGiveCash] = useState(0);
  const [getCash, setGetCash] = useState(0);
  const gs = asState(s);
  const myTurn = s.players[s.turn]?.id === me?.id && (s.phase === 'preRoll' || s.phase === 'postRoll');
  const mine = useMemo(() => (me ? DEEDS.filter(id => s.props[id].owner === me.id) : []), [s, me]);
  const theirs = useMemo(() => DEEDS.filter(id => s.props[id].owner === to), [s, to]);
  if (!me) return null;
  const open = s.trade;
  if (open && open.from === me.id) {
    return (
      <div className="trade">
        <p>Your offer is waiting for an answer:</p>
        <p className="exchange">{describeTrade(gs, open)}</p>
        <TimerRing deadline={open.deadline} remaining={open.remaining} duration={s.settings.tradeMs} label="Offer expires" />
        <button className="btn" onClick={() => act({ t: 'cancelTrade' })}>Withdraw offer</button>
      </div>
    );
  }
  const toggle = (arr: number[], set: (x: number[]) => void, id: number) => set(arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id]);
  const draft = { from: me.id, to, giveCash, giveTiles: give, getCash, getTiles: get.filter(x => theirs.includes(x)) };
  return (
    <div className="trade">
      {!myTurn && <p className="hint">You can propose trades on your own turn, before rolling or after your landing is resolved.</p>}
      <label className="field">Trade with
        <select value={to} onChange={e => { setTo(e.target.value); setGet([]); }}>
          {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <div className="trade-cols">
        <fieldset>
          <legend>You give</legend>
          {mine.map(id => { const c = tradable(gs, me.id, id); return (
            <label key={id} className={`chk ${c.ok ? '' : 'disabled'}`} title={c.ok ? '' : (c as any).why}>
              <input type="checkbox" disabled={!c.ok} checked={give.includes(id)} onChange={() => toggle(give, setGive, id)} /> {TILES[id].label} {TILES[id].name}
            </label>); })}
          <SomInput id="give-cash" label="Cash" value={giveCash} onChange={setGiveCash} max={me.cash} />
        </fieldset>
        <fieldset>
          <legend>You get</legend>
          {theirs.map(id => { const c = tradable(gs, to, id); return (
            <label key={id} className={`chk ${c.ok ? '' : 'disabled'}`} title={c.ok ? '' : (c as any).why}>
              <input type="checkbox" disabled={!c.ok} checked={get.includes(id)} onChange={() => toggle(get, setGet, id)} /> {TILES[id].label} {TILES[id].name}
            </label>); })}
          <SomInput id="get-cash" label="Cash" value={getCash} onChange={setGetCash} />
        </fieldset>
      </div>
      <p className="exchange" aria-live="polite">{to ? describeTrade(gs, draft) : 'Choose a player.'}</p>
      <button className="btn primary" disabled={!myTurn || !to || !!open} onClick={async () => {
        if (await act({ t: 'proposeTrade', ...draft })) { setGive([]); setGet([]); setGiveCash(0); setGetCash(0); }
      }}>Propose trade</button>
    </div>
  );
}

/** Shown to the recipient of an open offer. */
export function TradeOffer() {
  const s = useStore(st => st.state);
  const me = useMe();
  const tr = s?.trade;
  if (!s || !me || !tr || tr.to !== me.id) return null;
  const from = s.players.find(p => p.id === tr.from);
  const canAnswer = s.phase === 'preRoll' || s.phase === 'postRoll';
  return (
    <Modal title="Trade offer" className="offer">
      <h3><PlayerTag p={from} /> offers you a trade</h3>
      <div className="trade-cols">
        <div><h4>You receive</h4><ul>{tr.giveTiles.map(id => <li key={id}>{TILES[id].label} {TILES[id].name}</li>)}{tr.giveCash > 0 && <li>{som(tr.giveCash)}</li>}{!tr.giveTiles.length && !tr.giveCash && <li>nothing</li>}</ul></div>
        <div><h4>You give</h4><ul>{tr.getTiles.map(id => <li key={id}>{TILES[id].label} {TILES[id].name}</li>)}{tr.getCash > 0 && <li>{som(tr.getCash)}</li>}{!tr.getTiles.length && !tr.getCash && <li>nothing</li>}</ul></div>
      </div>
      <p className="exchange">{describeTrade(asState(s), tr)}</p>
      {!canAnswer && <p className="hint">You can answer once the current landing is resolved.</p>}
      <div className="row">
        <TimerRing deadline={tr.deadline} remaining={tr.remaining} duration={s.settings.tradeMs} label="Offer expires" />
        <button className="btn primary" disabled={!canAnswer} onClick={() => act({ t: 'acceptTrade', tradeId: tr.id })}>Accept</button>
        <button className="btn" onClick={() => act({ t: 'rejectTrade', tradeId: tr.id })}>Decline</button>
      </div>
    </Modal>
  );
}
