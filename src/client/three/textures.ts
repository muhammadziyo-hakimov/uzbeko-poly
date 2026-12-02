// Procedural textures painted on canvases at runtime: no external image files are needed.
import * as THREE from 'three';
import type { SymbolId } from '../../shared/pieces.ts';
import { rand } from './geo.ts';

export const PALETTE = {
  indigo: '#26306e', indigoDeep: '#1a2150', turquoise: '#1aa3a6', ivory: '#f4ecd8', ivoryDark: '#e4d6b5',
  apricot: '#f0a35e', apricotDeep: '#d97f37', walnut: '#5b3a22', walnutDark: '#3a2314', walnutLight: '#8a5a35', ink: '#1d1a2e',
};

const cache = new Map<string, THREE.Texture>();
export function canvasTex(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  draw(c, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  cache.set(key, t);
  return t;
}

export function noise(c: CanvasRenderingContext2D, w: number, h: number, amount: number, seed = 1) {
  const r = rand(seed);
  const img = c.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
}

export function woodTexture(key: string, base: string, dark: string, seed = 3, w = 1024, h = 1024) {
  return canvasTex(`wood:${key}`, w, h, (c) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    const r = rand(seed);
    for (let i = 0; i < 260; i++) {
      const y0 = r() * h, amp = 4 + r() * 18, freq = 0.002 + r() * 0.006, ph = r() * 6;
      c.strokeStyle = dark; c.globalAlpha = 0.05 + r() * 0.16; c.lineWidth = 0.6 + r() * 2.6;
      c.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph) * amp * 0.25;
        x === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
    }
    // a few knots
    for (let i = 0; i < 5; i++) {
      const x = r() * w, y = r() * h;
      for (let k = 0; k < 7; k++) { c.globalAlpha = 0.08; c.beginPath(); c.ellipse(x, y, 6 + k * 5, 3 + k * 2.2, 0, 0, Math.PI * 2); c.stroke(); }
    }
    c.globalAlpha = 1;
    noise(c, w, h, 14, seed);
  });
}

/** Glazed ceramic tile band: eight-point stars in turquoise and indigo on ivory. */
export function glazeTexture() {
  return canvasTex('glaze', 512, 128, (c, w, h) => {
    c.fillStyle = PALETTE.indigo; c.fillRect(0, 0, w, h);
    const s = h;
    for (let i = 0; i < w / s; i++) {
      const cx = i * s + s / 2, cy = h / 2;
      c.fillStyle = PALETTE.ivory; c.fillRect(i * s + 5, 5, s - 10, s - 10);
      c.fillStyle = PALETTE.turquoise; star(c, cx, cy, s * 0.42, s * 0.22, 8); c.fill();
      c.fillStyle = PALETTE.indigo; star(c, cx, cy, s * 0.22, s * 0.12, 8); c.fill();
      c.fillStyle = PALETTE.apricot; c.beginPath(); c.arc(cx, cy, s * 0.06, 0, Math.PI * 2); c.fill();
      c.fillStyle = PALETTE.turquoise;
      for (const [dx, dy] of [[0, 0], [s, 0], [0, s], [s, s]]) { c.beginPath(); c.arc(i * s + dx, dy, s * 0.12, 0, Math.PI * 2); c.fill(); }
    }
    noise(c, w, h, 10, 9);
  }, [1, 1]);
}

/** Atlas silk ikat: blurred vertical diamonds in the classic Margʻilon colours. */
export function ikatTexture() {
  return canvasTex('ikat', 256, 256, (c, w, h) => {
    const cols = ['#c2185b', '#f4b400', '#1a8f6b', '#26306e', '#f4ecd8'];
    c.fillStyle = '#7a1145'; c.fillRect(0, 0, w, h);
    const r = rand(5);
    for (let band = 0; band < 6; band++) {
      const x0 = (band / 6) * w, bw = w / 6;
      for (let y = 0; y < h; y += 2) {
        const k = Math.abs(((y / 64) % 2) - 1);
        const ww = bw * (0.25 + 0.7 * k);
        c.fillStyle = cols[(band + Math.floor(y / 64)) % cols.length];
        const jitter = (r() - 0.5) * 6;
        c.fillRect(x0 + (bw - ww) / 2 + jitter, y, ww, 2);
      }
    }
  }, [1, 1]);
}

/** Suzani embroidery: ivory ground with red and indigo medallions. */
export function suzaniTexture() {
  return canvasTex('suzani', 256, 256, (c, w, h) => {
    c.fillStyle = PALETTE.ivory; c.fillRect(0, 0, w, h);
    for (const [x, y, rr] of [[64, 64, 44], [192, 192, 44], [192, 64, 26], [64, 192, 26]] as const) {
      c.fillStyle = '#b3242f'; c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.fill();
      c.fillStyle = PALETTE.ivory; c.beginPath(); c.arc(x, y, rr * 0.62, 0, Math.PI * 2); c.fill();
      c.fillStyle = PALETTE.indigo; c.beginPath(); c.arc(x, y, rr * 0.38, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#1a8f6b'; c.lineWidth = 5;
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; c.beginPath(); c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); c.lineTo(x + Math.cos(a) * (rr + 14), y + Math.sin(a) * (rr + 14)); c.stroke(); }
    }
  });
}

