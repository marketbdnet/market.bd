import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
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
  red: 0xff1744,
  green: 0x00c853,
  yellow: 0xffd600,
  blue: 0x007bff,
};

const COLOR_CSS: Record<LudoColor, string> = {
  red: '#ff1744',
  green: '#00c853',
  yellow: '#ffd600',
  blue: '#007bff',
};

const COLOR_GLOW_CSS: Record<LudoColor, string> = {
  red: '#ff5277',
  green: '#34eb7a',
  yellow: '#ffe94d',
  blue: '#3da0ff',
};

function coordToWorld(row: number, col: number): [number, number] {
  return [col - 7, row - 7];
}

function createLudoPawnGeometry(): THREE.LatheGeometry {
  const pts: [number, number][] = [
    [0, 0],
    [0.36, 0],
    [0.37, 0.09],
    [0.27, 0.16],
    [0.145, 0.48],
    [0.21, 0.55],
    [0.14, 0.59],
    [0.23, 0.76],
    [0.16, 0.87],
    [0, 0.9],
  ];
  return new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    24
  );
}

function createDieFaceTexture(pips: number, maxAnisotropy: number): THREE.CanvasTexture {
  return createCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, s - 6, s - 6);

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

      ctx.fillStyle = pips === 1 ? '#ff1744' : '#090d16';
      for (const [px, py] of coords[pips] || coords[1]) {
        ctx.beginPath();
        ctx.arc(px, py, pips === 1 ? 16 : 11.5, 0, Math.PI * 2);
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
      backgroundHex: 0x08142c,
      fogNear: 34,
      fogFar: 74,
      exposure: 1.14,
      envIntensity: 0.62,
      shadowBound: 12,
      keyLightPos: [9, 22, 11],
      keyIntensity: 2.55,
      hemiSkyHex: 0xffffff,
      hemiGroundHex: 0x0f172a,
      hemiIntensity: 1.0,
      fov: 45,
    });

    const { scene, camera, renderer, isSoftwareGl } = studio;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    camera.position.set(0, 17.8, 10.6);
    camera.lookAt(0, 0.1, 0.7);

    // Glossy Piano-Black Obsidian Board Frame + 24K Gold Bezel Rim
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: 0x090d16,
      roughness: 0.08,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.65, 16.4), frameMat);
    frameMesh.position.set(0, -0.34, 0);
    frameMesh.receiveShadow = true;
    scene.add(frameMesh);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd600,
      metalness: 0.9,
      roughness: 0.14,
    });
    const goldBorder = new THREE.Mesh(new THREE.BoxGeometry(15.32, 0.68, 15.32), goldMat);
    goldBorder.position.set(0, -0.33, 0);
    scene.add(goldBorder);

    // Front Dice Pedestal Apron (Obsidian + Gold + Emerald Velvet Pad)
    const apronBox = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.55, 2.25), frameMat);
    apronBox.position.set(0, -0.39, 9.1);
    scene.add(apronBox);

    const feltPad = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.1, 1.75),
      new THREE.MeshPhysicalMaterial({
        color: 0x008744,
        roughness: 0.25,
        clearcoat: 0.7,
      })
    );
    feltPad.position.set(0, -0.09, 9.1);
    feltPad.userData = { rollDicePad: true };
    scene.add(feltPad);

    // High-DPI Glossy Porcelain Royal Ludo Board Surface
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
            else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) bg = '#090d16';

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

            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 2.4;
            ctx.strokeRect(x, y, cell, cell);

            if (trackIdx !== undefined && LUDO_SAFE_INDICES.has(trackIdx)) {
              const isStartSquare =
                trackIdx === 0 || trackIdx === 13 || trackIdx === 26 || trackIdx === 39;
              ctx.fillStyle = isStartSquare ? '#ffffff' : '#ffd600';
              ctx.beginPath();
              const cx = x + cell / 2;
              const cy = y + cell / 2;
              for (let p = 0; p < 5; p++) {
                const a1 = (p * 2 * Math.PI) / 5 - Math.PI / 2;
                const a2 = a1 + Math.PI / 5;
                if (p === 0)
                  ctx.moveTo(cx + Math.cos(a1) * cell * 0.36, cy + Math.sin(a1) * cell * 0.36);
                else ctx.lineTo(cx + Math.cos(a1) * cell * 0.36, cy + Math.sin(a1) * cell * 0.36);
                ctx.lineTo(cx + Math.cos(a2) * cell * 0.16, cy + Math.sin(a2) * cell * 0.16);
              }
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          }
        }

        // Porcelain-White Inner Yard Pockets + Glossy Color Jewels
        const drawYardPocket = (cx: number, cy: number, color: string, glow: string) => {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(cx * cell, cy * cell, 4.3 * cell, 4.3 * cell, 28);
          ctx.fill();
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 5;
          ctx.stroke();

          for (const [dx, dy] of [
            [1.15, 1.15],
            [3.15, 1.15],
            [1.15, 3.15],
            [3.15, 3.15],
          ]) {
            const px = (cx + dx) * cell;
            const py = (cy + dy) * cell;
            const rg = ctx.createRadialGradient(px - 8, py - 8, 4, px, py, cell * 0.56);
            rg.addColorStop(0, glow);
            rg.addColorStop(1, color);
            ctx.fillStyle = rg;
            ctx.beginPath();
            ctx.arc(px, py, cell * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 3;
            ctx.stroke();
          }
        };
        drawYardPocket(0.85, 0.85, COLOR_CSS.red, COLOR_GLOW_CSS.red);
        drawYardPocket(9.85, 0.85, COLOR_CSS.green, COLOR_GLOW_CSS.green);
        drawYardPocket(0.85, 9.85, COLOR_CSS.blue, COLOR_GLOW_CSS.blue);
        drawYardPocket(9.85, 9.85, COLOR_CSS.yellow, COLOR_GLOW_CSS.yellow);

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
          ctx.strokeStyle = '#090d16';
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

    // Glossy 3D Ivory Pip Die on the Front Tray
    const dieMats = [1, 6, 2, 5, 3, 4].map(
      (n) =>
        new THREE.MeshPhysicalMaterial({
          map: createDieFaceTexture(n, maxAniso),
          roughness: 0.06,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
        })
    );
    const diceMesh = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.18, 1.18), dieMats);
    diceMesh.position.set(0, 0.56, 9.1);
    diceMesh.castShadow = true;
    diceMesh.userData = { rollDicePad: true };
    scene.add(diceMesh);

    // 16 Crystal-Candy Glossy 3D Pawns + Pearl Tops + Golden Selection Halos
    const pawnGeo = createLudoPawnGeometry();
    const pearlGeo = new THREE.SphereGeometry(0.11, 14, 12);
    const pearlMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.04,
      clearcoat: 1.0,
    });
    const haloGeo = new THREE.TorusGeometry(0.45, 0.06, 10, 24);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffd600,
      emissiveIntensity: 1.8,
    });
    const hitCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.1, 10);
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
          emissiveIntensity: 0.16,
          roughness: 0.05,
          metalness: 0.05,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          reflectivity: 1.0,
        });

        for (let ti = 0; ti < 4; ti++) {
          const g = new THREE.Group();
          const mesh = new THREE.Mesh(pawnGeo, bodyMat);
          mesh.castShadow = true;
          const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.032, 8, 18), goldMat);
          collar.rotation.x = Math.PI / 2;
          collar.position.y = 0.55;

          const pearl = new THREE.Mesh(pearlGeo, pearlMat);
          pearl.position.y = 0.92;

          const halo = new THREE.Mesh(haloGeo, haloMat);
          halo.position.y = 0.04;
          halo.visible = false;

          const hitCyl = new THREE.Mesh(hitCylGeo, invisibleHitMat);
          hitCyl.position.y = 0.52;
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
        diceMesh.position.y = 1.05 + Math.abs(Math.sin(now * 0.015)) * 0.45;
      } else {
        const targetEuler = getDieRotationForValue(state.dice);
        diceMesh.rotation.x = THREE.MathUtils.damp(diceMesh.rotation.x, targetEuler.x, 14, dt);
        diceMesh.rotation.y = THREE.MathUtils.damp(diceMesh.rotation.y, targetEuler.y, 14, dt);
        diceMesh.rotation.z = THREE.MathUtils.damp(diceMesh.rotation.z, targetEuler.z, 14, dt);
        diceMesh.position.y = THREE.MathUtils.damp(diceMesh.position.y, 0.56, 14, dt);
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
      className="w-full h-full touch-none overscroll-none bg-[#08142c] cursor-pointer"
      aria-label="3D Royal Ludo Board"
    />
  );
};
