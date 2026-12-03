// The single interactive 3D world shared by the welcome scene, the lobby and the board.
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Html, PerformanceMonitor } from '@react-three/drei';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useStore, onEvents } from '../store.ts';
import { TILES, SETS, DEEDS, wrap, CUSTOMS_TILE } from '../../shared/board.ts';
import { PIECE_BY_ID } from '../../shared/pieces.ts';
import type { PublicPlayer } from '../../shared/engine.ts';
import { STEP_MS, JUMP_MS } from '../../shared/timing.ts';
import { HALF, SIDE, tileXf, toWorld, tileAt, slot, BENCH_SEATS } from '../layout.ts';
import { paintBoard, loadFonts, DISPLAY_FONT, UI_FONT } from './boardPaint.ts';
import { woodTexture, glazeTexture, awningTexture, diceFace, PALETTE, canvasTex, noise, ikatTexture } from './textures.ts';
import { landmarkFor } from './landmarks.ts';
import { makePiece, HEAD_HEIGHT } from './figures.ts';
import { Builder, M, lathe, rand, mix } from './geo.ts';

const RIM = 0.55;
/** How far the lid is open (0..1); tall scenery pops up from the board as it opens. */
let lidOpen = 1;
function usePopUp() {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => { if (ref.current) ref.current.scale.y = Math.max(0.001, THREE.MathUtils.smootherstep(lidOpen, 0.25, 1)); });
  return ref;
}
/** Test hook: freeze the opening at a given second (?introT=1.5) when localStorage mm:test is "1". */
const INTRO_T = (() => { try { if (localStorage.getItem('mm:test') !== '1') return null; const v = new URLSearchParams(location.search).get('introT'); return v === null ? null : Number(v); } catch { return null; } })();
const BOX = SIDE + RIM * 2;
const TABLE_Y = -0.5;

export function World() {
  const low = useStore(s => s.prefs.lowDetail);
  const [slow, setSlow] = useState(false); // a device that keeps dropping frames draws at 1× pixels for the rest of the visit
  return (
    <Canvas
      className="world"
      shadows={!low}
      dpr={low || slow ? 1 : [1, Math.min(1.75, window.devicePixelRatio)]}
      gl={{ antialias: !low, powerPreference: 'high-performance' }}
      camera={{ fov: 40, near: 0.1, far: 200, position: [0, 2.5, 16] }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; }}
    >
      <PerformanceMonitor onDecline={() => setSlow(true)} />
      <Suspense fallback={null}>
        <Scene />
      </Suspense>
    </Canvas>
  );
}

function Scene() {
  const low = useStore(s => s.prefs.lowDetail);
  const [boardTex, setBoardTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let alive = true;
    loadFonts().then(() => { if (alive) setBoardTex(paintBoard(low ? 2048 : 4096)); });
    return () => { alive = false; };
  }, [low]);
  return (
    <>
      <color attach="background" args={['#2a2550']} />
      <fog attach="fog" args={['#3a2f55', 30, 70]} />
      <Lights low={low} />
      <Sky />
      {low ? <mesh rotation-x={-Math.PI / 2} position-y={-2.4}><planeGeometry args={[80, 80]} /><meshBasicMaterial color="#6e4a33" /></mesh> : <Courtyard />}
      <Table low={low} />
      <GameBox />
      {boardTex && <BoardTop tex={boardTex} />}
      <Landmarks />
      <Awnings />
      <Upgrades />
      <Pavilion low={low} />
      <Decks />
      <Dice />
      <Pieces />
      <TileHighlight />
      <CameraRig />
    </>
  );
}

function Lights({ low }: { low: boolean }) {
  return (
    <>
      <hemisphereLight args={['#8fa0e0', '#7a4a2a', 0.85]} />
      <ambientLight intensity={0.25} color="#ffe2c4" />
      <directionalLight
        position={[9, 16, 7]} intensity={2.3} color="#ffd6a6" castShadow={!low}
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-11} shadow-camera-right={11} shadow-camera-top={11} shadow-camera-bottom={-11} shadow-bias={-0.0004}
      />
      <directionalLight position={[-10, 6, -4]} intensity={0.5} color="#9fb4ff" />
      <pointLight position={[0, 2.4, 0]} intensity={6} distance={7} color="#ffb766" />
    </>
  );
}

function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#1c2052') }, mid: { value: new THREE.Color('#6a4f86') }, bottom: { value: new THREE.Color('#f0a35e') } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.05 ? mix(mid, top, smoothstep(0.05, 0.6, h)) : mix(bottom, mid, smoothstep(-0.25, 0.05, h)); gl_FragColor = vec4(c,1.0); }',
  }), []);
  return <mesh material={mat}><sphereGeometry args={[90, 32, 16]} /></mesh>;
}

function Courtyard() {
  // brick ground, low arcaded walls, string lights: only visible in orbit view
  const ground = useMemo(() => canvasTex('brick', 512, 512, (c, w, h) => {
    c.fillStyle = '#7d5a43'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 64) {
      c.fillStyle = ['#a0694a', '#93603f', '#a87656', '#8c5a3c'][(x / 64 + y / 32) % 4];
      c.fillRect(x + ((y / 32) % 2) * 32 + 2, y + 2, 60, 28);
    }
    noise(c, w, h, 18, 7);
  }, [14, 14]), []);
  const wall = useMemo(() => canvasTex('wall', 512, 256, (c, w, h) => {
    c.fillStyle = '#d9c3a0'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = i * 128 + 64;
      c.fillStyle = '#4a3a6a'; c.beginPath(); c.moveTo(x - 40, h); c.lineTo(x - 40, 110); c.quadraticCurveTo(x, 40, x + 40, 110); c.lineTo(x + 40, h); c.fill();
      c.strokeStyle = PALETTE.turquoise; c.lineWidth = 8; c.beginPath(); c.moveTo(x - 48, h); c.lineTo(x - 48, 106); c.quadraticCurveTo(x, 28, x + 48, 106); c.lineTo(x + 48, h); c.stroke();
    }
    c.fillStyle = PALETTE.indigo; c.fillRect(0, 0, w, 18);
    noise(c, w, h, 14, 8);
  }, [3, 1]), []);
  const lights = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (const z of [-9]) for (let i = 0; i <= 24; i++) { const x = -20 + i * (40 / 24); pts.push(new THREE.Vector3(x, 6.5 - Math.cos((x / 20) * Math.PI / 2) * 1.5 - 0.2, z)); }
    return pts;
  }, []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-2.4} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial map={ground} roughness={0.95} />
      </mesh>
      {[0, 1, 2, 3].map(i => (
        <mesh key={i} position={[Math.sin(i * Math.PI / 2) * 24, 1.6, Math.cos(i * Math.PI / 2) * 24]} rotation-y={i * Math.PI / 2 + Math.PI}>
          <planeGeometry args={[48, 8]} />
          <meshStandardMaterial map={wall} roughness={1} />
        </mesh>
      ))}
      {lights.map((p, i) => (
        <mesh key={i} position={p}><sphereGeometry args={[0.09, 8, 6]} /><meshBasicMaterial color={i % 3 ? '#ffd27a' : '#ff9e5a'} /></mesh>
      ))}
      <Cushions />
    </group>
  );
}

