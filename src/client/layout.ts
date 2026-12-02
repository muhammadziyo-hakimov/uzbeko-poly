// Board geometry shared by the 3D scene and the board painter. Tile 00 sits at the near-right corner;
// IDs increase clockwise when seen from above (right-to-left along the near edge, then up the left side...).
import { SIDE_TILES, CUSTOMS_TILE } from '../shared/board.ts';

const N = SIDE_TILES - 1; // regular spaces between two corners
export const TW = 1; // regular tile width
export const TD = 1.6; // tile depth = corner size
export const SIDE = N * TW + 2 * TD; // 14.2 for 48 spaces
export const HALF = SIDE / 2;

export interface TileXf { x: number; z: number; rot: number; side: number; corner: boolean; w: number; d: number }

export function tileXf(id: number): TileXf {
  const side = Math.floor(id / SIDE_TILES), k = id % SIDE_TILES;
  const rot = -side * Math.PI / 2;
  if (k === 0) {
    const c = HALF - TD / 2;
    const xz: [number, number][] = [[c, c], [-c, c], [-c, -c], [c, -c]];
    return { x: xz[side][0], z: xz[side][1], rot, side, corner: true, w: TD, d: TD };
  }
  const along = HALF - TD - (k - 0.5) * TW, edge = HALF - TD / 2;
  const p: [number, number][] = [[along, edge], [-edge, along], [-along, -edge], [edge, -along]];
  return { x: p[side][0], z: p[side][1], rot, side, corner: false, w: TW, d: TD };
}

/** Local tile coordinates (lx along the edge, lz from inner edge -d/2 to outer edge +d/2) to world x/z. */
export function toWorld(t: TileXf, lx: number, lz: number): [number, number] {
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  return [t.x + lx * c + lz * s, t.z - lx * s + lz * c];
}

/** Which tile is under a world point on the board top (null for the centre area). */
export function tileAt(x: number, z: number): number | null {
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) return null;
  const inner = HALF - TD;
  if (Math.abs(x) <= inner && Math.abs(z) <= inner) return null;
  const k = (v: number) => Math.min(N, Math.max(1, Math.floor(v / TW) + 1));
  const S = SIDE_TILES;
  if (z > inner) { if (x > inner) return 0; if (x < -inner) return S; return k(inner - x); }
  if (z < -inner) { if (x < -inner) return 2 * S; if (x > inner) return 3 * S; return 2 * S + k(x + inner); }
  if (x < -inner) return S + k(inner - z);
  return 3 * S + k(z + inner);
}

/** Standing spot for the n-th piece on a tile. Detained pieces stand inside the Customs courtyard. */
export function slot(tile: number, n: number, detained = false): [number, number] {
  const t = tileXf(tile);
  if (t.corner) {
    const inward = [-Math.sign(t.x), -Math.sign(t.z)];
    if (tile === CUSTOMS_TILE && detained) {
      const o = [[0.15, 0.15], [0.45, 0.15], [0.15, 0.45], [0.45, 0.45], [0.3, 0.3], [0.6, 0.3]][n % 6];
      return [t.x + inward[0] * o[0], t.z + inward[1] * o[1]];
    }
    const o = [[-0.45, -0.1], [-0.1, -0.45], [-0.5, 0.3], [0.3, -0.5], [-0.15, 0.15], [0.15, -0.15]][n % 6];
    return [t.x + inward[0] * o[0], t.z + inward[1] * o[1]];
  }
  const o = [[-0.27, 0.12], [0.27, 0.12], [0, 0.32], [-0.27, 0.52], [0.27, 0.52], [0, 0.0]][n % 6];
  return toWorld(t, o[0], o[1]);
}

/** Bench seats around the centre choyxona where seated players wait in the lobby. */
export const BENCH_SEATS: [number, number, number][] = [
  [-1.25, 2.05, 0], [0, 2.05, 0], [1.25, 2.05, 0], [-1.25, -2.05, Math.PI], [0, -2.05, Math.PI], [1.25, -2.05, Math.PI],
];
