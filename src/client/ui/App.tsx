// Routes: "/" welcome scene with Create / Join; "/r/CODE" the table (lobby + game) in the same 3D world.
import { useEffect, useState } from 'react';
import { useStore } from '../store.ts';
import { connect, createRoom } from '../net.ts';
import { World } from '../three/World.tsx';
import { Hud, Toasts, SidePanel, Reactions } from './Hud.tsx';
import { JoinForm, LobbyPanel, FigureLineup } from './Lobby.tsx';
import { normalizeCode, CODE_LENGTH } from '../../shared/protocol.ts';

function useRoute() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const go = (p: string) => { history.pushState(null, '', p); setPath(p); };
  const m = path.match(/^\/r\/([A-Za-z0-9]+)/);
  return { code: m ? normalizeCode(m[1]) : null, go };
}

export function App() {
  const { code, go } = useRoute();
  const introDone = useStore(s => s.introDone);
  useEffect(() => { if (code) connect(code); }, [code]);
  return (
    <>
      <World />
      <div className="overlay">
        <TopBar code={code} />
        {!introDone && <button className="btn ghost small skip" onClick={() => { useStore.setState({ introDone: true }); localStorage.setItem('mm:introSeen', '1'); }}>Skip opening</button>}
        {code ? <Room /> : <Landing go={go} />}
        <FigureLineup />
        <Toasts />
      </div>
    </>
  );
}

function TopBar({ code }: { code: string | null }) {
  const open = useStore(s => s.openPanel);
  const conn = useStore(s => s.conn);
  const [copied, setCopied] = useState(false);
  const url = code ? `${location.origin}/r/${code}` : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); }
    catch { const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };
  return (
    <header className="topbar">
      <a className="brand" href="/" onClick={e => { if (code && !confirm('Leave this table? Your seat is kept for when you come back.')) e.preventDefault(); }}>Mahalla <span>Maydoni</span></a>
      {code && (
        <div className="invite">
          <span className="code" aria-label={`Table code ${code.split('').join(' ')}`}>{code}</span>
          <button className="btn small" onClick={copy}>{copied ? 'Copied!' : 'Copy invite link'}</button>
          {conn === 'offline' && <span className="offline" role="status">Reconnecting…</span>}
        </div>
      )}
      <nav className="tools">
        {code && <button className="btn ghost small" onClick={() => open('log')}>Log <kbd>L</kbd></button>}
        {code && <button className="btn ghost small" onClick={() => open('spaces')}>Spaces <kbd>S</kbd></button>}
        <ViewToggle />
        <button className="btn ghost small" onClick={() => open('rules')}>Rules</button>
        <button className="btn ghost small" onClick={() => open('settings')} aria-label="Settings">⚙</button>
      </nav>
    </header>
  );
}

function ViewToggle() {
  return (
    <button className="btn ghost small" title="Back to the default view (key 0). Drag to turn, scroll or pinch to zoom, right-drag or two fingers to pan; arrow keys and + / - work too." onClick={() => useStore.setState(s => ({ cameraReset: s.cameraReset + 1 }))}>Reset view</button>
  );
}

function Landing({ go }: { go: (p: string) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const late = useStore(s => !s.introDone && !s.prefs.reducedMotion);
  return (
    <>
      <main className={`landing panel ${late ? 'late' : ''}`} aria-label="Welcome">
        <h1>Mahalla <span>Maydoni</span></h1>
        <p className="tagline">Trade workshops from Xiva to Toshkent around one courtyard table. Two to six friends, one private link, no accounts.</p>
        <button className="btn primary big" disabled={busy} onClick={async () => { setBusy(true); const c = await createRoom(); setBusy(false); if (c) go(`/r/${c}`); }}>Create private table</button>
        <form className="join-code" onSubmit={e => { e.preventDefault(); const c = normalizeCode(code); if (c.length === CODE_LENGTH) go(`/r/${c}`); }}>
          <label className="field">Join with code
            <input value={code} onChange={e => setCode(normalizeCode(e.target.value))} placeholder="e.g. K7Q2MD" maxLength={CODE_LENGTH} autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          </label>
          <button className="btn" type="submit" disabled={normalizeCode(code).length !== CODE_LENGTH}>Join</button>
        </form>
        <button className="link" onClick={() => useStore.setState({ panel: 'lineup' })}>Meet the figures</button>
      </main>
      <SidePanel />
    </>
  );
}

function Room() {
  const s = useStore(st => st.state);
  const you = useStore(st => st.you);
  const err = useStore(st => st.joinError);
  const conn = useStore(st => st.conn);
  if (err) return <main className="panel center-msg"><h2>Table not found</h2><p>{err}</p><a className="btn" href="/">Back to the courtyard</a></main>;
  if (!s) return <main className="panel center-msg" aria-busy="true"><p>{conn === 'offline' ? 'Connecting to the table…' : 'Opening the table…'}</p></main>;
  if (s.phase === 'lobby') {
    return <>{you ? <LobbyPanel /> : <JoinForm />}<SidePanel /><Reactions /></>;
  }
  return <Hud />;
}
