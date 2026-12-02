// Finds text the player cannot read in full: cut by its box ("…" or clipped), pushed off screen, or hidden under
// another menu. Long nicknames, big sums and long log lines, at phone, tablet, laptop and desktop sizes.
// Usage: npm run build && node e2e/clipped.mjs [screenshot-dir]   (own server on port 3212)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const PORT = 3212;
const BASE = `http://localhost:${PORT}`;
const DATA = './e2e-data-clip';
const OUT = process.argv[2] ?? './e2e-shots';
mkdirSync(OUT, { recursive: true });
rmSync(DATA, { recursive: true, force: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const server = spawn(process.execPath, ['src/server/index.ts'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ALLOW_TEST_HOOKS: '1' }, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/healthz')).ok) break; } catch {} await sleep(200); }
const api = async (path, body) => (await fetch(BASE + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)).json();

const VIEWS = [[390, 844, 'phone'], [768, 1024, 'tablet'], [1024, 768, 'tablet-wide'], [1100, 760, 'laptop'], [1366, 768, 'laptop-wide'], [1920, 1080, 'desktop']];
const NAMES = ['Muhammadjonovich', 'Gulchehraxonim02', 'Shoxruxmirzobek1', 'WWWWWWWWWWWWWWWW']; // 16 = the nickname limit

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const { code } = await api('/api/rooms', {});
async function seat(name, piece) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('mm:introSeen', '1'); localStorage.setItem('mm:test', '1'); localStorage.setItem('mm:prefs', JSON.stringify({ lowDetail: true, reducedMotion: true, muted: true })); } catch {}
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(45000);
  p.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  await p.goto(`${BASE}/r/${code}`);
  await p.getByLabel('Nickname').fill(name);
  await p.locator('label.piece-opt', { hasText: piece }).click();
  await p.getByRole('button', { name: 'Sit down' }).click();
  await p.waitForFunction(() => !!window.__mm.getState().you);
  return p;
}
const pages = [];
for (const [i, n] of NAMES.entries()) pages.push(await seat(n, `Friend ${i + 1}`));
const H = pages[0];

// Every visible HUD text node: is all of it on screen, inside every clipping box, and on top?
const audit = () => H.evaluate(async () => {
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); // let size observers (--dock-h) catch up
  const out = [];
  const root = document.querySelector('.modal') ?? document.querySelector('.overlay') ?? document.body; // an open dialog is checked on its own
  const skip = new Set([document.documentElement, document.body, document.getElementById('root')]);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (el.closest('.sr-only, .fx, .toast, .bubble')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
    if (!rects.length || getComputedStyle(el).visibility === 'hidden') continue;
    const label = `"${n.textContent.trim().slice(0, 48)}"`;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push(`shortened with … : ${label}`);
    let view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }, scrolled = false;
    for (let a = el; a && !skip.has(a); a = a.parentElement) {
      const ac = getComputedStyle(a);
      const ov = ac.overflowX + ' ' + ac.overflowY;
      if (!/(hidden|clip|auto|scroll)/.test(ov)) continue;
      const ar = a.getBoundingClientRect();
      if (/(auto|scroll)/.test(ov)) { view = ar; scrolled = true; break; } // scrolled content may sit outside the view on purpose
      if (rects.some(r => r.right > ar.right + 1 || r.bottom > ar.bottom + 1 || r.left < ar.left - 1 || r.top < ar.top - 1)) { out.push(`cut by .${String(a.className).split(' ')[0] || a.tagName}: ${label}`); break; }
    }
    const visible = rects.filter(r => r.right > view.left && r.left < view.right && r.bottom > view.top && r.top < view.bottom);
    if (!scrolled && rects.some(r => r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1)) out.push(`off screen: ${label}`);
    for (const r of visible) {
      const x = Math.min(Math.max(r.left + r.width / 2, view.left + 1), view.right - 1), y = Math.min(Math.max(r.top + r.height / 2, view.top + 1), view.bottom - 1);
      const top = document.elementFromPoint(x, y);
      // ignored: decorative SVG rings drawn over their own number, and the phone/tablet panel that slides up over the dock by design
      if (top && root.contains(top) && !el.contains(top) && !top.contains(el) && !(top instanceof SVGElement) && !top.closest('.fx, .toast, .bubble') && !(innerWidth <= 960 && top.closest('.side'))) { out.push(`under .${String(top.closest('[class]')?.className).split(' ')[0]}: ${label}`); break; }
    }
  }
  return [...new Set(out)];
});

