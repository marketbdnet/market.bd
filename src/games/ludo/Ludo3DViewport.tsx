import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createBrandLogoMedallionTexture,
  createCanvasTexture,
  createThreeStudioContext,
  scheduleNextThreeFrame,
} from '../services/threeStudio';
import {
  getTokenBoardCoord,
  LUDO_HOME_COLUMNS,
  LUDO_MAIN_TRACK,
  LUDO_SAFE_INDICES,
  LudoColor,
  LudoEngineState,
} from './ludoEngine';

interface Ludo3DViewportProps {
  ludo: LudoEngineState;
  movableTokens: Set<number>;
  diceRolling: boolean;
  onSelectToken: (tokenIdx: number) => void;
  onRollDice?: () => void;
  brandLogoUrl?: string;
}

const COLOR_HEX: Record<LudoColor, number> = {
  red: 0xef1a1a,
  green: 0x009e1b,
  yellow: 0xf5a600,
  blue: 0x126de0,
};

const COLOR_CSS: Record<LudoColor, string> = {
  red: '#ef1a1a',
  green: '#009e1b',
  yellow: '#f5a600',
  blue: '#126de0',
};

const COLOR_GLOW_CSS: Record<LudoColor, string> = {
  red: '#ff6666',
  green: '#34e855',
  yellow: '#ffe14d',
  blue: '#4da6ff',
};

function coordToWorld(row: number, col: number): [number, number] {
  return [col - 7, row - 7];
}

function createLudoPawnGeometry(): THREE.LatheGeometry {
  const pts: [number, number][] = [
    [0, 0],
    [0.37, 0],
    [0.38, 0.1],
    [0.27, 0.18],
    [0.15, 0.49],
    [0.22, 0.56],
    [0.15, 0.61],
    [0.24, 0.78],
    [0.16, 0.89],
    [0, 0.92],
  ];
  return new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    24
  );
}