export function star(c: CanvasRenderingContext2D, x: number, y: number, ro: number, ri: number, n: number, rot = -Math.PI / 2) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n, r = i % 2 ? ri : ro;
    i === 0 ? c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  c.closePath();
}

function poly(c: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, rot: number) {
  c.beginPath();
  for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2; i ? c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  c.closePath();
}

/** Trace an owner symbol path (filled by the caller). Ring uses even-odd fill. */
export function symbolPath(c: CanvasRenderingContext2D, s: SymbolId, x: number, y: number, r: number) {
  switch (s) {
    case 'star': star(c, x, y, r, r * 0.55, 8); break;
    case 'diamond': poly(c, x, y, r, 4, -Math.PI / 2); break;
    case 'triangle': poly(c, x, y + r * 0.15, r * 1.05, 3, -Math.PI / 2); break;
    case 'hexagon': poly(c, x, y, r * 0.95, 6, 0); break;
    case 'square': poly(c, x, y, r * 1.05, 4, Math.PI / 4); break;
    case 'ring': c.beginPath(); c.arc(x, y, r * 0.95, 0, Math.PI * 2); c.moveTo(x + r * 0.5, y); c.arc(x, y, r * 0.5, 0, Math.PI * 2, true); break;
  }
}

/** Ceramic base top: glaze colour with an engraved owner symbol, readable from above. */
export function baseTopTexture(symbol: SymbolId, color: string) {
  return canvasTex(`base:${symbol}:${color}`, 256, 256, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 10, w / 2, w / 2, w / 2);
    g.addColorStop(0, shade(color, 0.18)); g.addColorStop(1, shade(color, -0.12));
    c.fillStyle = g; c.fillRect(0, 0, w, w);
    c.strokeStyle = PALETTE.ivory; c.lineWidth = 14; c.beginPath(); c.arc(w / 2, w / 2, w / 2 - 10, 0, Math.PI * 2); c.stroke();
    // engraving: dark recess + light lower edge
    c.save(); c.translate(3, 4); c.fillStyle = 'rgba(255,255,255,0.45)'; symbolPath(c, symbol, w / 2, w / 2, w * 0.3); c.fill('evenodd'); c.restore();
    c.fillStyle = shade(color, -0.45); symbolPath(c, symbol, w / 2, w / 2, w * 0.3); c.fill('evenodd');
    noise(c, w, w, 8, 4);
  });
}

/** Market awning: owner colour stripes with the owner's symbol, or plain ivory when unowned. */
export function awningTexture(color: string | null, symbol: SymbolId | null) {
  return canvasTex(`awning:${color}:${symbol}`, 256, 96, (c, w, h) => {
    const a = color ?? PALETTE.ivoryDark, b = color ? shade(color, 0.35) : PALETTE.ivory;
    for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? b : a; c.fillRect((i * w) / 8, 0, w / 8 + 1, h); }
    // scalloped edge
    c.fillStyle = color ? shade(color, -0.25) : '#c9b58c';
    for (let i = 0; i < 8; i++) { c.beginPath(); c.arc((i + 0.5) * (w / 8), h - 2, w / 16, 0, Math.PI); c.fill(); }
    if (color && symbol) {
      c.fillStyle = PALETTE.ivory; c.beginPath(); c.arc(w / 2, h * 0.45, h * 0.36, 0, Math.PI * 2); c.fill();
      c.fillStyle = shade(color, -0.3); symbolPath(c, symbol, w / 2, h * 0.45, h * 0.26); c.fill('evenodd');
    }
  });
}

export function diceFace(n: number) {
  return canvasTex(`die:${n}`, 128, 128, (c, w) => {
    c.fillStyle = PALETTE.ivory; c.fillRect(0, 0, w, w);
    const pips: Record<number, [number, number][]> = {
      1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
      4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]], 5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
      6: [[0.27, 0.22], [0.73, 0.22], [0.27, 0.5], [0.73, 0.5], [0.27, 0.78], [0.73, 0.78]],
    };
    for (const [x, y] of pips[n]) {
      c.fillStyle = n === 1 ? PALETTE.apricotDeep : PALETTE.indigo;
      c.beginPath(); c.arc(x * w, y * w, n === 1 ? 15 : 11, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.arc(x * w - 3, y * w - 3, 4, 0, Math.PI * 2); c.fill();
    }
    noise(c, w, w, 10, n);
  });
}

export function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
  return `#${c.getHexString()}`;
}
