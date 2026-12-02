// Small synthesized sound set (WebAudio): no audio files to download, works offline.
import { useStore } from './store.ts';

let ctx: AudioContext | null = null;
function ac() {
  if (!ctx) {
    const C = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.18) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(c.destination);
  o.start(start); o.stop(start + dur + 0.02);
}

function noiseBurst(c: AudioContext, start: number, dur: number, freq: number, gain = 0.3) {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2; g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(start);
}

export type Sfx = 'dice' | 'coin' | 'card' | 'build' | 'chime' | 'win' | 'pop' | 'tick';

export function sfx(kind: Sfx) {
  if (useStore.getState().prefs.muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + 0.01;
  switch (kind) {
    case 'dice': for (let i = 0; i < 6; i++) noiseBurst(c, t + i * 0.07 + Math.random() * 0.03, 0.05, 1800 + Math.random() * 1500, 0.35); break;
    case 'coin': tone(c, 1318, t, 0.12, 'triangle', 0.1); tone(c, 1760, t + 0.07, 0.2, 'triangle', 0.1); break;
    case 'card': noiseBurst(c, t, 0.18, 3500, 0.18); break;
    case 'build': noiseBurst(c, t, 0.08, 400, 0.5); noiseBurst(c, t + 0.1, 0.08, 500, 0.4); break;
    case 'chime': tone(c, 784, t, 0.3, 'sine', 0.12); tone(c, 1046, t + 0.12, 0.4, 'sine', 0.12); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(c, f, t + i * 0.13, 0.45, 'triangle', 0.13)); break;
    case 'pop': tone(c, 660, t, 0.08, 'sine', 0.1); break;
    case 'tick': tone(c, 1200, t, 0.03, 'square', 0.03); break;
  }
}
