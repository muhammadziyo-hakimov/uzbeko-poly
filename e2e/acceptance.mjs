// Multiplayer acceptance session: four independent browser contexts against a real server.
// Usage: npm run build && node e2e/acceptance.mjs [screenshot-dir]
// Starts its own server on port 3210 with a fresh database and test hooks enabled (dice queue, state patch).
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';

const PORT = 3210;
const START = 670; // START_CASH in units of 1,000 soʻm
const BASE = `http://localhost:${PORT}`;
const DATA = './e2e-data';
const OUT = process.argv[2] ?? './e2e-shots';
mkdirSync(OUT, { recursive: true });
rmSync(DATA, { recursive: true, force: true });

const results = [];
const pass = (name) => { results.push(['PASS', name]); console.log('PASS', name); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let server;
async function startServer() {
  server = spawn(process.execPath, ['src/server/index.ts'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ALLOW_TEST_HOOKS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', d => { const t = String(d); if (!t.includes('ExperimentalWarning') && !t.includes('ALLOW_TEST_HOOKS')) process.stderr.write('[server] ' + t); });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/healthz')).ok) return; } catch {} await sleep(200); }
  throw new Error('server did not start');
}
async function stopServer() { server.kill(); await new Promise(r => server.once('exit', r)); }
const api = async (path, body) => (await fetch(BASE + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)).json();

await startServer();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function player(label, viewport = { width: 1100, height: 760 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('mm:introSeen', '1'); localStorage.setItem('mm:test', '1');
      if (!localStorage.getItem('mm:prefs')) localStorage.setItem('mm:prefs', JSON.stringify({ lowDetail: true, reducedMotion: true, muted: true }));
    } catch { /* about:blank has no storage */ }
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  page.on('pageerror', e => errors.push(`${label}: ${e.message}`));
  page.label = label;
  return page;
}
const st = (p) => p.evaluate(() => window.__mm.getState().state);
const you = (p) => p.evaluate(() => window.__mm.getState().you);
async function until(p, fn, what, ms = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { if (await fn()) return; } catch {} await sleep(250); }
  const toasts = p ? await p.locator('.toast').allTextContents().catch(() => []) : [];
  const dbg = p ? await p.evaluate(() => { const s = window.__mm?.getState(); return s && { conn: s.conn, you: s.you, phase: s.state?.phase, seq: s.state?.seq, err: s.joinError }; }).catch(e => String(e)) : null;
  throw new Error(`timeout waiting for ${what} (${p?.label ?? ''}) toasts=${JSON.stringify(toasts)} client=${JSON.stringify(dbg)}`);
}
const phaseIs = (p, ph) => until(p, async () => (await st(p))?.phase === ph, `phase ${ph}`);
const click = (p, name) => p.getByRole('button', { name }).first().click();

// ---------------------------------------------------------------- lobby: create, join by invite and by code
const A = await player('A'), B = await player('B'), C = await player('C'), D = await player('D');
await A.goto(BASE + '/');
await click(A, 'Create private table');
await A.waitForURL(/\/r\/[A-Z0-9]{6}$/);
const invite = A.url();
const code = invite.split('/r/')[1];
await A.getByLabel('Nickname').fill('Aziz');
await A.locator('label.piece-opt', { hasText: 'Friend 1' }).click();
await click(A, 'Sit down');
await until(A, async () => !!(await you(A)), 'A seated');
pass('create a private table and take the first seat');

await B.goto(invite);
await B.getByLabel('Nickname').fill('Bek');
await B.locator('label.piece-opt', { hasText: 'Friend 2' }).click();
await click(B, 'Sit down');
pass('join by invite URL');

await C.goto(BASE + '/');
await C.getByLabel('Join with code').fill(code);
await click(C, 'Join');
await C.waitForURL(new RegExp(`/r/${code}$`));
await C.getByLabel('Nickname').fill('Charos');
await C.locator('label.piece-opt', { hasText: 'Friend 3' }).click();
await click(C, 'Sit down');
pass('join by typed code');

await D.goto(invite);
await D.getByLabel('Nickname').fill('Dilshod');
await D.locator('label.piece-opt', { hasText: 'Friend 4' }).click();
await click(D, 'Sit down');
await until(D, async () => !!(await you(D)), 'D seated');
// a taken piece cannot be reserved twice
const taken = await D.locator('label.piece-opt', { hasText: 'Friend 1' }).getAttribute('class');
assert.match(taken, /taken/);
for (const p of [B, C, D]) { await until(p, async () => !!(await you(p)), 'seated'); await click(p, "I'm ready"); }
await until(A, async () => (await st(A)).players.filter(x => x.ready).length === 3, 'all ready');
const lobbyState = await st(A);
assert.deepEqual(lobbyState.players.map(p => p.piece).sort(), ['friend1', 'friend2', 'friend3', 'friend4']);
pass('four distinct figures reserved, one per seat');
await A.screenshot({ path: `${OUT}/desktop-lobby.png` });

