// Client state: the snapshot on screen (`state`), the latest one from the server (`live`), and local UI preferences.
// `state` trails `live` while the dice, walk and card of an update are still being shown (`busy`).
import { create } from 'zustand';
import type { GameEvent, PublicState } from '../shared/engine.ts';

export interface Prefs { muted: boolean; reducedMotion: boolean; lowDetail: boolean }
export type Panel = null | 'log' | 'portfolio' | 'trade' | 'loans' | 'spaces' | 'settings' | 'rules' | 'lineup';
export interface Toast { id: number; text: string; kind: 'error' | 'info' }
export interface ReactionBubble { id: number; pid: string; text: string; at: number }
export interface CardShow { deck: 'news' | 'post'; id: string; pid: string; key: number }
export interface MoneyFx { id: number; pid: string; delta: number }

const loadPrefs = (): Prefs => {
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent);
  try {
    return { muted: false, reducedMotion: reduced, lowDetail: mobile, ...JSON.parse(localStorage.getItem('mm:prefs') ?? '{}') };
  } catch { return { muted: false, reducedMotion: reduced, lowDetail: mobile }; }
};

interface Store {
  code: string | null;
  skew: number; // server clock minus local clock
  conn: 'idle' | 'connecting' | 'online' | 'offline';
  you: string | null;
  state: PublicState | null;
  live: PublicState | null;
  busy: boolean;
  joinError: string | null;
  prefs: Prefs;
  panel: Panel;
  deed: number | null;
  hoverTile: number | null;
  card: CardShow | null;
  toasts: Toast[];
  reactions: ReactionBubble[];
  money: MoneyFx[];
  introDone: boolean;
  cameraReset: number;
  lineupFocus: string | null;
  figureVersion: number;
  setPref<K extends keyof Prefs>(k: K, v: Prefs[K]): void;
  toast(text: string, kind?: Toast['kind']): void;
  openPanel(p: Panel): void;
}

let n = 1;
export const useStore = create<Store>((set, get) => ({
  code: null, skew: 0, conn: 'idle', you: null, state: null, live: null, busy: false, joinError: null,
  prefs: loadPrefs(), panel: null, deed: null, hoverTile: null, card: null, toasts: [], reactions: [], money: [],
  introDone: typeof localStorage !== 'undefined' && localStorage.getItem('mm:introSeen') === '1',
  cameraReset: 0, lineupFocus: null, figureVersion: 0,
  setPref: (k, v) => {
    const prefs = { ...get().prefs, [k]: v };
    localStorage.setItem('mm:prefs', JSON.stringify(prefs));
    set({ prefs });
  },
  toast: (text, kind = 'error') => {
    const id = n++;
    set(s => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
    setTimeout(() => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })), 4500);
  },
  openPanel: (p) => set(s => ({ panel: s.panel === p ? null : p })),
}));

/** Ordered rules-engine events for animation listeners (pieces, dice, cards, sounds). */
type Listener = (events: GameEvent[]) => void;
const listeners = new Set<Listener>();
export const onEvents = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const emitEvents = (e: GameEvent[]) => { for (const l of listeners) l(e); };
export const nextId = () => n++;