function Cushions() {
  const ikat = useMemo(() => { const t = ikatTexture().clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1); t.needsUpdate = true; return t; }, []);
  return (
    <group>
      {[0, 1, 2, 3].map(i => (
        <mesh key={i} position={[Math.sin(i * Math.PI / 2) * 12.6, -1.9, Math.cos(i * Math.PI / 2) * 12.6]} rotation-y={i * Math.PI / 2} castShadow>
          <boxGeometry args={[14, 0.35, 1.8]} />
          <meshStandardMaterial map={ikat} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

function Table({ low }: { low: boolean }) {
  const wood = useMemo(() => { const t = woodTexture('table', '#6e4428', '#3a2314', 3); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t; }, []);
  return (
    <group position-y={TABLE_Y}>
      <mesh position-y={-0.25} receiveShadow>
        <boxGeometry args={[22, 0.5, 22]} />
        <meshStandardMaterial map={wood} roughness={0.55} />
      </mesh>
      {!low && [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
        <mesh key={i} position={[x * 10, -1.2, z * 10]}><cylinderGeometry args={[0.6, 0.45, 1.6, 12]} /><meshStandardMaterial color="#4a2d1a" roughness={0.6} /></mesh>
      ))}
      {!low && <TeaSet />}
    </group>
  );
}

function TeaSet() {
  const geo = useMemo(() => {
    const b = new Builder();
    b.add(new THREE.CylinderGeometry(1.2, 1.2, 0.05, 32), '#c99a17', M(0, 0.03, 0));
    b.add(lathe([[0, 0], [0.4, 0], [0.55, 0.3], [0.5, 0.55], [0.25, 0.7], [0.12, 0.85], [0, 0.88]], 24), (p) => (Math.sin(Math.atan2(p.x, p.z) * 6) > 0.4 && p.y > 0.2 && p.y < 0.5 ? new THREE.Color('#2557b8') : new THREE.Color('#f4f1e8')), M(0, 0.05, 0));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; b.add(lathe([[0, 0], [0.12, 0], [0.24, 0.18], [0.22, 0.19], [0, 0.04]], 18), '#f4f1e8', M(Math.cos(a) * 0.85, 0.05, Math.sin(a) * 0.85)); }
    return b.build();
  }, []);
  return <mesh geometry={geo} position={[-9.4, 0, -8.6]} castShadow><meshPhysicalMaterial vertexColors roughness={0.2} clearcoat={1} /></mesh>;
}

// ------------------------------------------------------------------ box, lid, board
function GameBox() {
  const wood = useMemo(() => woodTexture('box', '#5b3a22', '#2c190c', 11), []);
  const glaze = useMemo(() => { const t = glazeTexture().clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(26, 1); t.needsUpdate = true; return t; }, []);
  const lidTop = useMemo(() => canvasTex('lidTop', 1024, 1024, (c, w) => {
    c.drawImage((woodTexture('box', '#5b3a22', '#2c190c', 11).image as HTMLCanvasElement), 0, 0, w, w);
    c.strokeStyle = '#c99a17'; c.lineWidth = 14; c.strokeRect(50, 50, w - 100, w - 100);
    c.lineWidth = 4; c.strokeRect(80, 80, w - 160, w - 160);
    c.fillStyle = PALETTE.turquoise;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; c.beginPath(); c.arc(w / 2 + Math.cos(a) * 170, w / 2 + Math.sin(a) * 170, 26, 0, 7); c.fill(); }
    c.fillStyle = '#f4ecd8'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 96px ${DISPLAY_FONT}`; c.fillText('Mahalla', w / 2, w / 2 - 50);
    c.fillText('Maydoni', w / 2, w / 2 + 60);
    c.font = `600 28px ${UI_FONT}`; c.fillStyle = '#f0a35e'; c.fillText('A TABLE FOR FRIENDS', w / 2, w / 2 + 150);
  }), []);
  const lidInside = useMemo(() => canvasTex('lidInside', 1024, 1024, (c, w) => {
    c.fillStyle = PALETTE.ivory; c.fillRect(0, 0, w, w);
    const g = glazeTexture().image as HTMLCanvasElement;
    for (let i = 0; i < 8; i++) { c.drawImage(g, i * 128, 0, 128, 32, i * 128, 0, 128, 64); c.drawImage(g, i * 128, 0, 128, 32, i * 128, w - 64, 128, 64); }
    c.save(); c.translate(w / 2, w / 2);
    c.fillStyle = PALETTE.indigo; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 110px ${DISPLAY_FONT}`; c.fillText('Mahalla', 0, -90); c.fillText('Maydoni', 0, 40);
    c.font = `600 30px ${UI_FONT}`; c.fillStyle = PALETTE.apricotDeep;
    const names = Object.values(SETS).map(s => s.district.toUpperCase());
    [names.slice(0, 4), names.slice(4, 8), names.slice(8)].forEach((row, i) => c.fillText(row.join(' · '), 0, 150 + i * 44, w - 140));
    c.restore();
    noise(c, w, w, 10, 31);
  }), []);
  const lid = useRef<THREE.Group>(null);
  const t0 = useRef<number | null>(null);
  useFrame((st) => {
    const { introDone, prefs } = useStore.getState();
    if (!lid.current) return;
    let open = 1;
    if (!introDone && !prefs.reducedMotion) {
      if (t0.current === null) t0.current = st.clock.elapsedTime;
      const t = INTRO_T ?? st.clock.elapsedTime - t0.current;
      open = THREE.MathUtils.smootherstep(t, 0.7, 2.8);
    }
    lidOpen = open;
    lid.current.rotation.x = -1.95 * open;
    lid.current.position.y = 0.06 + Math.sin(open * Math.PI) * 0.6;
  });
  const sides = [0, 1, 2, 3];
  return (
    <group>
      {/* base walls with a glazed tile rim */}
      {sides.map(i => (
        <group key={i} rotation-y={(i * Math.PI) / 2}>
          <mesh position={[0, -0.22, BOX / 2 - RIM / 2]} castShadow receiveShadow>
            <boxGeometry args={[BOX, 0.56, RIM]} />
            <meshStandardMaterial map={wood} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.065, BOX / 2 - RIM / 2]} rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[BOX - RIM * 0.15, RIM * 0.86]} />
            <meshPhysicalMaterial map={glaze} roughness={0.15} clearcoat={1} />
          </mesh>
        </group>
      ))}
      <mesh position-y={-0.26} receiveShadow><boxGeometry args={[SIDE + 0.02, 0.5, SIDE + 0.02]} /><meshStandardMaterial color="#3a2314" /></mesh>
      {/* hinged lid at the far edge */}
      <group ref={lid} position={[0, 0.06, -BOX / 2]}>
        <mesh position={[0, 0.17, BOX / 2]} castShadow>
          <boxGeometry args={[BOX, 0.34, BOX]} />
          <meshStandardMaterial attach="material-0" map={wood} />
          <meshStandardMaterial attach="material-1" map={wood} />
          <meshStandardMaterial attach="material-2" map={lidTop} roughness={0.45} />
          <meshStandardMaterial attach="material-3" map={lidInside} roughness={0.8} />
          <meshStandardMaterial attach="material-4" map={wood} />
          <meshStandardMaterial attach="material-5" map={wood} />
        </mesh>
      </group>
    </group>
  );
}