await click(A, 'Start the game');
await phaseIs(A, 'preRoll');
const pages = { [await you(A)]: A, [await you(B)]: B, [await you(C)]: C, [await you(D)]: D };
let s = await st(A);
const order = s.players.map(p => p.id);
const P = order.map(id => pages[id]);
const name = (i) => s.players[i].name;
console.log('turn order:', s.players.map(p => p.name).join(' -> '));
pass('host starts; seat order randomised once');

const dice = (...d) => api(`/api/test/rooms/${code}/dice`, { dice: d });
const cashOf = async (i) => (await api(`/api/test/rooms/${code}/state`)).players.find(p => p.id === order[i]).cash;
const turnIs = (i) => until(A, async () => { const x = await st(A); return x.players[x.turn].id === order[i] && x.phase === 'preRoll'; }, `turn ${i}`);

// ---------------------------------------------------------------- round 1
await dice([1, 2]);
await click(P[0], /^Roll dice/);
await phaseIs(P[0], 'buy');
await click(P[0], /^Buy/);
await until(A, async () => (await st(A)).props[3].owner === order[0], 'purchase');
pass(`purchase: ${name(0)} bought 03 Xiva Rug Stall`);
await phaseIs(P[0], 'postRoll');
await click(P[0], /^End turn/);
await turnIs(1);

const p0before = await cashOf(0);
await dice([1, 2]);
await click(P[1], /^Roll dice/);
await until(A, async () => (await cashOf(0)) === p0before + 3, 'rent');
assert.equal(await cashOf(1), START - 3);
pass(`rent: ${name(1)} paid 3,000 soʻm to ${name(0)} automatically`);
await phaseIs(P[1], 'postRoll');
await click(P[1], /^End turn/);
await turnIs(2);

await dice([3, 5]);
await click(P[2], /^Roll dice/);
await phaseIs(P[2], 'buy');
await click(P[2], /^Auction instead/);
await phaseIs(A, 'auction');
await P[3].getByLabel('Your bid').fill('50');
await P[3].getByRole('button', { name: 'Bid', exact: true }).click();
await until(A, async () => (await st(A)).auction?.high === 50, 'opening bid 50 (half the price)');
// refresh a player during the auction; the others keep the auction alive with small raises meanwhile
let reloading = true;
const keepAlive = (async () => {
  let k = 0;
  while (reloading) {
    await sleep(5000);
    if (!reloading) break;
    const bidder = k++ % 2 ? P[3] : P[2];
    const auc = (await st(A)).auction;
    if (!reloading || !auc || auc.bidder === order[1]) break;
    // helper raises go straight to the game's action function: the slow page reload must not let the clock run out
    await bidder.evaluate((amount) => window.__mmAct({ t: 'bid', amount }), auc.high + 1).catch(() => {});
  }
})();
await P[1].reload();
await until(P[1], async () => (await st(P[1]))?.phase === 'auction' && (await you(P[1])) === order[1], 'reloaded auction view', 90000);
pass('refresh during auction restores the same seat and the live auction');
await P[1].getByLabel('Your bid').waitFor();
const myBid = (await st(A)).auction.high + 50;
await P[1].getByLabel('Your bid').fill(String(myBid));
await P[1].getByRole('button', { name: 'Bid', exact: true }).click();
await until(A, async () => (await st(A)).auction?.bidder === order[1], 'refreshed player holds the high bid');
reloading = false; await keepAlive;
await P[1].screenshot({ path: `${OUT}/desktop-auction.png` });
await until(A, async () => (await st(A)).props[8].owner === order[1], 'auction closes', 25000);
const won = (await api(`/api/test/rooms/${code}/state`)).log.find(l => l.text.startsWith('Sold!'));
assert.equal(await cashOf(1), START - 3 - myBid, won?.text);
pass(`auction: ${name(1)} won 08 Rishton Clay Yard for ${myBid},000 soʻm after 15 s without a higher bid`);
await phaseIs(P[2], 'postRoll');
await click(P[2], /^End turn/);
await turnIs(3);

await dice([3, 4]);
await click(P[3], /^Roll dice/);
await phaseIs(P[3], 'postRoll');
assert.equal(await cashOf(3), START - 200, 'Market Permit 07');
await click(P[3], /^End turn/);
await turnIs(0);

// ---------------------------------------------------------------- round 2: trade completes a set, then build
await dice([3, 5]);
await click(P[0], /^Roll dice/);
await phaseIs(P[0], 'buy');
await click(P[0], /^Buy/);
await phaseIs(P[0], 'postRoll');
await click(P[0], /^End turn/);
await turnIs(1);

