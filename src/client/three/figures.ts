// Hand-authored, parameterised sculpts of the four friends. The parameters were set by studying the
// four reference photos (head shape, hairline, hairstyle, brows, glasses, smile, clothing); the photos
// themselves are never bundled, uploaded or logged. Faces and hair are real geometry, not textures.
import * as THREE from 'three';
import { Builder, M, V, lathe, ribbon, rand, smooth, lerp, mix } from './geo.ts';
import { baseTopTexture, ikatTexture, suzaniTexture } from './textures.ts';
import { PIECE_BY_ID, type PieceId } from '../../shared/pieces.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type HairStyle = 'curly' | 'sideFringe' | 'curtain' | 'crop';
type Top = 'sweatshirt' | 'tee' | 'suit' | 'polo';
type Pose = 'thumbsUp' | 'rose' | 'handOnChest' | 'relaxed';

export interface FigureParams {
  skin: string; lip: string; iris: string; brow: string;
  headW: number; headH: number; headD: number; jaw: number; chinLen: number; chinFwd: number; cheek: number;
  eyeX: number; eyeY: number; eyeW: number; eyeH: number; lid: number; tilt: number;
  browThick: number; browArch: number; browSlope: number; browY: number;
  noseLen: number; noseW: number; noseTip: number; noseBridge: number;
  mouthW: number; lipU: number; lipL: number; smile: number; smirk: number;
  earSize: number; earOut: number;
  hair: HairStyle; hairColor: string; hairShine: string; fringeSide: number;
  glasses: boolean;
  top: Top; topColor: string; trim: string; pantsColor: string; shoeColor: string; soleColor: string;
  accent: 'wristband' | 'sleevePatch' | 'pocketSquare' | 'collarTrim';
  pose: Pose; slim: number;
}

// ---- Friend 1: big dark curls, rectangular browline glasses, round full face, navy sweatshirt, thumbs up.
// ---- Friend 2: short black side-swept fringe, straight thick brows, narrow eyes, prominent ears, smirk, white tee.
// ---- Friend 3: longer brown curtain fringe to the brows, slim long face, black double-breasted suit, hand on chest.
// ---- Friend 4: short dark crop with a lifted front, strong arched brows, broad cheeks and jaw, burgundy polo.
export const FRIENDS: Record<'friend1' | 'friend2' | 'friend3' | 'friend4', FigureParams> = {
  friend1: {
    skin: '#d6a483', lip: '#bf7b6e', iris: '#3a271c', brow: '#241812',
    headW: 0.88, headH: 1.0, headD: 0.92, jaw: 0.75, chinLen: 0.04, chinFwd: 0.05, cheek: 0.13,
    eyeX: 0.33, eyeY: 0.02, eyeW: 1.0, eyeH: 0.62, lid: 1.12, tilt: 0.0,
    browThick: 0.052, browArch: 0.02, browSlope: -0.02, browY: 0.23,
    noseLen: 0.37, noseW: 0.16, noseTip: 0.09, noseBridge: 0.09,
    mouthW: 0.2, lipU: 0.055, lipL: 0.07, smile: -0.01, smirk: 0,
    earSize: 1.0, earOut: 0.28,
    hair: 'curly', hairColor: '#1e140f', hairShine: '#4a3326', fringeSide: 1,
    glasses: true,
    top: 'sweatshirt', topColor: '#1d2748', trim: '#151d38', pantsColor: '#5b7499', shoeColor: '#f1efe8', soleColor: '#d9d4c6',
    accent: 'wristband', pose: 'thumbsUp', slim: 1.0,
  },
  friend2: {
    skin: '#e3b596', lip: '#cf8a7e', iris: '#2a1810', brow: '#120e0c',
    headW: 0.8, headH: 1.03, headD: 0.88, jaw: 0.3, chinLen: 0.09, chinFwd: 0.06, cheek: 0.05,
    eyeX: 0.32, eyeY: 0.03, eyeW: 0.95, eyeH: 0.5, lid: 1.3, tilt: 0.12,
    browThick: 0.06, browArch: 0.006, browSlope: 0.025, browY: 0.2,
    noseLen: 0.35, noseW: 0.13, noseTip: 0.075, noseBridge: 0.055,
    mouthW: 0.19, lipU: 0.045, lipL: 0.055, smile: 0.025, smirk: 0.035,
    earSize: 1.12, earOut: 0.42,
    hair: 'sideFringe', hairColor: '#141111', hairShine: '#3a3433', fringeSide: 1,
    glasses: false,
    top: 'tee', topColor: '#f3f2ee', trim: '#e2e0da', pantsColor: '#3b3e44', shoeColor: '#f1efe8', soleColor: '#d9d4c6',
    accent: 'sleevePatch', pose: 'rose', slim: 0.97,
  },
  friend3: {
    skin: '#e9c1a2', lip: '#c98679', iris: '#382417', brow: '#3b2a1d',
    headW: 0.75, headH: 1.08, headD: 0.86, jaw: 0.0, chinLen: 0.1, chinFwd: 0.05, cheek: 0.02,
    eyeX: 0.31, eyeY: 0.02, eyeW: 0.95, eyeH: 0.6, lid: 1.14, tilt: 0.04,
    browThick: 0.045, browArch: 0.02, browSlope: 0.0, browY: 0.19,
    noseLen: 0.37, noseW: 0.12, noseTip: 0.07, noseBridge: 0.075,
    mouthW: 0.18, lipU: 0.04, lipL: 0.05, smile: 0.0, smirk: 0,
    earSize: 0.95, earOut: 0.2,
    hair: 'curtain', hairColor: '#4a3223', hairShine: '#7a573e', fringeSide: -1,
    glasses: false,
    top: 'suit', topColor: '#161618', trim: '#f4f4f2', pantsColor: '#161618', shoeColor: '#121212', soleColor: '#0a0a0a',
    accent: 'pocketSquare', pose: 'handOnChest', slim: 0.92,
  },
  friend4: {
    skin: '#dfb293', lip: '#c47f74', iris: '#24170f', brow: '#1b1310',
    headW: 0.88, headH: 1.0, headD: 0.93, jaw: 0.7, chinLen: 0.03, chinFwd: 0.04, cheek: 0.1,
    eyeX: 0.33, eyeY: 0.03, eyeW: 0.95, eyeH: 0.5, lid: 1.28, tilt: 0.06,
    browThick: 0.07, browArch: 0.035, browSlope: 0.0, browY: 0.2,
    noseLen: 0.36, noseW: 0.155, noseTip: 0.085, noseBridge: 0.06,
    mouthW: 0.2, lipU: 0.055, lipL: 0.068, smile: -0.008, smirk: 0,
    earSize: 1.0, earOut: 0.18,
    hair: 'crop', hairColor: '#2a1e18', hairShine: '#4d3a30', fringeSide: 1,
    glasses: false,
    top: 'polo', topColor: '#6c1d2b', trim: '#55141f', pantsColor: '#bcaa88', shoeColor: '#f1efe8', soleColor: '#d9d4c6',
    accent: 'collarTrim', pose: 'relaxed', slim: 1.05,
  },
};