function BoardTop({ tex }: { tex: THREE.Texture }) {
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const id = tileAt(e.point.x, e.point.z);
    if (useStore.getState().hoverTile !== id) useStore.setState({ hoverTile: id });
    document.body.style.cursor = id === null ? '' : 'pointer';
  };
  return (
    <mesh
      rotation-x={-Math.PI / 2} position-y={0.001} receiveShadow
      onPointerMove={onMove}
      onPointerOut={() => { useStore.setState({ hoverTile: null }); document.body.style.cursor = ''; }}
      onClick={(e) => { e.stopPropagation(); if (e.delta > 6) return; const id = tileAt(e.point.x, e.point.z); if (id !== null) useStore.setState({ deed: id }); }}
    >
      <planeGeometry args={[SIDE, SIDE]} />
      <meshStandardMaterial map={tex} roughness={0.85} />
    </mesh>
  );
}

function placeOnTile(obj: THREE.Object3D, id: number) {
  const t = tileXf(id);
  obj.position.set(t.x, 0, t.z);
  obj.rotation.y = t.rot;
}

function Landmarks() {
  const pop = usePopUp();
  const group = useMemo(() => {
    const g = new THREE.Group();
    for (const t of TILES) {
      const l = landmarkFor(t.id);
      if (!l) continue;
      placeOnTile(l, t.id);
      g.add(l);
    }
    return g;
  }, []);
  return <group ref={pop}><primitive object={group} /></group>;
}

const DEED_SET = new Set(DEEDS);

function Awnings() {
  const props = useStore(s => s.state?.props);
  const players = useStore(s => s.state?.players);
  const geo = useMemo(() => new THREE.BoxGeometry(0.92, 0.012, 0.17), []);
  const posts = useMemo(() => new THREE.CylinderGeometry(0.008, 0.008, 0.16, 5), []);
  return (
    <group>
      {DEEDS.map(id => {
        const owner = props?.[id]?.owner ? players?.find(p => p.id === props[id].owner) : null;
        const info = owner ? PIECE_BY_ID[owner.piece] : null;
        const t = tileXf(id);
        const mortgaged = !!props?.[id]?.mortgaged;
        return (
          <group key={id} position={[t.x, 0, t.z]} rotation-y={t.rot}>
            <mesh geometry={geo} position={[0, 0.15, -0.47]} rotation-x={0.55} castShadow>
              <meshStandardMaterial map={awningTexture(info?.color ?? null, info?.symbol ?? null)} roughness={0.8} color={mortgaged ? '#888' : '#fff'} />
            </mesh>
            {[-0.44, 0.44].map(x => <mesh key={x} geometry={posts} position={[x, 0.08, -0.41]}><meshStandardMaterial color="#5b3a22" /></mesh>)}
          </group>
        );
      })}
    </group>
  );
}

