// In-game HUD: accessible HTML layered over the 3D table.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store.ts';
import { act, react } from '../net.ts';
import { TILES, CUSTOMS_FINE, BOARD_SIZE, LOAN_MIN, LOAN_MAX, LOAN_LIMIT, LOAN_MAX_LAPS, LOAN_RATE, LOAN_PENALTY, loanRepay, loanOverdue, formatShort } from '../../shared/board.ts';
import { CARD_BY_ID, DECK_NAMES } from '../../shared/cards.ts';
import { PIECE_BY_ID } from '../../shared/pieces.ts';
import { REACTIONS } from '../../shared/protocol.ts';
import { liquidity, canTakeLoan, canRepayLoan, loanSpacesLeft, minBid, type GameState } from '../../shared/engine.ts';
import { CardArt } from './art.tsx';
import { Modal, PlayerTag, TimerRing, som, useMe, current, SomInput } from './common.tsx';
import { DeedBody, DeedModal, Portfolio, SpacesList, TradePanel, TradeOffer } from './Deed.tsx';
import { RulesRef } from './Lobby.tsx';

export function PlayersBar() {
  const s = useStore(st => st.state);
  const money = useStore(st => st.money);
  const you = useStore(st => st.you);
  if (!s) return null;
  const cur = current(s);
  return (
    <ul className="players" aria-label="Players">
      {s.players.map(p => {
        const info = PIECE_BY_ID[p.piece];
        const fx = money.filter(m => m.pid === p.id);
        return (
          <li key={p.id} className={`pchip ${cur?.id === p.id ? 'turn' : ''} ${p.bankrupt ? 'out' : ''}`} style={{ ['--pc' as any]: info.color }}>
            <span className="glyph" aria-hidden="true">{info.glyph}</span>
            <span className="pname">{p.name}{p.id === you ? ' (you)' : ''}{s.hostId === p.id ? ' ★' : ''}</span>
            <span className="pcash">{p.bankrupt ? 'bankrupt' : p.cash === null ? <span className="hidden-cash" title="Other players' cash is private">•••• hidden</span> : som(p.cash)}</span>
            <span className="pflags">
              {p.loan && <span title={`Bank loan due in ${loanSpacesLeft(p.loan)} spaces`}>🏦 loan</span>}
              {cur?.id === p.id && <span title="Current turn">▶ turn</span>}
              {p.detained && <span title="Detained at Customs">⛓ customs</span>}
              {!p.connected && <span title="Disconnected">⚡ away</span>}
            </span>
            {fx.map(f => <span key={f.id} className={`fx ${f.delta > 0 ? 'up' : 'down'}`}>{f.delta > 0 ? '+' : '−'}{formatShort(Math.abs(f.delta))}</span>)}
          </li>
        );
      })}
    </ul>
  );
}

/** Keeps the CSS variable --dock-h equal to the dock's real height (phone layout stacks the player cards above it). */
function useDockHeight() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  });
  return ref;
}

function waitingText(s: GameState | any) {
  const cur = current(s);
  if (!cur) return '';
  const n = cur.name;
  switch (s.phase) {
    case 'preRoll': return cur.detained ? `${n} is detained at Customs: paying the fine or rolling for doubles.` : `Waiting for ${n} to roll.`;
    case 'buy': return `${n} is deciding whether to buy ${TILES[s.pendingBuy].name}.`;
    case 'auction': return `Auction for ${TILES[s.auction.tile].name}: everyone may bid.`;
    case 'debt': { const c = s.players.find((p: any) => p.id === s.debt.creditor); return `${n} must raise ${som(s.debt.amount)} for ${c?.name ?? 'the bank'}.`; }
    case 'postRoll': return s.canRollAgain ? `${n} rolled doubles and will roll again.` : `${n} may build, mortgage or trade, then end the turn.`;
    default: return '';
  }
}

