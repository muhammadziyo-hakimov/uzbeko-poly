// District silhouettes and space props, modelled in tile-local units (x along the edge, -z toward the centre).
import * as THREE from 'three';
import { Builder, M, V, lathe, ribbon, rand, mix } from './geo.ts';
import { ikatTexture, PALETTE } from './textures.ts';
import { TILES, WATER_TILE } from '../../shared/board.ts';

const vc = (roughness = 0.55, metal = 0) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: metal });
const MAT = { matte: vc(0.65), glaze: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1 }), copper: vc(0.35, 0.65) };

function mesh(b: Builder, mat: THREE.Material = MAT.matte) {
  const m = new THREE.Mesh(b.build(), mat);
  m.castShadow = true;
  return m;
}

function carvedColumn() {
  const b = new Builder();
  b.add(new THREE.BoxGeometry(0.16, 0.04, 0.16), PALETTE.walnutDark, M(0, 0.02, 0));
  b.add(lathe([[0.05, 0.04], [0.08, 0.06], [0.045, 0.1], [0.035, 0.28], [0.05, 0.3], [0.035, 0.32], [0.04, 0.36], [0.1, 0.4], [0.1, 0.42], [0, 0.42]], 16), (p) => mix('#8b5a33', '#5b3a22', (Math.sin(p.y * 90) + 1) / 2));
  b.add(new THREE.BoxGeometry(0.26, 0.03, 0.12), '#6b4528', M(0, 0.43, 0));
  b.add(new THREE.TorusGeometry(0.05, 0.012, 6, 14), PALETTE.turquoise, M(0, 0.2, 0, Math.PI / 2));
  return mesh(b);
}

function feltYurt() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 20), '#ece3cf', M(0, 0.07, 0));
  b.add(new THREE.CylinderGeometry(0.152, 0.152, 0.025, 20), '#b3242f', M(0, 0.11, 0));
  b.add(new THREE.ConeGeometry(0.17, 0.12, 20), '#d9ccb0', M(0, 0.2, 0));
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 10), PALETTE.walnut, M(0, 0.265, 0));
  b.add(new THREE.BoxGeometry(0.06, 0.09, 0.012), '#b3242f', M(0, 0.045, 0.15));
  return mesh(b);
}

function brassAstrolabe() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.06, 0.08, 0.04, 14), PALETTE.walnutDark, M(0, 0.02, 0));
  b.add(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8), '#b8862b', M(0, 0.09, 0));
  b.add(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 28), '#c99a3a', M(0, 0.26, 0, Math.PI / 2));
  b.add(new THREE.TorusGeometry(0.12, 0.014, 8, 32), '#d4a23c', M(0, 0.26, 0));
  b.add(new THREE.BoxGeometry(0.2, 0.012, 0.016), '#7a4a1a', M(0, 0.26, 0.012, 0, 0, 0.6));
  b.add(new THREE.TorusGeometry(0.025, 0.007, 6, 12), '#d4a23c', M(0, 0.4, 0));
  return mesh(b, MAT.copper);
}

function tulipGarden() {
  const b = new Builder();
  b.add(new THREE.BoxGeometry(0.3, 0.05, 0.22), '#6b4528', M(0, 0.025, 0));
  b.add(new THREE.BoxGeometry(0.28, 0.012, 0.2), '#3f6b2a', M(0, 0.055, 0));
  [[-0.09, -0.05], [0, -0.06], [0.09, -0.05], [-0.05, 0.05], [0.05, 0.05]].forEach(([x, z], i) => {
    b.add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), '#4c8b36', M(x, 0.11, z));
    b.add(lathe([[0, 0], [0.025, 0.01], [0.03, 0.04], [0.022, 0.065], [0, 0.055]], 10), ['#c0282d', '#f0a35e', '#c2185b', '#f4b400', '#c0282d'][i], M(x, 0.165, z));
  });
  return mesh(b);
}

function ceramicBowl() {
  const b = new Builder();
  b.add(lathe([[0.0, 0.0], [0.07, 0.0], [0.08, 0.02], [0.17, 0.08], [0.2, 0.13], [0.185, 0.135], [0.15, 0.09], [0.0, 0.07]], 28), (p) => {
    const a = Math.atan2(p.x, p.z);
    if (p.y > 0.08 && Math.abs(Math.sin(a * 5)) > 0.75) return new THREE.Color('#f4f1e8');
    return new THREE.Color(p.y > 0.11 ? '#f4f1e8' : '#2557b8');
  });
  b.add(new THREE.CircleGeometry(0.14, 24), '#1f4aa8', M(0, 0.072, 0, -Math.PI / 2));
  b.add(new THREE.CircleGeometry(0.06, 16), '#f4b400', M(0, 0.073, 0, -Math.PI / 2));
  return mesh(b, MAT.glaze);
}