// Market stalls (levels 1-4, instanced) and covered bazaar halls (level 5) rising from the colour band.
const STALL_MAX = TILES.filter(t => t.kind === 'property').length * 4;
function Upgrades() {
  const props = useStore(s => s.state?.props);
  const body = useRef<THREE.InstancedMesh>(null);
  const roof = useRef<THREE.InstancedMesh>(null);
  const rise = useRef(new Map<number, { level: number; at: number }>());
  const clock = useThree(s => s.clock);
  const geos = useMemo(() => ({ body: new THREE.BoxGeometry(0.11, 0.09, 0.12), roof: new THREE.ConeGeometry(0.095, 0.08, 4, 1) }), []);
  useEffect(() => {
    if (!props) return;
    for (const id of DEEDS) {
      const prev = rise.current.get(id);
      const lv = props[id]?.level ?? 0;
      if (!prev) rise.current.set(id, { level: lv, at: -10 });
      else if (prev.level !== lv) rise.current.set(id, { level: lv, at: lv > prev.level ? clock.elapsedTime : -10 });
    }
  }, [props, clock]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    if (!body.current || !roof.current || !props) return;
    const reduced = useStore.getState().prefs.reducedMotion;
    let n = 0;
    for (const id of DEEDS) {
      const t = TILES[id];
      if (t.kind !== 'property') continue;
      const lv = props[id]?.level ?? 0;
      if (lv < 1 || lv > 4) continue;
      const r = rise.current.get(id);
      const tx = tileXf(id);
      for (let i = 0; i < lv; i++) {
        const fresh = r && i === lv - 1 && !reduced ? Math.min(1, (clock.elapsedTime - r.at) / 0.6) : 1;
        const s = THREE.MathUtils.smootherstep(fresh, 0, 1);
        const [x, z] = toWorld(tx, -0.02 + i * 0.14, -0.68);
        m.compose(new THREE.Vector3(x, 0.045 * s, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tx.rot), new THREE.Vector3(1, Math.max(0.001, s), 1));
        body.current.setMatrixAt(n, m);
        body.current.setColorAt(n, col.set(i % 2 ? '#f4ecd8' : '#e8d5ae'));
        m.compose(new THREE.Vector3(x, (0.09 + 0.04) * s, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tx.rot + Math.PI / 4), new THREE.Vector3(1, Math.max(0.001, s), 1));
        roof.current.setMatrixAt(n, m);
        roof.current.setColorAt(n, col.set(SETS[t.set!].color));
        n++;
      }
    }
    body.current.count = n; roof.current.count = n;
    body.current.instanceMatrix.needsUpdate = true; roof.current.instanceMatrix.needsUpdate = true;
    if (body.current.instanceColor) body.current.instanceColor.needsUpdate = true;
    if (roof.current.instanceColor) roof.current.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={body} args={[geos.body, undefined, STALL_MAX]} castShadow frustumCulled={false}><meshStandardMaterial roughness={0.7} /></instancedMesh>
      <instancedMesh ref={roof} args={[geos.roof, undefined, STALL_MAX]} castShadow frustumCulled={false}><meshStandardMaterial roughness={0.6} /></instancedMesh>
      {DEEDS.filter(id => TILES[id].kind === 'property' && props?.[id]?.level === 5).map(id => <Hall key={id} id={id} />)}
    </group>
  );
}

function Hall({ id }: { id: number }) {
  const ref = useRef<THREE.Group>(null);
  const born = useRef<number | null>(null);
  const geo = useMemo(() => {
    const b = new Builder();
    const c = SETS[TILES[id].set!].color;
    b.add(new THREE.BoxGeometry(0.56, 0.13, 0.22), '#efe2c4', M(0, 0.065, 0));
    for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.08, 0.08, 0.01), '#5b3a22', M(-0.2 + i * 0.133, 0.05, 0.111));
    b.add(new THREE.BoxGeometry(0.6, 0.025, 0.26), c, M(0, 0.14, 0));
    for (const x of [-0.17, 0, 0.17]) b.add(new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.turquoise, M(x, 0.15, 0));
    return b.build();
  }, [id]);
  const t = tileXf(id);
  const [x, z] = toWorld(t, 0.18, -0.67);
  useFrame((st) => {
    if (!ref.current) return;
    if (born.current === null) born.current = st.clock.elapsedTime;
    const k = useStore.getState().prefs.reducedMotion ? 1 : Math.min(1, (st.clock.elapsedTime - born.current) / 0.7);
    ref.current.scale.y = Math.max(0.001, THREE.MathUtils.smootherstep(k, 0, 1));
  });
  return <group ref={ref} position={[x, 0, z]} rotation-y={t.rot}><mesh geometry={geo} castShadow><meshPhysicalMaterial vertexColors roughness={0.35} clearcoat={0.6} /></mesh></group>;
}

