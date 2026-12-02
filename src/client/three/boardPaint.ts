// Paints the whole board surface (labels, IDs, prices, colour bands, icons) onto one canvas texture.
import * as THREE from 'three';
import { TILES, SETS, WATER_TILE, formatShort } from '../../shared/board.ts';
import { SIDE, HALF, tileXf } from '../layout.ts';
import { PALETTE, noise, star } from './textures.ts';
import { drawIcon } from '../icons.ts';

export const DISPLAY_FONT = '"Fraunces Variable", Georgia, serif';
export const UI_FONT = '"Manrope Variable", system-ui, sans-serif';

export async function loadFonts() {
  try {
    await Promise.all([
      document.fonts.load(`700 40px ${DISPLAY_FONT}`), document.fonts.load(`600 40px ${DISPLAY_FONT}`),
      document.fonts.load(`700 40px ${UI_FONT}`), document.fonts.load(`500 40px ${UI_FONT}`),
    ]);
  } catch { /* fall back to system fonts */ }
}

function wrap(c: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

export function paintBoard(px: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const c = cv.getContext('2d')!;
  const u = px / SIDE; // pixels per world unit
  // paper ground
  c.fillStyle = PALETTE.ivory; c.fillRect(0, 0, px, px);
  noise(c, px, px, 9, 21);
  // centre: quiet tile pattern + title lettering
  const inner = (HALF - 1.6) * u;
  c.save();
  c.translate(px / 2, px / 2);
  c.fillStyle = '#efe3c8'; c.fillRect(-inner, -inner, inner * 2, inner * 2);
  c.globalAlpha = 0.5;
  const g = Math.floor(inner / u);
  for (let gx = -g; gx <= g; gx++) for (let gz = -g; gz <= g; gz++) {
    c.fillStyle = (gx + gz) % 2 ? '#e6d5b0' : '#eadcbc';
    star(c, gx * u, gz * u, u * 0.42, u * 0.28, 8); c.fill();
  }
  c.globalAlpha = 1;
  c.strokeStyle = PALETTE.indigo; c.lineWidth = u * 0.05; c.strokeRect(-inner + u * 0.15, -inner + u * 0.15, inner * 2 - u * 0.3, inner * 2 - u * 0.3);
  c.lineWidth = u * 0.015; c.strokeRect(-inner + u * 0.25, -inner + u * 0.25, inner * 2 - u * 0.5, inner * 2 - u * 0.5);
  // title lettering on both reading sides
  for (const rot of [0, Math.PI]) {
    c.save(); c.rotate(rot);
    c.fillStyle = PALETTE.indigo; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 ${u * 0.62}px ${DISPLAY_FONT}`;
    c.fillText('Mahalla Maydoni', 0, inner - u * 0.95);
    c.font = `600 ${u * 0.2}px ${UI_FONT}`;
    c.fillStyle = PALETTE.apricotDeep;
    c.fillText('A  PROPERTY  GAME  OF  UZBEK  CRAFT  DISTRICTS', 0, inner - u * 0.48);
    c.restore();
  }
  // card deck spots
  for (const [x, z, rot, name, col] of [[-2.9, 0.2, Math.PI / 2, 'Mahalla News', PALETTE.indigo], [2.9, -0.2, -Math.PI / 2, 'Silk Road Post', PALETTE.apricotDeep]] as const) {
    c.save(); c.translate(x * u, z * u); c.rotate(rot);
    c.strokeStyle = col; c.setLineDash([u * 0.06, u * 0.05]); c.lineWidth = u * 0.025;
    c.strokeRect(-u * 0.62, -u * 0.42, u * 1.24, u * 0.84); c.setLineDash([]);
    c.fillStyle = col; c.font = `700 ${u * 0.13}px ${UI_FONT}`; c.textAlign = 'center';
    c.fillText(name.toUpperCase(), 0, u * 0.62);
    c.restore();
  }
  c.restore();

  for (const t of TILES) {
    const x = tileXf(t.id);
    const cx = (x.x + HALF) * u, cz = (x.z + HALF) * u;
    c.save();
    c.translate(cx, cz);
    c.rotate(x.side * Math.PI / 2);
    const w = x.w * u, d = x.d * u;
    // tile frame
    c.strokeStyle = PALETTE.indigo; c.lineWidth = u * 0.025; c.strokeRect(-w / 2, -d / 2, w, d);
    c.fillStyle = PALETTE.ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (x.corner) paintCorner(c, t.id, u);
    else paintTile(c, t.id, u, w, d);
    // two-digit board ID
    c.font = `700 ${u * 0.1}px ${UI_FONT}`;
    c.fillStyle = 'rgba(29,26,46,0.55)'; c.textAlign = 'left';
    c.fillText(t.label, -w / 2 + u * 0.05, d / 2 - u * 0.07);
    c.restore();
  }
  noise(c, px, px, 5, 22);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function paintTile(c: CanvasRenderingContext2D, id: number, u: number, w: number, d: number) {
  const t = TILES[id];
  const top = -d / 2;
  if (t.kind === 'property') {
    const set = SETS[t.set!];
    c.fillStyle = set.color; c.fillRect(-w / 2, top, w, u * 0.3);
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = `700 ${u * 0.085}px ${UI_FONT}`;
    c.fillText(`${set.district.toUpperCase()} · ${t.set}`, 0, top + u * 0.24, w * 0.92);
  } else {
    c.fillStyle = t.kind === 'station' ? '#d8cbb0' : t.kind === 'utility' ? '#d6e6e4' : t.kind === 'tax' ? '#ecd3c2' : '#e9dfc8';
    c.fillRect(-w / 2, top, w, u * 0.3);
  }
  // name
  const name = t.kind === 'property' ? t.name.replace(/^\S+\s/, '') : t.name;
  c.fillStyle = PALETTE.ink;
  c.font = `700 ${u * 0.15}px ${DISPLAY_FONT}`;
  const lines = wrap(c, name, w * 0.9);
  lines.forEach((ln, i) => c.fillText(ln, 0, top + u * 0.5 + i * u * 0.165, w * 0.9)); // a word wider than the space is squeezed, never spilled
  // icon for non-property spaces
  if (t.kind !== 'property') drawIcon(c, t.kind === 'utility' ? (id === WATER_TILE ? 'water' : 'power') : t.kind, 0, u * 0.28, u * 0.26);
  // price / tax line
  c.font = `800 ${u * 0.13}px ${UI_FONT}`;
  c.fillStyle = PALETTE.indigo;
  const price = t.price !== undefined ? formatShort(t.price) : t.tax !== undefined ? `Pay ${formatShort(t.tax)}` : t.kind === 'news' || t.kind === 'post' ? 'Draw a card' : '';
  c.fillText(price, 0, d / 2 - u * 0.17, w * 0.92);
}

function paintCorner(c: CanvasRenderingContext2D, id: number, u: number) {
  const d = 1.6 * u;
  // corners are drawn diagonally so they read from the board edge
  c.save();
  c.rotate(-Math.PI / 4);
  const t = TILES[id];
  c.fillStyle = PALETTE.ink;
  const sub = t.kind === 'gate' ? 'Collect 200K as you pass' : t.kind === 'customs' ? 'Just visiting' : t.kind === 'break' ? 'Free rest stop' : 'Go to Customs';
  if (t.kind === 'customs') {
    c.restore();
    // detention courtyard in the inner corner
    c.fillStyle = '#d9cfb8'; c.fillRect(-d / 2, -d / 2, d * 0.62, d * 0.62);
    c.strokeStyle = PALETTE.indigo; c.lineWidth = u * 0.03; c.strokeRect(-d / 2, -d / 2, d * 0.62, d * 0.62);
    c.save(); c.translate(-d / 2 + d * 0.31, -d / 2 + d * 0.31); c.rotate(-Math.PI / 4);
    c.fillStyle = PALETTE.indigo; c.font = `700 ${u * 0.1}px ${UI_FONT}`; c.fillText('DETAINED', 0, 0);
    c.restore();
    c.save(); c.rotate(-Math.PI / 4);
    c.font = `700 ${u * 0.15}px ${DISPLAY_FONT}`; c.fillStyle = PALETTE.ink;
    c.fillText('Customs Courtyard', u * 0.0, u * 0.3);
    c.font = `600 ${u * 0.1}px ${UI_FONT}`; c.fillStyle = PALETTE.apricotDeep; c.fillText(sub, 0, u * 0.46);
    c.restore();
    return;
  }
  drawIcon(c, t.kind === 'gate' ? 'gate' : t.kind === 'break' ? 'break' : 'toCustoms', 0, -u * 0.5, u * 0.38);
  c.font = `700 ${u * 0.17}px ${DISPLAY_FONT}`;
  c.fillStyle = PALETTE.ink;
  c.fillText(t.name, 0, -u * 0.12);
  c.font = `600 ${u * 0.1}px ${UI_FONT}`; c.fillStyle = PALETTE.apricotDeep;
  c.fillText(sub, 0, u * 0.05);
  if (t.kind === 'gate') {
    c.fillStyle = PALETTE.indigo; c.font = `700 ${u * 0.12}px ${UI_FONT}`;
    c.fillText('START', 0, u * 0.22);
  }
  c.restore();
}
