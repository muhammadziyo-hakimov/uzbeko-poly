// Lobby: seats, nicknames, piece reservation, readiness, figure lineup and the rules reference.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useStore } from '../store.ts';
import { act, join } from '../net.ts';
import { PIECES, PIECE_BY_ID, type PieceId } from '../../shared/pieces.ts';
import { MAX_PLAYERS, AUTO_LIQUIDATION_ORDER } from '../../shared/engine.ts';
import { makePiece, HEAD_HEIGHT } from '../three/figures.ts';
import { Modal, PlayerTag, useMe, som } from './common.tsx';
import { TILES, BOARD_SIZE, CUSTOMS_TILE, START_CASH, LOAN_MIN, LOAN_MAX, LOAN_LIMIT, LOAN_MAX_LAPS, LOAN_RATE, LOAN_PENALTY } from '../../shared/board.ts';

export function JoinForm() {
  const s = useStore(st => st.state)!;
  const taken = new Set(s.players.map(p => p.piece));
  const first = PIECES.find(p => !taken.has(p.id))?.id ?? 'teapot';
  const [piece, setPiece] = useState<PieceId>(first);
  const [name, setName] = useState('');
  const full = s.players.length >= MAX_PLAYERS;
  useEffect(() => { if (taken.has(piece)) setPiece(first); }, [s.players.length]); // eslint-disable-line
  return (
    <section className="panel join" aria-label="Take a seat">
      <h2>Take a seat</h2>
      {full ? <p>This table is full (6 players).</p> : (
        <form onSubmit={async e => { e.preventDefault(); await join(name.trim() || PIECE_BY_ID[piece].defaultName, piece); }}>
          <label className="field">Nickname <input value={name} maxLength={16} onChange={e => setName(e.target.value)} placeholder={PIECE_BY_ID[piece].defaultName} autoFocus /></label>
          <PiecePicker value={piece} onChange={setPiece} taken={taken} />
          <button className="btn primary big" type="submit">Sit down</button>
        </form>
      )}
      <p className="hint">{s.players.length} of {MAX_PLAYERS} seats taken. <button type="button" className="link" onClick={() => useStore.setState({ panel: 'lineup' })}>View the figures</button></p>
    </section>
  );
}