// ------------------------------------------------------------------ centre choyxona
function Pavilion({ low }: { low: boolean }) {
  const { frame, leaves, grapes } = useMemo(() => {
    const b = new Builder();
    const wood = (p: THREE.Vector3) => mix('#7a4a2a', '#4a2d1a', (Math.sin(p.y * 60) + 1) / 4);
    // raised tapchan deck with a suzani-red cover
    b.add(new THREE.BoxGeometry(3.1, 0.14, 1.9), PALETTE.walnut, M(0, 0.07, 0));
    b.add(new THREE.BoxGeometry(2.6, 0.05, 1.5), '#a3242f', M(0, 0.165, 0));
    b.add(new THREE.BoxGeometry(2.2, 0.052, 1.1), PALETTE.ivory, M(0, 0.17, 0));
    // carved columns
    for (const x of [-1.45, 0, 1.45]) for (const z of [-0.85, 0.85]) {
      b.add(lathe([[0.09, 0], [0.11, 0.05], [0.06, 0.12], [0.05, 1.1], [0.08, 1.16], [0.06, 1.22], [0.14, 1.3], [0, 1.3]], 14), wood, M(x, 0.14, z));
    }
    // beams and trellis slats
    for (const z of [-0.85, 0.85]) b.add(new THREE.BoxGeometry(3.3, 0.08, 0.1), PALETTE.walnutDark, M(0, 1.48, z));
    for (let i = 0; i < 9; i++) b.add(new THREE.BoxGeometry(0.05, 0.05, 2.2), PALETTE.walnut, M(-1.6 + i * 0.4, 1.55, 0));
    // low table with a teapot and bowls
    b.add(new THREE.BoxGeometry(0.9, 0.05, 0.55), PALETTE.walnutLight, M(0, 0.36, 0));
    for (const [x, z] of [[-0.38, -0.22], [0.38, -0.22], [-0.38, 0.22], [0.38, 0.22]]) b.add(new THREE.BoxGeometry(0.05, 0.18, 0.05), PALETTE.walnutDark, M(x, 0.26, z));
    b.add(lathe([[0, 0], [0.08, 0], [0.12, 0.06], [0.1, 0.12], [0.04, 0.15], [0, 0.16]], 16), '#2557b8', M(0, 0.385, 0));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.6; b.add(lathe([[0, 0], [0.03, 0], [0.06, 0.04], [0.055, 0.045], [0, 0.01]], 12), '#f4f1e8', M(Math.cos(a) * 0.25, 0.385, Math.sin(a) * 0.16)); }
    // benches where seated players wait
    for (const z of [-2.05, 2.05]) {
      b.add(new THREE.BoxGeometry(3.6, 0.07, 0.5), '#8a5a35', M(0, 0.12, z));
      for (const x of [-1.6, 0, 1.6]) b.add(new THREE.BoxGeometry(0.1, 0.1, 0.42), PALETTE.walnutDark, M(x, 0.04, z));
      b.add(new THREE.BoxGeometry(3.5, 0.02, 0.45), '#1aa3a6', M(0, 0.165, z));
    }
    const r = rand(77);
    const leafG = new THREE.Group();
    const lb = new Builder();
    const gb = new Builder();
    const leaf = new THREE.CircleGeometry(0.13, 5);
    const n = low ? 70 : 220;
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * 3.4, z = (r() - 0.5) * 2.2;
      lb.add(leaf.clone(), mix('#3f7a2c', '#7aa83a', r()), M(x, 1.6 + r() * 0.12, z, -Math.PI / 2 + (r() - 0.5) * 0.8, r() * 6, 0));
    }
    for (let i = 0; i < (low ? 8 : 18); i++) {
      const x = (r() - 0.5) * 3.0, z = (r() - 0.5) * 1.8;
      for (let k = 0; k < 7; k++) gb.add(new THREE.SphereGeometry(0.035, 6, 5), mix('#4b1e5a', '#7b3a8a', r()), M(x + (r() - 0.5) * 0.08, 1.48 - k * 0.025 - r() * 0.05, z + (r() - 0.5) * 0.08));
    }
    leafG.add(new THREE.Mesh(lb.build(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })));
    return { frame: b.build(), leaves: leafG, grapes: gb.build() };
  }, [low]);
  const pop = usePopUp();
  return (
    <group ref={pop}>
      <mesh geometry={frame} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.6} /></mesh>
      <primitive object={leaves} />
      <mesh geometry={grapes}><meshPhysicalMaterial vertexColors roughness={0.25} clearcoat={0.8} /></mesh>
      {[-1, 1].map(x => (
        <mesh key={x} position={[x * 1.2, 1.25, 0]}><sphereGeometry args={[0.07, 10, 8]} /><meshBasicMaterial color="#ffcf7a" /></mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ card decks
function deckTex(deck: 'news' | 'post') {
  return canvasTex(`deck:${deck}`, 256, 180, (c, w, h) => {
    c.fillStyle = deck === 'news' ? PALETTE.indigo : PALETTE.apricotDeep; c.fillRect(0, 0, w, h);
    c.strokeStyle = PALETTE.ivory; c.lineWidth = 6; c.strokeRect(10, 10, w - 20, h - 20);
    c.fillStyle = PALETTE.ivory; c.textAlign = 'center';
    c.font = `700 30px ${DISPLAY_FONT}`; c.fillText(deck === 'news' ? 'Mahalla' : 'Silk Road', w / 2, h / 2 - 6);
    c.fillText(deck === 'news' ? 'News' : 'Post', w / 2, h / 2 + 30);
  });
}

function Decks() {
  const counts = useStore(s => s.state?.decks);
  const drawn = useRef<THREE.Mesh>(null);
  const anim = useRef<{ deck: 'news' | 'post'; t0: number } | null>(null);
  const clock = useThree(s => s.clock);
  useEffect(() => onEvents((ev) => {
    const c = ev.find(e => e.t === 'card');
    if (c && c.t === 'card' && !useStore.getState().prefs.reducedMotion) anim.current = { deck: c.deck, t0: clock.elapsedTime };
  }), [clock]);
  const spots = { news: { x: -2.9, z: 0.2, rot: Math.PI / 2 }, post: { x: 2.9, z: -0.2, rot: -Math.PI / 2 } } as const;
  useFrame(() => {
    const d = drawn.current;
    if (!d) return;
    const a = anim.current;
    if (!a) { d.visible = false; return; }
    const t = (clock.elapsedTime - a.t0) / 1.3;
    if (t > 1) { anim.current = null; d.visible = false; return; }
    const s = spots[a.deck];
    d.visible = true;
    (d.material as THREE.MeshStandardMaterial).map = deckTex(a.deck);
    d.position.set(s.x * (1 - t * 0.6), 0.2 + Math.sin(t * Math.PI) * 1.6, s.z + t * 1.2);
    d.rotation.set(-Math.PI / 2 + t * Math.PI, 0, s.rot);
  });
  return (
    <group>
      {(['news', 'post'] as const).map(k => {
        const n = counts ? Math.max(1, counts[k].draw) : 8;
        const s = spots[k];
        return (
          <group key={k} position={[s.x, 0, s.z]} rotation-y={s.rot}>
            <mesh position-y={n * 0.012 / 2} castShadow><boxGeometry args={[1.1, n * 0.012, 0.76]} /><meshStandardMaterial color="#efe6cf" /></mesh>
            <mesh position-y={n * 0.012 + 0.002} rotation-x={-Math.PI / 2}><planeGeometry args={[1.1, 0.76]} /><meshStandardMaterial map={deckTex(k)} roughness={0.7} /></mesh>
          </group>
        );
      })}
      <mesh ref={drawn} visible={false}><planeGeometry args={[1.1, 0.76]} /><meshStandardMaterial side={THREE.DoubleSide} /></mesh>
    </group>
  );
}

// ------------------------------------------------------------------ dice
const FACE_UP: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0), 6: new THREE.Euler(Math.PI, 0, 0), 2: new THREE.Euler(-Math.PI / 2, 0, 0),
  5: new THREE.Euler(Math.PI / 2, 0, 0), 3: new THREE.Euler(0, 0, Math.PI / 2), 4: new THREE.Euler(0, 0, -Math.PI / 2),
};
const DIE_SIZE = 0.44;
function Dice() {
  const dice = useStore(s => s.state?.dice);
  const last = useRef<[number, number] | null>(null); // the dice stay on the faces just rolled while the snapshot catches up
  if (useStore(s => s.state?.phase === 'lobby')) last.current = null; // a new game starts without old faces
  const mats = useMemo(() => [3, 4, 1, 6, 2, 5].map(n => new THREE.MeshStandardMaterial({ map: diceFace(n), roughness: 0.35 })), []);
  const geo = useMemo(() => new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, 0.07), []);
  const refs = [useRef<THREE.Mesh>(null), useRef<THREE.Mesh>(null)];
  const anim = useRef<{ t0: number; vals: [number, number]; spin: THREE.Vector3[] } | null>(null);
  const clock = useThree(s => s.clock);
  const target = (v: number, i: number) => {
    const q = new THREE.Quaternion().setFromEuler(FACE_UP[v]);
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.35 + i * 0.5).multiply(q);
  };
  useEffect(() => onEvents((ev) => {
    const d = ev.find(e => e.t === 'dice');
    if (d && d.t === 'dice') {
      last.current = [d.d1, d.d2];
      if (useStore.getState().prefs.reducedMotion) { anim.current = null; return; }
      anim.current = { t0: clock.elapsedTime, vals: [d.d1, d.d2], spin: [0, 1].map(() => new THREE.Vector3(Math.random() * 14 + 8, Math.random() * 10, Math.random() * 14 + 6)) };
    }
  }), [clock]);
  useFrame(() => {
    const vals: [number, number] = anim.current?.vals ?? last.current ?? (dice ? [dice.d1, dice.d2] : [5, 2]);
    refs.forEach((r, i) => {
      const m = r.current;
      if (!m) return;
      const rest = new THREE.Vector3(i ? 0.42 : -0.42, DIE_SIZE / 2, 3.3);
      const a = anim.current;
      if (a) {
        const t = Math.min(1, (clock.elapsedTime - a.t0) / 1.0);
        const e = 1 - (1 - t) ** 3;
        m.position.set(rest.x * (0.4 + 0.6 * e) - (1 - e) * 1.5 * (i ? -1 : 1), rest.y + Math.abs(Math.sin(t * Math.PI * 2.5)) * (1 - t) * 1.1, rest.z + (1 - e) * 2.2);
        const final = target(vals[i], i);
        const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(a.spin[i].x * (1 - e), a.spin[i].y * (1 - e), a.spin[i].z * (1 - e)));
        m.quaternion.copy(spin.multiply(final));
        if (t >= 1 && i === 1) anim.current = null;
      } else {
        m.position.copy(rest);
        m.quaternion.copy(target(vals[i], i));
      }
    });
  });
  return <group>{refs.map((r, i) => <mesh key={i} ref={r} geometry={geo} material={mats} castShadow />)}</group>;
}

