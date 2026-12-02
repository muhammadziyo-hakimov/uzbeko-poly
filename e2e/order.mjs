// Motion-on check of the order on screen: dice first, then the walk, then the card, then the new snapshot.
// The action buttons stay hidden until the update has been shown.
// Usage: npm run build && node e2e/order.mjs [screenshot-dir]   (own server on port 3211)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';

const PORT = 3211;
const BASE = `http://localhost:${PORT}`;
const DATA = './e2e-data-order';
const OUT = process.argv[2] ?? './e2e-shots';
mkdirSync(OUT, { recursive: true });
rmSync(DATA, { recursive: true, force: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const server = spawn(process.execPath, ['src/server/index.ts'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ALLOW_TEST_HOOKS: '1' }, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/healthz')).ok) break; } catch {} await sleep(200); }
const api = async (path, body) => (await fetch(BASE + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)).json();

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const { code } = await api('/api/rooms', {});
async function seat(name, piece) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('mm:introSeen', '1'); localStorage.setItem('mm:test', '1'); localStorage.setItem('mm:prefs', JSON.stringify({ lowDetail: true, reducedMotion: false, muted: true })); } catch {}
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
const A = await seat('Aziz', 'Friend 1'), B = await seat('Bek', 'Friend 2');
await B.getByRole('button', { name: "I'm ready" }).click();
await A.waitForFunction(() => window.__mm.getState().state.players.every(p => p.ready || p.id === window.__mm.getState().state.hostId));
await A.getByRole('button', { name: 'Start the game' }).click();
await A.waitForFunction(() => window.__mm.getState().state?.phase === 'preRoll');

const s = await api(`/api/test/rooms/${code}/state`);
const cur = s.players[s.turn];
const P = (await A.evaluate(() => window.__mm.getState().you)) === cur.id ? A : B;
await api(`/api/test/rooms/${code}/patch`, { players: [{ id: cur.id, set: { pos: 5 } }] });
await api(`/api/test/rooms/${code}/dice`, { dice: [[1, 3]] }); // 05 -> 09 Silk Road Post: dice, 4 steps, card
await P.waitForFunction(() => window.__mm.getState().state.players.some(p => p.pos === 5));
await sleep(800);

// record when each part of the update reaches the screen
await P.evaluate(() => {
  const log = (window.__order = []);
  const t0 = () => performance.now();
  window.__mm.subscribe((s, prev) => {
    if (s.live !== prev.live) log.push(['live', t0()]);
    if (s.busy !== prev.busy) log.push([s.busy ? 'busy' : 'idle', t0()]);
    if (s.card !== prev.card && s.card) log.push(['card', t0()]);
    if (s.state !== prev.state) log.push(['state', t0(), document.querySelectorAll('.dock .acts button').length]);
  });
});
await P.getByRole('button', { name: /^Roll dice/ }).click();
const shots = [[400, 'dice'], [1900, 'walk'], [3100, 'card']];
let last = 0;
for (const [at, label] of shots) { await sleep(at - last); last = at; await P.screenshot({ path: `${OUT}/order-${label}.png` }); }
await P.waitForFunction(() => !window.__mm.getState().busy, null, { timeout: 15000 });
const log = await P.evaluate(() => window.__order);
const t = (k) => log.find(e => e[0] === k)?.[1];
const live = t('live');
console.log(log.map(([k, ms, n]) => `${k} +${Math.round(ms - live)}ms${n !== undefined ? ` buttons=${n}` : ''}`).join('\n'));
assert.ok(t('busy') - live < 50, 'busy as soon as the update arrives');
assert.equal(log.find(e => e[0] === 'state')[2], 0, 'no action buttons while the update is shown');
const walkEnd = 1150 + 4 * 250 + 300;
assert.ok(t('card') - live >= walkEnd - 30, `card after dice and walk (${Math.round(t('card') - live)} ms)`);
assert.ok(t('state') - live >= walkEnd + 1700 - 30, 'snapshot after the card');
assert.ok(t('idle') >= t('state'), 'buttons come back with the snapshot');
// the drawn card may end the turn (Customs summons); otherwise the player's buttons return
const mine = await P.evaluate(() => { const s = window.__mm.getState(); return s.state.players[s.state.turn].id === s.you && ['preRoll', 'postRoll', 'buy'].includes(s.state.phase); });
if (mine) await P.waitForFunction(() => document.querySelectorAll('.dock .acts button').length > 0);
console.log('card drawn:', await P.evaluate(() => window.__mm.getState().state.lastCard?.id));
console.log('PASS order on screen: dice -> walk -> card -> snapshot, buttons hidden meanwhile');

await browser.close();
server.kill();
if (errors.length) console.log('Page errors:\n' + errors.join('\n'));
process.exit(errors.length ? 1 : 0);
