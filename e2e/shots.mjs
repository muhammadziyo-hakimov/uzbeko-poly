// Screenshot helper: node e2e/shots.mjs <outdir> <width>x<height> <name>=<url-path> ...
import { chromium } from 'playwright';
const [out, size, ...pairs] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const base = process.env.URL ?? 'http://localhost:3000';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
p.on('pageerror', e => console.log('PAGEERROR', e.message));
p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
for (const pair of pairs) {
  const i = pair.indexOf('='); const name = pair.slice(0, i), path = pair.slice(i + 1);
  await p.goto(base + path);
  await p.waitForTimeout(Number(process.env.WAIT ?? 3500));
  await p.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
}
await b.close();