function DiceFaces() {
  const d = useStore(st => st.state?.dice);
  if (!d) return null;
  const pip = (n: number) => <span className="die" aria-hidden="true">{'⚀⚁⚂⚃⚄⚅'[n - 1]}</span>;
  return <span className="dice-mini" aria-label={`Last roll ${d.d1} and ${d.d2}`}>{pip(d.d1)}{pip(d.d2)}<b>{d.d1 + d.d2}</b></span>;
}

export function ActionDock() {
  const s = useStore(st => st.state);
  const busy = useStore(st => st.busy);
  const me = useMe();
  const dockRef = useDockHeight();
  if (!s || s.phase === 'lobby' || s.phase === 'gameOver') return null;
  const cur = current(s)!;
  const mine = me && cur.id === me.id;
  const host = !!me && s.hostId === me.id;
  const pauser = s.players.find(p => p.id === s.pausedBy);
  const t = s.timer;
  let body: React.ReactNode;
  // While dice, walks and cards are still being shown, the snapshot on screen is not the latest one: no buttons yet.
  if (busy) body = <p className="waiting busy">…</p>;
  else if (pauser) body = (
    <div className="acts">
      <p className="prompt">{pauser.name} paused the game. {host ? 'Press Resume when everyone is back.' : 'Only the host can resume it.'}</p>
      {host && <button className="btn primary big" onClick={() => act({ t: 'resume' })}>Resume</button>}
    </div>
  );
  else if (s.phase === 'auction') body = <AuctionPanel />;
  else if (s.phase === 'debt' && s.debt?.debtor === me?.id) body = <DebtPanel />;
  else if (!mine) body = <p className="waiting">{waitingText(s)}</p>;
  else if (s.phase === 'preRoll') {
    body = me!.detained ? (
      <div className="acts">
        <p className="prompt">You are detained at Customs (attempt {me!.jailTries + 1} of 3).</p>
        <button className="btn primary" disabled={me!.cash < CUSTOMS_FINE} onClick={() => act({ t: 'payFine' })} title={me!.cash < CUSTOMS_FINE ? 'Raise cash first (mortgage a deed)' : 'Pay, then roll normally'}>Pay {som(CUSTOMS_FINE)}</button>
        <button className="btn" onClick={() => act({ t: 'rollDoubles' })} accessKey="r">Roll for doubles <kbd>R</kbd></button>
      </div>
    ) : (
      <div className="acts">
        <p className="prompt">Your turn.</p>
        <button className="btn primary big" onClick={() => act({ t: 'roll' })}>Roll dice <kbd>R</kbd></button>
      </div>
    );
  } else if (s.phase === 'buy') {
    const tile = TILES[s.pendingBuy!];
    body = (
      <div className="acts">
        <p className="prompt">Buy <button className="link" onClick={() => useStore.setState({ deed: tile.id })}>{tile.label} {tile.name}</button> for {som(tile.price!)}?</p>
        <button className="btn primary" disabled={me!.cash < tile.price!} title={me!.cash < tile.price! ? 'Not enough cash: mortgage a deed first, or skip or auction it' : undefined} onClick={() => act({ t: 'buy' })}>Buy <kbd>B</kbd></button>
        <button className="btn" onClick={() => act({ t: 'decline' })}>Auction instead <kbd>A</kbd></button>
        <button className="btn" onClick={() => act({ t: 'skip' })}>Skip <kbd>N</kbd></button>
      </div>
    );
  } else if (s.phase === 'postRoll') {
    body = (
      <div className="acts">
        <p className="prompt">{s.canRollAgain ? 'Doubles! Roll again.' : 'Build, mortgage or trade — then end your turn.'}</p>
        {s.canRollAgain
          ? <button className="btn primary big" onClick={() => act({ t: 'roll' })}>Roll again <kbd>R</kbd></button>
          : <button className="btn primary" onClick={() => act({ t: 'endTurn' })}>End turn <kbd>E</kbd></button>}
      </div>
    );
  } else body = <p className="waiting">{waitingText(s)}</p>;
  return (
    <section className="dock" aria-label="Turn actions" ref={dockRef}>
      <div className="dock-top">
        <span className="whose"><PlayerTag p={cur} /> {mine ? <b>your turn</b> : 'is playing'}</span>
        <DiceFaces />
        {me && <span className="mycash">{som(me.cash)}</span>}
        {me?.loan && <LoanChip />}
        {t && <TimerRing deadline={t.deadline} remaining={t.remaining} duration={t.duration} label={s.phase === 'auction' ? 'Auction closes' : 'Decision timer'} />}
        {s.paused && <span className="paused">{pauser ? 'Paused' : 'Paused — everyone stepped away'}</span>}
        {host && !s.paused && <button className="btn ghost small" onClick={() => act({ t: 'pause' })} title="Stop the clock and the computers until you resume">Pause</button>}
      </div>
      <MiniFeed />
      <div className="dock-main">
        {body}
        {me && !me.bankrupt && (
          <div className="dock-tools">
            <button className="btn ghost small" onClick={() => useStore.getState().openPanel('portfolio')}>My deeds <kbd>P</kbd></button>
            <button className="btn ghost small" onClick={() => useStore.getState().openPanel('trade')}>Trade <kbd>T</kbd></button>
            <button className="btn ghost small" onClick={() => useStore.getState().openPanel('loans')}>Loans <kbd>K</kbd></button>
          </div>
        )}
      </div>
    </section>
  );
}

