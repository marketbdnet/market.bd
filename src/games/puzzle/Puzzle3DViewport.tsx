import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  createBrandBannerTexture,
  createBrandLogoMedallionTexture,
  createCanvasTexture,
  createThreeStudioContext,
  disposeThreeTree,
  scheduleNextThreeFrame,
} from '../services/threeStudio';
import {
  CandyColor,
  CandySpecial,
  MATCH3_GRID_SIZE,
  Match3State,
  PuzzleEngineState,
  PuzzleGridSize,
  PuzzleTheme,
} from './puzzleEngine';

interface Puzzle3DViewportProps {
  variant?: 'candy' | 'sliding';
  match3?: Match3State;
  selectedIdx?: number | null;
  hintPair?: [number, number] | null;
  lollipopActive?: boolean;
  onSwapCandies?: (idxA: number, idxB: number) => void;
  onSelectCandy?: (idx: number) => void;
  // Classic sliding puzzle props
  puzzle?: PuzzleEngineState;
  theme?: PuzzleTheme;
  movableSet?: Set<number>;
  hintTileIdx?: number | null;
  onSlideTile?: (index: number) => void;
  brandLogoUrl?: string;
}

const CANDY_BOARD_SPAN = 6.2;
const SLIDING_BOARD_SPAN = 4.6;

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function createJellyBeanShape(scale = 0.28): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-scale * 0.92, -scale * 0.16);
  s.bezierCurveTo(-scale * 1.05, scale * 0.56, -scale * 0.28, scale * 0.88, scale * 0.22, scale * 0.58);
  s.bezierCurveTo(scale * 0.72, scale * 0.28, scale * 1.05, -scale * 0.08, scale * 0.85, -scale * 0.55);
  s.bezierCurveTo(scale * 0.65, -scale * 0.94, scale * 0.08, -scale * 0.74, -scale * 0.22, -scale * 0.42);
  s.bezierCurveTo(-scale * 0.46, -scale * 0.16, -scale * 0.78, -scale * 0.6, -scale * 0.92, -scale * 0.16);
  return s;
}

function createTeardropShape(scale = 0.28): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, scale * 1.08);
  s.bezierCurveTo(scale * 0.78, scale * 0.36, scale * 0.92, -scale * 0.44, scale * 0.62, -scale * 0.84);
  s.bezierCurveTo(scale * 0.3, -scale * 1.12, -scale * 0.3, -scale * 1.12, -scale * 0.62, -scale * 0.84);
  s.bezierCurveTo(-scale * 0.92, -scale * 0.44, -scale * 0.78, scale * 0.36, 0, scale * 1.08);
  return s;
}

function createStarCandyShape(outerR = 0.31, innerR = 0.165): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const rad = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(angle) * rad;
    const y = Math.sin(angle) * rad;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

const CANDY_HEX: Record<CandyColor, { main: number; emissive: number }> = {
  blue: { main: 0x0b84ff, emissive: 0x0048b3 },
  red: { main: 0xff1624, emissive: 0x99000d },
  yellow: { main: 0xffd900, emissive: 0xb46900 },
  green: { main: 0x18c426, emissive: 0x066310 },
  purple: { main: 0xb938ff, emissive: 0x5b1099 },
};

function createStripedCandyTexture(
  baseHex: string,
  horizontal: boolean,
  maxAniso: number
): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      const count = 5;
      const step = s / count;
      for (let i = 0; i < count; i++) {
        if (horizontal) {
          ctx.fillRect(0, i * step + step * 0.28, s, step * 0.38);
        } else {
          ctx.fillRect(i * step + step * 0.28, 0, step * 0.38, s);
        }
      }
    },
    maxAniso
  );
}

