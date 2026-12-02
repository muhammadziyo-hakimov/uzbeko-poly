// Bundles the browser client with esbuild (Vite cannot run from a folder whose path contains "#").
// Output files carry a content hash (app-XXXX.js) and index.html points at them, so browsers that
// cached an old build always fetch the new one; the server can then cache /assets forever.
import * as esbuild from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { basename } from 'node:path';

const watch = process.argv.includes('--watch');
const outdir = 'dist/client';
rmSync(outdir, { recursive: true, force: true });
mkdirSync(`${outdir}/assets`, { recursive: true });

function writeHtml(result) {
  const outs = Object.keys(result.metafile.outputs).map(f => basename(f));
  const js = outs.find(f => /^app-.*\.js$/.test(f)), css = outs.find(f => /^app-.*\.css$/.test(f));
  if (!js || !css) throw new Error('build produced no app bundle');
  const html = readFileSync('src/client/index.html', 'utf8')
    .replace('/assets/app.js', `/assets/${js}`).replace('/assets/app.css', `/assets/${css}`);
  writeFileSync(`${outdir}/index.html`, html);
  // drop bundles from earlier rebuilds (watch mode)
  for (const f of readdirSync(`${outdir}/assets`)) if (/^app-.*\.(js|css)$/.test(f) && !outs.includes(f)) rmSync(`${outdir}/assets/${f}`);
}

const options = {
  entryPoints: { app: 'src/client/main.tsx' },
  bundle: true,
  outdir: `${outdir}/assets`,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  loader: { '.woff2': 'file', '.woff': 'file' },
  entryNames: '[name]-[hash]',
  assetNames: '[name]-[hash]',
  metafile: true,
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  logLevel: 'info',
  plugins: [{ name: 'html', setup(b) { b.onEnd(r => { if (!r.errors.length) writeHtml(r); }); } }],
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