function PiecePicker({ value, onChange, taken, mine }: { value: PieceId; onChange: (p: PieceId) => void; taken: Set<PieceId>; mine?: PieceId }) {
  const players = useStore(st => st.state?.players ?? []);
  return (
    <fieldset className="pieces" aria-label="Choose your playing piece">
      <legend>Playing piece</legend>
      {PIECES.map(p => {
        const holder = players.find(x => x.piece === p.id && p.id !== mine);
        const disabled = taken.has(p.id) && p.id !== mine;
        return (
          <label key={p.id} className={`piece-opt ${value === p.id ? 'on' : ''} ${disabled ? 'taken' : ''}`} style={{ ['--pc' as any]: p.color }}>
            <input type="radio" name="piece" value={p.id} checked={value === p.id} disabled={disabled} onChange={() => onChange(p.id)} />
            <span className="glyph" aria-hidden="true">{p.glyph}</span>
            <span><b>{p.label}</b><small>{disabled ? `reserved by ${holder?.name}` : `${p.colorName} · ${p.symbolName}`}</small></span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function LobbyPanel() {
  const s = useStore(st => st.state)!;
  const me = useMe();
  const host = s.hostId === me?.id;
  const [name, setName] = useState(me?.name ?? '');
  const others = s.players.filter(p => p.id !== me?.id);
  const ready = others.every(p => p.ready);
  const taken = new Set(s.players.map(p => p.piece));
  useEffect(() => { setName(me?.name ?? ''); }, [me?.name]);
  return (
    <section className="panel lobby" aria-label="Lobby">
      <h2>Lobby</h2>
      <ol className="seats">
        {Array.from({ length: MAX_PLAYERS }, (_, i) => {
          const p = s.players[i];
          if (!p) return <li key={i} className="seat empty">Empty seat</li>;
          const info = PIECE_BY_ID[p.piece];
          return (
            <li key={p.id} className="seat" style={{ ['--pc' as any]: info.color }}>
              <PlayerTag p={p} />
              <span className="seat-piece">{info.label}</span>
              <span className={`ready ${p.ready || p.id === s.hostId ? 'yes' : ''}`}>{p.bot ? 'computer' : p.id === s.hostId ? 'host' : p.ready ? 'ready' : 'not ready'}</span>
              {!p.connected && <span className="away">away</span>}
              {host && p.id !== me?.id && (p.bot || !p.connected) && <button className="btn ghost small" onClick={() => act({ t: 'kick', pid: p.id })}>{p.bot ? 'Remove' : 'Clear seat'}</button>}
            </li>
          );
        })}
      </ol>
      {me && (
        <div className="me-edit">
          <form className="row" onSubmit={e => { e.preventDefault(); act({ t: 'profile', name }); }}>
            <label className="field grow">Your nickname <input value={name} maxLength={16} onChange={e => setName(e.target.value)} /></label>
            <button className="btn small" type="submit" disabled={!name.trim() || name === me.name}>Save</button>
          </form>
          <PiecePicker value={me.piece} mine={me.piece} taken={taken} onChange={p => act({ t: 'profile', piece: p })} />
          <div className="row">
            <button className="btn ghost small" onClick={() => useStore.setState({ panel: 'lineup', lineupFocus: me.piece })}>Inspect my figure</button>
            {!host && <button className={`btn ${me.ready ? '' : 'primary'}`} onClick={() => act({ t: 'ready', ready: !me.ready })}>{me.ready ? 'Not ready' : "I'm ready"}</button>}
            {host && <button className="btn small" disabled={s.players.length >= MAX_PLAYERS} onClick={() => act({ t: 'addBot' })}>Add computer</button>}
            {host && <button className="btn primary big" disabled={s.players.length < 2 || !ready} onClick={() => act({ t: 'start' })}>Start the game</button>}
            <button className="btn ghost small" onClick={() => act({ t: 'leave' })}>Leave seat</button>
          </div>
          {host && (s.players.length < 2 ? <p className="hint">Invite a friend or add a computer player to start.</p> : !ready && <p className="hint">Waiting for everyone to press “I'm ready”.</p>)}
        </div>
      )}
      <details className="rules-mini"><summary>Rules in one minute</summary><RulesRef /></details>
    </section>
  );
}

export function RulesRef() {
  return (
    <div className="rules">
      <ul>
        <li>Everyone starts with <b>{som(START_CASH)}</b>. Pass or land on Caravan Gate (00): collect 200,000 once. Only you see your own cash.</li>
        <li>Roll two dice and move clockwise round {BOARD_SIZE} spaces. Doubles roll again; a third doubles sends you straight to Customs ({TILES[CUSTOMS_TILE].label}).</li>
        <li>Unowned deed: <b>buy it</b>, <b>skip it</b> (it stays with the bank) or send it to a <b>15-second auction</b> open to everyone (including you). The opening bid is half the printed price.</li>
        <li>Owned deed: rent is charged automatically. A complete, unmortgaged colour set doubles bare-site rent.</li>
        <li>Build stalls (levels 1–4) then a covered bazaar hall (5), evenly across a set. Selling refunds half.</li>
        <li>Mortgage for half the price (sell the set's buildings first); redeem for that +10%.</li>
        <li>Customs: pay 50,000 before rolling, or try for doubles. Third miss: pay 50,000 and move.</li>
        <li>Trade cash and unimproved, unmortgaged deeds on your turn; the other player must accept.</li>
        <li><b>Bank loans:</b> borrow {som(LOAN_MIN)}–{som(LOAN_MAX)} on your turn, at most {LOAN_LIMIT} per game, one at a time. Choose 1–{LOAN_MAX_LAPS} laps; you repay the loan + {LOAN_RATE}% per lap. A lap ends when you come back round to the space where you borrowed. Still unpaid when the last lap ends? The bank takes the loan + {LOAN_PENALTY}%: your cash first, then your cheapest deeds (change is paid back to you); if that is not enough you are bankrupt.</li>
        <li>Cannot pay? Sell, mortgage or take a loan, or concede. Debt timer: 90 s, then automatic. {AUTO_LIQUIDATION_ORDER}</li>
        <li>Last solvent player wins.</li>
      </ul>
    </div>
  );
}

// ------------------------------------------------ figure lineup + large rotatable preview
function PreviewPiece({ id, x, scale, onPick }: { id: PieceId; x: number; scale: number; onPick: () => void }) {
  const fv = useStore(st => st.figureVersion);
  const obj = useMemo(() => makePiece(id), [id, fv]);
  return <primitive object={obj} position={[x, 0, 0]} scale={scale} onClick={(e: any) => { e.stopPropagation(); onPick(); }} />;
}

export function FigureLineup() {
  const panel = useStore(st => st.panel);
  const focus = useStore(st => st.lineupFocus) as PieceId | null;
  const [face, setFace] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  if (panel !== 'lineup') return null;
  const close = () => { useStore.setState({ panel: null, lineupFocus: null }); if (photo) URL.revokeObjectURL(photo); setPhoto(null); };
  const ids: PieceId[] = focus ? [focus] : ['friend1', 'friend2', 'friend3', 'friend4', 'teapot', 'rook'];
  const sc = focus ? 3.2 : 1.6;
  const spacing = 0.62;
  const camY = focus ? (face ? HEAD_HEIGHT * sc : 1.2) : 0.6;
  return (
    <Modal title="Figure lineup" onClose={close} className="lineup">
      <h2>{focus ? PIECE_BY_ID[focus].label : 'Figure lineup'}</h2>
      <p className="hint">{focus ? 'Drag to rotate, scroll or pinch to zoom.' : 'Friend 1 to Friend 4 follow the order of the four reference photos. Select a figure to inspect it.'}</p>
      <div className="lineup-stage">
        <div className="lineup-canvas">
          <Canvas key={`${focus}-${face}`} camera={{ position: [0, camY, focus ? (face ? 1.5 : 4.6) : 4.8], fov: 32 }}>
            <color attach="background" args={['#efe3c8']} />
            <ambientLight intensity={0.85} />
            <directionalLight position={[2, 4, 3]} intensity={2.2} color="#fff1dc" />
            <directionalLight position={[-3, 2, 1]} intensity={0.7} color="#ffd9b0" />
            {ids.map((id, i) => <PreviewPiece key={id} id={id} scale={sc} x={focus ? 0 : (i - (ids.length - 1) / 2) * spacing} onPick={() => useStore.setState({ lineupFocus: id })} />)}
            <OrbitControls target={[0, camY, 0]} enablePan={false} minDistance={0.8} maxDistance={8} />
          </Canvas>
        </div>
        {focus && photo && <figure className="photo-compare"><img src={photo} alt="Your local reference photo (never uploaded)" /><figcaption>Local photo — stays on this device</figcaption></figure>}
      </div>
      {!focus && (
        <ol className="lineup-labels">
          {ids.map(id => <li key={id}><button className="link" onClick={() => useStore.setState({ lineupFocus: id })}><span className="glyph" style={{ color: PIECE_BY_ID[id].color }}>{PIECE_BY_ID[id].glyph}</span> {PIECE_BY_ID[id].label}</button><small>{PIECE_BY_ID[id].description}</small></li>)}
        </ol>
      )}
      {focus && (
        <div className="row">
          <button className="btn small" onClick={() => useStore.setState({ lineupFocus: null })}>◀ All figures</button>
          <button className="btn small" onClick={() => setFace(f => !f)}>{face ? 'Full body' : 'Face close-up'}</button>
          {focus.startsWith('friend') && <>
            <button className="btn small" onClick={() => fileRef.current?.click()}>Compare with a photo…</button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) setPhoto(URL.createObjectURL(f)); }} />
          </>}
          <p className="hint">{PIECE_BY_ID[focus].description}. Photos you pick are shown only in this browser and are never uploaded.</p>
        </div>
      )}
    </Modal>
  );
}