await dice([3, 4]);
await click(P[1], /^Roll dice/);
await phaseIs(P[1], 'buy');
await click(P[1], /^Buy/);
await phaseIs(P[1], 'postRoll');
await click(P[1], /^Trade/);
await P[1].getByLabel('Trade with').selectOption(order[0]);
await P[1].getByRole('checkbox', { name: /11 Rishton Potters/ }).check();
await P[1].locator('#give-cash').fill('200');
await click(P[1], 'Propose trade');
await until(A, async () => !!(await st(A)).trade, 'trade proposed');
await P[0].getByRole('dialog', { name: 'Trade offer' }).waitFor();
await P[0].screenshot({ path: `${OUT}/desktop-trade-offer.png` });
await P[0].getByRole('button', { name: 'Accept' }).click();
await until(A, async () => (await st(A)).props[11].owner === order[1], 'trade accepted');
pass(`trade: ${name(0)} accepted ${name(1)}'s offer (11 for 200,000 soʻm)`);
await P[1].keyboard.press('Escape');
await click(P[1], /^My deeds/);
await P[1].locator('.pf-row', { hasText: '08 Rishton Clay Yard' }).getByRole('button', { name: /^Build/ }).click();
await until(A, async () => (await st(A)).props[8].level === 1, 'stall built');
pass(`build: ${name(1)} built a market stall on 08 Rishton Clay Yard`);
await P[1].keyboard.press('Escape');
// bank loan through the Loans panel; the others see a loan flag but never the balance
const cashBeforeLoan = await cashOf(1);
await click(P[1], /^Loans/);
await P[1].getByLabel('Amount').fill('100');
await P[1].getByRole('radio', { name: /2 laps/ }).check();
await click(P[1], 'Take the loan');
await until(P[1], async () => (await st(P[1])).players.find(p => p.id === order[1]).loan?.amount === 100, 'loan shown to the borrower');
assert.equal(await cashOf(1), cashBeforeLoan + 100);
assert.equal((await st(P[1])).players.find(p => p.id === order[1]).loan.repay, 110);
await P[1].screenshot({ path: `${OUT}/desktop-loans.png` });
for (const [i, p] of P.entries()) {
  const v = await st(p);
  assert.ok(v.players.every(x => (x.id === order[i] ? typeof x.cash === 'number' : x.cash === null)), 'only your own cash is sent to your browser');
}
assert.equal(await P[0].locator('.pchip .hidden-cash').count(), 3);
pass(`loan: ${name(1)} borrowed 100,000 soʻm for 2 laps (repay 110,000); every browser sees only its own balance`);
await P[1].keyboard.press('Escape');
await click(P[1], /^End turn/);
await turnIs(2);

// ---------------------------------------------------------------- restart the server with a decision pending
await dice([3, 4]);
await click(P[2], /^Roll dice/);
await phaseIs(P[2], 'buy');
const before = await api(`/api/test/rooms/${code}/state`);
await stopServer();
await sleep(800);
await startServer();
for (const p of P) {
  await until(p, async () => {
    const x = await st(p);
    return x && x.seq >= before.seq && x.phase === 'buy' && (await p.evaluate(() => window.__mm.getState().conn)) === 'online';
  }, 'reconnect after restart', 60000);
}
for (let i = 0; i < 4; i++) {
  const x = await st(P[i]);
  assert.equal(await you(P[i]), order[i], 'same seat');
  const mine = (ps) => ps.map(p => [p.id, p.id === order[i] ? p.cash : null, p.pos]);
  assert.deepEqual(mine(x.players), mine(before.players), 'same balance and positions');
  for (const id of Object.keys(before.props)) assert.deepEqual(x.props[id], before.props[id], `same ownership ${id}`);
  assert.equal(x.pendingBuy, before.pendingBuy);
}
pass('server restart: all four recovered the same seats, balances, ownership and pending purchase decision');
await click(P[2], /^Buy/);
await until(A, async () => (await st(A)).props[15].owner === order[2], 'buy after restart');
pass('the pending decision can be completed after the restart');

// ---------------------------------------------------------------- screenshots: board, deed, face close-up
await A.screenshot({ path: `${OUT}/desktop-board.png` });
await A.keyboard.press('s');
await A.getByRole('button', { name: /08\s*Rishton Clay Yard/ }).click();
await A.getByRole('dialog').first().waitFor();
await sleep(600);
await A.screenshot({ path: `${OUT}/desktop-deed.png` });
await A.keyboard.press('Escape');
await A.keyboard.press('Escape');

// park the finished players so software rendering does not starve the next browsers
for (const p of [A, B, C, D]) await p.goto('about:blank');