function createGoldenDieFaceTexture(pips: number, maxAnisotropy: number): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    (ctx, s) => {
      // Rich metallic golden face matching Ludo Boss hero die
      const bg = ctx.createRadialGradient(s * 0.36, s * 0.3, s * 0.08, s * 0.5, s * 0.5, s * 0.72);
      bg.addColorStop(0, '#fff799');
      bg.addColorStop(0.45, '#ffd400');
      bg.addColorStop(0.85, '#e59400');
      bg.addColorStop(1, '#b46200');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, s, s);

      ctx.strokeStyle = 'rgba(255, 250, 210, 0.65)';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, s - 8, s - 8);

      const c1 = s * 0.27;
      const c2 = s * 0.5;
      const c3 = s * 0.73;
      const coords: Record<number, [number, number][]> = {
        1: [[c2, c2]],
        2: [
          [c1, c1],
          [c3, c3],
        ],
        3: [
          [c1, c1],
          [c2, c2],
          [c3, c3],
        ],
        4: [
          [c1, c1],
          [c3, c1],
          [c1, c3],
          [c3, c3],
        ],
        5: [
          [c1, c1],
          [c3, c1],
          [c2, c2],
          [c1, c3],
          [c3, c3],
        ],
        6: [
          [c1, c1],
          [c3, c1],
          [c1, c2],
          [c3, c2],
          [c1, c3],
          [c3, c3],
        ],
      };

      const radius = pips === 1 ? 26 : 19;
      for (const [px, py] of coords[pips] || coords[1]) {
        // Golden recessed rim shadow
        ctx.fillStyle = 'rgba(120, 53, 0, 0.55)';
        ctx.beginPath();
        ctx.arc(px, py + 2, radius + 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Deep glossy obsidian pip
        const pipGrad = ctx.createRadialGradient(px - radius * 0.25, py - radius * 0.28, 2, px, py, radius);
        pipGrad.addColorStop(0, '#334155');
        pipGrad.addColorStop(0.55, '#090d16');
        pipGrad.addColorStop(1, '#020617');
        ctx.fillStyle = pipGrad;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();

        // Crisp white specular catchlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.beginPath();
        ctx.arc(px - radius * 0.34, py - radius * 0.34, radius * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    maxAnisotropy
  );
}

function getDieRotationForValue(val: number | null): THREE.Euler {
  switch (val) {
    case 1:
      return new THREE.Euler(0, 0, Math.PI / 2);
    case 6:
      return new THREE.Euler(0, 0, -Math.PI / 2);
    case 2:
      return new THREE.Euler(0, 0, 0);
    case 5:
      return new THREE.Euler(Math.PI, 0, 0);
    case 3:
      return new THREE.Euler(-Math.PI / 2, 0, 0);
    case 4:
      return new THREE.Euler(Math.PI / 2, 0, 0);
    default:
      return new THREE.Euler(0.35, 0.5, 0.2);
  }
}

export const Ludo3DViewport: React.FC<Ludo3DViewportProps> = ({
  ludo,
  movableTokens,
  diceRolling,
  onSelectToken,
  onRollDice,
  brandLogoUrl,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({
    ludo,
    movableTokens,
    diceRolling,
    onSelectToken,
    onRollDice,
  });
  propsRef.current = { ludo, movableTokens, diceRolling, onSelectToken, onRollDice };

  const syncTokensRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const studio = createThreeStudioContext(mount, {
      backgroundHex: 0x1d4ed8,
      fogNear: 38,
      fogFar: 82,
      exposure: 1.24,
      envIntensity: 0.9,
      shadowBound: 12,
      keyLightPos: [8, 22, 10],
      keyIntensity: 2.85,
      hemiSkyHex: 0xffffff,
      hemiGroundHex: 0x3b82f6,
      hemiIntensity: 1.28,
      fov: 45,
    });

    const { scene, camera, renderer, isSoftwareGl } = studio;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    camera.position.set(0, 17.8, 10.6);
    camera.lookAt(0, 0.1, 0.7);

    // Bright Polished Ivory-Royal Frame + 24K Gold Inner Bezel (Ludo Boss Tabletop)
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    const frameMesh = new THREE.Mesh(new RoundedBoxGeometry(16.5, 0.7, 16.5, 4, 0.24), frameMat);
    frameMesh.position.set(0, -0.37, 0);
    frameMesh.receiveShadow = true;
    scene.add(frameMesh);

    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd000,
      metalness: 0.75,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });
    const goldBorder = new THREE.Mesh(new THREE.BoxGeometry(15.42, 0.68, 15.42), goldMat);
    goldBorder.position.set(0, -0.34, 0);
    scene.add(goldBorder);

    // Front Golden Dice Tray Apron
    const apronBox = new THREE.Mesh(new RoundedBoxGeometry(4.6, 0.56, 2.35, 3, 0.16), frameMat);
    apronBox.position.set(0, -0.39, 9.15);
    scene.add(apronBox);

    const feltPad = new THREE.Mesh(
      new RoundedBoxGeometry(3.8, 0.14, 1.82, 2, 0.05),
      new THREE.MeshPhysicalMaterial({
        color: 0x059669,
        roughness: 0.22,
        clearcoat: 0.85,
      })
    );
    feltPad.position.set(0, -0.09, 9.15);
    feltPad.userData = { rollDicePad: true };
    scene.add(feltPad);

    // High-DPI Crisp Ludo Boss Porcelain Board Texture
    const trackMap = new Map<string, number>();
    LUDO_MAIN_TRACK.forEach((c, i) => trackMap.set(`${c.row},${c.col}`, i));
    const homeMap = new Map<string, LudoColor>();
    (['red', 'green', 'yellow', 'blue'] as LudoColor[]).forEach((c) => {
      LUDO_HOME_COLUMNS[c].forEach((coord, i) => {
        if (i < 5) homeMap.set(`${coord.row},${coord.col}`, c);
      });
    });

    const boardTex = createCanvasTexture(
      1024,
      (ctx, s) => {
        const cell = s / 15;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, s, s);

        const drawDirectionalArrow = (cx: number, cy: number, dir: 'right' | 'down' | 'left' | 'up', color: string) => {
          ctx.save();
          ctx.translate(cx, cy);
          const rot =
            dir === 'right' ? 0 : dir === 'down' ? Math.PI / 2 : dir === 'left' ? Math.PI : -Math.PI / 2;
          ctx.rotate(rot);
          ctx.strokeStyle = color;
          ctx.lineWidth = 5.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(-cell * 0.22, 0);
          ctx.lineTo(cell * 0.22, 0);
          ctx.moveTo(cell * 0.05, -cell * 0.16);
          ctx.lineTo(cell * 0.23, 0);
          ctx.lineTo(cell * 0.05, cell * 0.16);
          ctx.stroke();
          ctx.restore();
        };

        for (let r = 0; r < 15; r++) {
          for (let c = 0; c < 15; c++) {
            const x = c * cell;
            const y = r * cell;
            const key = `${r},${c}`;

            let bg = '#ffffff';
            if (r < 6 && c < 6) bg = COLOR_CSS.red;
            else if (r < 6 && c > 8) bg = COLOR_CSS.green;
            else if (r > 8 && c < 6) bg = COLOR_CSS.blue;
            else if (r > 8 && c > 8) bg = COLOR_CSS.yellow;
            else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) bg = '#ffffff';

            const trackIdx = trackMap.get(key);
            const homeColor = homeMap.get(key);
            if (homeColor) bg = COLOR_CSS[homeColor];
            else if (trackIdx === 0) bg = COLOR_CSS.red;
            else if (trackIdx === 13) bg = COLOR_CSS.green;
            else if (trackIdx === 26) bg = COLOR_CSS.yellow;
            else if (trackIdx === 39) bg = COLOR_CSS.blue;

            ctx.fillStyle = bg;
            ctx.fillRect(x, y, cell, cell);

            if (r >= 6 && r <= 8 && c >= 6 && c <= 8) continue;
            if ((r < 6 || r > 8) && (c < 6 || c > 8)) continue;

            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 2.6;
            ctx.strokeRect(x, y, cell, cell);

            // Home column entry arrows (matching Ludo Boss screenshot)
            const cx = x + cell / 2;
            const cy = y + cell / 2;
            if (r === 7 && c === 0) drawDirectionalArrow(cx, cy, 'right', COLOR_CSS.red);
            else if (r === 0 && c === 7) drawDirectionalArrow(cx, cy, 'down', COLOR_CSS.green);
            else if (r === 7 && c === 14) drawDirectionalArrow(cx, cy, 'left', COLOR_CSS.yellow);
            else if (r === 14 && c === 7) drawDirectionalArrow(cx, cy, 'up', COLOR_CSS.blue);

            if (trackIdx !== undefined && LUDO_SAFE_INDICES.has(trackIdx)) {
              const isStartSquare =
                trackIdx === 0 || trackIdx === 13 || trackIdx === 26 || trackIdx === 39;
              ctx.fillStyle = isStartSquare ? '#ffffff' : '#9ca3af';
              ctx.beginPath();
              for (let p = 0; p < 5; p++) {
                const a1 = (p * 2 * Math.PI) / 5 - Math.PI / 2;
                const a2 = a1 + Math.PI / 5;
                if (p === 0)
                  ctx.moveTo(cx + Math.cos(a1) * cell * 0.35, cy + Math.sin(a1) * cell * 0.35);
                else ctx.lineTo(cx + Math.cos(a1) * cell * 0.35, cy + Math.sin(a1) * cell * 0.35);
                ctx.lineTo(cx + Math.cos(a2) * cell * 0.15, cy + Math.sin(a2) * cell * 0.15);
              }
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = isStartSquare ? '#1e293b' : '#4b5563';
              ctx.lineWidth = 1.8;
              ctx.stroke();
            }
          }
        }

        // Crisp White Yards with Bold Dark Outlines & Vivid Circular Token Wells
        const drawYardPocket = (cx: number, cy: number, color: string, glow: string) => {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(cx * cell, cy * cell, 4.2 * cell, 4.2 * cell, 14);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 5;
          ctx.stroke();

          for (const [dx, dy] of [
            [1.1, 1.1],
            [3.1, 1.1],
            [1.1, 3.1],
            [3.1, 3.1],
          ]) {
            const px = (cx + dx) * cell;
            const py = (cy + dy) * cell;
            const rg = ctx.createRadialGradient(px - 8, py - 9, 4, px, py, cell * 0.56);
            rg.addColorStop(0, glow);
            rg.addColorStop(1, color);
            ctx.fillStyle = rg;
            ctx.beginPath();
            ctx.arc(px, py, cell * 0.54, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 3.5;
            ctx.stroke();
          }
        };
        drawYardPocket(0.9, 0.9, COLOR_CSS.red, COLOR_GLOW_CSS.red);
        drawYardPocket(9.9, 0.9, COLOR_CSS.green, COLOR_GLOW_CSS.green);
        drawYardPocket(0.9, 9.9, COLOR_CSS.blue, COLOR_GLOW_CSS.blue);
        drawYardPocket(9.9, 9.9, COLOR_CSS.yellow, COLOR_GLOW_CSS.yellow);

        // Center 3x3 Diagonal Home Pinwheel Triangles
        const c0 = 6 * cell;
        const c1 = 9 * cell;
        const mid = 7.5 * cell;
        const tris: [number, number, number, number, string][] = [
          [c0, c0, c0, c1, COLOR_CSS.red],
          [c0, c0, c1, c0, COLOR_CSS.green],
          [c1, c0, c1, c1, COLOR_CSS.yellow],
          [c0, c1, c1, c1, COLOR_CSS.blue],
        ];
        for (const [x1, y1, x2, y2, col] of tris) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(mid, mid);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3.5;
          ctx.stroke();
        }
      },
      maxAniso
    );

    const boardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 15),
      new THREE.MeshPhysicalMaterial({
        map: boardTex,
        roughness: 0.06,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        reflectivity: 1.0,
      })
    );
    boardMesh.rotation.x = -Math.PI / 2;
    boardMesh.position.y = 0.01;
    boardMesh.receiveShadow = true;
    scene.add(boardMesh);

    // Center Official MarketBD Logo Gold Crown Medallion at Home (0, 0, 0)
    const centerLogoTex = createBrandLogoMedallionTexture(maxAniso, brandLogoUrl);
    const centerCoinMat = new THREE.MeshPhysicalMaterial({
      map: centerLogoTex,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    });
    const centerBase = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.12, 0.09, 40), goldMat);
    centerBase.position.set(0, 0.055, 0);
    centerBase.castShadow = true;
    scene.add(centerBase);

    const centerLogoCap = new THREE.Mesh(new THREE.CircleGeometry(0.98, 40), centerCoinMat);
    centerLogoCap.rotation.x = -Math.PI / 2;
    centerLogoCap.position.set(0, 0.105, 0);
    scene.add(centerLogoCap);

    // Rounded Metallic Glossy 3D Golden Dice (Ludo Boss Signature Hero Die)
    const dieMats = [1, 6, 2, 5, 3, 4].map(
      (n) =>
        new THREE.MeshPhysicalMaterial({
          map: createGoldenDieFaceTexture(n, maxAniso),
          roughness: 0.08,
          metalness: 0.35,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
        })
    );
    const diceMesh = new THREE.Mesh(new RoundedBoxGeometry(1.24, 1.24, 1.24, 4, 0.18), dieMats);
    diceMesh.position.set(0, 0.62, 9.15);
    diceMesh.castShadow = true;
    diceMesh.userData = { rollDicePad: true };
    scene.add(diceMesh);

    // 16 Crystal-Candy Glossy 3D Pawns + Pearl Tops + Golden Selection Halos
    const pawnGeo = createLudoPawnGeometry();
    const pearlGeo = new THREE.SphereGeometry(0.115, 16, 14);
    const pearlMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.03,
      clearcoat: 1.0,
    });
    const haloGeo = new THREE.TorusGeometry(0.46, 0.065, 12, 24);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffd600,
      emissiveIntensity: 2.0,
    });
    const hitCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.15, 10);
    const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });

    interface PawnVisual {
      seat: number;
      tokenIdx: number;
      group: THREE.Group;
      halo: THREE.Mesh;
      targetX: number;
      targetZ: number;
      movable: boolean;
    }

    const pawns: PawnVisual[] = [];
    const clickableObjects: THREE.Object3D[] = [diceMesh, feltPad];

    const rebuildPawns = () => {
      for (const p of pawns) {
        scene.remove(p.group);
      }
      pawns.length = 0;

      const state = propsRef.current.ludo;
      for (const pl of state.players) {
        const bodyMat = new THREE.MeshPhysicalMaterial({
          color: COLOR_HEX[pl.color],
          emissive: COLOR_HEX[pl.color],
          emissiveIntensity: 0.14,
          roughness: 0.04,
          metalness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          reflectivity: 1.0,
        });

        for (let ti = 0; ti < 4; ti++) {
          const g = new THREE.Group();
          const mesh = new THREE.Mesh(pawnGeo, bodyMat);
          mesh.castShadow = true;
          const collar = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.034, 8, 18), goldMat);
          collar.rotation.x = Math.PI / 2;
          collar.position.y = 0.56;

          const pearl = new THREE.Mesh(pearlGeo, pearlMat);
          pearl.position.y = 0.94;

          const halo = new THREE.Mesh(haloGeo, haloMat);
          halo.position.y = 0.04;
          halo.visible = false;

          const hitCyl = new THREE.Mesh(hitCylGeo, invisibleHitMat);
          hitCyl.position.y = 0.54;
          hitCyl.userData = { seat: pl.seatIndex, tokenIdx: ti };

          g.add(mesh, collar, pearl, halo, hitCyl);
          clickableObjects.push(hitCyl);

          const coord = getTokenBoardCoord(pl, ti);
          const [wx, wz] = coordToWorld(coord.row, coord.col);
          g.position.set(wx, 0.02, wz);
          scene.add(g);

          pawns.push({
            seat: pl.seatIndex,
            tokenIdx: ti,
            group: g,
            halo,
            targetX: wx,
            targetZ: wz,
            movable: false,
          });
        }
      }
    };

    const syncTargets = () => {
      const { ludo: state, movableTokens: movable } = propsRef.current;
      if (pawns.length !== state.players.length * 4) {
        rebuildPawns();
      }

      const coordGroups = new Map<string, { seat: number; tokenIdx: number }[]>();
      for (const pl of state.players) {
        for (let ti = 0; ti < 4; ti++) {
          const c = getTokenBoardCoord(pl, ti);
          const gk = `${c.row},${c.col}`;
          const list = coordGroups.get(gk) || [];
          list.push({ seat: pl.seatIndex, tokenIdx: ti });
          coordGroups.set(gk, list);
        }
      }

      for (const pv of pawns) {
        const pl = state.players[pv.seat];
        if (!pl) continue;
        const c = getTokenBoardCoord(pl, pv.tokenIdx);
        const gk = `${c.row},${c.col}`;
        const stack = coordGroups.get(gk) || [];
        const stackIdx = stack.findIndex(
          (item) => item.seat === pv.seat && item.tokenIdx === pv.tokenIdx
        );
        const spread = stack.length > 1 ? 0.2 : 0;
        const angle = (stackIdx / Math.max(1, stack.length)) * Math.PI * 2;
        const [wx, wz] = coordToWorld(c.row, c.col);
        pv.targetX = wx + Math.cos(angle) * spread;
        pv.targetZ = wz + Math.sin(angle) * spread;

        const isMovable = pv.seat === state.activeSeat && movable.has(pv.tokenIdx);
        pv.movable = isMovable;
        pv.halo.visible = isMovable;
      }
    };

    syncTokensRef.current = syncTargets;
    rebuildPawns();
    syncTargets();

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
      const hits = raycaster.intersectObjects(clickableObjects, false);
      for (const h of hits) {
        const d = h.object.userData;
        if (d?.rollDicePad) {
          propsRef.current.onRollDice?.();
          break;
        }
        if (typeof d?.tokenIdx === 'number' && typeof d?.seat === 'number') {
          if (
            d.seat === propsRef.current.ludo.activeSeat &&
            propsRef.current.movableTokens.has(d.tokenIdx)
          ) {
            propsRef.current.onSelectToken(d.tokenIdx);
            break;
          }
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

      const { ludo: state, diceRolling: rolling } = propsRef.current;
      if (rolling) {
        diceMesh.rotation.x += dt * 16;
        diceMesh.rotation.y += dt * 19;
        diceMesh.position.y = 1.12 + Math.abs(Math.sin(now * 0.015)) * 0.48;
      } else {
        const targetEuler = getDieRotationForValue(state.dice);
        diceMesh.rotation.x = THREE.MathUtils.damp(diceMesh.rotation.x, targetEuler.x, 14, dt);
        diceMesh.rotation.y = THREE.MathUtils.damp(diceMesh.rotation.y, targetEuler.y, 14, dt);
        diceMesh.rotation.z = THREE.MathUtils.damp(diceMesh.rotation.z, targetEuler.z, 14, dt);
        diceMesh.position.y = THREE.MathUtils.damp(diceMesh.position.y, 0.62, 14, dt);
      }

      for (const pv of pawns) {
        const dist = Math.hypot(pv.targetX - pv.group.position.x, pv.targetZ - pv.group.position.z);
        pv.group.position.x = THREE.MathUtils.damp(pv.group.position.x, pv.targetX, 14, dt);
        pv.group.position.z = THREE.MathUtils.damp(pv.group.position.z, pv.targetZ, 14, dt);

        const moveHop = dist > 0.08 ? Math.min(0.85, dist * 0.35) : 0;
        const readyBob = pv.movable ? 0.14 + Math.sin(now * 0.007 + pv.tokenIdx) * 0.06 : 0;
        pv.group.position.y = THREE.MathUtils.damp(
          pv.group.position.y,
          0.02 + moveHop + readyBob,
          16,
          dt
        );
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
  }, [brandLogoUrl]);

  useEffect(() => {
    syncTokensRef.current?.();
  }, [ludo, movableTokens]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none overscroll-none bg-[#1d4ed8] cursor-pointer"
      aria-label="3D Royal Ludo Board"
    />
  );
};