// Head sits at this height in figure units; total figure height is about 7.8 units before scaling.
const HEAD_Y = 6.3;
export const FIGURE_SCALE = 0.088;

function headFns(F: FigureParams) {
  const deform = (s: THREE.Vector3) => {
    let { x, y, z } = s;
    const low = smooth(0.12, -1.0, y);
    // jaw: widen the lower face toward a rounded square, then taper into the chin
    const bump = Math.sin(Math.PI * Math.min(1, low / 1.1));
    x *= 1 + F.jaw * 0.26 * bump - smooth(0.6, 1.0, low) * 0.18;
    if (y < -0.72) y = -0.72 + (y + 0.72) * 0.62;
    if (z > 0) z += F.chinFwd * low * low * z;
    y -= F.chinLen * low * low;
    const ch = F.cheek * Math.exp(-(((Math.abs(x) - 0.58) ** 2) / 0.045 + ((y + 0.3) ** 2) / 0.07)) * Math.max(0, z);
    x += Math.sign(x) * ch * 0.5; z += ch * 0.45;
    if (z > 0.62) z = 0.62 + (z - 0.62) * 0.72;
    if (z < 0) z *= 1.08;
    if (s.z > 0.4) for (const sx of [-1, 1]) { const d2 = (x - sx * F.eyeX) ** 2 + (y - F.eyeY) ** 2; z -= 0.055 * Math.exp(-d2 / 0.02); }
    z += 0.03 * Math.exp(-((y - F.eyeY - 0.17) ** 2) / 0.005) * smooth(0.45, 0.75, s.z) * (1 - smooth(0.45, 0.7, Math.abs(x)));
    return V(x * F.headW, y * F.headH, z * F.headD);
  };
  const sph = (phi: number, th: number) => V(Math.sin(phi) * Math.sin(th), Math.cos(phi), Math.sin(phi) * Math.cos(th));
  const surf = (phi: number, th: number) => deform(sph(phi, th));
  const front = (x: number, y: number) => deform(V(x, y, Math.sqrt(Math.max(0.0001, 1 - x * x - y * y))));
  const nrm = (p: THREE.Vector3) => V(p.x / (F.headW * F.headW), p.y / (F.headH * F.headH), p.z / (F.headD * F.headD)).normalize();
  const on = (x: number, y: number, off: number) => { const p = front(x, y); return p.addScaledVector(nrm(p), off); };
  const surfOn = (phi: number, th: number, off: number) => { const p = surf(phi, th); return p.addScaledVector(nrm(p), off); };
  return { deform, surf, front, nrm, on, surfOn };
}

type HeadFns = ReturnType<typeof headFns>;

// ---------------- hair ----------------
interface HairSpec {
  hairline: (th: number) => number; // polar angle of the hairline at each azimuth
  thick: (phi: number, th: number) => number;
}

function hairSpec(F: FigureParams): HairSpec {
  const a = (th: number) => Math.abs(th);
  // Piecewise hairline: forehead (|th|=0), temple (0.75), above ear (pi/2), behind ear (2.3), nape (pi)
  const curve = (f: number, t: number, s: number, b: number, n: number) => (th: number) => {
    const x = a(th);
    const k = [[0, f], [0.75, t], [Math.PI / 2, s], [2.3, b], [Math.PI, n]] as const;
    for (let i = 0; i < k.length - 1; i++) {
      if (x <= k[i + 1][0]) { const u = (x - k[i][0]) / (k[i + 1][0] - k[i][0]); const e = u * u * (3 - 2 * u); return lerp(k[i][1], k[i + 1][1], e); }
    }
    return n;
  };
  switch (F.hair) {
    case 'curly': return { hairline: curve(0.88, 1.08, 1.38, 1.85, 2.2), thick: (phi) => 0.13 + 0.3 * Math.pow(Math.max(0, Math.cos(phi * 0.95)), 1.4) };
    case 'sideFringe': return { hairline: curve(0.86, 1.05, 1.36, 1.8, 2.25), thick: (phi, th) => 0.018 + 0.13 * Math.pow(Math.max(0, Math.cos(phi)), 1.2) + 0.03 * (1 - smooth(0.5, 1.6, a(th))) };
    case 'curtain': return { hairline: curve(0.9, 1.16, 1.62, 2.0, 2.3), thick: (phi) => 0.12 + 0.12 * Math.pow(Math.max(0, Math.cos(phi)), 0.8) };
    case 'crop': return { hairline: curve(0.9, 0.98, 1.4, 1.8, 2.2), thick: (phi, th) => 0.015 + 0.11 * Math.pow(Math.max(0, Math.cos(phi)), 1.3) + 0.04 * (1 - smooth(0.3, 1.2, a(th))) * Math.max(0, Math.cos(phi * 0.9)) };
  }
}

function hairCap(H: HeadFns, spec: HairSpec) {
  const segT = 72, segP = 26;
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segT; i++) {
    const th = -Math.PI + (i / segT) * Math.PI * 2;
    const ph = spec.hairline(th);
    for (let j = 0; j <= segP; j++) {
      const t = j / segP;
      const phi = Math.max(0.001, t * ph);
      const edge = 1 - smooth(0.8, 1.0, t) * 0.92;
      const p = H.surfOn(phi, th, spec.thick(phi, th) * edge + 0.008);
      pos.push(p.x, p.y, p.z);
    }
  }
  const row = segP + 1;
  for (let i = 0; i < segT; i++) for (let j = 0; j < segP; j++) {
    const a = i * row + j, b = (i + 1) * row + j;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A hair lock that follows the scalp: points given as [polar, azimuth, height above scalp]. */
function lock(H: HeadFns, pts: [number, number, number][], w0: number, w1: number, t0 = 0.05, t1 = 0.02) {
  const P = pts.map(([phi, th, off]) => H.surfOn(phi, th, off));
  return ribbon(P, {
    width: t => lerp(w0, w1, t) * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI) ** 0.5),
    thick: t => lerp(t0, t1, t),
    up: p => H.nrm(p),
    seg: 12, ring: 7,
  });
}

