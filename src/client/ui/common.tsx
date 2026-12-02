// Small shared UI helpers.
import { useEffect, useState } from 'react';
import { useStore } from '../store.ts';
import { PIECE_BY_ID } from '../../shared/pieces.ts';
import type { PublicPlayer, PublicState } from '../../shared/engine.ts';
import { formatSom } from '../../shared/board.ts';

export const som = formatSom;

/** Your own seat: unlike everyone else's, your cash is always sent to you. */
export type Me = PublicPlayer & { cash: number };
export function useMe(): Me | undefined {
  return useStore(s => s.state?.players.find(p => p.id === s.you)) as Me | undefined;
}

export function current(s: PublicState | null) {
  return s && s.phase !== 'lobby' ? s.players[s.turn] : undefined;
}

export function PlayerTag({ p, short = false }: { p: PublicPlayer | undefined | null; short?: boolean }) {
  if (!p) return <span className="tag">the bank</span>;
  const info = PIECE_BY_ID[p.piece];
  return (
    <span className="tag" style={{ ['--pc' as any]: info.color }}>
      <span className="glyph" aria-label={`${info.colorName} ${info.symbolName}`}>{info.glyph}</span>
      {!short && <span className="tag-name">{p.name}</span>}
    </span>
  );
}

/** Seconds left on the server deadline, corrected for clock skew. */
export function useCountdown(deadline: number | null | undefined, remaining?: number | null) {
  const skew = useStore(s => s.skew);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [deadline]);
  if (deadline) return Math.max(0, Math.ceil((deadline - (now + skew)) / 1000));
  if (remaining) return Math.ceil(remaining / 1000);
  return null;
}

export function TimerRing({ deadline, remaining, duration, label }: { deadline: number | null | undefined; remaining?: number | null; duration: number; label?: string }) {
  const secs = useCountdown(deadline, remaining);
  if (secs === null) return null;
  const frac = Math.min(1, (secs * 1000) / duration);
  const r = 15, c = 2 * Math.PI * r;
  const urgent = secs <= 10;
  return (
    <span className={`timer ${urgent ? 'urgent' : ''}`} role="timer" aria-label={`${label ?? 'Decision timer'}: ${secs} seconds${deadline ? '' : ' (paused)'}`}>
      <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
        <circle cx="18" cy="18" r={r} className="timer-bg" />
        <circle cx="18" cy="18" r={r} className="timer-fg" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform="rotate(-90 18 18)" />
      </svg>
      <span className="timer-num">{secs}</span>
    </span>
  );
}

export function Modal({ title, onClose, children, className = '' }: { title: string; onClose?: () => void; children: React.ReactNode; className?: string }) {
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        {onClose && <button className="close" onClick={onClose} aria-label="Close">×</button>}
        {children}
      </div>
    </div>
  );
}

/** Amount input in thousands of soʻm with a live display of the full value. */
export function SomInput({ value, onChange, max, label, id }: { value: number; onChange: (n: number) => void; max?: number; label: string; id: string }) {
  return (
    <label className="som-input" htmlFor={id}>
      <span>{label}</span>
      <span className="som-row">
        <input id={id} type="number" inputMode="numeric" min={0} max={max} step={1} value={value || ''} placeholder="0"
          onChange={e => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        <span className="unit">× 1,000 soʻm</span>
      </span>
      <small>{som(value)}</small>
    </label>
  );
}