/** Always-visible latest events (movement, money and rent calculations, in order). */
function MiniFeed() {
  const log = useStore(st => st.state?.log);
  const players = useStore(st => st.state?.players);
  if (!log?.length) return null;
  const items = log.filter(l => l.kind !== 'lobby' && l.kind !== 'timer' || l.text.includes('idle')).slice(-3);
  return (
    <ol className="feed" aria-label="Latest events (open the full log)" onClick={() => useStore.getState().openPanel('log')}>
      {items.map((l, i) => <li key={l.n} className={`k-${l.kind}`} title={l.text} style={{ animationDelay: `${i * 0.15}s` }}>{l.pid && <PlayerTag p={players?.find(p => p.id === l.pid)} short />} {l.text}</li>)}
    </ol>
  );
}

function AuctionPanel() {
  const s = useStore(st => st.state)!;
  const me = useMe();
  const a = s.auction!;
  const [custom, setCustom] = useState(0);
  const tile = TILES[a.tile];
  const bidder = s.players.find(p => p.id === a.bidder);
  const canBid = me && !me.bankrupt;
  const min = minBid(a);
  const quick = a.bidder ? [1, 10, 50, 100].map(n => a.high + n) : [0, 10, 50, 100].map(n => min + n);
  return (
    <div className="auction" aria-live="polite">
      <p className="prompt">Auction: <button className="link" onClick={() => useStore.setState({ deed: tile.id })}>{tile.label} {tile.name}</button> · list {formatShort(tile.price!)}</p>
      <p className="highbid">{bidder ? <>High bid <b>{som(a.high)}</b> by <PlayerTag p={bidder} /></> : <>No bids yet. Opening bid: <b>{som(min)}</b> (half the price).</>}</p>
      {canBid && (
        <div className="acts">
          {quick.map(v => <button key={v} className="btn small" disabled={v > me!.cash} onClick={() => act({ t: 'bid', amount: v })}>{formatShort(v)}</button>)}
          <span className="bidrow">
            <SomInput id="bid" label="Your bid" value={custom} onChange={setCustom} max={me!.cash} />
            <button className="btn primary small" disabled={custom < min || custom > me!.cash} onClick={() => act({ t: 'bid', amount: custom })}>Bid</button>
          </span>
          <p className="hint">Up to {som(me!.cash)}. Closes 15 s after the last higher bid.</p>
        </div>
      )}
    </div>
  );
}

