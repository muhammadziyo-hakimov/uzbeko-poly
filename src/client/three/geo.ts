// Small procedural-modelling toolkit: vertex-coloured parts merged into one geometry per mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Paint = THREE.ColorRepresentation | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color);

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();

/** Accumulates geometry parts with per-vertex colour, then merges them into a single draw call. */
export class Builder {
  parts: THREE.BufferGeometry[] = [];
  add(src: THREE.BufferGeometry, paint: Paint, m?: THREE.Matrix4) {
    // Keep geometry indexed so merged meshes stay light; synthesize an index when a part has none.
    const g = src.clone();
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (m) g.applyMatrix4(m);
    const pos = g.attributes.position, nor = g.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const fixed = typeof paint === 'function' ? null : new THREE.Color(paint);
    for (let i = 0; i < pos.count; i++) {
      const c = fixed ?? (paint as Function)(_p.fromBufferAttribute(pos, i), _n.fromBufferAttribute(nor, i));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    src.dispose();
    return this;
  }
  build() {
    const g = this.parts.length ? mergeGeometries(this.parts)! : new THREE.BufferGeometry();
    for (const p of this.parts) p.dispose();
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
}

/** Compose a transform: translate, rotate (XYZ, radians), scale. */
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}

export function lathe(profile: [number, number][], seg = 24) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
}

export interface RibbonOpts {
  width: (t: number) => number;
  thick: (t: number) => number;
  /** Direction the thickness points to (e.g. away from the head centre). */
  up: (p: THREE.Vector3, t: number) => THREE.Vector3;
  seg?: number;
  ring?: number;
}

/** A tapered strand with an elliptical cross-section along a smooth curve: hair locks, brows, lips, straps. */
export function ribbon(points: THREE.Vector3[], o: RibbonOpts) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const seg = o.seg ?? 14, ring = o.ring ?? 8;
  const pos: number[] = [], idx: number[] = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, T).normalize();
    N.copy(o.up(P, t));
    N.sub(T.clone().multiplyScalar(N.dot(T))).normalize();
    B.crossVectors(T, N).normalize();
    const w = Math.max(0.0005, o.width(t)), h = Math.max(0.0005, o.thick(t));
    for (let j = 0; j < ring; j++) {
      const a = (j / ring) * Math.PI * 2;
      const v = P.clone().addScaledVector(B, Math.cos(a) * w).addScaledVector(N, Math.sin(a) * h);
      pos.push(v.x, v.y, v.z);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) {
    const a = i * ring + j, b = i * ring + ((j + 1) % ring), c = a + ring, d = b + ring;
    idx.push(a, c, b, b, c, d);
  }
  // caps
  const start = pos.length / 3; const e0 = curve.getPointAt(0); pos.push(e0.x, e0.y, e0.z);
  const end = start + 1; const e1 = curve.getPointAt(1); pos.push(e1.x, e1.y, e1.z);
  for (let j = 0; j < ring; j++) {
    idx.push(start, j, (j + 1) % ring);
    const base = seg * ring;
    idx.push(end, base + ((j + 1) % ring), base + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Deterministic random numbers for repeatable sculpts. */
export function rand(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const col = (c: THREE.ColorRepresentation) => new THREE.Color(c);
export const mix = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