function copperEwer() {
  const b = new Builder();
  b.add(lathe([[0, 0], [0.06, 0], [0.05, 0.02], [0.11, 0.1], [0.12, 0.17], [0.08, 0.24], [0.035, 0.29], [0.045, 0.34], [0.06, 0.36], [0, 0.36]], 20), '#c4733a');
  b.add(ribbon([V(0.1, 0.12, 0), V(0.18, 0.2, 0), V(0.22, 0.3, 0)], { width: t => 0.025 - t * 0.012, thick: t => 0.025 - t * 0.012, up: () => V(0, 0, 1), seg: 8, ring: 8 }), '#b5652e');
  b.add(new THREE.TorusGeometry(0.08, 0.014, 6, 14, Math.PI * 1.2), '#a65a29', M(-0.1, 0.22, 0, 0, 0, Math.PI * 0.4));
  return mesh(b, MAT.copper);
}

function silkSpool() {
  const g = new THREE.Group();
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 20), PALETTE.walnut, M(0, 0.02, 0));
  b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 20), PALETTE.walnut, M(0, 0.33, 0));
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 10), '#3a2314', M(0, 0.18, 0));
  g.add(mesh(b));
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.27, 24, 1, true), new THREE.MeshStandardMaterial({ map: ikatTexture(), roughness: 0.35, metalness: 0.1 }));
  thread.position.y = 0.175; thread.castShadow = true;
  g.add(thread);
  // a loose strand trailing onto the tile
  const s = new Builder();
  s.add(ribbon([V(0.11, 0.2, 0.02), V(0.2, 0.08, 0.1), V(0.28, 0.01, 0.12)], { width: () => 0.012, thick: () => 0.006, up: () => V(0, 1, 0), seg: 8, ring: 5 }), '#c2185b');
  g.add(mesh(s));
  return g;
}

function turquoiseDome() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.15, 0.16, 0.14, 16), '#d8c39a', M(0, 0.07, 0));
  b.add(new THREE.CylinderGeometry(0.13, 0.15, 0.06, 16), PALETTE.indigo, M(0, 0.17, 0));
  b.add(lathe([[0.13, 0.2], [0.14, 0.26], [0.12, 0.32], [0.07, 0.38], [0.02, 0.41], [0, 0.42]], 20), (p) => (Math.abs(Math.sin(Math.atan2(p.x, p.z) * 8)) > 0.9 ? new THREE.Color('#0e7e83') : new THREE.Color(PALETTE.turquoise)));
  b.add(new THREE.SphereGeometry(0.018, 8, 6), '#f4b400', M(0, 0.44, 0));
  return mesh(b, MAT.glaze);
}

function pomegranateTree() {
  const b = new Builder();
  const r = rand(14);
  b.add(new THREE.CylinderGeometry(0.02, 0.03, 0.2, 8), PALETTE.walnut, M(0, 0.1, 0));
  for (let i = 0; i < 7; i++) b.add(new THREE.IcosahedronGeometry(0.09, 1), mix('#3f7a2c', '#5e9a3a', r()), M((r() - 0.5) * 0.18, 0.25 + r() * 0.1, (r() - 0.5) * 0.18));
  for (let i = 0; i < 6; i++) b.add(new THREE.SphereGeometry(0.03, 8, 6), '#c0282d', M((r() - 0.5) * 0.22, 0.2 + r() * 0.16, 0.08 + r() * 0.04));
  b.add(new THREE.CylinderGeometry(0.08, 0.07, 0.05, 12), '#b5652e', M(0, 0.025, 0));
  return mesh(b);
}

function nonBread() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12), PALETTE.walnutDark, M(0, 0.015, 0));
  // round Samarqand bread standing on a carved stand: thick rim, stamped centre
  b.add(new THREE.TorusGeometry(0.15, 0.05, 10, 26), (p) => mix('#c9822f', '#e8b464', (p.y - 0.15) * 3), M(0, 0.22, 0));
  b.add(new THREE.CylinderGeometry(0.12, 0.12, 0.035, 24), '#e2c08a', M(0, 0.22, 0, Math.PI / 2));
  const r = rand(4);
  for (let i = 0; i < 18; i++) { const a = r() * Math.PI * 2, d = r() * 0.09; b.add(new THREE.SphereGeometry(0.01, 5, 4), '#7a4a1e', M(Math.cos(a) * d, 0.22 + Math.sin(a) * d, 0.02)); }
  return mesh(b);
}

function openBook() {
  const b = new Builder();
  b.add(new THREE.BoxGeometry(0.06, 0.12, 0.06), PALETTE.walnutDark, M(0, 0.06, 0));
  for (const sd of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.2, 0.012, 0.26), PALETTE.indigo, M(sd * 0.1, 0.14, 0, 0, 0, sd * -0.25));
    b.add(new THREE.BoxGeometry(0.18, 0.03, 0.24), '#f4ecd8', M(sd * 0.095, 0.16, 0, 0, 0, sd * -0.22));
  }
  b.add(new THREE.BoxGeometry(0.01, 0.12, 0.004), '#c2185b', M(0.02, 0.1, 0.12));
  return mesh(b);
}