// ------------------------------------------------------------------ pieces
interface Waypoint { x: number; z: number; hop: number; speed: number }

function Pieces() {
  const state = useStore(s => s.state);
  const reactions = useStore(s => s.reactions);
  if (!state) return null;
  const active = state.players.filter(p => !p.bankrupt);
  const byTile = new Map<number, PublicPlayer[]>();
  for (const p of active) { const k = p.pos * 2 + (p.detained ? 1 : 0); byTile.set(k, [...(byTile.get(k) ?? []), p]); }
  return (
    <group>
      {active.map((p) => {
        let target: [number, number], face = 0;
        if (state.phase === 'lobby') {
          const i = state.players.indexOf(p);
          const s = BENCH_SEATS[i % BENCH_SEATS.length];
          target = [s[0], s[1]]; face = s[2];
        } else {
          const group = byTile.get(p.pos * 2 + (p.detained ? 1 : 0))!;
          target = slot(p.pos, group.indexOf(p), p.detained);
        }
        const bubble = reactions.filter(r => r.pid === p.id).at(-1);
        return <PieceActor key={p.id} player={p} target={target} face={face} lobby={state.phase === 'lobby'} bubble={bubble?.text} />;
      })}
    </group>
  );
}

function PieceActor({ player, target, face, lobby, bubble }: { player: PublicPlayer; target: [number, number]; face: number; lobby: boolean; bubble?: string }) {
  const fv = useStore(s => s.figureVersion);
  const obj = useMemo(() => makePiece(player.piece), [player.piece, fv]);
  const ref = useRef<THREE.Group>(null);
  const queue = useRef<Waypoint[]>([]);
  const cur = useRef(new THREE.Vector3(target[0], lobby ? 0.165 : 0, target[1]));
  const hopT = useRef(0);
  const placed = useRef(false);
  const targetRef = useRef(target);
  targetRef.current = target;
  // Tile the last walk ended on. The piece waits there until the snapshot on screen catches up, instead of
  // strolling back to its old spot.
  const hold = useRef<number | null>(null);
  const posRef = useRef(player.pos);
  posRef.current = player.pos;
  const isCurrent = useStore(s => s.state && s.state.phase !== 'lobby' && s.state.phase !== 'gameOver' && s.state.players[s.state.turn]?.id === player.id);
  const select = () => useStore.setState({ deed: player.pos });

  useEffect(() => onEvents((ev) => {
    if (useStore.getState().prefs.reducedMotion) { queue.current = []; hold.current = null; return; }
    for (const e of ev) {
      if (e.t !== 'move' || e.pid !== player.id) continue;
      hold.current = e.to;
      if (e.mode === 'jump') { const [x, z] = slot(e.to, 0, e.to === CUSTOMS_TILE); queue.current.push({ x, z, hop: 1.4, speed: 1000 / JUMP_MS }); continue; }
      const dir = Math.sign(e.steps);
      for (let i = 1; i <= Math.abs(e.steps); i++) {
        const [x, z] = slot(wrap(e.from + dir * i), 0);
        queue.current.push({ x, z, hop: 0.22, speed: 1000 / STEP_MS });
      }
    }
  }), [player.id]);

  useFrame((st, dt) => {
    const g = ref.current;
    if (!g) return;
    const reduced = useStore.getState().prefs.reducedMotion;
    const tgt = targetRef.current;
    const baseY = lobby ? 0.165 : 0;
    if (!placed.current || reduced) { cur.current.set(tgt[0], baseY, tgt[1]); placed.current = true; queue.current = []; hold.current = null; }
    if (hold.current !== null && (hold.current === posRef.current || !useStore.getState().busy)) hold.current = null;
    let walking = false;
    const wp = queue.current[0];
    if (!wp && hold.current !== null) {
      g.position.copy(cur.current); // walk finished: wait on the tile for the snapshot
      g.rotation.z *= 0.85;
      return;
    }
    if (wp) {
      hopT.current = Math.min(1, hopT.current + dt * wp.speed);
      const from = cur.current;
      const k = hopT.current;
      g.position.set(THREE.MathUtils.lerp(from.x, wp.x, k), baseY + Math.sin(k * Math.PI) * wp.hop, THREE.MathUtils.lerp(from.z, wp.z, k));
      g.rotation.y = Math.atan2(wp.x - from.x, wp.z - from.z);
      if (k >= 1) { cur.current.set(wp.x, baseY, wp.z); queue.current.shift(); hopT.current = 0; }
      walking = true;
    } else {
      // stroll to the resting slot (also used for the walk from the benches to the first corner)
      const dx = tgt[0] - cur.current.x, dz = tgt[1] - cur.current.z;
      const dist = Math.hypot(dx, dz);
      const dy = baseY - cur.current.y;
      cur.current.y += dy * Math.min(1, dt * 6);
      if (dist > 0.005) {
        const step = Math.min(dist, dt * (dist > 0.6 ? 1.8 : 1.2));
        cur.current.x += (dx / dist) * step; cur.current.z += (dz / dist) * step;
        walking = dist > 0.05;
        g.rotation.y = walking ? Math.atan2(dx, dz) : THREE.MathUtils.lerp(g.rotation.y, face, Math.min(1, dt * 5));
      } else {
        g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, face, Math.min(1, dt * 5));
      }
      g.position.copy(cur.current);
      if (walking) g.position.y += Math.abs(Math.sin(st.clock.elapsedTime * 9)) * 0.03;
    }
    g.rotation.z = walking ? Math.sin(st.clock.elapsedTime * 9) * 0.07 : g.rotation.z * 0.85;
    if (isCurrent && !walking) g.position.y += Math.sin(st.clock.elapsedTime * 3) * 0.008 + 0.008;
  });

  return (
    <group ref={ref} onClick={(e) => { e.stopPropagation(); if (e.delta <= 6) select(); }}>
      <primitive object={obj} />
      {isCurrent && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
          <ringGeometry args={[0.15, 0.19, 32]} />
          <meshBasicMaterial color={PIECE_BY_ID[player.piece].color} transparent opacity={0.9} />
        </mesh>
      )}
      {bubble && (
        <Html position={[0, HEAD_HEIGHT + 0.25, 0]} center zIndexRange={[20, 0]} pointerEvents="none">
          <div className="bubble">{bubble}</div>
        </Html>
      )}
    </group>
  );
}