function createPlus5Sprite(): THREE.Sprite {
  const tex = createCanvasTexture(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.font = '900 72px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#3f0d12';
    ctx.strokeText('+5', s / 2, s / 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('+5', s / 2, s / 2);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.52, 0.52, 1);
  sprite.position.set(0.08, 0.38, 0.14);
  return sprite;
}

function matchCellToWorld(idx: number, size = MATCH3_GRID_SIZE): [number, number] {
  const step = CANDY_BOARD_SPAN / size;
  const r = Math.floor(idx / size);
  const c = idx % size;
  return [(c - (size - 1) / 2) * step, (r - (size - 1) / 2) * step];
}

function getMatrixColorBand(
  val: number,
  maxVal: number
): { top: string; bottom: string; ink: string; sideHex: number } {
  const ratio = val / Math.max(1, maxVal);
  if (ratio <= 0.25)
    return { top: '#69f0ae', bottom: '#00c853', ink: '#022c22', sideHex: 0x00c853 };
  if (ratio <= 0.5)
    return { top: '#60a5fa', bottom: '#007bff', ink: '#ffffff', sideHex: 0x007bff };
  if (ratio <= 0.75)
    return { top: '#fff176', bottom: '#ffd600', ink: '#18181b', sideHex: 0xf59e0b };
  return { top: '#ff8a80', bottom: '#ff1744', ink: '#ffffff', sideHex: 0xff1744 };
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
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 12;
      ctx.strokeRect(12, 12, s - 24, s - 24);
      ctx.fillStyle = band.ink;
    } else {
      const grad = ctx.createLinearGradient(0, 0, s, s);
      if (inCorrectSpot) {
        grad.addColorStop(0, '#86efac');
        grad.addColorStop(1, '#16a34a');
      } else {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(1, '#fde68a');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = inCorrectSpot ? '#ffffff' : '#f59e0b';
      ctx.lineWidth = 12;
      ctx.strokeRect(12, 12, s - 24, s - 24);
      ctx.fillStyle = inCorrectSpot ? '#022c22' : '#0f172a';
    }
    ctx.font = `900 ${val >= 10 ? 112 : 128}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(val), s / 2, s / 2 + 4);
  });
}

function slidingCoordToWorld(idx: number, gridSize: PuzzleGridSize): [number, number] {
  const step = SLIDING_BOARD_SPAN / gridSize;
  const r = Math.floor(idx / gridSize);
  const c = idx % gridSize;
  return [(c - (gridSize - 1) / 2) * step, (r - (gridSize - 1) / 2) * step];
}

export const Puzzle3DViewport: React.FC<Puzzle3DViewportProps> = ({
  variant = 'candy',
  match3,
  selectedIdx = null,
  hintPair = null,
  lollipopActive = false,
  onSwapCandies,
  onSelectCandy,
  puzzle,
  theme = 'numbers',
  movableSet,
  hintTileIdx = null,
  onSlideTile,
  brandLogoUrl,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({
    variant,
    match3,
    selectedIdx,
    hintPair,
    lollipopActive,
    onSwapCandies,
    onSelectCandy,
    puzzle,
    theme,
    movableSet,
    hintTileIdx,
    onSlideTile,
  });
  propsRef.current = {
    variant,
    match3,
    selectedIdx,
    hintPair,
    lollipopActive,
    onSwapCandies,
    onSelectCandy,
    puzzle,
    theme,
    movableSet,
    hintTileIdx,
    onSlideTile,
  };

  const syncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isCandy = variant === 'candy';
    const studio = createThreeStudioContext(mount, {
      backgroundHex: isCandy ? 0x67c6f7 : 0x1d4ed8,
      exposure: 1.24,
      envIntensity: 0.92,
      shadowBound: 6.5,
      keyLightPos: [4, 14, 6],
      keyIntensity: 2.9,
      hemiSkyHex: 0xffffff,
      hemiGroundHex: isCandy ? 0x93c5fd : 0x3b82f6,
      hemiIntensity: 1.28,
      fov: isCandy ? 38 : 40,
    });

    const { scene, camera, renderer, isSoftwareGl } = studio;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    if (isCandy) {
      camera.position.set(0, 9.6, 2.55);
      camera.lookAt(0, 0, 0.05);
    } else {
      camera.position.set(0, 6.8, 3.15);
      camera.lookAt(0, 0, 0.12);
    }

    const medallionTex = createBrandLogoMedallionTexture(maxAniso, brandLogoUrl);
    const crestBannerTex = createBrandBannerTexture(
      maxAniso,
      isCandy ? 'CANDY PUZZLE' : 'SLIDING PUZZLE',
      brandLogoUrl
    );

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let disposed = false;
    let frameHandle: { id: number; isTimeout: boolean } | null = null;
    let lastNow = performance.now();

    if (isCandy) {
      // Candy Kingdom Translucent Slate-Blue Board + Rounded Grid Sockets (matching Image 1)
      const boardFrameTex = createCanvasTexture(
        1024,
        (ctx, s) => {
          const pad = 28;
          ctx.fillStyle = '#264b77';
          ctx.beginPath();
          ctx.roundRect(0, 0, s, s, 44);
          ctx.fill();

          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.roundRect(6, 6, s - 12, s - 12, 40);
          ctx.stroke();

          const inner = s - pad * 2;
          const cell = inner / MATCH3_GRID_SIZE;
          for (let r = 0; r < MATCH3_GRID_SIZE; r++) {
            for (let c = 0; c < MATCH3_GRID_SIZE; c++) {
              const x = pad + c * cell;
              const y = pad + r * cell;
              ctx.fillStyle = (r + c) % 2 === 0 ? '#2e5788' : '#234670';
              ctx.beginPath();
              ctx.roundRect(x + 3, y + 3, cell - 6, cell - 6, 14);
              ctx.fill();
              ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          }
        },
        maxAniso
      );

      const boardSlab = new THREE.Mesh(
        new THREE.BoxGeometry(CANDY_BOARD_SPAN + 0.45, 0.34, CANDY_BOARD_SPAN + 0.45),
        new THREE.MeshPhysicalMaterial({
          map: boardFrameTex,
          roughness: 0.18,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
        })
      );
      boardSlab.position.set(0, -0.2, 0);
      boardSlab.receiveShadow = true;
      scene.add(boardSlab);

      // MarketBD Candy Crest Plaque on Top Frame Edge
      const topSign = new THREE.Mesh(
        new THREE.BoxGeometry(3.1, 0.56, 0.16),
        new THREE.MeshPhysicalMaterial({
          map: crestBannerTex,
          roughness: 0.12,
          clearcoat: 1.0,
        })
      );
      topSign.position.set(0, 0.25, -(CANDY_BOARD_SPAN / 2 + 0.32));
      topSign.rotation.x = -0.35;
      scene.add(topSign);

      // Build Sculpted Glossy Candy Geometries
      const cellSpan = (CANDY_BOARD_SPAN * 0.94) / MATCH3_GRID_SIZE;
      const blueSphereGeo = new THREE.SphereGeometry(0.31, 24, 20);
      blueSphereGeo.scale(1.0, 0.72, 1.0);
      const blueRingGeo = new THREE.TorusGeometry(0.24, 0.036, 8, 22);
      blueRingGeo.rotateX(Math.PI / 2);

      const redBeanGeo = new THREE.ExtrudeGeometry(createJellyBeanShape(0.29), {
        depth: 0.18,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 3,
      });
      redBeanGeo.center();
      redBeanGeo.rotateX(-Math.PI / 2);

      const yellowDropGeo = new THREE.ExtrudeGeometry(createTeardropShape(0.27), {
        depth: 0.17,
        bevelEnabled: true,
        bevelThickness: 0.075,
        bevelSize: 0.055,
        bevelSegments: 3,
      });
      yellowDropGeo.center();
      yellowDropGeo.rotateX(-Math.PI / 2);

      const greenCushionGeo = new THREE.ExtrudeGeometry(
        createRoundedRectShape(0.5, 0.5, 0.12),
        {
          depth: 0.19,
          bevelEnabled: true,
          bevelThickness: 0.075,
          bevelSize: 0.05,
          bevelSegments: 3,
        }
      );
      greenCushionGeo.center();
      greenCushionGeo.rotateX(-Math.PI / 2);

      const purpleStarGeo = new THREE.ExtrudeGeometry(createStarCandyShape(0.32, 0.17), {
        depth: 0.17,
        bevelEnabled: true,
        bevelThickness: 0.065,
        bevelSize: 0.045,
        bevelSegments: 3,
      });
      purpleStarGeo.center();
      purpleStarGeo.rotateX(-Math.PI / 2);

      const bombGeo = new THREE.SphereGeometry(0.32, 24, 20);
      const wrapperGeo = new THREE.BoxGeometry(0.64, 0.34, 0.64);
      const wrapperMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.04,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.34,
      });
      const selRingGeo = new THREE.TorusGeometry(0.38, 0.045, 10, 28);
      selRingGeo.rotateX(Math.PI / 2);
      const selRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const hintRingMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });

      // Rainbow Color Bomb texture
      const bombTex = createCanvasTexture(
        256,
        (ctx, s) => {
          ctx.fillStyle = '#3b1c0a';
          ctx.fillRect(0, 0, s, s);
          const dots = ['#ff1744', '#00e676', '#00b0ff', '#ffd600', '#e879f9'];
          for (let i = 0; i < 42; i++) {
            ctx.fillStyle = dots[i % dots.length];
            ctx.beginPath();
            ctx.arc(
              ((i * 53) % (s - 24)) + 12,
              ((i * 89) % (s - 24)) + 12,
              10,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        },
        maxAniso
      );
      const bombMat = new THREE.MeshPhysicalMaterial({
        map: bombTex,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
      });

      const solidMats = new Map<string, THREE.MeshPhysicalMaterial>();
      const getCandyMaterial = (color: CandyColor, special: CandySpecial) => {
        const key = `${color}:${special}`;
        const existing = solidMats.get(key);
        if (existing) return existing;

        const cfg = CANDY_HEX[color];
        let mapTex: THREE.CanvasTexture | null = null;
        if (special === 'striped_h' || special === 'striped_v') {
          const hexStr = `#${cfg.main.toString(16).padStart(6, '0')}`;
          mapTex = createStripedCandyTexture(hexStr, special === 'striped_h', maxAniso);
        }

        const mat = new THREE.MeshPhysicalMaterial({
          color: mapTex ? 0xffffff : cfg.main,
          map: mapTex,
          emissive: cfg.emissive,
          emissiveIntensity: 0.14,
          roughness: 0.04,
          metalness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          reflectivity: 1.0,
        });
        solidMats.set(key, mat);
        return mat;
      };

      const candyLayer = new THREE.Group();
      scene.add(candyLayer);

      interface CandyVisual {
        id: number;
        color: CandyColor;
        special: CandySpecial;
        group: THREE.Group;
        ring: THREE.Mesh;
        targetX: number;
        targetZ: number;
        targetY: number;
        currentIdx: number;
      }

      const candyVisuals = new Map<number, CandyVisual>();
      const burstShards: {
        mesh: THREE.Mesh;
        vx: number;
        vy: number;
        vz: number;
        life: number;
      }[] = [];
      const shardGeo = new THREE.OctahedronGeometry(0.11, 0);
      let prevBurstRef: unknown = null;

      const buildCandyMesh = (
        id: number,
        color: CandyColor,
        special: CandySpecial,
        bonusPlus5?: boolean
      ): { group: THREE.Group; ring: THREE.Mesh } => {
        const g = new THREE.Group();
        const mat = special === 'bomb' ? bombMat : getCandyMaterial(color, special);

        if (special === 'bomb') {
          const b = new THREE.Mesh(bombGeo, mat);
          b.castShadow = true;
          b.userData = { candyId: id };
          g.add(b);
        } else if (color === 'blue') {
          const orb = new THREE.Mesh(blueSphereGeo, mat);
          orb.castShadow = true;
          orb.userData = { candyId: id };
          const ridge = new THREE.Mesh(blueRingGeo, mat);
          ridge.rotation.z = 0.35;
          ridge.userData = { candyId: id };
          g.add(orb, ridge);
        } else if (color === 'red') {
          const bean = new THREE.Mesh(redBeanGeo, mat);
          bean.rotation.y = 0.45;
          bean.castShadow = true;
          bean.userData = { candyId: id };
          g.add(bean);
        } else if (color === 'yellow') {
          const drop = new THREE.Mesh(yellowDropGeo, mat);
          drop.castShadow = true;
          drop.userData = { candyId: id };
          g.add(drop);
        } else if (color === 'green') {
          const jelly = new THREE.Mesh(greenCushionGeo, mat);
          jelly.castShadow = true;
          jelly.userData = { candyId: id };
          g.add(jelly);
        } else {
          const star = new THREE.Mesh(purpleStarGeo, mat);
          star.castShadow = true;
          star.userData = { candyId: id };
          g.add(star);
        }

        if (special === 'wrapped') {
          const wrap = new THREE.Mesh(wrapperGeo, wrapperMat);
          wrap.userData = { candyId: id };
          g.add(wrap);
        }

        if (bonusPlus5) {
          const sprite = createPlus5Sprite();
          sprite.userData = { candyId: id };
          g.add(sprite);
        }

        const ring = new THREE.Mesh(selRingGeo, selRingMat);
        ring.position.y = -0.09;
        ring.visible = false;
        g.add(ring);

        return { group: g, ring };
      };

      const syncMatch3Board = () => {
        const { match3: m3, selectedIdx: sel, hintPair: hint } = propsRef.current;
        if (!m3) return;

        // Spawn colorful 3D shatter particles on cleared cells
        if (m3.lastClearedCells !== prevBurstRef && m3.lastClearedCells.length > 0) {
          prevBurstRef = m3.lastClearedCells;
          for (const ev of m3.lastClearedCells.slice(0, 18)) {
            const [bx, bz] = matchCellToWorld(ev.index, m3.gridSize);
            const hex = CANDY_HEX[ev.color].main;
            const sMat = new THREE.MeshPhysicalMaterial({
              color: hex,
              emissive: hex,
              emissiveIntensity: 0.55,
              roughness: 0.08,
              clearcoat: 1.0,
            });
            for (let k = 0; k < 4; k++) {
              const ang = (Math.PI * 2 * k) / 4 + Math.random() * 0.6;
              const spd = 1.6 + Math.random() * 1.8;
              const m = new THREE.Mesh(shardGeo, sMat);
              m.position.set(bx, 0.25, bz);
              scene.add(m);
              burstShards.push({
                mesh: m,
                vx: Math.cos(ang) * spd,
                vy: 2.8 + Math.random() * 1.8,
                vz: Math.sin(ang) * spd,
                life: 0.42,
              });
            }
          }
        }

        const aliveIds = new Set<number>();
        const hintSet = new Set(hint || []);

        for (let idx = 0; idx < m3.cells.length; idx++) {
          const cell = m3.cells[idx];
          if (!cell) continue;
          aliveIds.add(cell.id);

          const [wx, wz] = matchCellToWorld(idx, m3.gridSize);
          const scaleFactor = cellSpan / 0.72;
          let vis = candyVisuals.get(cell.id);
          if (!vis) {
            const built = buildCandyMesh(cell.id, cell.color, cell.special, cell.bonusPlus5);
            built.group.scale.setScalar(scaleFactor);
            built.group.position.set(wx, 0.22, wz - 2.4); // drop smoothly from above
            candyLayer.add(built.group);
            vis = {
              id: cell.id,
              color: cell.color,
              special: cell.special,
              group: built.group,
              ring: built.ring,
              targetX: wx,
              targetZ: wz,
              targetY: 0.16,
              currentIdx: idx,
            };
            candyVisuals.set(cell.id, vis);
          } else {
            vis.targetX = wx;
            vis.targetZ = wz;
            vis.currentIdx = idx;
          }

          const isSel = sel === idx;
          const isHint = hintSet.has(idx);
          vis.targetY = isSel ? 0.34 : isHint ? 0.25 : 0.16;
          vis.ring.visible = isSel || isHint;
          vis.ring.material = isSel ? selRingMat : hintRingMat;
        }

        for (const [id, vis] of candyVisuals.entries()) {
          if (!aliveIds.has(id)) {
            candyLayer.remove(vis.group);
            candyVisuals.delete(id);
          }
        }
      };

      syncRef.current = syncMatch3Board;
      syncMatch3Board();

      // Pointer Tap + Drag-Swipe Interaction on 3D Candies
      let dragStartIdx: number | null = null;
      let dragStartX = 0;
      let dragStartY = 0;
      let swipeTriggered = false;

      const pickCandyIdxAt = (clientX: number, clientY: number): number | null => {
        const rect = renderer.domElement.getBoundingClientRect();
        ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(candyLayer.children, true);
        for (const h of hits) {
          const cid = h.object.userData?.candyId;
          if (typeof cid === 'number') {
            return candyVisuals.get(cid)?.currentIdx ?? null;
          }
        }
        return null;
      };

      const onPointerDown = (e: PointerEvent) => {
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        swipeTriggered = false;
        dragStartIdx = pickCandyIdxAt(e.clientX, e.clientY);
      };

      const onPointerMove = (e: PointerEvent) => {
        if (dragStartIdx === null || swipeTriggered || propsRef.current.lollipopActive) return;
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (Math.hypot(dx, dy) < 22) return;

        swipeTriggered = true;
        const size = propsRef.current.match3?.gridSize ?? MATCH3_GRID_SIZE;
        const r = Math.floor(dragStartIdx / size);
        const c = dragStartIdx % size;
        let nr = r;
        let nc = c;
        if (Math.abs(dx) > Math.abs(dy)) nc += dx > 0 ? 1 : -1;
        else nr += dy > 0 ? 1 : -1;

        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          propsRef.current.onSwapCandies?.(dragStartIdx, nr * size + nc);
        }
        dragStartIdx = null;
      };

      const onPointerUp = (e: PointerEvent) => {
        if (!swipeTriggered && Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) < 18) {
          const idx = dragStartIdx ?? pickCandyIdxAt(e.clientX, e.clientY);
          if (idx !== null) {
            propsRef.current.onSelectCandy?.(idx);
          }
        }
        dragStartIdx = null;
        swipeTriggered = false;
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const animate = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;

        for (const vis of candyVisuals.values()) {
          vis.group.position.x = THREE.MathUtils.damp(vis.group.position.x, vis.targetX, 18, dt);
          vis.group.position.z = THREE.MathUtils.damp(vis.group.position.z, vis.targetZ, 18, dt);
          vis.group.position.y = THREE.MathUtils.damp(vis.group.position.y, vis.targetY, 16, dt);
          if (vis.special === 'bomb') {
            vis.group.rotation.y += dt * 1.8;
          } else if (vis.ring.visible) {
            vis.ring.rotation.z += dt * 2.5;
          }
        }

        for (let i = burstShards.length - 1; i >= 0; i--) {
          const b = burstShards[i];
          b.life -= dt;
          b.vy -= 14 * dt;
          b.mesh.position.x += b.vx * dt;
          b.mesh.position.y = Math.max(0.05, b.mesh.position.y + b.vy * dt);
          b.mesh.position.z += b.vz * dt;
          b.mesh.rotation.x += dt * 9;
          b.mesh.scale.setScalar(Math.max(0.01, b.life / 0.42));
          if (b.life <= 0) {
            scene.remove(b.mesh);
            burstShards.splice(i, 1);
          }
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
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        studio.dispose();
      };
    }

    // CLASSIC SLIDING PUZZLE 3D VIEWPORT (Bright Glossy Royal-Blue & Gold Edition)
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3a8a,
      roughness: 0.14,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    const baseTray = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.38, 5.65), frameMat);
    baseTray.position.set(0, -0.22, -0.05);
    baseTray.receiveShadow = true;
    scene.add(baseTray);

    const floorMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      roughness: 0.16,
      clearcoat: 0.9,
    });
    const recessedFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(SLIDING_BOARD_SPAN + 0.14, SLIDING_BOARD_SPAN + 0.14),
      floorMat
    );
    recessedFloor.rotation.x = -Math.PI / 2;
    recessedFloor.position.y = -0.02;
    recessedFloor.receiveShadow = true;
    scene.add(recessedFloor);

    const floorLogo = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 48),
      new THREE.MeshPhysicalMaterial({
        map: medallionTex,
        roughness: 0.1,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.72,
      })
    );
    floorLogo.rotation.x = -Math.PI / 2;
    floorLogo.position.set(0, -0.014, 0);
    scene.add(floorLogo);

    const railMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd600,
      metalness: 0.85,
      roughness: 0.14,
      clearcoat: 1.0,
    });
    const rimSize = 5.24;
    const railThick = 0.28;
    const rails: [number, number, number, number][] = [
      [0, -(SLIDING_BOARD_SPAN / 2 + railThick / 2), rimSize, railThick],
      [0, SLIDING_BOARD_SPAN / 2 + railThick / 2, rimSize, railThick],
      [-(SLIDING_BOARD_SPAN / 2 + railThick / 2), 0, railThick, SLIDING_BOARD_SPAN],
      [SLIDING_BOARD_SPAN / 2 + railThick / 2, 0, railThick, SLIDING_BOARD_SPAN],
    ];
    for (const [rx, rz, rw, rd] of rails) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.34, rd), railMat);
      r.position.set(rx, 0.08, rz);
      r.castShadow = true;
      scene.add(r);
    }

    const crestDiscMat = new THREE.MeshPhysicalMaterial({
      map: medallionTex,
      roughness: 0.08,
      clearcoat: 1.0,
    });
    for (const tz of [-(SLIDING_BOARD_SPAN / 2 + 0.22), SLIDING_BOARD_SPAN / 2 + 0.22]) {
      const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.1, 32), railMat);
      holder.position.set(0, 0.23, tz);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), crestDiscMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(0, 0.285, tz);
      scene.add(holder, disc);
    }

    const tilesLayer = new THREE.Group();
    scene.add(tilesLayer);

    interface TileVisual {
      val: number;
      group: THREE.Group;
      faceMat: THREE.MeshPhysicalMaterial;
      sideMat: THREE.MeshPhysicalMaterial;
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

      const state = propsRef.current.puzzle;
      if (!state) return;
      const curTheme = propsRef.current.theme || 'numbers';
      builtGridSize = state.gridSize;
      builtTheme = curTheme;

      const cellSpan = SLIDING_BOARD_SPAN / state.gridSize;
      const tileSize = cellSpan * 0.84;
      const maxVal = state.gridSize * state.gridSize - 1;

      const bodyShape = createRoundedRectShape(tileSize, tileSize, tileSize * 0.14);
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
        const sideHex =
          curTheme === 'colors'
            ? getMatrixColorBand(val, maxVal).sideHex
            : inCorrect
            ? 0x00c853
            : 0xf59e0b;
        const sideMat = new THREE.MeshPhysicalMaterial({
          color: sideHex,
          roughness: 0.1,
          metalness: 0.2,
          clearcoat: 1.0,
        });
        const faceTex = createTileFaceTexture(val, maxVal, curTheme, inCorrect);
        const faceMat = new THREE.MeshPhysicalMaterial({
          map: faceTex,
          roughness: 0.06,
          clearcoat: 1.0,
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
        const [wx, wz] = slidingCoordToWorld(i, state.gridSize);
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

    const syncSlidingPositions = () => {
      const state = propsRef.current.puzzle;
      if (!state) return;
      const curTheme = propsRef.current.theme || 'numbers';
      const hintIdx = propsRef.current.hintTileIdx ?? null;

      if (state.gridSize !== builtGridSize || curTheme !== builtTheme) {
        rebuildAllTiles();
      }

      const maxVal = state.gridSize * state.gridSize - 1;
      for (let i = 0; i < state.tiles.length; i++) {
        const val = state.tiles[i];
        if (val === 0) continue;
        const tv = tileVisuals.get(val);
        if (!tv) continue;

        const [wx, wz] = slidingCoordToWorld(i, state.gridSize);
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
          tv.sideMat.color.setHex(inCorrect ? 0x16a34a : 0xf59e0b);
        }

        tv.faceMat.emissive.setHex(isHint ? 0xf59e0b : 0x000000);
        tv.faceMat.emissiveIntensity = isHint ? 0.45 : 0;
      }
    };

    syncRef.current = syncSlidingPositions;
    rebuildAllTiles();
    syncSlidingPositions();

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
          if (tv && propsRef.current.movableSet?.has(tv.currentIdx)) {
            propsRef.current.onSlideTile?.(tv.currentIdx);
          }
          break;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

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
  }, [brandLogoUrl, variant]);

  useEffect(() => {
    syncRef.current?.();
  }, [match3, selectedIdx, hintPair, puzzle, theme, hintTileIdx]);

  return (
    <div
      ref={mountRef}
      className={`w-full h-full touch-none overscroll-none cursor-pointer ${
        variant === 'candy' ? 'bg-[#67c6f7]' : 'bg-[#1d4ed8]'
      }`}
      aria-label={variant === 'candy' ? '3D Candy Match Puzzle Board' : '3D Sliding Puzzle Board'}
    />
  );
};
