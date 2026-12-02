// Development view: every piece from front, three-quarter and side, for checking the sculpts.
import { Canvas } from '@react-three/fiber';
import { useMemo } from 'react';
import { makePiece } from './three/figures.ts';
import type { PieceId } from '../shared/pieces.ts';

const IDS: PieceId[] = ['friend1', 'friend2', 'friend3', 'friend4', 'teapot', 'rook'];

function Piece({ id, x, z, rot }: { id: PieceId; x: number; z: number; rot: number }) {
  const obj = useMemo(() => makePiece(id), [id]);
  return <primitive object={obj} position={[x, 0, z]} rotation={[0, rot, 0]} />;
}

export function Lab() {
  const p = new URLSearchParams(location.search);
  const only = p.get('only') as PieceId | null;
  const ids = only ? [only] : IDS.slice(0, 4);
  const rots = [0, -0.75, -1.5708];
  const close = p.has('face');
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#cfc6b4' }}>
      <Canvas camera={close ? { position: [0, 0.5, 1.3], fov: 22 } : { position: [0, 0.35, 3.2], fov: 30 }} onCreated={({ camera }) => camera.lookAt(0, close ? 0.49 : 0.3, 0)}>
        <ambientLight intensity={0.8} />
        <directionalLight position={[2, 4, 3]} intensity={2.2} />
        <directionalLight position={[-3, 2, 1]} intensity={0.7} color="#ffd9b0" />
        {ids.map((id, i) => rots.map((r, j) => (
          <Piece key={`${id}${j}`} id={id} x={close ? (j - 1) * 0.28 : (j - 1) * 0.42 + (i - (ids.length - 1) / 2) * 1.35 * (only ? 0 : 1)} z={0} rot={r} />
        )))}
      </Canvas>
    </div>
  );
}