function DebtPanel() {
  const s = useStore(st => st.state)!;
  const me = useMe()!;
  const d = s.debt!;
  const creditor = s.players.find(p => p.id === d.creditor);
  const [confirm, setConfirm] = useState(false);
  const total = liquidity(s as unknown as GameState, me.id);
  return (
    <div className="debt">
      <p className="prompt"><b>You owe {som(d.amount)}</b> to {creditor ? <PlayerTag p={creditor} /> : 'the bank'} ({d.reason}). You hold {som(me.cash)}.</p>
      <p className="hint">Sell upgrades or mortgage deeds in <button className="link" onClick={() => useStore.setState({ panel: 'portfolio' })}>My deeds</button>, or take a <button className="link" onClick={() => useStore.setState({ panel: 'loans' })}>bank loan</button>. Everything you own could raise {som(total)}. When the timer ends, sales and mortgages happen automatically.</p>
      <div className="acts">
        <button className="btn primary" disabled={me.cash < d.amount} onClick={() => act({ t: 'settleDebt' })}>Pay {som(d.amount)}</button>
        {!confirm ? <button className="btn danger" onClick={() => setConfirm(true)}>Declare bankruptcy…</button>
          : <button className="btn danger" onClick={() => act({ t: 'concede' })}>Confirm: I am bankrupt</button>}
      </div>
    </div>
  );
}

function LoanChip() {
  const l = useMe()!.loan!;
  const left = loanSpacesLeft(l);
  return (
    <button className={`loanchip ${left <= 12 ? 'urgent' : ''}`} onClick={() => useStore.setState({ panel: 'loans' })} title="Open bank loans">
      🏦 Repay {formatShort(l.repay)} · {left} spaces left
    </button>
  );
}

export function LoanPanel() {
  const s = useStore(st => st.state);
  const me = useMe();
  const [amount, setAmount] = useState(100);
  const [laps, setLaps] = useState(1);
  if (!s || !me) return <p>Join a seat to use bank loans.</p>;
  const gs = s as unknown as GameState; // the checks read only your own seat and the phase
  const l = me.loan;
  const take = canTakeLoan(gs, me.id, amount, laps);
  const repay = canRepayLoan(gs, me.id);
  return (
    <div className="loans">
      <p className="hint">Borrow {som(LOAN_MIN)}–{som(LOAN_MAX)} from the bank: at most {LOAN_LIMIT} loans per game, one at a time, on your own turn or while you owe money.
        You repay the loan + {LOAN_RATE}% for every lap you choose. A lap ends when your piece comes back round to the space where you borrowed.
        If the loan is still open when your last lap ends, the bank collects the loan + {LOAN_PENALTY}%: first your cash, then your cheapest deeds (any change is paid back to you). If that is still not enough, you are bankrupt.</p>
      <p>Loans used: <b>{me.loansTaken} of {LOAN_LIMIT}</b></p>
      {l ? (
        <div className="loan-open">
          <p><b>Open loan:</b> {som(l.amount)} for {l.laps} lap{l.laps > 1 ? 's' : ''}. Repay <b>{som(l.repay)}</b>.</p>
          <p>Due in <b>{loanSpacesLeft(l)} spaces</b> (laps end at {TILES[l.tile].label} {TILES[l.tile].name}). Unpaid by then: the bank takes {som(loanOverdue(l.amount))}.</p>
          <button className="btn primary" disabled={!repay.ok} onClick={() => act({ t: 'repayLoan' })}>Repay {som(l.repay)}</button>
          {!repay.ok && <p className="hint">{repay.why}</p>}
        </div>
      ) : (
        <div className="loan-new">
          <SomInput id="loan-amount" label="Amount" value={amount} onChange={setAmount} max={LOAN_MAX} />
          <fieldset className="laps">
            <legend>Repay within</legend>
            {Array.from({ length: LOAN_MAX_LAPS }, (_, i) => i + 1).map(n => (
              <label key={n} className="chk"><input type="radio" name="loan-laps" checked={laps === n} onChange={() => setLaps(n)} /> {n} lap{n > 1 ? 's' : ''} ({n * BOARD_SIZE} spaces) · +{LOAN_RATE * n}%</label>
            ))}
          </fieldset>
          <p>You get <b>{som(amount)}</b> now and repay <b>{som(loanRepay(amount, laps))}</b>.</p>
          <button className="btn primary" disabled={!take.ok} onClick={() => act({ t: 'takeLoan', amount, laps })}>Take the loan</button>
          {!take.ok && <p className="hint">{take.why}</p>}
        </div>
      )}
    </div>
  );
}