const problems = [];
async function check(state, setup) {
  for (const [w, h, size] of VIEWS) {
    await H.setViewportSize({ width: w, height: h });
    if (setup) await setup();
    await sleep(350);
    const found = await audit();
    if (found.length) { problems.push(`${state} @ ${size} ${w}x${h}:\n  ${found.join('\n  ')}`); console.log(problems.at(-1)); }
    if (found.length || state === 'turn' || state === 'panel-loans') await H.screenshot({ path: `${OUT}/${found.length ? 'clip' : 'look'}-${state}-${size}.png` });
  }
}
const panel = (p) => () => H.evaluate(p => window.__mm.setState({ panel: p }), p);

await check('lobby');
for (const p of pages.slice(1)) await p.getByRole('button', { name: "I'm ready" }).click();
await H.waitForFunction(() => window.__mm.getState().state.players.every(p => p.ready || p.id === window.__mm.getState().state.hostId));
await H.getByRole('button', { name: 'Start the game' }).click();
await H.waitForFunction(() => window.__mm.getState().state?.phase === 'preRoll');

// a rich mid-game table: the host owns two full districts (one built up, one partly mortgaged) and a big balance
const host = NAMES[0];
const hid = await H.evaluate(() => window.__mm.getState().you);
const props = {};
for (const t of [41, 43, 44]) props[t] = { owner: hid, level: 5 };
for (const t of [45, 47]) props[t] = { owner: hid, mortgaged: t === 47 };
await api(`/api/test/rooms/${code}/patch`, { turnTo: host, props, players: [{ id: hid, set: { cash: 123456, pos: 20 } }] });
await H.waitForFunction(() => window.__mm.getState().state.players.find(p => p.id === window.__mm.getState().you).cash === 123456);
// two loans, one repaid: the longest log lines in the game
for (const [amount, repayAfter] of [[300, true], [300, false]]) {
  await H.evaluate(() => window.__mm.setState({ panel: 'loans' }));
  await H.getByLabel('Amount').fill(String(amount));
  await H.getByRole('radio', { name: /3 laps/ }).check();
  await H.getByRole('button', { name: 'Take the loan' }).click();
  await H.waitForFunction(() => !!window.__mm.getState().state.players.find(p => p.id === window.__mm.getState().you).loan);
  if (repayAfter) {
    await H.getByRole('button', { name: /^Repay/ }).click();
    await H.waitForFunction(() => !window.__mm.getState().state.players.find(p => p.id === window.__mm.getState().you).loan);
  }
}
await H.evaluate(() => window.__mm.setState({ panel: null }));
// the idle-turn timer (45 s) would roll for the host while the checks run: restart it before each one
const keepTurn = () => api(`/api/test/rooms/${code}/patch`, { turnTo: host, players: [{ id: hid, set: { pos: 20 } }] });
await keepTurn();
await check('turn');
for (const p of ['log', 'spaces', 'loans', 'portfolio', 'trade', 'settings', 'rules']) { await keepTurn(); await check(`panel-${p}`, panel(p)); }
await H.evaluate(() => window.__mm.setState({ panel: null }));
await keepTurn();

// land on an unowned deed with a long name: the buy prompt, then its auction
await api(`/api/test/rooms/${code}/dice`, { dice: [[1, 2]] }); // 20 -> 23 Fargʻona Astrolabe Square
await H.getByRole('button', { name: /^Roll dice/ }).click();
await H.waitForFunction(() => window.__mm.getState().state.phase === 'buy');
await check('buy');
await H.keyboard.press('a');
await H.waitForFunction(() => window.__mm.getState().state.phase === 'auction');
await check('auction');
// deed cards: a mortgaged deed of a long-named owner, and the longest deed name
for (const id of [47, 23]) await check(`deed-${id}`, () => H.evaluate(id => window.__mm.setState({ deed: id }), id));

await browser.close();
server.kill();
if (errors.length) console.log('Page errors:\n' + errors.join('\n'));
if (problems.length) { console.log(`FAIL: text that cannot be read in full (screenshots clip-*.png in ${OUT}):\n` + problems.join('\n')); process.exit(1); }
console.log(`PASS no cut-off, off-screen or covered text in ${VIEWS.length} screen sizes, from the lobby to deed cards. Page errors: ${errors.length}`);
process.exit(errors.length ? 1 : 0);