function locomotive() {
  const b = new Builder();
  b.add(new THREE.BoxGeometry(0.42, 0.012, 0.02), '#55565c', M(0, 0.006, -0.06));
  b.add(new THREE.BoxGeometry(0.42, 0.012, 0.02), '#55565c', M(0, 0.006, 0.06));
  b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 14), PALETTE.indigo, M(0.04, 0.1, 0, 0, 0, Math.PI / 2));
  b.add(new THREE.BoxGeometry(0.13, 0.16, 0.14), PALETTE.indigo, M(-0.13, 0.11, 0));
  b.add(new THREE.BoxGeometry(0.15, 0.025, 0.16), '#1a2150', M(-0.13, 0.2, 0));
  b.add(new THREE.CylinderGeometry(0.022, 0.03, 0.08, 8), '#2b2b2e', M(0.12, 0.18, 0));
  for (const x of [-0.13, 0.0, 0.12]) for (const z of [-0.065, 0.065]) b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), '#c99a17', M(x, 0.04, z, Math.PI / 2));
  b.add(new THREE.SphereGeometry(0.02, 8, 6), '#ffd36b', M(0.165, 0.12, 0));
  return mesh(b, vc(0.45, 0.2));
}

function waterWheel() {
  const b = new Builder();
  b.add(new THREE.TorusGeometry(0.15, 0.015, 6, 24), PALETTE.walnut, M(0, 0.18, 0));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.add(new THREE.BoxGeometry(0.012, 0.3, 0.012), PALETTE.walnutLight, M(0, 0.18, 0, 0, 0, a)); b.add(new THREE.BoxGeometry(0.05, 0.04, 0.08), '#2557b8', M(Math.cos(a) * 0.16, 0.18 + Math.sin(a) * 0.16, 0, 0, 0, a)); }
  b.add(new THREE.BoxGeometry(0.4, 0.03, 0.14), PALETTE.turquoise, M(0, 0.015, 0.0));
  return mesh(b);
}

function pylon() {
  const b = new Builder();
  for (const [x, z] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]]) b.add(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), '#6c6f78', M(x * 0.6, 0.21, z * 0.6, z * 0.25, 0, -x * 0.25));
  for (const y of [0.3, 0.4]) b.add(new THREE.BoxGeometry(0.3, 0.012, 0.012), '#6c6f78', M(0, y, 0));
  b.add(new THREE.ConeGeometry(0.025, 0.05, 6), '#f4b400', M(0, 0.45, 0));
  return mesh(b, vc(0.4, 0.5));
}

function newsStack() {
  const b = new Builder();
  for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.26, 0.015, 0.18), i % 2 ? '#efe7d4' : '#e6dcc4', M(0, 0.008 + i * 0.016, 0, 0, i * 0.12, 0));
  b.add(new THREE.BoxGeometry(0.2, 0.002, 0.04), PALETTE.indigo, M(0, 0.073, -0.05, 0, 0.36, 0));
  return mesh(b);
}

function parcel() {
  const b = new Builder();
  b.add(new THREE.BoxGeometry(0.2, 0.13, 0.16), '#c79d66', M(0, 0.065, 0, 0, 0.2, 0));
  b.add(new THREE.BoxGeometry(0.205, 0.135, 0.02), '#7a1145', M(0, 0.065, 0, 0, 0.2, 0));
  b.add(new THREE.BoxGeometry(0.22, 0.012, 0.15), PALETTE.ivory, M(0.02, 0.14, 0.05, 0, -0.3, 0.05));
  b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.01, 12), PALETTE.apricotDeep, M(0.02, 0.15, 0.05));
  return mesh(b);
}

function stamp() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16), '#b3242f', M(0, 0.02, 0));
  b.add(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 10), PALETTE.walnut, M(0, 0.1, 0));
  b.add(new THREE.SphereGeometry(0.05, 12, 10), PALETTE.walnutLight, M(0, 0.18, 0));
  return mesh(b);
}

function gateArch() {
  const b = new Builder();
  const tile = (p: THREE.Vector3) => (Math.abs(Math.sin(p.x * 40) * Math.sin(p.y * 40)) > 0.5 ? new THREE.Color(PALETTE.turquoise) : new THREE.Color('#1c7fa0'));
  b.add(new THREE.BoxGeometry(0.7, 0.5, 0.14), tile, M(0, 0.25, 0));
  b.add(new THREE.BoxGeometry(0.3, 0.38, 0.16), '#3a2314', M(0, 0.19, 0.0));
  b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.16, 16, 1, false, 0, Math.PI), '#3a2314', M(0, 0.38, 0, Math.PI / 2, 0, 0));
  for (const sd of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(0.06, 0.08, 0.62, 12), '#d8c39a', M(sd * 0.38, 0.31, 0));
    b.add(new THREE.SphereGeometry(0.07, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.turquoise, M(sd * 0.38, 0.62, 0));
  }
  b.add(new THREE.BoxGeometry(0.72, 0.05, 0.16), PALETTE.ivory, M(0, 0.52, 0));
  return mesh(b, MAT.glaze);
}

