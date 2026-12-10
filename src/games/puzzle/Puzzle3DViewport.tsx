import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  createCanvasTexture,
  createThreeStudioContext,
  disposeThreeTree,
  scheduleNextThreeFrame,
} from '../services/threeStudio';
import { PuzzleEngineState, PuzzleGridSize, PuzzleTheme } from './puzzleEngine';

interface Puzzle3DViewportProps {
  puzzle: PuzzleEngineState;
  theme: PuzzleTheme;
  movableSet: Set<number>;
  hintTileIdx: number | null;
  onSlideTile: (index: number) => void;
}

const BOARD_INNER_SPAN = 4.6;

function createTileShape(size: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const h = size / 2;
  s.moveTo(-h + radius, -h);
  s.lineTo(h - radius, -h);
  s.quadraticCurveTo(h, -h, h, -h + radius);
  s.lineTo(h, h - radius);
  s.quadraticCurveTo(h, h, h - radius, h);
  s.lineTo(-h + radius, h);
  s.quadraticCurveTo(-h, h, -h, h - radius);
  s.lineTo(-h, -h + radius);
  s.quadraticCurveTo(-h, -h, -h + radius, -h);
  return s;
}

function getMatrixColorBand(val: number, maxVal: number): { top: string; bottom: string; ink: string } {
  const ratio = val / Math.max(1, maxVal);
  if (ratio <= 0.25) return { top: '#6ee7b7', bottom: '#10b981', ink: '#064e3b' };
  if (ratio <= 0.5) return { top: '#7dd3fc', bottom: '#0ea5e9', ink: '#0c4a6e' };
  if (ratio <= 0.75) return { top: '#fde047', bottom: '#f59e0b', ink: '#78350f' };
  return { top: '#fda4af', bottom: '#f43f5e', ink: '#881337' };
}