function buildHair(b: Builder, F: FigureParams, H: HeadFns, spec: HairSpec) {
  const base = F.hairColor, shine = F.hairShine;
  const faded = F.hair === 'crop' || F.hair === 'sideFringe';
  const paint = (p: THREE.Vector3) => {
    const c = mix(base, shine, Math.max(0, Math.min(1, (p.y + 0.2) * 0.5)) * 0.55);
    if (!faded) return c;
    // short back and sides: blend toward the scalp near the hairline for a clipped fade
    const sv = V(p.x / F.headW, p.y / F.headH, p.z / F.headD).normalize();
    const phi = Math.acos(Math.max(-1, Math.min(1, sv.y))), th = Math.atan2(sv.x, sv.z);
    const k = smooth(spec.hairline(th) - 0.45, spec.hairline(th), phi) * smooth(0.6, 1.4, Math.abs(th));
    return c.lerp(new THREE.Color(F.skin).multiplyScalar(0.8), k * 0.45);
  };
  b.add(hairCap(H, spec), paint);
  const r = rand(F.hair.length * 97 + 11);
  const side = F.fringeSide;
  if (F.hair === 'curly') {
    // Tight curls over a tall rounded volume, with ringlets falling onto the forehead.
    const curl = new THREE.TorusGeometry(0.075, 0.056, 5, 9);
    const blob = new THREE.SphereGeometry(0.1, 7, 6);
    for (let i = 0; i < 560; i++) {
      const th = (r() * 2 - 1) * Math.PI;
      const ph = spec.hairline(th) * Math.sqrt(r());
      const off = spec.thick(ph, th) + 0.02 + r() * 0.05;
      const p = H.surfOn(ph, th, off);
      const s = 0.8 + r() * 0.7;
      b.add(i % 3 ? curl.clone() : blob.clone(), mix(base, shine, r() * 0.7), M(p.x, p.y, p.z, r() * 6, r() * 6, r() * 6, s));
    }
    for (let i = 0; i < 46; i++) {
      // forehead ringlets, denser on one side like the reference
      const th = (r() * 2 - 1) * 0.95 + side * 0.15;
      const ph = 0.86 + r() * 0.34 - Math.abs(th) * 0.12;
      const p = H.surfOn(ph, th, 0.05 + r() * 0.07);
      b.add(curl.clone(), mix(base, shine, r() * 0.8), M(p.x, p.y, p.z, r() * 6, r() * 6, r() * 6, 0.75 + r() * 0.5));
    }
    curl.dispose(); blob.dispose();
  } else if (F.hair === 'sideFringe') {
    // Short textured top swept forward and across; tight short sides.
    for (let i = 0; i < 26; i++) {
      const th0 = (r() * 2 - 1) * 1.1;
      const th1 = th0 + side * (0.25 + r() * 0.2);
      const len = 0.85 + r() * 0.25 - Math.abs(th0) * 0.15;
      b.add(lock(H, [[0.15 + r() * 0.2, th0, 0.12], [0.55, (th0 + th1) / 2, 0.15], [len, th1, 0.1], [len + 0.18, th1 + side * 0.05, 0.05]], 0.12, 0.05, 0.05, 0.02), mix(base, shine, r() * 0.5));
    }
    for (let i = 0; i < 34; i++) {
      // textured crown, everything combed forward
      const th = (r() * 2 - 1) * Math.PI * 0.9;
      const ph0 = 0.1 + r() * 0.5;
      b.add(lock(H, [[ph0, th, 0.1], [ph0 + 0.35, th * 0.85 + side * 0.1, 0.12], [ph0 + 0.62, th * 0.75 + side * 0.15, 0.08]], 0.13, 0.06, 0.045, 0.02), mix(base, shine, r() * 0.5));
    }
    for (let i = 0; i < 14; i++) {
      const th = (i / 13) * 2 - 1 + side * 0.15;
      b.add(lock(H, [[0.55, th * 0.8, 0.14], [0.85, th * 0.9 + side * 0.2, 0.11], [1.02 + (1 - Math.abs(th)) * 0.06, th + side * 0.32, 0.05]], 0.1, 0.035, 0.05, 0.018), mix(base, shine, r() * 0.4));
    }
  } else if (F.hair === 'curtain') {
    // Thick fringe draping to the brows from an off-centre part, rounded sides over the ear tops.
    const part = 0.3 * -side;
    for (let i = 0; i < 22; i++) {
      const u = i / 21; // across the forehead
      const th = lerp(-1.25, 1.25, u);
      const away = Math.sign(th - part) || 1;
      const end = 1.27 - Math.abs(th) * 0.05 + (r() - 0.5) * 0.05;
      b.add(lock(H, [[0.12, part, 0.22], [0.5, (th + part) / 2, 0.24], [0.95, th + away * 0.05, 0.2], [end, th + away * 0.12, 0.09]], 0.17, 0.07, 0.07, 0.03), mix(base, shine, 0.2 + r() * 0.5));
    }
    for (let i = 0; i < 26; i++) {
      const th = (i / 26) * Math.PI * 2 - Math.PI;
      if (Math.abs(th) < 1.2) continue;
      const end = spec.hairline(th) + 0.08;
      b.add(lock(H, [[0.2, th * 0.5, 0.2], [0.9, th, 0.24], [end - 0.15, th, 0.16], [end, th + 0.05, 0.06]], 0.2, 0.09, 0.07, 0.03), mix(base, shine, r() * 0.4));
    }
  } else {
    // Short crop: compact top, front lifted slightly forward and up.
    for (let i = 0; i < 18; i++) {
      const th = lerp(-0.95, 0.95, i / 17) + (r() - 0.5) * 0.08;
      b.add(lock(H, [[0.3, th * 0.6, 0.12], [0.62, th * 0.85, 0.16], [0.88, th, 0.15]], 0.11, 0.06, 0.05, 0.03), mix(base, shine, r() * 0.45));
    }
    for (let i = 0; i < 20; i++) {
      const th = (r() * 2 - 1) * 1.3;
      b.add(lock(H, [[0.05, th, 0.1], [0.4, th + 0.1, 0.12], [0.7, th + 0.1, 0.1]], 0.1, 0.05, 0.04, 0.02), mix(base, shine, r() * 0.4));
    }
  }
}