export function CardReveal() {
  const card = useStore(st => st.card);
  const s = useStore(st => st.state);
  const reduced = useStore(st => st.prefs.reducedMotion);
  useEffect(() => {
    if (!card) return;
    const id = setTimeout(() => useStore.setState(st => (st.card?.key === card.key ? { card: null } : {})), 6000);
    return () => clearTimeout(id);
  }, [card]);
  if (!card) return null;
  const c = CARD_BY_ID[card.id];
  const who = s?.players.find(p => p.id === card.pid);
  return (
    <div className={`card-reveal ${reduced ? '' : 'flip'}`} role="status" onClick={() => useStore.setState({ card: null })}>
      <div className={`gcard paper ${card.deck}`}>
        <div className="gcard-deck">{DECK_NAMES[card.deck]}</div>
        <CardArt art={c.art} />
        <h3>{c.title}</h3>
        <p className="effect">{c.effectText}</p>
        <p className="flavor">{c.flavor}</p>
        <p className="drawn">Drawn by {who?.name}</p>
      </div>
    </div>
  );
}

export function WinnerScreen() {
  const s = useStore(st => st.state);
  const you = useStore(st => st.you);
  if (!s || s.phase !== 'gameOver') return null;
  const w = s.players.find(p => p.id === s.winner);
  return (
    <Modal title="Game over" className="winner">
      <p className="eyebrow">Last solvent player</p>
      <h2><PlayerTag p={w} /> wins Mahalla Maydoni!</h2>
      <p className="decisive"><b>Decisive transaction:</b> {s.decisive}</p>
      <table className="standings">
        <thead><tr><th>Place</th><th>Player</th><th>Net worth</th></tr></thead>
        <tbody>
          {s.standings?.map(r => { const p = s.players.find(x => x.id === r.pid); return (
            <tr key={r.pid}><td>{r.place}</td><td><PlayerTag p={p} />{r.bankrupt ? ' (bankrupt)' : ''}</td><td>{som(r.netWorth)}</td></tr>
          ); })}
        </tbody>
      </table>
      {s.hostId === you ? <button className="btn primary big" onClick={() => act({ t: 'rematch' })}>Rematch</button> : <p className="hint">Waiting for the host to start a rematch.</p>}
    </Modal>
  );
}

export function LogPanel() {
  const log = useStore(st => st.state?.log ?? []);
  const reactions = useStore(st => st.reactions);
  const s = useStore(st => st.state);
  const items = [...log.slice(-60).map(l => ({ k: `l${l.n}`, text: l.text, kind: l.kind, pid: l.pid }))];
  return (
    <div className="log">
      <ol>
        {items.reverse().map(i => <li key={i.k} className={`k-${i.kind}`}>{i.pid && <PlayerTag p={s?.players.find(p => p.id === i.pid)} short />} {i.text}</li>)}
      </ol>
      {reactions.length > 0 && <p className="hint">Latest reaction: {s?.players.find(p => p.id === reactions.at(-1)!.pid)?.name}: {reactions.at(-1)!.text}</p>}
    </div>
  );
}

export function Reactions() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  if (!me) return null;
  return (
    <div className={`reactions ${open ? 'open' : ''}`} aria-label="Reactions">
      <button className="btn ghost small react-toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>☺ React</button>
      {REACTIONS.map(r => <button key={r} className="btn ghost small react-btn" onClick={() => { react(r); setOpen(false); }}>{r}</button>)}
    </div>
  );
}

