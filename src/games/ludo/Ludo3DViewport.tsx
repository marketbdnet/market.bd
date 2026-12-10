import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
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
}

const COLOR_HEX: Record<LudoColor, number> = {
  red: 0xdc2626,
  green: 0x059669,
  yellow: 0xf59e0b,
  blue: 0x2563eb,
};

const COLOR_CSS: Record<LudoColor, string> = {
  red: '#dc2626',
  green: '#059669',
  yellow: '#f59e0b',
  blue: '#2563eb',
};

function coordToWorld(row: number, col: number): [number, number] {
  return [col - 7, row - 7];
}

function createLudoPawnGeometry(): THREE.LatheGeometry {
  const pts: [number, number][] = [
    [0, 0],
    [0.34, 0],
    [0.35, 0.08],
    [0.26, 0.14],
    [0.14, 0.45],
    [0.2, 0.52],
    [0.14, 0.56],
    [0.22, 0.72],
    [0.17, 0.84],
    [0, 0.88],
  ];
  return new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    20
  );
}

function createDieFaceTexture(pips: number): THREE.CanvasTexture {
  return createCanvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#d6d3d1';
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

    ctx.fillStyle = pips === 1 ? '#dc2626' : '#1c1917';
    for (const [px, py] of coords[pips] || coords[1]) {
      ctx.beginPath();
      ctx.arc(px, py, pips === 1 ? 15 : 11, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getDieRotationForValue(val: number | null): THREE.Euler {
  // BoxGeometry face order: +X(1), -X(6), +Y(2=top when 0), -Y(5), +Z(3), -Z(4)
  // Rotate so face `val` points +Y (upward)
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
      backgroundHex: 0x1a0f08,
      fogNear: 28,
      fogFar: 64,
      exposure: 1.15,
      shadowBound: 12,
      keyLightPos: [9, 20, 11],
      hemiSkyHex: 0xfef3c7,
      hemiGroundHex: 0x29170b,
      fov: 45,
    });

    const { scene, camera, renderer, isSoftwareGl } = studio;
    camera.position.set(0, 17.8, 10.6);
    camera.lookAt(0, 0.1, 0.7);

    // Royal Mahogany Board Frame
    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(16.4, 0.65, 16.4),
      new THREE.MeshPhysicalMaterial({
        color: 0x451a03,
        roughness: 0.36,
        clearcoat: 0.7,
      })
    );
    frameMesh.position.set(0, -0.34, 0);
    frameMesh.receiveShadow = true;
    scene.add(frameMesh);

    // Front Dice Pedestal Apron
    const apronBox = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.55, 2.2),
      new THREE.MeshPhysicalMaterial({
        color: 0x451a03,
        roughness: 0.36,
        clearcoat: 0.7,
      })
    );
    apronBox.position.set(0, -0.39, 9.1);
    scene.add(apronBox);

    const feltPad = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.08, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.9 })
    );
    feltPad.position.set(0, -0.09, 9.1);
    feltPad.userData = { rollDicePad: true };
    scene.add(feltPad);

    // High-DPI 15x15 Parchisi Board Surface Texture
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
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(0, 0, s, s);

        for (let r = 0; r < 15; r++) {
          for (let c = 0; c < 15; c++) {
            const x = c * cell;
            const y = r * cell;
            const key = `${r},${c}`;

            let bg = '#fffbeb';
            if (r < 6 && c < 6) bg = COLOR_CSS.red;
            else if (r < 6 && c > 8) bg = COLOR_CSS.green;
            else if (r > 8 && c < 6) bg = COLOR_CSS.blue;
            else if (r > 8 && c > 8) bg = COLOR_CSS.yellow;
            else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) bg = '#1c1917';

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

            ctx.strokeStyle = 'rgba(41, 37, 36, 0.45)';
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, cell, cell);

            if (trackIdx !== undefined && LUDO_SAFE_INDICES.has(trackIdx)) {
              ctx.fillStyle = 'rgba(255,255,255,0.88)';
              ctx.beginPath();
              const cx = x + cell / 2;
              const cy = y + cell / 2;
              for (let p = 0; p < 5; p++) {
                const a1 = (p * 2 * Math.PI) / 5 - Math.PI / 2;
                const a2 = a1 + Math.PI / 5;
                if (p === 0) ctx.moveTo(cx + Math.cos(a1) * cell * 0.34, cy + Math.sin(a1) * cell * 0.34);
                else ctx.lineTo(cx + Math.cos(a1) * cell * 0.34, cy + Math.sin(a1) * cell * 0.34);
                ctx.lineTo(cx + Math.cos(a2) * cell * 0.16, cy + Math.sin(a2) * cell * 0.16);
              }
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = 'rgba(28, 25, 23, 0.55)';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
          }
        }

        // Cream inner pockets in each corner yard
        const drawYardPocket = (cx: number, cy: number, color: string) => {
          ctx.fillStyle = '#fffbeb';
          ctx.beginPath();
          ctx.roundRect(cx * cell, cy * cell, 4.3 * cell, 4.3 * cell, 26);
          ctx.fill();
          ctx.strokeStyle = '#292524';
          ctx.lineWidth = 4;
          ctx.stroke();

          for (const [dx, dy] of [
            [1.15, 1.15],
            [3.15, 1.15],
            [1.15, 3.15],
            [3.15, 3.15],
          ]) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc((cx + dx) * cell, (cy + dy) * cell, cell * 0.54, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3;
            ctx.stroke();
          }
        };
        drawYardPocket(0.85, 0.85, COLOR_CSS.red);
        drawYardPocket(9.85, 0.85, COLOR_CSS.green);
        drawYardPocket(0.85, 9.85, COLOR_CSS.blue);
        drawYardPocket(9.85, 9.85, COLOR_CSS.yellow);

        // Center 3x3 diagonal pinwheel home triangles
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
          ctx.strokeStyle = '#1c1917';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      },
      renderer.capabilities.getMaxAnisotropy()
    );

    const boardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 15),
      new THREE.MeshStandardMaterial({
        map: boardTex,
        roughness: 0.42,
        metalness: 0.05,
      })
    );
    boardMesh.rotation.x = -Math.PI / 2;
    boardMesh.position.y = 0.01;
    boardMesh.receiveShadow = true;
    scene.add(boardMesh);

    // Center Golden Trophy Pedestal at Home (0, 0, 0)
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.88,
      roughness: 0.2,
    });
    const centerOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), goldMat);
    centerOrb.position.set(0, 0.55, 0);
    centerOrb.castShadow = true;
    scene.add(centerOrb);

    // Raised 3D Mahogany Yard Trim Borders for extra tactile depth
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x29170b, roughness: 0.5 });
    for (const [rx, rz] of [
      [-4.5, -4.5],
      [4.5, -4.5],
      [-4.5, 4.5],
      [4.5, 4.5],
    ]) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.09, 5.8), rimMat);
      collar.position.set(rx, -0.02, rz);
      scene.add(collar);
    }

    // 3D Ivory Pip Die on the Front Tray
    const dieMats = [1, 6, 2, 5, 3, 4].map(
      (n) =>
        new THREE.MeshPhysicalMaterial({
          map: createDieFaceTexture(n),
          roughness: 0.22,
          clearcoat: 0.8,
        })
    );
    const diceMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 1.15), dieMats);
    diceMesh.position.set(0, 0.56, 9.1);
    diceMesh.castShadow = true;
    diceMesh.userData = { rollDicePad: true };
    scene.add(diceMesh);

    // 16 Turned 3D Pawn Groups + Golden Selection Halos
    const pawnGeo = createLudoPawnGeometry();
    const haloGeo = new THREE.TorusGeometry(0.44, 0.055, 10, 24);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.4,
    });
    const hitCylGeo = new THREE.CylinderGeometry(0.48, 0.48, 1.05, 10);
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
          roughness: 0.2,
          metalness: 0.15,
          clearcoat: 0.9,
          clearcoatRoughness: 0.12,
        });

        for (let ti = 0; ti < 4; ti++) {
          const g = new THREE.Group();
          const mesh = new THREE.Mesh(pawnGeo, bodyMat);
          mesh.castShadow = true;
          const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.03, 8, 16), goldMat);
          collar.rotation.x = Math.PI / 2;
          collar.position.y = 0.54;

          const halo = new THREE.Mesh(haloGeo, haloMat);
          halo.position.y = 0.04;
          halo.visible = false;

          const hitCyl = new THREE.Mesh(hitCylGeo, invisibleHitMat);
          hitCyl.position.y = 0.52;
          hitCyl.userData = { seat: pl.seatIndex, tokenIdx: ti };

          g.add(mesh, collar, halo, hitCyl);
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

      // Compute stack groups so overlapping tokens separate cleanly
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

    // Raycast clicks on Pawns + 3D Die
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

      centerOrb.rotation.y += dt * 1.1;

      // Animate 3D Die tumble or settle to active rolled pip face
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
        diceMesh.position.y = THREE.MathUtils.damp(diceMesh.position.y, 0.54, 14, dt);
      }

      // Smooth damped hopping motion for all 16 tokens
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
  }, []);

  useEffect(() => {
    syncTokensRef.current?.();
  }, [ludo, movableTokens]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none overscroll-none bg-stone-950 cursor-pointer"
      aria-label="3D Royal Ludo Board"
    />
  );
};
