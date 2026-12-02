// Original flat illustrations for cards and deed emblems (inline SVG, no image files).
import type { SetId } from '../../shared/board.ts';

const I = '#26306e', T = '#1aa3a6', A = '#f0a35e', AD = '#d97f37', V = '#f4ecd8', W = '#5b3a22', R = '#b3242f', G = '#4c8b36', P = '#c2185b';

export function CardArt({ art }: { art: string }) {
  const body = (() => {
    switch (art) {
      case 'fair': return <><rect x="20" y="40" width="80" height="45" fill={V} stroke={I} strokeWidth="3" /><path d="M14 42 L60 14 L106 42 Z" fill={P} /><path d="M14 42 L37 28 L37 42Z M60 14 L60 42 L83 28Z" fill={A} /><circle cx="45" cy="64" r="10" fill={T} /><circle cx="75" cy="64" r="10" fill={AD} /></>;
      case 'lanterns': return <><path d="M5 20 Q60 45 115 20" stroke={W} strokeWidth="2" fill="none" />{[20, 45, 70, 95].map((x, i) => <g key={x}><line x1={x} y1={26 + (i % 2) * 6} x2={x} y2={40} stroke={W} /><ellipse cx={x} cy={52} rx="9" ry="13" fill={i % 2 ? A : '#ffd27a'} stroke={AD} strokeWidth="2" /></g>)}</>;
      case 'bowl': return <><path d="M18 45 Q60 100 102 45 Z" fill="#2557b8" /><path d="M18 45 L102 45" stroke={V} strokeWidth="5" />{[35, 60, 85].map(x => <circle key={x} cx={x} cy="60" r="6" fill={V} />)}<ellipse cx="60" cy="88" rx="16" ry="4" fill="#1f4aa8" /></>;
      case 'loom': return <><rect x="20" y="15" width="80" height="70" fill="none" stroke={W} strokeWidth="5" />{Array.from({ length: 9 }, (_, i) => <line key={i} x1={28 + i * 8} y1="18" x2={28 + i * 8} y2="82" stroke={i % 3 ? P : A} strokeWidth="3" />)}<rect x="20" y="45" width="80" height="6" fill={W} /><path d="M72 18 L60 50" stroke={I} strokeWidth="3" /></>;
      case 'apricot': return <>{[[40, 50], [62, 40], [80, 58], [55, 66]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="14" fill={i % 2 ? A : AD} /><path d={`M${x} ${y - 14} q4 -8 10 -6`} stroke={G} strokeWidth="3" fill="none" /></g>)}<rect x="16" y="78" width="88" height="8" rx="3" fill={W} /></>;
      case 'vine': return <><path d="M10 30 H110 M30 30 V90 M90 30 V90" stroke={W} strokeWidth="5" />{[20, 45, 70, 95].map((x, i) => <path key={x} d={`M${x} 30 q10 -14 20 0 q-10 14 -20 0`} fill={i % 2 ? G : '#7aa83a'} />)}{[[50, 45], [56, 52], [44, 52], [50, 59]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#6b2f7a" />)}</>;
      case 'suzani': return <><rect x="15" y="15" width="90" height="70" fill={V} stroke={R} strokeWidth="3" />{[[40, 40], [80, 40], [60, 65]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="14" fill={R} /><circle cx={x} cy={y} r="8" fill={V} /><circle cx={x} cy={y} r="4" fill={I} /></g>)}</>;
      case 'roof': return <><path d="M15 50 L60 18 L105 50 Z" fill={AD} stroke={W} strokeWidth="3" /><rect x="25" y="50" width="70" height="35" fill={V} stroke={W} strokeWidth="3" />{[[48, 28], [66, 36]].map(([x, y], i) => <path key={i} d={`M${x} ${y} l6 4 l-6 4`} stroke="#3a7bd5" strokeWidth="3" fill="none" />)}<path d="M80 10 v14 M74 14 l6 -4 6 4" stroke="#3a7bd5" strokeWidth="2" /></>;
      case 'caravan': return <><path d="M5 85 H115" stroke={W} strokeWidth="3" />{[25, 70].map(x => <g key={x}><path d={`M${x} 70 q8 -22 18 -6 q6 -10 12 2 l6 -10 l4 4 l-4 14 h-34z`} fill={AD} /><path d={`M${x + 4} 70 v15 M${x + 28} 70 v15`} stroke={W} strokeWidth="3" /></g>)}<circle cx="100" cy="25" r="10" fill={A} /></>;
      case 'train': return <><rect x="15" y="35" width="60" height="35" fill={I} /><rect x="75" y="45" width="25" height="25" fill={I} /><rect x="22" y="42" width="18" height="12" fill={V} /><circle cx="30" cy="76" r="8" fill={A} /><circle cx="60" cy="76" r="8" fill={A} /><circle cx="88" cy="76" r="8" fill={A} /><rect x="82" y="30" width="8" height="15" fill={W} /><path d="M5 86 H115" stroke={W} strokeWidth="3" /></>;
      case 'paper': return <>{[0, 1, 2].map(i => <rect key={i} x={25 + i * 8} y={20 + i * 6} width="60" height="55" fill={V} stroke={W} strokeWidth="2" transform={`rotate(${-6 + i * 5} 60 50)`} />)}<path d="M50 50 h30 M50 58 h22" stroke={I} strokeWidth="2" /></>;
      case 'turning': return <><path d="M20 80 V40 Q20 25 35 25 H90" stroke={I} strokeWidth="10" fill="none" /><path d="M80 12 L100 25 L80 38 Z" fill={I} /><path d="M70 70 l20 0 m-8 -8 l8 8 -8 8" stroke={R} strokeWidth="5" fill="none" transform="rotate(180 80 70)" /></>;
      case 'stamp': return <><rect x="42" y="20" width="36" height="35" rx="6" fill={W} /><rect x="30" y="55" width="60" height="14" fill={R} /><circle cx="60" cy="88" r="10" fill="none" stroke={R} strokeWidth="3" /></>;
      case 'parcel': return <><rect x="25" y="35" width="70" height="50" fill="#c79d66" stroke={W} strokeWidth="3" /><rect x="55" y="35" width="10" height="50" fill={P} /><path d="M45 35 q15 -18 15 0 q0 -18 15 0" stroke={P} strokeWidth="4" fill="none" /></>;
      case 'letter': return <><rect x="15" y="30" width="80" height="50" fill={V} stroke={I} strokeWidth="3" /><path d="M15 30 L55 60 L95 30" stroke={I} strokeWidth="3" fill="none" /><path d="M98 40 h16 M102 52 h12 M98 64 h16" stroke={AD} strokeWidth="4" /></>;
      case 'book': return <><path d="M60 30 Q40 20 15 25 V80 Q40 75 60 85 Q80 75 105 80 V25 Q80 20 60 30Z" fill={V} stroke={I} strokeWidth="3" /><path d="M60 30 V85" stroke={I} strokeWidth="2" />{[38, 48, 58].map(y => <path key={y} d={`M25 ${y} q15 -4 28 0 M67 ${y} q15 -4 28 0`} stroke={T} strokeWidth="2" fill="none" />)}</>;
      default: return <circle cx="60" cy="50" r="30" fill={T} />;
    }
  })();
  return <svg viewBox="0 0 120 100" className="card-art" aria-hidden="true">{body}</svg>;
}

export function Emblem({ set, kind, size = 44 }: { set?: SetId; kind: string; size?: number }) {
  const body = (() => {
    if (kind === 'station') return <><rect x="8" y="16" width="26" height="16" fill={I} /><rect x="30" y="20" width="10" height="12" fill={I} /><circle cx="14" cy="35" r="4" fill={A} /><circle cx="30" cy="35" r="4" fill={A} /></>;
    if (kind === 'utility-water') return <path d="M24 6 C38 22 36 34 24 36 C12 34 10 22 24 6Z" fill={T} />;
    if (kind === 'utility-power') return <path d="M27 4 L12 24 H22 L18 40 L34 18 H24 Z" fill={AD} />;
    switch (set) {
      case 'A': return <><rect x="14" y="38" width="20" height="5" fill={W} /><path d="M19 38 V12 M29 38 V12" stroke="#8b5a33" strokeWidth="4" /><rect x="10" y="7" width="28" height="6" fill={W} /><circle cx="24" cy="24" r="4" fill={T} /></>;
      case 'B': return <><path d="M8 26 Q24 8 40 26 Z" fill="#d9ccb0" stroke={W} strokeWidth="1.5" /><rect x="9" y="26" width="30" height="13" fill="#ece3cf" stroke={W} strokeWidth="1.5" /><rect x="9" y="29" width="30" height="3" fill={R} /><rect x="21" y="30" width="7" height="9" fill={R} /></>;
      case 'C': return <><path d="M6 20 Q24 46 42 20 Z" fill="#2557b8" /><path d="M6 20 H42" stroke={V} strokeWidth="3" /><circle cx="24" cy="28" r="4" fill={V} /></>;
      case 'D': return <><path d="M16 40 Q8 30 14 22 Q18 16 22 12 H26 Q30 16 34 22 Q40 30 32 40 Z" fill="#c4733a" /><path d="M34 26 Q42 20 44 12" stroke="#b5652e" strokeWidth="3" fill="none" /></>;
      case 'E': return <><rect x="12" y="6" width="24" height="5" fill={W} /><rect x="12" y="37" width="24" height="5" fill={W} />{[14, 19, 24, 29].map((x, i) => <rect key={x} x={x} y="11" width="5" height="26" fill={[P, A, G, I][i]} />)}</>;
      case 'F': return <><circle cx="24" cy="26" r="15" fill="#d4a23c" stroke={W} strokeWidth="2" /><circle cx="24" cy="26" r="10" fill="none" stroke={W} strokeWidth="1.2" /><path d="M12 32 L36 20" stroke={I} strokeWidth="2.5" /><circle cx="24" cy="8" r="3" fill="none" stroke="#d4a23c" strokeWidth="2" /><circle cx="24" cy="26" r="2" fill={W} /></>;
      case 'G': return <><rect x="12" y="26" width="24" height="14" fill="#d8c39a" /><path d="M10 27 Q24 0 38 27 Z" fill={T} /><circle cx="24" cy="8" r="2" fill={A} /></>;
      case 'H': return <><rect x="22" y="28" width="4" height="14" fill={W} /><circle cx="24" cy="20" r="14" fill={G} />{[[18, 18], [30, 16], [26, 26]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill="#c0282d" />)}</>;
      case 'I': return <><circle cx="24" cy="24" r="17" fill="#c9822f" /><circle cx="24" cy="24" r="11" fill="#e2c08a" />{[[20, 22], [27, 20], [24, 28], [29, 27], [19, 28]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.3" fill={W} />)}</>;
      case 'J': return <><path d="M24 44 V22" stroke={G} strokeWidth="3" /><path d="M24 36 Q14 30 12 22 Q20 26 24 32" fill={G} /><path d="M16 10 L20 16 L24 8 L28 16 L32 10 V20 Q32 28 24 28 Q16 28 16 20 Z" fill={R} /></>;
      case 'K': return <><path d="M24 14 Q14 9 4 12 V38 Q14 35 24 40 Q34 35 44 38 V12 Q34 9 24 14Z" fill={V} stroke={I} strokeWidth="2" /><path d="M24 14 V40" stroke={I} /></>;
      default: return <circle cx="24" cy="24" r="12" fill={T} />;
    }
  })();
  return <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">{body}</svg>;
}