// ------------------------------------------------------------------ highlight + camera
function TileHighlight() {
  const hover = useStore(s => s.hoverTile);
  const deed = useStore(s => s.deed);
  const id = deed ?? hover;
  if (id === null) return null;
  const t = tileXf(id);
  return (
    <group position={[t.x, 0.012, t.z]} rotation-y={t.rot}>
      <lineSegments>
        <edgesGeometry args={[new THREE.BoxGeometry(t.w - 0.04, 0.001, t.d - 0.04)]} />
        <lineBasicMaterial color={deed !== null ? '#f0a35e' : '#ffffff'} />
      </lineSegments>
    </group>
  );
}

interface Insets { top: number; bottom: number; left: number }
interface Goal { pos: THREE.Vector3; target: THREE.Vector3; ox: number; oy: number }
const _fitCam = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

/** Screen space covered by HTML (top bar, action dock, lobby/welcome panels), measured from the DOM. */
function measureInsets(): Insets {
  const w = window.innerWidth, h = window.innerHeight, phone = w <= 960; // same breakpoint as the phone/tablet layout in style.css
  const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
  const top = Math.min(rect('.topbar')?.bottom ?? 0, h * 0.25);
  let bottom = 0, left = 0;
  const dock = rect('.dock');
  if (dock) bottom = h - dock.top;
  if (phone) {
    const players = rect('.players');
    if (players && players.height) bottom = Math.max(bottom, h - players.top);
    const sheet = rect('.landing, .lobby, .join');
    if (sheet) bottom = Math.max(bottom, h - sheet.top);
  } else {
    const panel = rect('.landing, .lobby, .join');
    if (panel) left = panel.right + 8;
  }
  return { top, bottom: Math.min(bottom * (dock && !phone ? 0.85 : 1), h * 0.6), left: Math.min(left, w * 0.5) };
}

/**
 * Default view: the closest camera distance at which the given area fits the free part of the screen,
 * plus the image offset (setViewOffset) that centres it there. Projection is measured, not estimated.
 */
function fitGoal(w: number, h: number, ins: Insets, lobby: boolean): Goal {
  const portrait = w < h;
  const target = lobby ? new THREE.Vector3(0, 0.4, 0) : new THREE.Vector3(0, 0, 0);
  const dir = (lobby ? new THREE.Vector3(0, portrait ? 1.3 : 0.85, 1) : new THREE.Vector3(0, portrait ? 4.2 : 1.45, 1)).normalize();
  const half = lobby ? 2.7 : BOX / 2 + 0.15;
  const pts = lobby
    ? [[-half, 0, -half], [half, 0, -half], [half, 0, half], [-half, 0, half], [-half, 1.7, 0], [half, 1.7, 0]]
    : [[-half, 0.1, -half], [half, 0.1, -half], [half, 0.1, half], [-half, 0.1, half]];
  const availW = Math.max(120, w - ins.left), availH = Math.max(120, h - ins.top - ins.bottom);
  _fitCam.aspect = w / h; _fitCam.updateProjectionMatrix();
  const box = (d: number) => {
    _fitCam.position.copy(dir).multiplyScalar(d).add(target);
    _fitCam.lookAt(target); _fitCam.updateMatrixWorld();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y, z] of pts) {
      const v = new THREE.Vector3(x, y, z).project(_fitCam);
      const px = (v.x + 1) / 2 * w, py = (1 - v.y) / 2 * h;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return { x0, x1, y0, y1 };
  };
  let lo = 3, hi = 90;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2, b = box(mid);
    if (b.x1 - b.x0 <= availW * 0.96 && b.y1 - b.y0 <= availH * 0.96) hi = mid; else lo = mid;
  }
  const b = box(hi);
  const ox = (b.x0 + b.x1) / 2 - (ins.left + availW / 2);
  const oy = (b.y0 + b.y1) / 2 - (ins.top + availH / 2);
  return { pos: dir.clone().multiplyScalar(hi).add(target), target, ox: Math.round(ox), oy: Math.round(oy) };
}