// ---------------- face ----------------
function buildFace(b: Builder, F: FigureParams, H: HeadFns, spec: HairSpec) {
  const skin = new THREE.Color(F.skin);
  const blushC = mix(F.skin, '#e48a7f', 1);
  const hairC = new THREE.Color(F.hairColor);
  // head shell, scalp painted in the hair colour so no skin peeks at the hairline
  const sphere = new THREE.SphereGeometry(1, 72, 54);
  const p = sphere.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = H.deform(V(p.getX(i), p.getY(i), p.getZ(i)));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  sphere.computeVertexNormals();
  b.add(sphere, (v) => {
    const s = V(v.x / F.headW, v.y / F.headH, v.z / F.headD).normalize();
    const phi = Math.acos(Math.max(-1, Math.min(1, s.y))), th = Math.atan2(s.x, s.z);
    if (phi < spec.hairline(th) - 0.04) return hairC.clone();
    const blush = Math.exp(-(((Math.abs(s.x) - 0.5) ** 2) / 0.02 + ((s.y + 0.22) ** 2) / 0.03)) * Math.max(0, s.z) * 0.32;
    const under = smooth(-0.55, -1.0, s.y) * 0.18;
    return skin.clone().lerp(blushC, blush).multiplyScalar(1 - under);
  });

  // ears
  for (const sd of [-1, 1]) {
    const e = H.surf(1.64, sd * Math.PI * 0.5);
    const out = new THREE.SphereGeometry(0.21, 16, 12);
    b.add(out, skin.clone().multiplyScalar(0.97), M(e.x + sd * 0.02, e.y, e.z - 0.06, 0, sd * F.earOut, 0, 0.36 * F.earSize, 1.12 * F.earSize, 0.78 * F.earSize));
    b.add(new THREE.SphereGeometry(0.13, 12, 10), mix(F.skin, '#a8624f', 0.35), M(e.x + sd * 0.07, e.y - 0.01, e.z - 0.05, 0, sd * F.earOut, 0, 0.25 * F.earSize, 1.1 * F.earSize, 0.7 * F.earSize));
  }

  // eyes
  const Z = V(0, 0, 1);
  for (const sd of [-1, 1]) {
    const c = H.front(sd * F.eyeX, F.eyeY);
    const n = H.nrm(c);
    const yaw = new THREE.Quaternion().setFromUnitVectors(Z, V(n.x * 0.55, 0, 1).normalize());
    const q = yaw.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -sd * F.tilt)));
    const center = c.clone().addScaledVector(n, -0.045);
    const sx = 0.15 * F.eyeW, sy = 0.15 * F.eyeH, sz = 0.08;
    const mat = (off: THREE.Vector3, sc: THREE.Vector3) => new THREE.Matrix4().compose(center.clone().add(off.applyQuaternion(q.clone())), q, sc);
    b.add(new THREE.SphereGeometry(1, 20, 14), '#f7f3ec', mat(V(0, 0, 0), V(sx, sy, sz)));
    b.add(new THREE.SphereGeometry(1, 16, 12), F.iris, mat(V(sd * -0.006, -0.006, 0.042), V(0.088, 0.088 * Math.min(1, F.eyeH / 0.55), 0.045)));
    b.add(new THREE.SphereGeometry(1, 12, 8), '#0b0807', mat(V(sd * -0.006, -0.006, 0.07), V(0.042, 0.042, 0.022)));
    b.add(new THREE.SphereGeometry(1, 8, 6), '#ffffff', mat(V(0.025, 0.03, 0.084), V(0.017, 0.017, 0.009)));
    // upper lid cap (sets how open the eye is) and lash line
    const lid = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, F.lid);
    b.add(lid, skin.clone().multiplyScalar(0.94), mat(V(0, 0.004, 0.004), V(sx * 1.1, sy * 1.12, sz * 1.25)));
    const lash: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const a = lerp(-1.35, 1.35, k / 6);
      const lv = V(Math.sin(F.lid) * Math.sin(a) * sx * 1.1, Math.cos(F.lid) * sy * 1.12 + 0.004, Math.sin(F.lid) * Math.cos(a) * sz * 1.25 + 0.004);
      lash.push(center.clone().add(lv.applyQuaternion(q.clone())));
    }
    b.add(ribbon(lash, { width: t => 0.007 + 0.01 * Math.sin(t * Math.PI) + (sd * (t - 0.5) > 0 ? 0.006 * t : 0), thick: () => 0.012, up: () => n, seg: 10, ring: 6 }), '#1a120e');
    // lower lid hint
    const low: THREE.Vector3[] = [];
    for (let k = 0; k <= 4; k++) { const a = lerp(-1.1, 1.1, k / 4); low.push(center.clone().add(V(Math.sin(a) * sx * 1.02, -sy * 0.86, Math.cos(a) * sz * 1.05).applyQuaternion(q.clone()))); }
    b.add(ribbon(low, { width: () => 0.008, thick: () => 0.008, up: () => n, seg: 8, ring: 5 }), skin.clone().multiplyScalar(0.88));
  }

  // brows
  for (const sd of [-1, 1]) {
    const by = F.eyeY + F.browY;
    const pts = [
      H.on(sd * 0.11, by - 0.012 - F.browSlope, 0.018),
      H.on(sd * 0.26, by + F.browArch, 0.022),
      H.on(sd * 0.42, by + F.browArch * 0.6 + F.browSlope, 0.018),
      H.on(sd * 0.53, by - 0.04 + F.browSlope, 0.012),
    ];
    b.add(ribbon(pts, { width: t => F.browThick * (1.05 - 0.55 * t), thick: t => 0.02 - 0.008 * t, up: p => H.nrm(p), seg: 12, ring: 6 }), F.brow);
  }

  // nose: bridge, tip, wings, nostrils
  const ny0 = F.eyeY + 0.02, ny1 = F.eyeY - F.noseLen;
  const bridge: THREE.Vector3[] = [];
  for (let k = 0; k <= 4; k++) { const t = k / 4; bridge.push(H.on(0, lerp(ny0, ny1 + 0.03, t), 0.012 + F.noseBridge * Math.pow(t, 1.25))); }
  b.add(ribbon(bridge, { width: t => lerp(0.045, F.noseW * 0.55, t * t), thick: t => lerp(0.025, 0.05, t), up: p => H.nrm(p), seg: 12, ring: 8 }), skin.clone().multiplyScalar(1.0));
  const tip = H.on(0, ny1 + 0.01, F.noseBridge + 0.01);
  b.add(new THREE.SphereGeometry(F.noseTip * 0.9, 14, 10), skin.clone().lerp(blushC, 0.15), M(tip.x, tip.y, tip.z, 0, 0, 0, 1.05, 0.9, 0.85));
  for (const sd of [-1, 1]) {
    const w = H.on(sd * F.noseW * 0.55, ny1 + 0.03, -0.005);
    b.add(new THREE.SphereGeometry(F.noseTip * 0.62, 12, 8), skin.clone().multiplyScalar(0.97), M(w.x, w.y, w.z, 0, 0, 0, 0.85, 0.65, 0.6));
    const nn = H.on(sd * 0.045, ny1 - 0.045, F.noseBridge * 0.45);
    b.add(new THREE.SphereGeometry(0.022, 8, 6), '#5a3328', M(nn.x, nn.y, nn.z, 0, 0, 0, 1.3, 0.5, 1));
  }

  // mouth
  const my = -0.5;
  const L = F.smile - F.smirk * 0.5, R = F.smile + F.smirk;
  const upper = [V(-1, L, 0), V(-0.5, 0.032, 0), V(0, 0.026, 0), V(0.5, 0.032, 0), V(1, R, 0)].map(v => H.on(v.x * F.mouthW, my + v.y, 0.012));
  b.add(ribbon(upper, { width: t => F.lipU * (0.25 + 0.75 * Math.sin(t * Math.PI) ** 0.7) * 0.55, thick: t => 0.02 + 0.015 * Math.sin(t * Math.PI), up: p => H.nrm(p), seg: 14, ring: 8 }), F.lip);
  const lower = [V(-0.9, L - 0.01, 0), V(-0.4, -0.045, 0), V(0, -0.05, 0), V(0.4, -0.045, 0), V(0.9, R - 0.01, 0)].map(v => H.on(v.x * F.mouthW, my + v.y, 0.012));
  b.add(ribbon(lower, { width: t => F.lipL * (0.25 + 0.75 * Math.sin(t * Math.PI) ** 0.6) * 0.6, thick: t => 0.022 + 0.022 * Math.sin(t * Math.PI), up: p => H.nrm(p), seg: 14, ring: 8 }), mix(F.lip, '#ffffff', 0.05));
  const line = [V(-1.02, L, 0), V(-0.5, 0.0, 0), V(0, -0.004, 0), V(0.5, 0.0, 0), V(1.02, R, 0)].map(v => H.on(v.x * F.mouthW, my + v.y, 0.02));
  b.add(ribbon(line, { width: () => 0.008, thick: () => 0.012, up: p => H.nrm(p), seg: 12, ring: 5 }), '#6b3a33');
}