export function SettingsPanel() {
  const prefs = useStore(st => st.prefs);
  const setPref = useStore(st => st.setPref);
  return (
    <div className="settings">
      <label className="chk"><input type="checkbox" checked={prefs.muted} onChange={e => setPref('muted', e.target.checked)} /> Mute sounds</label>
      <label className="chk"><input type="checkbox" checked={prefs.reducedMotion} onChange={e => setPref('reducedMotion', e.target.checked)} /> Reduced motion</label>
      <label className="chk"><input type="checkbox" checked={prefs.lowDetail} onChange={e => setPref('lowDetail', e.target.checked)} /> Low-detail rendering (faster on phones)</label>
      <div className="row">
        <button className="btn small" onClick={() => useStore.setState(st => ({ cameraReset: st.cameraReset + 1 }))}>Reset view</button>
      </div>
      <p className="hint">Camera: drag to turn · scroll or pinch to zoom · right-drag or two fingers to pan · arrow keys turn and tilt · + / − zoom · 0 resets.</p>
      <p className="hint">Shortcuts: R roll · B buy · A auction · E end turn · P deeds · T trade · K loans · L log · S spaces · Esc close.</p>
    </div>
  );
}

const PANEL_TITLES = { log: 'Event log', portfolio: 'My deeds', trade: 'Trade', loans: 'Bank loans', spaces: 'All spaces', settings: 'Settings', rules: 'Rules', lineup: 'Figures' } as const;

export function SidePanel() {
  const panel = useStore(st => st.panel);
  if (!panel || panel === 'lineup') return null;
  const close = () => useStore.setState({ panel: null });
  return (
    <aside className="side" aria-label={PANEL_TITLES[panel]}>
      <header><h2>{PANEL_TITLES[panel]}</h2><button className="close" onClick={close} aria-label="Close panel">×</button></header>
      <div className="side-body">
        {panel === 'log' && <LogPanel />}
        {panel === 'portfolio' && <Portfolio />}
        {panel === 'trade' && <TradePanel />}
        {panel === 'loans' && <LoanPanel />}
        {panel === 'spaces' && <SpacesList />}
        {panel === 'settings' && <SettingsPanel />}
        {panel === 'rules' && <RulesRef />}
      </div>
    </aside>
  );
}

export function Toasts() {
  const toasts = useStore(st => st.toasts);
  return <div className="toasts" role="alert">{toasts.map(t => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>;
}

/** Screen-reader announcements of the latest committed event. */
export function LiveRegion() {
  const last = useStore(st => st.state?.log.at(-1)?.text ?? '');
  return <div className="sr-only" aria-live="polite">{last}</div>;
}

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const st = useStore.getState();
      const s = st.state;
      const me = s?.players.find(p => p.id === st.you);
      const mine = !st.busy && s && me && s.phase !== 'lobby' && s.players[s.turn]?.id === me.id;
      const k = e.key.toLowerCase();
      if (k === 'escape') { useStore.setState({ panel: null, deed: null, card: null }); return; }
      if (k === 'l') st.openPanel('log');
      else if (k === 's') st.openPanel('spaces');
      else if (k === 'p') st.openPanel('portfolio');
      else if (k === 't') st.openPanel('trade');
      else if (k === 'k') st.openPanel('loans');
      else if (mine && k === 'r') {
        if (s.phase === 'preRoll') act({ t: me.detained ? 'rollDoubles' : 'roll' });
        else if (s.phase === 'postRoll' && s.canRollAgain) act({ t: 'roll' });
      } else if (mine && k === 'b' && s.phase === 'buy') act({ t: 'buy' });
      else if (mine && k === 'a' && s.phase === 'buy') act({ t: 'decline' });
      else if (mine && k === 'n' && s.phase === 'buy') act({ t: 'skip' });
      else if (mine && k === 'e' && s.phase === 'postRoll' && !s.canRollAgain) act({ t: 'endTurn' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function Hud() {
  useShortcuts();
  const s = useStore(st => st.state);
  const you = useStore(st => st.you);
  if (!s) return null;
  return (
    <>
      <PlayersBar />
      {!you && <p className="spectator">You are watching this match. Seats cannot be claimed once the game has started.</p>}
      <ActionDock />
      <TradeOffer />
      <CardReveal />
      <WinnerScreen />
      <DeedModal />
      <SidePanel />
      <Reactions />
      <LiveRegion />
    </>
  );
}

export { DeedBody };