/**
 * Free camera: drag to turn, scroll or pinch to zoom, right-drag or two fingers to pan.
 * The rig only flies the camera to the default view at the opening, when the table switches between
 * lobby and game, when the screen flips portrait/landscape, and on Reset view. Otherwise the player decides.
 */
function CameraRig() {
  const { camera, size, gl } = useThree();
  const reset = useStore(s => s.cameraReset);
  const introDone = useStore(s => s.introDone);
  const stage = useStore(s => (!s.state ? 'none' : s.state.phase === 'lobby' ? 'lobby' : 'game'));
  const controls = useRef<any>(null);
  const t0 = useRef<number | null>(null);
  const flying = useRef(true);
  const goal = useRef<Goal | null>(null);
  // Re-fit (and fly back to the default view) only on these events; otherwise the camera is the player's.
  useEffect(() => { flying.current = true; goal.current = null; }, [reset, stage, size.width, size.height, introDone]);
  // Keyboard camera: arrows turn and tilt, + and - zoom, 0 resets.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (e.ctrlKey || e.metaKey || e.altKey || !controls.current) return;
      const c = controls.current;
      const off = camera.position.clone().sub(c.target);
      const sph = new THREE.Spherical().setFromVector3(off);
      if (e.key === 'ArrowLeft') sph.theta -= 0.12;
      else if (e.key === 'ArrowRight') sph.theta += 0.12;
      else if (e.key === 'ArrowUp') sph.phi -= 0.08;
      else if (e.key === 'ArrowDown') sph.phi += 0.08;
      else if (e.key === '+' || e.key === '=') sph.radius *= 0.88;
      else if (e.key === '-' || e.key === '_') sph.radius /= 0.88;
      else if (e.key === '0') { useStore.setState(st => ({ cameraReset: st.cameraReset + 1 })); e.preventDefault(); return; }
      else return;
      e.preventDefault();
      flying.current = false;
      sph.phi = THREE.MathUtils.clamp(sph.phi, c.minPolarAngle, c.maxPolarAngle);
      sph.radius = THREE.MathUtils.clamp(sph.radius, c.minDistance, c.maxDistance);
      camera.position.copy(c.target).add(new THREE.Vector3().setFromSpherical(sph));
      c.update();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [camera]);
  const applied = useRef('');
  useFrame((st, dt) => {
    const s = useStore.getState();
    const lobby = !s.state || s.state.phase === 'lobby';
    // during the opening the welcome panel fades in, so keep re-fitting until the camera settles
    if (!goal.current || !s.introDone) goal.current = fitGoal(size.width, size.height, measureInsets(), lobby && !!s.state);
    const pose = goal.current;
    const key = `${pose.ox}:${pose.oy}:${size.width}x${size.height}`;
    if (key !== applied.current) {
      applied.current = key;
      const cam = camera as THREE.PerspectiveCamera;
      if (pose.ox || pose.oy) cam.setViewOffset(size.width, size.height, pose.ox, pose.oy, size.width, size.height); else cam.clearViewOffset();
    }
    const c = controls.current;
    if (!s.introDone && !s.prefs.reducedMotion) {
      if (t0.current === null) t0.current = st.clock.elapsedTime;
      const t = INTRO_T ?? st.clock.elapsedTime - t0.current;
      const k = THREE.MathUtils.smootherstep(t, 1.4, 4.6);
      camera.position.lerpVectors(new THREE.Vector3(0, 2.4, 15.5), pose.pos, k);
      const look = new THREE.Vector3(0, 0.6, 0).lerp(pose.target, k);
      camera.lookAt(look);
      if (c) c.target.copy(look);
      if (t > 4.7) { useStore.setState({ introDone: true }); localStorage.setItem('mm:introSeen', '1'); }
      return;
    }
    if (!s.introDone) useStore.setState({ introDone: true }); // reduced motion skips the opening
    if (!c) return;
    c.maxDistance = Math.max(34, pose.pos.distanceTo(pose.target) * 1.4);
    if (flying.current) {
      const k = s.prefs.reducedMotion ? 1 : Math.min(1, dt * 3);
      camera.position.lerp(pose.pos, k);
      c.target.lerp(pose.target, k);
      if (camera.position.distanceTo(pose.pos) < 0.02 && c.target.distanceTo(pose.target) < 0.02) flying.current = false;
    }
    // panning stays over the table
    c.target.x = THREE.MathUtils.clamp(c.target.x, -9, 9);
    c.target.z = THREE.MathUtils.clamp(c.target.z, -9, 9);
    c.target.y = THREE.MathUtils.clamp(c.target.y, -0.3, 2);
    c.update();
  });
  return (
    <OrbitControls
      ref={controls} makeDefault enabled={introDone || useStore.getState().prefs.reducedMotion}
      enableDamping dampingFactor={0.12} enablePan screenSpacePanning={false} panSpeed={0.9} rotateSpeed={0.7} zoomSpeed={0.9}
      minDistance={2.2} maxDistance={34} minPolarAngle={0} maxPolarAngle={1.45}
      domElement={gl.domElement} onStart={() => { flying.current = false; }}
    />
  );
}

export { HALF };
