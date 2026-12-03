// HTTP + Socket.IO entry point. Serves the built client and the realtime endpoint from one origin.
import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Server } from 'socket.io';
import { Store } from './db.ts';
import { RoomManager } from './rooms.ts';
import { normalizeCode, TOKEN_RE, type ActReq, type HelloReq, type JoinReq } from '../shared/protocol.ts';
import { publicView, type Settings } from '../shared/engine.ts';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = resolve(process.env.DATA_DIR ?? './data');
const CLIENT_DIR = resolve(process.env.CLIENT_DIR ?? './dist/client');
const FIGURES_DIR = resolve(process.env.FIGURES_DIR ?? './assets/figures');
const TEST_HOOKS = process.env.ALLOW_TEST_HOOKS === '1';
const SITE = 'https://uzpoly.pp.ua'; // the main address search engines should list
const sec = (k: string) => (process.env[k] ? Number(process.env[k]) * 1000 : undefined);
const settings: Partial<Settings> = Object.fromEntries(Object.entries({
  turnMs: sec('TURN_SECONDS'), buyMs: sec('BUY_SECONDS'), debtMs: sec('DEBT_SECONDS'), tradeMs: sec('TRADE_SECONDS'),
}).filter(([, v]) => v !== undefined));

const store = new Store(DATA_DIR);
const app = express();
const http = createServer(app);
const io = new Server(http, { serveClient: false, maxHttpBufferSize: 64 * 1024 });

const rooms = new RoomManager(store, {
  state: (socketId, msg) => io.to(socketId).emit('state', msg),
  reaction: (code, pid, text) => io.to(code).emit('reaction', { pid, text, at: Date.now() }),
}, settings);

app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
app.get('/healthz', (_q, r) => { r.json({ ok: true }); });

app.post('/api/rooms', (_q, r) => { r.json({ code: rooms.create() }); });
app.get('/api/rooms/:code', (q, r) => {
  const room = rooms.get(normalizeCode(q.params.code));
  if (!room) { r.status(404).json({ exists: false }); return; }
  r.json({ exists: true, phase: room.state.phase, players: room.state.players.length });
});

if (TEST_HOOKS) {
  console.warn('[test] ALLOW_TEST_HOOKS=1: scenario endpoints are enabled. Never enable this in production.');
  app.post('/api/test/rooms/:code/dice', (q, r) => {
    const room = rooms.get(normalizeCode(q.params.code)); if (!room) { r.sendStatus(404); return; }
    rooms.testDice(room, q.body.dice); r.json({ ok: true });
  });
  app.get('/api/test/rooms/:code/state', (q, r) => {
    const room = rooms.get(normalizeCode(q.params.code)); if (!room) { r.sendStatus(404); return; }
    r.json(publicView(room.state, null, true));
  });
  app.post('/api/test/rooms/:code/patch', (q, r) => {
    const room = rooms.get(normalizeCode(q.params.code)); if (!room) { r.sendStatus(404); return; }
    const b = q.body ?? {};
    rooms.testPatch(room, s => {
      for (const pp of b.players ?? []) {
        const pl = s.players.find(x => x.name === pp.name || x.id === pp.id);
        if (pl) Object.assign(pl, pp.set);
      }
      for (const [tile, ps] of Object.entries(b.props ?? {})) Object.assign(s.props[+tile], ps);
      if (b.turnTo) { const i = s.players.findIndex(x => x.name === b.turnTo); if (i >= 0) { s.turn = i; s.phase = 'preRoll'; s.doublesCount = 0; s.canRollAgain = false; s.timer = { kind: 'preRoll', deadline: Date.now() + s.settings.turnMs, remaining: null, duration: s.settings.turnMs }; } }
      if (b.expireTimer && s.timer) s.timer.deadline = Date.now();
    });
    r.json({ ok: true, seq: room.state.seq });
  });
}

// Optional replacement figure models (see assets/figures/README.md). Only .glb and the manifest are served.
app.use('/figures', (q, r, next) => (/^\/(manifest\.json|[\w.-]+\.glb)$/.test(q.path) ? next() : r.sendStatus(404)), express.static(FIGURES_DIR, { maxAge: 0 }));

// Built client + SPA fallback for invite URLs (/r/CODE).
if (existsSync(CLIENT_DIR)) {
  app.use('/assets', express.static(join(CLIENT_DIR, 'assets'), { immutable: true, maxAge: '7d' }));
  app.use(express.static(CLIENT_DIR, { index: false, maxAge: 0 }));
  app.get(['/', '/r/:code'], (q, r) => {
    r.setHeader('Cache-Control', 'no-cache');
    if (q.params.code) r.setHeader('X-Robots-Tag', 'noindex'); // private tables stay out of search results
    r.sendFile(join(CLIENT_DIR, 'index.html'));
  });
  app.get('/robots.txt', (_q, r) => { r.type('text/plain').send(`User-agent: *
Allow: /
Sitemap: ${SITE}/sitemap.xml
`); });
  app.get('/sitemap.xml', (_q, r) => { r.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}/</loc></url></urlset>
`); });
} else {
  console.warn(`[server] No client build at ${CLIENT_DIR}. Run "npm run build" first.`);
}

io.on('connection', socket => {
  let room: ReturnType<typeof rooms.get> = null;
  let pid: string | null = null;

  const bind = (code: string) => {
    if (room && room.state.code !== code) { rooms.detach(room, socket.id); socket.leave(room.state.code); }
    room = rooms.get(code);
    if (room) socket.join(code);
    return room;
  };

  socket.on('hello', (req: HelloReq, cb) => {
    if (typeof cb !== 'function') return;
    const r = bind(normalizeCode(req?.code));
    if (!r) return cb({ ok: false, error: 'No table with that code.' });
    pid = rooms.identify(r, req?.token);
    rooms.attach(r, socket.id, pid);
    cb({ ok: true, you: pid, state: publicView(r.state, pid), now: Date.now() });
  });

  socket.on('join', (req: JoinReq, cb) => {
    if (typeof cb !== 'function') return;
    const r = bind(normalizeCode(req?.code));
    if (!r) return cb({ ok: false, error: 'No table with that code.' });
    if (pid) return cb({ ok: false, error: 'You already have a seat at this table.' });
    if (typeof req?.token !== 'string' || !TOKEN_RE.test(req.token)) return cb({ ok: false, error: 'Bad request.' });
    try {
      const j = rooms.join(r, socket.id, String(req?.name ?? ''), req?.piece, req.token);
      pid = j.pid;
      cb({ ok: true, you: j.pid, state: publicView(r.state, j.pid), now: Date.now() });
    } catch (e: any) {
      cb({ ok: false, error: e?.message ?? 'Could not join.' });
    }
  });

  socket.on('act', (req: ActReq, cb) => {
    if (typeof cb !== 'function') return;
    if (!room) return cb({ ok: false, error: 'Not at a table.' });
    cb(rooms.act(room, pid, req?.actionId, req?.baseSeq, req?.action));
  });

  socket.on('react', (text: unknown) => { if (room) rooms.react(room, pid, text); });

  socket.on('disconnect', () => { if (room) rooms.detach(room, socket.id); });
});

const ticker = setInterval(() => rooms.tick(), 250);

http.listen(PORT, () => {
  console.log(`Mahalla Maydoni server on http://localhost:${PORT}  (data: ${DATA_DIR})`);
});

function shutdown() {
  clearInterval(ticker);
  io.close();
  http.close(() => { store.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