function buildGlasses(F: FigureParams, H: HeadFns) {
  const b = new Builder();
  const frame = '#121214', metal = '#3c3d44';
  const lw = 0.215, lh = 0.14;
  const lensCenters: THREE.Vector3[] = [];
  for (const sd of [-1, 1]) {
    const c = H.on(sd * F.eyeX, F.eyeY - 0.01, 0.17);
    lensCenters.push(c);
    const n = H.nrm(c);
    const rot = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(n.x * 0.35, 0, 1).normalize());
    const corner = (x: number, y: number) => c.clone().add(V(x, y, 0).applyQuaternion(rot));
    // heavy browline top rim
    b.add(ribbon([corner(-lw * 1.04, lh * 0.55), corner(-lw * 0.6, lh * 0.95), corner(lw * 0.6, lh * 0.95), corner(lw * 1.04, lh * 0.55)], { width: () => 0.042, thick: () => 0.03, up: () => V(0, 0, 1), seg: 12, ring: 6 }), frame);
    // thin metal sides and bottom
    b.add(ribbon([corner(-lw, lh * 0.7), corner(-lw * 1.02, 0), corner(-lw * 0.9, -lh), corner(0, -lh * 1.06), corner(lw * 0.9, -lh), corner(lw * 1.02, 0), corner(lw, lh * 0.7)], { width: () => 0.009, thick: () => 0.009, up: () => V(0, 0, 1), seg: 22, ring: 5 }), metal);
    // rivet dots on the outer top corner (visible in the reference)
    const rv = corner(sd * lw * 0.95, lh * 0.8);
    b.add(new THREE.SphereGeometry(0.014, 6, 5), '#c9c9cc', M(rv.x, rv.y, rv.z + 0.018));
    // temple arm back to the ear
    const ear = H.surf(1.55, sd * Math.PI * 0.47);
    b.add(ribbon([corner(sd * lw * 1.02, lh * 0.7), V(c.x + sd * (lw + 0.06), c.y + lh * 0.6, c.z - 0.25), V(ear.x + sd * 0.07, ear.y + 0.08, ear.z + 0.05), V(ear.x + sd * 0.05, ear.y - 0.05, ear.z - 0.12)], { width: () => 0.012, thick: () => 0.014, up: () => V(sd, 0, 0), seg: 12, ring: 5 }), frame);
  }
  const [l, r] = lensCenters;
  b.add(ribbon([V(l.x + 0.19, l.y + 0.06, l.z), V(0, l.y + 0.035, l.z + 0.02), V(r.x - 0.19, r.y + 0.06, r.z)], { width: () => 0.012, thick: () => 0.012, up: () => V(0, 0, 1), seg: 8, ring: 5 }), metal);
  const lens = new THREE.Group();
  for (const c of lensCenters) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(lw * 1.95, lh * 1.95), new THREE.MeshPhysicalMaterial({ color: '#dfe8ee', transparent: true, opacity: 0.16, roughness: 0.05 }));
    g.position.copy(c); g.position.z -= 0.005;
    lens.add(g);
  }
  return { geo: b.build(), lens };
}