function createTileFaceTexture(
  val: number,
  maxVal: number,
  theme: PuzzleTheme,
  inCorrectSpot: boolean
): THREE.CanvasTexture {
  return createCanvasTexture(256, (ctx, s) => {
    if (theme === 'colors') {
      const band = getMatrixColorBand(val, maxVal);
      const grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, band.top);
      grad.addColorStop(1, band.bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, s - 24, s - 24);

      ctx.fillStyle = band.ink;
    } else {
      const grad = ctx.createLinearGradient(0, 0, s, s);
      if (inCorrectSpot) {
        grad.addColorStop(0, '#d1fae5');
        grad.addColorStop(1, '#6ee7b7');
      } else {
        grad.addColorStop(0, '#fffbeb');
        grad.addColorStop(1, '#fde68a');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      ctx.strokeStyle = inCorrectSpot ? '#10b981' : '#d97706';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, s - 24, s - 24);

      ctx.fillStyle = inCorrectSpot ? '#064e3b' : '#1e293b';
    }

    ctx.font = `900 ${val >= 10 ? 112 : 128}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(val), s / 2, s / 2 + 4);
  });
}

function cellCoordToWorld(idx: number, gridSize: PuzzleGridSize): [number, number] {
  const step = BOARD_INNER_SPAN / gridSize;
  const r = Math.floor(idx / gridSize);
  const c = idx % gridSize;
  const x = (c - (gridSize - 1) / 2) * step;
  const z = (r - (gridSize - 1) / 2) * step;
  return [x, z];
}

export const Puzzle3DViewport: React.FC<Puzzle3DViewportProps> = ({
  puzzle,
  theme,
  movableSet,
  hintTileIdx,
  onSlideTile,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({
    puzzle,
    theme,
    movableSet,
    hintTileIdx,
    onSlideTile,
  });
  propsRef.current = { puzzle, theme, movableSet, hintTileIdx, onSlideTile };

  const syncPuzzleRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const studio = createThreeStudioContext(mount, {
      backgroundHex: 0x09090b,
      fogNear: 15,
      fogFar: 36,
      exposure: 1.15,
      shadowBound: 6,
      keyLightPos: [5, 11, 6],
      hemiSkyHex: 0xe0f2fe,
      hemiGroundHex: 0x18181b,
      fov: 40,
    });

    const { scene, camera, renderer, isSoftwareGl } = studio;
    camera.position.set(0, 6.8, 3.35);
    camera.lookAt(0, 0, 0.15);

    // Dark anodized metal tray outer frame & recessed floor
    const metalMat = new THREE.MeshPhysicalMaterial({
      color: 0x1f2937,
      roughness: 0.3,
      metalness: 0.72,
      clearcoat: 0.45,
    });
    const baseTray = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.36, 5.35), metalMat);
    baseTray.position.y = -0.22;
    baseTray.receiveShadow = true;
    scene.add(baseTray);

    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x090d16,
      roughness: 0.85,
      metalness: 0.15,
    });
    const recessedFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_INNER_SPAN + 0.14, BOARD_INNER_SPAN + 0.14),
      floorMat
    );
    recessedFloor.rotation.x = -Math.PI / 2;
    recessedFloor.position.y = -0.02;
    recessedFloor.receiveShadow = true;
    scene.add(recessedFloor);

    // Outer raised brushed aluminum bevel rails
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.85,
      roughness: 0.25,
    });
    const rimSize = 5.2;
    const railThick = 0.26;
    const rails: [number, number, number, number][] = [
      [0, -(BOARD_INNER_SPAN / 2 + railThick / 2), rimSize, railThick],
      [0, BOARD_INNER_SPAN / 2 + railThick / 2, rimSize, railThick],
      [-(BOARD_INNER_SPAN / 2 + railThick / 2), 0, railThick, BOARD_INNER_SPAN],
      [BOARD_INNER_SPAN / 2 + railThick / 2, 0, railThick, BOARD_INNER_SPAN],
    ];
    for (const [rx, rz, rw, rd] of rails) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.34, rd), railMat);
      r.position.set(rx, 0.08, rz);
      r.castShadow = true;
      scene.add(r);
    }

    const tilesLayer = new THREE.Group();
    scene.add(tilesLayer);

    interface TileVisual {
      val: number;
      group: THREE.Group;
      faceMat: THREE.MeshPhysicalMaterial;
      sideMat: THREE.MeshStandardMaterial;
      targetX: number;
      targetZ: number;
      targetY: number;
      currentIdx: number;
      inCorrectSpot: boolean;
    }

    let builtGridSize = 0;
    let builtTheme: PuzzleTheme = 'numbers';
    let tileVisuals = new Map<number, TileVisual>();

    const rebuildAllTiles = () => {
      disposeThreeTree(tilesLayer);
      tilesLayer.clear();
      tileVisuals = new Map<number, TileVisual>();

      const { puzzle: state, theme: curTheme } = propsRef.current;
      builtGridSize = state.gridSize;
      builtTheme = curTheme;

      const cellSpan = BOARD_INNER_SPAN / state.gridSize;
      const tileSize = cellSpan * 0.84;
      const maxVal = state.gridSize * state.gridSize - 1;

      const bodyShape = createTileShape(tileSize, tileSize * 0.14);
      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelThickness: 0.035,
        bevelSize: 0.035,
        bevelSegments: 2,
      });
      bodyGeo.rotateX(-Math.PI / 2);

      const faceGeo = new THREE.PlaneGeometry(tileSize * 0.88, tileSize * 0.88);
      faceGeo.rotateX(-Math.PI / 2);

      for (let i = 0; i < state.tiles.length; i++) {
        const val = state.tiles[i];
        if (val === 0) continue;

        const inCorrect = val === i + 1;
        const sideMat = new THREE.MeshStandardMaterial({
          color: curTheme === 'colors' ? 0x1e293b : inCorrect ? 0x059669 : 0xb45309,
          roughness: 0.35,
          metalness: 0.25,
        });
        const faceTex = createTileFaceTexture(val, maxVal, curTheme, inCorrect);
        const faceMat = new THREE.MeshPhysicalMaterial({
          map: faceTex,
          roughness: 0.2,
          clearcoat: 0.85,
          clearcoatRoughness: 0.1,
        });

        const g = new THREE.Group();
        const block = new THREE.Mesh(bodyGeo, sideMat);
        block.castShadow = true;
        block.receiveShadow = true;
        block.userData = { tileVal: val };

        const face = new THREE.Mesh(faceGeo, faceMat);
        face.position.y = 0.205;
        face.userData = { tileVal: val };

        g.add(block, face);
        const [wx, wz] = cellCoordToWorld(i, state.gridSize);
        g.position.set(wx, 0, wz);
        tilesLayer.add(g);

        tileVisuals.set(val, {
          val,
          group: g,
          faceMat,
          sideMat,
          targetX: wx,
          targetZ: wz,
          targetY: 0,
          currentIdx: i,
          inCorrectSpot: inCorrect,
        });
      }
    };

    const syncPuzzlePositions = () => {
      const { puzzle: state, theme: curTheme, hintTileIdx: hintIdx } = propsRef.current;
      if (state.gridSize !== builtGridSize || curTheme !== builtTheme) {
        rebuildAllTiles();
      }

      const maxVal = state.gridSize * state.gridSize - 1;
      for (let i = 0; i < state.tiles.length; i++) {
        const val = state.tiles[i];
        if (val === 0) continue;
        const tv = tileVisuals.get(val);
        if (!tv) continue;

        const [wx, wz] = cellCoordToWorld(i, state.gridSize);
        tv.targetX = wx;
        tv.targetZ = wz;
        tv.currentIdx = i;

        const isHint = hintIdx === i;
        tv.targetY = isHint ? 0.14 : 0;

        const inCorrect = val === i + 1;
        if (inCorrect !== tv.inCorrectSpot && curTheme === 'numbers') {
          tv.inCorrectSpot = inCorrect;
          tv.faceMat.map?.dispose();
          tv.faceMat.map = createTileFaceTexture(val, maxVal, curTheme, inCorrect);
          tv.faceMat.needsUpdate = true;
          tv.sideMat.color.setHex(inCorrect ? 0x059669 : 0xb45309);
        }

        if (isHint) {
          tv.faceMat.emissive.setHex(0xf59e0b);
          tv.faceMat.emissiveIntensity = 0.48;
        } else {
          tv.faceMat.emissive.setHex(0x000000);
          tv.faceMat.emissiveIntensity = 0;
        }
      }
    };

    syncPuzzleRef.current = syncPuzzlePositions;
    rebuildAllTiles();
    syncPuzzlePositions();

    // Tap / Click WebGL Raycasting
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 12) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(tilesLayer.children, true);
      for (const h of hits) {
        const val = h.object.userData?.tileVal;
        if (typeof val === 'number') {
          const tv = tileVisuals.get(val);
          if (tv && propsRef.current.movableSet.has(tv.currentIdx)) {
            propsRef.current.onSlideTile(tv.currentIdx);
          }
          break;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let disposed = false;
    let frameHandle: { id: number; isTimeout: boolean } | null = null;
    let lastNow = performance.now();

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      for (const tv of tileVisuals.values()) {
        tv.group.position.x = THREE.MathUtils.damp(tv.group.position.x, tv.targetX, 20, dt);
        tv.group.position.z = THREE.MathUtils.damp(tv.group.position.z, tv.targetZ, 20, dt);
        tv.group.position.y = THREE.MathUtils.damp(tv.group.position.y, tv.targetY, 16, dt);
      }

      renderer.render(scene, camera);
      frameHandle = scheduleNextThreeFrame(renderer, isSoftwareGl, animate);
    };

    frameHandle = scheduleNextThreeFrame(renderer, isSoftwareGl, animate);

    return () => {
      disposed = true;
      if (frameHandle) {
        if (frameHandle.isTimeout) window.clearTimeout(frameHandle.id);
        else window.cancelAnimationFrame(frameHandle.id);
      }
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      studio.dispose();
    };
  }, []);

  useEffect(() => {
    syncPuzzleRef.current?.();
  }, [puzzle, theme, hintTileIdx]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none overscroll-none bg-zinc-950 cursor-pointer"
      aria-label="3D Sliding Puzzle Board"
    />
  );
};
