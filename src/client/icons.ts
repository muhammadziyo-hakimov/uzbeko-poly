// Simple original line icons painted on the board canvas.
import { PALETTE } from './three/textures.ts';

export type IconKind = 'news' | 'post' | 'tax' | 'station' | 'water' | 'power' | 'gate' | 'break' | 'toCustoms' | string;

export function drawIcon(c: CanvasRenderingContext2D, kind: IconKind, x: number, y: number, s: number) {
  c.save();
  c.translate(x, y);
  c.lineWidth = s * 0.07; c.lineJoin = 'round'; c.lineCap = 'round';
  c.strokeStyle = PALETTE.indigo; c.fillStyle = PALETTE.indigo;
  const r = s / 2;
  switch (kind) {
    case 'news': // folded mahalla newsletter
      c.fillStyle = PALETTE.ivory; c.fillRect(-r * 0.8, -r * 0.6, r * 1.6, r * 1.2); c.strokeRect(-r * 0.8, -r * 0.6, r * 1.6, r * 1.2);
      c.fillStyle = PALETTE.indigo; c.fillRect(-r * 0.65, -r * 0.45, r * 1.3, r * 0.25);
      for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-r * 0.65, -r * 0.05 + i * r * 0.22); c.lineTo(r * 0.65, -r * 0.05 + i * r * 0.22); c.stroke(); }
      break;
    case 'post': // envelope with a wax seal
      c.fillStyle = PALETTE.ivory; c.fillRect(-r * 0.85, -r * 0.55, r * 1.7, r * 1.1); c.strokeRect(-r * 0.85, -r * 0.55, r * 1.7, r * 1.1);
      c.beginPath(); c.moveTo(-r * 0.85, -r * 0.55); c.lineTo(0, r * 0.1); c.lineTo(r * 0.85, -r * 0.55); c.stroke();
      c.fillStyle = PALETTE.apricotDeep; c.beginPath(); c.arc(0, r * 0.1, r * 0.2, 0, Math.PI * 2); c.fill();
      break;
    case 'tax': // stamped permit scroll
      c.fillStyle = PALETTE.ivory; c.fillRect(-r * 0.6, -r * 0.75, r * 1.2, r * 1.5); c.strokeRect(-r * 0.6, -r * 0.75, r * 1.2, r * 1.5);
      c.strokeStyle = '#b3242f'; c.beginPath(); c.arc(r * 0.15, r * 0.25, r * 0.32, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = PALETTE.indigo; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-r * 0.4, -r * 0.5 + i * r * 0.2); c.lineTo(r * 0.4, -r * 0.5 + i * r * 0.2); c.stroke(); }
      break;
    case 'station': // locomotive front on rails
      c.fillRect(-r * 0.55, -r * 0.6, r * 1.1, r * 0.95);
      c.fillStyle = PALETTE.ivory; c.fillRect(-r * 0.38, -r * 0.45, r * 0.76, r * 0.35);
      c.fillStyle = PALETTE.apricot; c.beginPath(); c.arc(-r * 0.3, r * 0.15, r * 0.1, 0, 7); c.arc(r * 0.3, r * 0.15, r * 0.1, 0, 7); c.fill();
      c.beginPath(); c.moveTo(-r * 0.8, r * 0.55); c.lineTo(r * 0.8, r * 0.55); c.moveTo(-r * 0.4, r * 0.35); c.lineTo(-r * 0.6, r * 0.75); c.moveTo(r * 0.4, r * 0.35); c.lineTo(r * 0.6, r * 0.75); c.stroke();
      break;
    case 'water': // canal droplet and ripples
      c.fillStyle = PALETTE.turquoise; c.beginPath(); c.moveTo(0, -r * 0.8); c.bezierCurveTo(r * 0.7, -r * 0.05, r * 0.5, r * 0.5, 0, r * 0.5); c.bezierCurveTo(-r * 0.5, r * 0.5, -r * 0.7, -r * 0.05, 0, -r * 0.8); c.fill();
      c.beginPath(); c.moveTo(-r * 0.8, r * 0.75); c.quadraticCurveTo(-r * 0.4, r * 0.6, 0, r * 0.75); c.quadraticCurveTo(r * 0.4, r * 0.9, r * 0.8, r * 0.75); c.stroke();
      break;
    case 'power': // lightning
      c.fillStyle = PALETTE.apricotDeep; c.beginPath(); c.moveTo(r * 0.15, -r * 0.85); c.lineTo(-r * 0.45, r * 0.1); c.lineTo(-r * 0.02, r * 0.1); c.lineTo(-r * 0.2, r * 0.85); c.lineTo(r * 0.45, -r * 0.15); c.lineTo(r * 0.02, -r * 0.15); c.closePath(); c.fill(); c.stroke();
      break;
    case 'gate': // caravan arch
      c.fillStyle = PALETTE.turquoise; c.fillRect(-r * 0.8, -r * 0.5, r * 1.6, r * 1.2);
      c.fillStyle = PALETTE.ivory; c.beginPath(); c.moveTo(-r * 0.35, r * 0.7); c.lineTo(-r * 0.35, -r * 0.05); c.quadraticCurveTo(0, -r * 0.55, r * 0.35, -r * 0.05); c.lineTo(r * 0.35, r * 0.7); c.fill();
      c.strokeRect(-r * 0.8, -r * 0.5, r * 1.6, r * 1.2);
      break;
    case 'break': // teapot and bowl
      c.fillStyle = PALETTE.turquoise; c.beginPath(); c.ellipse(-r * 0.15, r * 0.1, r * 0.5, r * 0.4, 0, 0, 7); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(r * 0.3, 0); c.lineTo(r * 0.7, -r * 0.35); c.stroke();
      c.beginPath(); c.arc(-r * 0.15, -r * 0.35, r * 0.12, 0, 7); c.fill();
      c.fillStyle = PALETTE.ivory; c.beginPath(); c.ellipse(r * 0.55, r * 0.45, r * 0.3, r * 0.15, 0, 0, Math.PI); c.fill(); c.stroke();
      break;
    case 'toCustoms': // stamp pointing to Customs
      c.fillStyle = '#b3242f'; c.fillRect(-r * 0.35, -r * 0.2, r * 0.7, r * 0.5); c.fillRect(-r * 0.12, -r * 0.7, r * 0.24, r * 0.5);
      c.beginPath(); c.arc(0, -r * 0.75, r * 0.18, 0, 7); c.fill();
      c.fillRect(-r * 0.55, r * 0.35, r * 1.1, r * 0.2);
      break;
  }
  c.restore();
}