// ---------------- body ----------------
function limb(b: Builder, a: THREE.Vector3, c: THREE.Vector3, r0: number, r1: number, paint: THREE.ColorRepresentation, joint = true) {
  const d = c.clone().sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, 14, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize());
  b.add(g, paint, new THREE.Matrix4().compose(a.clone().add(c).multiplyScalar(0.5), q, V(1, 1, 1)));
  if (joint) b.add(new THREE.SphereGeometry(r0, 12, 10), paint, M(a.x, a.y, a.z));
  b.add(new THREE.SphereGeometry(r1, 12, 10), paint, M(c.x, c.y, c.z));
}

function hand(b: Builder, at: THREE.Vector3, skin: string, thumbsUp = false, spread = false, rotY = 0) {
  b.add(new THREE.SphereGeometry(0.27, 14, 12), skin, M(at.x, at.y, at.z, 0, rotY, 0, thumbsUp ? 1.0 : 0.82, thumbsUp ? 0.95 : 1.1, 0.75));
  if (thumbsUp) {
    // curled fingers facing forward, thumb pointing up from the top of the fist
    for (let i = 0; i < 4; i++) b.add(new THREE.CapsuleGeometry(0.07, 0.16, 4, 8), skin, M(at.x + 0.02, at.y + 0.15 - i * 0.1, at.z + 0.17, 0, 0, Math.PI / 2));
    b.add(new THREE.CapsuleGeometry(0.085, 0.17, 4, 8), skin, M(at.x + 0.1, at.y + 0.33, at.z + 0.06, 0, 0, -0.2));
  } else if (spread) {
    for (let i = 0; i < 4; i++) b.add(new THREE.CapsuleGeometry(0.05, 0.22, 4, 6), skin, M(at.x + 0.12 + i * 0.03, at.y + 0.18 - i * 0.11, at.z + 0.1, 0, 0, -1.2 - i * 0.12));
  }
}