// ---------------------------------------------------------------- seeded near-end match: bankruptcy, winner, rematch
const E = await player('E'), F = await player('F', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const { code: code2 } = await api('/api/rooms', {});
await E.goto(`${BASE}/r/${code2}`);
await E.getByLabel('Nickname').fill('Eldor');
await E.locator('label.piece-opt', { hasText: 'Teapot' }).click();
await click(E, 'Sit down');
await F.goto(`${BASE}/r/${code2}`);
await F.getByLabel('Nickname').fill('Feruza');
await F.locator('label.piece-opt', { hasText: 'Carved rook' }).click();
await click(F, 'Sit down');
await sleep(1200);
await F.screenshot({ path: `${OUT}/phone-lobby.png` });
await click(F, "I'm ready");
await until(E, async () => (await st(E)).players.some(p => p.ready), 'F ready');
await click(E, 'Start the game');
await phaseIs(E, 'preRoll');
let s2 = await st(E);
const eId = await you(E), fId = await you(F);
const first = s2.players[s2.turn].id;
const loser = first, winner = first === eId ? fId : eId;
await api(`/api/test/rooms/${code2}/patch`, {
  players: [{ id: loser, set: { cash: 30, pos: 44 } }, { id: winner, set: { cash: 900 } }],
  props: { 45: { owner: winner, level: 4 }, 47: { owner: winner, level: 5 }, 1: { owner: loser, mortgaged: true } },
});
await api(`/api/test/rooms/${code2}/dice`, { dice: [[1, 2]] });
const LP = loser === eId ? E : F, WP = loser === eId ? F : E;
await until(LP, async () => (await st(LP)).players.find(p => p.id === loser).pos === 44, 'patched');
await click(LP, /^Roll dice/);
await phaseIs(LP, 'debt');
await LP.screenshot({ path: `${OUT}/${LP === F ? 'phone' : 'desktop'}-debt.png` });
await click(LP, /Declare bankruptcy/);
await click(LP, /Confirm: I am bankrupt/);
await phaseIs(WP, 'gameOver');
s2 = await st(WP);
assert.equal(s2.winner, winner);
assert.match(s2.decisive, /could not pay 1,550,000 soʻm/);
assert.ok(s2.props[1].owner === winner && s2.props[1].mortgaged, 'deed passes with mortgage status');
await WP.getByRole('dialog', { name: 'Game over' }).waitFor();
await LP.getByRole('dialog', { name: 'Game over' }).waitFor();
await WP.screenshot({ path: `${OUT}/${WP === F ? 'phone' : 'desktop'}-winner.png` });
pass('seeded near-end match: bankruptcy to a player, decisive transaction and final standings shown');
const host = (await st(E)).hostId === eId ? E : F;
await click(host, 'Rematch');
await phaseIs(E, 'lobby');
assert.ok((await api(`/api/test/rooms/${code2}/state`)).players.every(p => p.cash === START && !p.bankrupt));
pass('rematch returns both players to the lobby with fresh balances');

// ---------------------------------------------------------------- phone-size inspection
await E.goto('about:blank');
await F.goto(`${BASE}/r/${code}`); // phone visitor watching the first match
await until(F, async () => (await st(F))?.phase === 'postRoll' || (await st(F))?.phase === 'preRoll', 'phone spectator');
await sleep(1500);
await F.screenshot({ path: `${OUT}/phone-board.png` });
const seatsBefore = (await st(F)).players.length;
assert.equal(await F.getByLabel('Nickname').count(), 0, 'no join form after start');
assert.equal(seatsBefore, 4);
pass('a visitor after the start can only watch (no seat can be claimed)');
await F.getByRole('button', { name: /^Spaces/ }).click();
await F.getByRole('button', { name: /17\s*Margʻilon Dye House/ }).click();
await sleep(600);
await F.screenshot({ path: `${OUT}/phone-deed.png` });
await F.keyboard.press('Escape');
await F.goto(`${BASE}/`);
await F.getByRole('button', { name: 'Meet the figures' }).click();
await F.getByRole('button', { name: /Friend 1/ }).first().click();
await F.getByRole('button', { name: 'Face close-up' }).click();
await sleep(2500);
await F.screenshot({ path: `${OUT}/phone-face.png` });
await F.goto('about:blank'); await E.goto('about:blank');
await A.goto(`${BASE}/`);
await A.getByRole('button', { name: 'Meet the figures' }).click();
await sleep(2500);
await A.screenshot({ path: `${OUT}/desktop-lineup.png` });
await A.getByRole('button', { name: /Friend 1/ }).first().click();
await A.getByRole('button', { name: 'Face close-up' }).click();
await sleep(2500);
await A.screenshot({ path: `${OUT}/desktop-face.png` });
pass('screenshots captured for lobby, face close-up, board and deed panel at desktop and phone sizes');

await browser.close();
await stopServer();
if (errors.length) { console.log('\nPage errors:\n' + errors.join('\n')); }
console.log(`\n${results.length} checks passed. Page errors: ${errors.length}. Screenshots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
