// Socket connection: hello/rejoin with the private reconnect token, numbered state updates, intentions.
import { io, type Socket } from 'socket.io-client';
import { useStore, emitEvents, nextId } from './store.ts';
import type { Action, GameEvent, PublicState } from '../shared/engine.ts';
import { timeline } from '../shared/timing.ts';
import type { ActRes, HelloRes, JoinRes, ReactionMsg, StateMsg } from '../shared/protocol.ts';
import { sfx } from './audio.ts';

let socket: Socket | null = null;
const tokKey = (code: string) => `mm:tok:${code}`;
const set = useStore.setState;

function randomId() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

export function connect(code: string) {
  if (socket && useStore.getState().code === code) return;
  socket?.disconnect();
  resetShow(null);
  set({ code, conn: 'connecting', you: null, joinError: null });
  const s = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
  socket = s;
  s.on('connect', () => hello(code));
  s.on('disconnect', () => set({ conn: 'offline' }));
  s.on('state', receive);
  s.on('reaction', (m: ReactionMsg) => {
    const id = nextId();
    set(st => ({ reactions: [...st.reactions.slice(-8), { id, pid: m.pid, text: m.text, at: Date.now() }] }));
    sfx('pop');
    setTimeout(() => set(st => ({ reactions: st.reactions.filter(r => r.id !== id) })), 3500);
  });
}

function hello(code: string) {
  socket!.emit('hello', { code, token: localStorage.getItem(tokKey(code)) }, (res: HelloRes) => {
    if (!res.ok) { set({ conn: 'online', joinError: res.error ?? 'Could not open this table.' }); return; }
    resetShow(res.state!);
    set({ conn: 'online', you: res.you ?? null, joinError: null, skew: (res.now ?? Date.now()) - Date.now() });
  });
}

// ---- Presentation queue. Each update is shown in order: the dice tumble, then the piece walks, then any card
// is read, then the rest (money, deeds, turn) appears together with the new snapshot. Later updates wait their turn.
const queue: StateMsg[] = [];
let timers: ReturnType<typeof setTimeout>[] = [];
let playing = false;

function receive(m: StateMsg) {
  const live = useStore.getState().live;
  if (live && m.state.seq <= live.seq) return; // stale or repeated broadcast
  set({ live: m.state, skew: m.now - Date.now() });
  queue.push(m);
  if (!playing) playNext();
}

function playNext() {
  const m = queue.shift();
  if (!m) { playing = false; set({ busy: false }); return; }
  playing = true;
  const { beats, total } = timeline(m.events);
  // No animation: reduced motion, a hidden tab (timers are throttled there), or a backlog to catch up on.
  if (!total || useStore.getState().prefs.reducedMotion || document.hidden || queue.length > 2) {
    show(m.events);
    set({ state: m.state });
    playNext();
    return;
  }
  set({ busy: true });
  // a walk after a card (e.g. "Advance to…") clears the card first, so the two never overlap
  for (const b of beats) timers.push(setTimeout(() => { if (b.event.t === 'move') set({ card: null }); show([b.event]); }, b.at));
  timers.push(setTimeout(() => { timers = []; set({ state: m.state }); playNext(); }, total));
}

/** Drop anything still queued and show this snapshot at once (connect, hello, join, tab hidden). */
function resetShow(s: PublicState | null) {
  for (const t of timers) clearTimeout(t);
  timers = []; queue.length = 0; playing = false;
  set({ state: s, live: s, busy: false });
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  const live = useStore.getState().live;
  if (document.hidden && playing && live) resetShow(live);
});

function show(events: GameEvent[]) {
  const me = useStore.getState().you;
  const add: { id: number; pid: string; delta: number }[] = [];
  for (const e of events) {
    if (e.t === 'dice') sfx('dice');
    if (e.t === 'card') { set({ card: { deck: e.deck, id: e.id, pid: e.pid, key: nextId() } }); sfx('card'); }
    if (e.t === 'money') { add.push({ id: nextId(), pid: e.pid, delta: e.delta }); }
    if (e.t === 'level') sfx('build');
    if (e.t === 'turn' && e.pid === me) sfx('chime');
    if (e.t === 'gameOver') sfx('win');
  }
  if (add.length) {
    sfx('coin');
    set(st => ({ money: [...st.money, ...add].slice(-12) }));
    setTimeout(() => set(st => ({ money: st.money.filter(x => !add.some(a => a.id === x.id)) })), 2600);
  }
  emitEvents(events);
}

export function join(name: string, piece: string): Promise<boolean> {
  const code = useStore.getState().code!;
  // The private reconnect key is made here and saved first: if the reply is lost, the next hello still finds the seat.
  let token = localStorage.getItem(tokKey(code));
  if (!token) { token = randomId() + randomId(); localStorage.setItem(tokKey(code), token); }
  return new Promise(resolve => {
    socket!.emit('join', { code, name, piece, token }, (res: JoinRes) => {
      if (!res.ok) { useStore.getState().toast(res.error ?? 'Could not join.'); resolve(false); return; }
      resetShow(res.state!);
      set({ you: res.you! });
      resolve(true);
    });
  });
}

const inflight = new Set<string>();
/** Send an intention. The server validates seat, phase, turn and resources; a duplicate click is dropped here and there. */
export function act(action: Action): Promise<boolean> {
  const st = useStore.getState();
  if (!socket || !st.live) return Promise.resolve(false);
  const key = action.t + ('tile' in action ? action.tile : '');
  if (inflight.has(key)) return Promise.resolve(false);
  inflight.add(key);
  return new Promise(resolve => {
    const done = (ok: boolean, err?: string) => { inflight.delete(key); if (!ok && err) st.toast(err); resolve(ok); };
    const timer = setTimeout(() => done(false, 'The server did not answer. Check your connection.'), 8000);
    socket!.emit('act', { actionId: randomId(), baseSeq: st.live!.act, action }, (res: ActRes) => {
      clearTimeout(timer);
      done(res.ok, res.error);
    });
  });
}

export function react(text: string) { socket?.emit('react', text); }

export function forgetSeat(code: string) { localStorage.removeItem(tokKey(code)); }

export async function createRoom(): Promise<string | null> {
  try {
    const r = await fetch('/api/rooms', { method: 'POST' });
    if (!r.ok) throw new Error();
    return (await r.json()).code;
  } catch {
    useStore.getState().toast('Could not create a table. Is the server running?');
    return null;
  }
}