function buildBody(b: Builder, F: FigureParams, accents: THREE.Group) {
  const w = F.slim;
  const top = F.topColor;
  const jacket = F.top === 'suit';
  const torsoLow = jacket ? 2.15 : 2.45;
  const prof: [number, number][] = [
    [0.0, torsoLow], [1.08 * w, torsoLow], [1.1 * w, 3.0], [1.02 * w, 3.6], [1.16 * w, 4.3], [1.34 * w, 4.78], [1.22 * w, 5.02], [0.55, 5.18], [0.0, 5.2],
  ];
  const torso = lathe(prof, 28);
  b.add(torso, (p) => mix(top, '#000000', smooth(3.2, 2.2, p.y) * 0.18).clone(), M(0, 0, 0, 0, 0, 0, 1, 1, 0.64));
  // neck + neckline
  b.add(new THREE.CylinderGeometry(0.42, 0.48, 0.8, 16), F.skin, M(0, 5.3, 0));
  if (F.top === 'sweatshirt' || F.top === 'tee') b.add(new THREE.TorusGeometry(0.46, 0.08, 8, 20), F.trim, M(0, 5.08, 0.02, Math.PI / 2 - 0.15, 0, 0, 1, 1, 0.75));
  if (F.top === 'sweatshirt') b.add(new THREE.CylinderGeometry(1.1 * w, 1.1 * w, 0.28, 24, 1, true), F.trim, M(0, torsoLow + 0.14, 0, 0, 0, 0, 1, 1, 0.66));
  if (F.top === 'polo') {
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k <= 10; k++) { const a = lerp(0.45, Math.PI * 2 - 0.45, k / 10); ring.push(V(Math.sin(a) * 0.56, 5.22, Math.cos(a) * 0.5)); }
    b.add(ribbon(ring, { width: () => 0.13, thick: () => 0.05, up: p => V(p.x, 0.6, p.z).normalize(), seg: 20, ring: 6 }), F.topColor);
    for (const sd of [-1, 1]) b.add(ribbon([V(sd * 0.1, 5.2, 0.5), V(sd * 0.3, 5.05, 0.62), V(sd * 0.45, 4.92, 0.66)], { width: t => lerp(0.1, 0.16, t), thick: () => 0.04, up: () => V(0, 0.5, 1).normalize(), seg: 8, ring: 6 }), F.topColor);
    b.add(new THREE.BoxGeometry(0.17, 0.55, 0.05), F.trim, M(0, 4.8, 0.82, -0.12));
    for (const y of [4.95, 4.72]) b.add(new THREE.SphereGeometry(0.045, 6, 5), '#e8e1d2', M(0, y, 0.86));
  }
  if (jacket) {
    // white shirt V, black tie, lapels and double-breasted buttons
    b.add(ribbon([V(0, 5.05, 0.72), V(0, 4.55, 0.78), V(0, 4.0, 0.74)], { width: t => lerp(0.36, 0.02, t), thick: () => 0.03, up: () => V(0, 0, 1), seg: 8, ring: 6 }), F.trim);
    b.add(ribbon([V(0, 5.02, 0.76), V(0, 4.6, 0.81), V(0, 4.15, 0.79)], { width: t => lerp(0.07, 0.11, t), thick: () => 0.03, up: () => V(0, 0, 1), seg: 8, ring: 6 }), '#0c0c0e');
    for (const sd of [-1, 1]) b.add(ribbon([V(sd * 0.32, 5.05, 0.6), V(sd * 0.2, 4.55, 0.78), V(sd * 0.04, 3.95, 0.76)], { width: () => 0.1, thick: () => 0.035, up: () => V(0, 0, 1), seg: 8, ring: 6 }), '#232326');
    for (const [x, y] of [[-0.3, 3.65], [0.3, 3.65], [-0.3, 3.2], [0.3, 3.2]]) b.add(new THREE.SphereGeometry(0.06, 8, 6), '#2b2b2e', M(x, y, 0.68));
  }
  // legs
  for (const sd of [-1, 1]) {
    limb(b, V(sd * 0.52, 2.55, 0), V(sd * 0.55, 1.45, 0.02), 0.5, 0.42, F.pantsColor);
    limb(b, V(sd * 0.55, 1.45, 0.02), V(sd * 0.56, 0.45, 0), 0.42, 0.37, F.pantsColor, false);
    b.add(new THREE.SphereGeometry(1, 16, 12), F.shoeColor, M(sd * 0.56, 0.27, 0.2, 0, 0, 0, 0.43, 0.29, 0.72));
    b.add(new THREE.CylinderGeometry(0.44, 0.46, 0.1, 18), F.soleColor, M(sd * 0.56, 0.06, 0.2, 0, 0, 0, 1, 1, 1.62));
  }
  b.add(new THREE.SphereGeometry(1.05 * w, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), jacket ? F.pantsColor : F.pantsColor, M(0, 2.6, 0, 0, 0, 0, 1, 0.45, 0.66));

  // arms by pose
  const sleeve = F.top === 'tee' || F.top === 'polo' ? 'short' : 'long';
  const shoulder = (sd: number) => V(sd * 1.3 * w, 4.72, 0);
  const arm = (sd: number, elbow: THREE.Vector3, wrist: THREE.Vector3, opts: { thumbs?: boolean; spread?: boolean } = {}) => {
    const sh = shoulder(sd);
    if (sleeve === 'long') {
      limb(b, sh, elbow, 0.36, 0.3, top);
      limb(b, elbow, wrist, 0.3, 0.26, top, false);
      b.add(new THREE.TorusGeometry(0.26, 0.06, 6, 14), jacket ? F.trim : F.trim, new THREE.Matrix4().compose(wrist, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), wrist.clone().sub(elbow).normalize()), V(1, 1, 1)));
    } else {
      const mid = sh.clone().lerp(elbow, 0.55);
      limb(b, sh, mid, 0.4, 0.37, top);
      b.add(new THREE.TorusGeometry(0.36, 0.045, 6, 16), F.trim, new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), elbow.clone().sub(sh).normalize()), V(1, 1, 1)));
      limb(b, mid, elbow, 0.3, 0.27, F.skin);
      limb(b, elbow, wrist, 0.27, 0.23, F.skin, false);
    }
    const handAt = wrist.clone().add(wrist.clone().sub(elbow).normalize().multiplyScalar(0.22));
    hand(b, handAt, F.skin, opts.thumbs, opts.spread, sd * 0.3);
    return { wrist, handAt };
  };
  const relaxed = (sd: number) => arm(sd, V(sd * 1.52 * w, 3.55, -0.05), V(sd * 1.55 * w, 2.6, 0.12));
  let leftWrist: THREE.Vector3, rightWrist: THREE.Vector3;
  switch (F.pose) {
    case 'thumbsUp': {
      leftWrist = relaxed(1).wrist;
      rightWrist = arm(-1, V(-1.55, 3.7, 0.4), V(-0.9, 4.35, 1.05), { thumbs: true }).wrist;
      break;
    }
    case 'handOnChest': {
      leftWrist = relaxed(1).wrist;
      rightWrist = arm(-1, V(-1.45, 3.55, 0.45), V(-0.45, 4.1, 0.85), { spread: true }).wrist;
      break;
    }
    case 'rose': {
      rightWrist = relaxed(-1).wrist;
      const r = arm(1, V(1.55, 3.6, 0.45), V(1.05, 4.25, 1.0));
      leftWrist = r.wrist;
      // white rose held near the shoulder
      const st = r.handAt;
      b.add(ribbon([V(st.x, st.y - 0.25, st.z + 0.05), V(st.x + 0.05, st.y + 0.4, st.z + 0.08), V(st.x + 0.15, st.y + 1.0, st.z + 0.02)], { width: () => 0.035, thick: () => 0.035, up: () => V(0, 0, 1), seg: 8, ring: 5 }), '#3d7a35');
      const bloom = V(st.x + 0.17, st.y + 1.15, st.z + 0.02);
      const rr = rand(33);
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        const rad = i < 4 ? 0.08 : 0.2;
        b.add(new THREE.SphereGeometry(0.16, 10, 8), mix('#fbf8ef', '#efe3c2', rr() * 0.6), M(bloom.x + Math.cos(a) * rad, bloom.y + (i < 4 ? 0.1 : 0) + rr() * 0.05, bloom.z + Math.sin(a) * rad, rr(), a, 0, 1, 0.75, 0.55));
      }
      b.add(new THREE.ConeGeometry(0.14, 0.2, 8), '#3d7a35', M(bloom.x, bloom.y - 0.2, bloom.z, Math.PI));
      break;
    }
    default:
      leftWrist = relaxed(1).wrist;
      rightWrist = relaxed(-1).wrist;
  }

  // textile accent (textured, so it is a separate mesh)
  const ikat = new THREE.MeshStandardMaterial({ map: ikatTexture(), roughness: 0.55 });
  const suz = new THREE.MeshStandardMaterial({ map: suzaniTexture(), roughness: 0.75 });
  if (F.accent === 'wristband') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.2, 18, 1, true), ikat);
    m.position.copy(leftWrist!).add(V(0, 0.2, 0)); m.rotation.set(0, 0, -0.05);
    accents.add(m);
  } else if (F.accent === 'sleevePatch') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 0.32, 18, 1, true, -0.6, 1.4), suz);
    const s = shoulder(-1), e = V(-1.52, 3.55, -0.05);
    m.position.copy(s.clone().lerp(e, 0.32));
    m.quaternion.setFromUnitVectors(V(0, 1, 0), s.clone().sub(e).normalize());
    m.rotateY(-0.6);
    accents.add(m);
  } else if (F.accent === 'pocketSquare') {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.05), ikat);
    m.position.set(0.62, 4.42, 0.74); m.rotation.set(-0.1, 0.25, 0.08);
    accents.add(m);
    const tipM = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 4), ikat);
    tipM.position.set(0.58, 4.58, 0.75); accents.add(tipM);
  } else {
    for (const sd of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.05), suz);
      m.position.set(sd * 0.32, 5.04, 0.34); m.rotation.set(0.2, sd * -0.6, sd * -0.3);
      accents.add(m);
    }
  }
}

function buildBase(group: THREE.Group, piece: PieceId) {
  const info = PIECE_BY_ID[piece];
  const prof: [number, number][] = [[0, -0.5], [1.78, -0.5], [1.86, -0.4], [1.86, -0.12], [1.76, -0.02], [1.65, 0], [0, 0]];
  const base = new THREE.Mesh(lathe(prof, 40), new THREE.MeshPhysicalMaterial({ color: info.color, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2 }));
  base.castShadow = true;
  const top = new THREE.Mesh(new THREE.CircleGeometry(1.66, 40), new THREE.MeshPhysicalMaterial({ map: baseTopTexture(info.symbol, info.color), roughness: 0.3, clearcoat: 0.7 }));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.004;
  group.add(base, top);
}

const skinMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });

function buildFriend(piece: PieceId, F: FigureParams) {
  const group = new THREE.Group();
  const H = headFns(F);
  const spec = hairSpec(F);
  const head = new Builder();
  buildFace(head, F, H, spec);
  buildHair(head, F, H, spec);
  const headGeo = head.build();
  const body = new Builder();
  const accents = new THREE.Group();
  buildBody(body, F, accents);
  const mat = skinMat();
  const headMesh = new THREE.Mesh(headGeo, mat);
  headMesh.position.y = HEAD_Y;
  headMesh.name = 'head';
  const bodyMesh = new THREE.Mesh(body.build(), mat);
  group.add(bodyMesh, headMesh, accents);
  if (F.glasses) {
    const g = buildGlasses(F, H);
    const gm = new THREE.Mesh(g.geo, mat);
    gm.position.y = HEAD_Y; g.lens.position.y = HEAD_Y;
    group.add(gm, g.lens);
  }
  return group;
}

function buildTeapot() {
  const g = new THREE.Group();
  const b = new Builder();
  const body = lathe([[0, 0], [1.2, 0.05], [1.85, 0.8], [2.05, 1.7], [1.8, 2.6], [1.1, 3.05], [0.8, 3.1], [0, 3.1]], 32);
  b.add(body, (p) => {
    // blue-and-white glaze bands with a cobalt leaf motif
    const band = Math.abs(Math.sin(p.y * 3.2));
    const ang = Math.atan2(p.x, p.z);
    const leaf = Math.sin(ang * 6) * Math.sin(p.y * 2.2) > 0.45;
    if (p.y > 1.3 && p.y < 2.2) return new THREE.Color(leaf ? '#1f4aa8' : '#f4f1e8');
    return new THREE.Color(band > 0.85 ? '#2557b8' : '#eef2f7');
  });
  b.add(ribbon([V(0, 1.0, 1.75), V(0, 1.5, 2.6), V(0, 2.4, 3.15), V(0, 2.75, 3.35)], { width: t => lerp(0.42, 0.16, t), thick: t => lerp(0.42, 0.16, t), up: () => V(0, 1, 0), seg: 12, ring: 10 }), '#2557b8');
  b.add(new THREE.TorusGeometry(0.85, 0.16, 10, 20, Math.PI * 1.3), '#2557b8', M(0, 1.75, -1.9, 0, Math.PI / 2, Math.PI * 0.35 + Math.PI));
  b.add(lathe([[0, 3.05], [0.95, 3.05], [0.85, 3.35], [0.3, 3.5], [0.35, 3.75], [0.0, 3.85]], 24), '#2557b8');
  g.add(new THREE.Mesh(b.build(), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.18, clearcoat: 1 })));
  g.scale.setScalar(0.9);
  return g;
}

function buildRook() {
  const g = new THREE.Group();
  const b = new Builder();
  const wood = (p: THREE.Vector3) => mix('#6e4a2e', '#3f2817', 0.5 + 0.5 * Math.sin(p.y * 7 + Math.sin(p.x * 3) * 2));
  b.add(lathe([[0, 0], [1.5, 0], [1.5, 0.35], [1.15, 0.55], [1.0, 0.8], [0.85, 2.6], [1.15, 3.0], [1.2, 4.2], [0, 4.2]], 32), wood);
  b.add(new THREE.TorusGeometry(0.92, 0.09, 8, 28), '#c99a17', M(0, 1.7, 0, Math.PI / 2));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.add(new THREE.BoxGeometry(0.5, 0.7, 0.42), wood, M(Math.sin(a) * 0.95, 4.5, Math.cos(a) * 0.95, 0, a, 0));
  }
  g.add(new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
  g.scale.setScalar(1.15);
  return g;
}

const built = new Map<PieceId, THREE.Group>();
const overrides = new Map<PieceId, THREE.Object3D>();

/**
 * Asset-replacement path: a GLB listed in /figures/manifest.json (served from assets/figures/) replaces the
 * hand-authored sculpt for that piece, e.g. {"friend1": "friend1.glb"}. Models should be Y-up, facing +Z;
 * they are scaled to the figure height and stood on the same engraved ceramic base.
 */
export async function loadFigureOverrides(): Promise<PieceId[]> {
  try {
    const r = await fetch('/figures/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return [];
    const manifest = (await r.json()) as Partial<Record<PieceId, string>>;
    const loader = new GLTFLoader();
    const done: PieceId[] = [];
    for (const [piece, file] of Object.entries(manifest) as [PieceId, string][]) {
      if (!(piece in PIECE_BY_ID) || typeof file !== 'string' || !/^[\w.-]+\.glb$/.test(file)) continue;
      const gltf = await loader.loadAsync(`/figures/${file}`);
      const obj = gltf.scene;
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const s = 7.8 / Math.max(0.0001, size.y);
      obj.scale.setScalar(s);
      obj.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
      const holder = new THREE.Group(); holder.add(obj);
      overrides.set(piece, holder);
      built.delete(piece);
      done.push(piece);
    }
    return done;
  } catch {
    return [];
  }
}

/** A complete playing piece (figure + ceramic base) in world units, standing on y = 0, facing +z. */
export function makePiece(piece: PieceId): THREE.Group {
  let proto = built.get(piece);
  if (!proto) {
    proto = new THREE.Group();
    const inner = new THREE.Group();
    const model = overrides.get(piece)?.clone() ?? (piece in FRIENDS ? buildFriend(piece, FRIENDS[piece as keyof typeof FRIENDS]) : piece === 'teapot' ? buildTeapot() : buildRook());
    model.position.y = 0.0;
    inner.add(model);
    buildBase(inner, piece);
    inner.children.forEach(c => { c.position.y += 0.5; });
    inner.scale.setScalar(FIGURE_SCALE);
    inner.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
    proto.add(inner);
    built.set(piece, proto);
  }
  return proto.clone();
}

/** Height of the figure's head centre in world units (for reaction bubbles and close-ups). */
export const HEAD_HEIGHT = (HEAD_Y + 0.5) * FIGURE_SCALE;
export const PIECE_HEIGHT = 8.4 * FIGURE_SCALE;