function customsBooth() {
  const b = new Builder();
  b.add(new THREE.BoxGeometry(0.24, 0.3, 0.24), '#d8c39a', M(0, 0.15, 0));
  b.add(new THREE.ConeGeometry(0.22, 0.12, 4), PALETTE.indigo, M(0, 0.36, 0, 0, Math.PI / 4, 0));
  b.add(new THREE.BoxGeometry(0.12, 0.1, 0.01), '#3a2314', M(0, 0.2, 0.125));
  // striped barrier arm
  for (let i = 0; i < 6; i++) b.add(new THREE.BoxGeometry(0.08, 0.025, 0.025), i % 2 ? '#b3242f' : PALETTE.ivory, M(0.18 + i * 0.08, 0.2, 0.1));
  return mesh(b);
}

function choyxonaCorner() {
  const b = new Builder();
  // low tapchan platform with a teapot and two bowls
  b.add(new THREE.BoxGeometry(0.6, 0.08, 0.45), PALETTE.walnut, M(0, 0.04, 0));
  b.add(new THREE.BoxGeometry(0.62, 0.02, 0.47), '#c2185b', M(0, 0.09, 0));
  b.add(lathe([[0, 0], [0.06, 0], [0.08, 0.04], [0.07, 0.08], [0.03, 0.1], [0.0, 0.11]], 16), '#2557b8', M(0, 0.1, 0));
  b.add(ribbon([V(0.06, 0.13, 0), V(0.12, 0.17, 0), V(0.14, 0.2, 0)], { width: () => 0.012, thick: () => 0.012, up: () => V(0, 0, 1), seg: 6, ring: 6 }), '#2557b8');
  for (const x of [-0.18, 0.2]) b.add(lathe([[0, 0], [0.025, 0], [0.05, 0.04], [0.045, 0.045], [0.0, 0.01]], 14), '#f4f1e8', M(x, 0.1, 0.1));
  return mesh(b, MAT.glaze);
}

function guardPost() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.04, 0.05, 0.4, 10), '#d8c39a', M(0, 0.2, 0));
  b.add(new THREE.BoxGeometry(0.22, 0.14, 0.03), '#b3242f', M(0, 0.4, 0));
  b.add(new THREE.ConeGeometry(0.05, 0.08, 3), PALETTE.ivory, M(0, 0.4, 0.02, Math.PI / 2, 0, -Math.PI / 2));
  return mesh(b);
}

/** Prop for a space, in tile-local coordinates, or null. Property/station/utility props sit at the inner-left of the band. */
export function landmarkFor(id: number): THREE.Object3D | null {
  const t = TILES[id];
  const g = new THREE.Group();
  let m: THREE.Object3D | null = null;
  if (t.kind === 'property') m = ({ A: carvedColumn, B: feltYurt, C: ceramicBowl, D: copperEwer, E: silkSpool, F: brassAstrolabe, G: turquoiseDome, H: pomegranateTree, I: nonBread, J: tulipGarden, K: openBook } as const)[t.set!]();
  else if (t.kind === 'station') m = locomotive();
  else if (t.kind === 'utility') m = id === WATER_TILE ? waterWheel() : pylon();
  else if (t.kind === 'news') m = newsStack();
  else if (t.kind === 'post') m = parcel();
  else if (t.kind === 'tax') m = stamp();
  if (m) {
    if (t.kind === 'property' || t.kind === 'station' || t.kind === 'utility') { m.position.set(-0.3, 0, -0.66); }
    else m.position.set(0.28, 0, -0.62);
    g.add(m);
    return g;
  }
  // corners: diagonal props near the outer corner
  if (t.kind === 'gate') { m = gateArch(); m.position.set(0.5, 0, 0.5); m.rotation.y = Math.PI / 4; }
  if (t.kind === 'customs') { m = customsBooth(); m.position.set(0.6, 0, 0.6); m.rotation.y = Math.PI / 4; }
  if (t.kind === 'break') { m = choyxonaCorner(); m.position.set(0.5, 0, 0.5); m.rotation.y = Math.PI / 4; }
  if (t.kind === 'toCustoms') { m = guardPost(); m.position.set(0.6, 0, 0.6); m.rotation.y = Math.PI / 4; }
  if (m) g.add(m);
  return g;
}
