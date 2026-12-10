import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  createThreeStudioContext,
  scheduleNextThreeFrame,
} from '../services/threeStudio';
import {
  GridPoint,
  SnakeDirection,
  SnakeEngineState,
  getTickIntervalMs,
} from './snakeEngine';

interface Snake3DViewportProps {
  engine: SnakeEngineState;
  cameraPreset: 'iso' | 'top';
}

interface BurstShard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

function gridToWorld(pt: GridPoint, gridSize: number): [number, number] {
  const half = (gridSize - 1) / 2;
  return [pt.x - half, pt.y - half];
}

function directionToYaw(dir: SnakeDirection): number {
  switch (dir) {
    case 'UP':
      return Math.PI;
    case 'DOWN':
      return 0;
    case 'LEFT':
      return -Math.PI / 2;
    case 'RIGHT':
    default:
      return Math.PI / 2;
  }
}

function createSerpentHead(isAi: boolean): {
  group: THREE.Group;
  tongue: THREE.Group;
} {
  const group = new THREE.Group();
  const primaryHex = isAi ? 0x0284c7 : 0x059669;
  const trimHex = isAi ? 0x38bdf8 : 0xfacc15;

  const headMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    roughness: 0.22,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimHex,
    roughness: 0.25,
    metalness: 0.85,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: isAi ? 0x7dd3fc : 0xfef08a,
    emissive: isAi ? 0x0ea5e9 : 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.1,
  });

  // Main cranium
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), headMat);
  cranium.scale.set(1.05, 0.78, 1.25);
  cranium.position.set(0, 0.38, 0.02);
  cranium.castShadow = true;
  group.add(cranium);

  // Sculpted snout
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.42), headMat);
  snout.position.set(0, 0.3, 0.36);
  snout.castShadow = true;
  group.add(snout);

  // Cobra hood flare crests
  const hoodGeo = new THREE.BoxGeometry(0.24, 0.16, 0.56);
  const leftHood = new THREE.Mesh(hoodGeo, trimMat);
  leftHood.position.set(-0.42, 0.36, -0.08);
  leftHood.rotation.y = 0.25;
  leftHood.rotation.z = -0.22;
  group.add(leftHood);

  const rightHood = new THREE.Mesh(hoodGeo, trimMat);
  rightHood.position.set(0.42, 0.36, -0.08);
  rightHood.rotation.y = -0.25;
  rightHood.rotation.z = 0.22;
  group.add(rightHood);

  // Dorsal crown ridge
  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 6), trimMat);
  crest.rotation.x = -Math.PI * 0.45;
  crest.position.set(0, 0.62, -0.05);
  group.add(crest);

  // Glowing amber/cyan eyes
  const eyeGeo = new THREE.SphereGeometry(0.11, 12, 12);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.24, 0.5, 0.26);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.24, 0.5, 0.26);
  group.add(eyeL, eyeR);

  // Dark slit pupils
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090d16 });
  const pupilGeo = new THREE.BoxGeometry(0.03, 0.11, 0.05);
  const pupL = new THREE.Mesh(pupilGeo, pupilMat);
  pupL.position.set(-0.26, 0.51, 0.35);
  const pupR = new THREE.Mesh(pupilGeo, pupilMat);
  pupR.position.set(0.26, 0.51, 0.35);
  group.add(pupL, pupR);

  // Forked crimson tongue
  const tongue = new THREE.Group();
  const tongueMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 0.4,
    roughness: 0.3,
  });
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.32), tongueMat);
  stem.position.set(0, 0, 0.16);
  const forkL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.14), tongueMat);
  forkL.position.set(-0.05, 0, 0.34);
  forkL.rotation.y = -0.45;
  const forkR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.14), tongueMat);
  forkR.position.set(0.05, 0, 0.34);
  forkR.rotation.y = 0.45;
  tongue.add(stem, forkL, forkR);
  tongue.position.set(0, 0.22, 0.52);
  group.add(tongue);

  return { group, tongue };
}

function createRubyApple(): THREE.Group {
  const g = new THREE.Group();
  const appleMat = new THREE.MeshPhysicalMaterial({
    color: 0xef4444,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), appleMat);
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x15803d,
    emissiveIntensity: 0.3,
    roughness: 0.35,
  });
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.14), leafMat);
  leaf.position.set(0.14, 0.94, 0);
  leaf.rotation.z = 0.45;
  g.add(leaf);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 16),
    new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.45 })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  g.add(shadowDisc);

  return g;
}

function createBonusOrb(): THREE.Group {
  const g = new THREE.Group();
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    metalness: 0.85,
    roughness: 0.12,
    clearcoat: 1.0,
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), coreMat);
  star.position.y = 0.62;
  g.add(star);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.6,
    metalness: 0.9,
    roughness: 0.2,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.045, 8, 24), ringMat);
  ring.position.y = 0.62;
  g.add(ring);
  return g;
}

export const Snake3DViewport: React.FC<Snake3DViewportProps> = ({
  engine,
  cameraPreset,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnakeEngineState>(engine);
  const prevEngineRef = useRef<SnakeEngineState>(engine);
  const lastTickTimeRef = useRef<number>(performance.now());
  const cameraPresetRef = useRef<'iso' | 'top'>(cameraPreset);
  const pendingBurstRef = useRef<{ pt: GridPoint; colorHex: number } | null>(null);

  cameraPresetRef.current = cameraPreset;

  // Track grid tick updates for 60fps smooth interpolation & bursts
  useEffect(() => {
    const prev = prevEngineRef.current;
    if (
      engine.tickCount !== prev.tickCount ||
      engine.status !== prev.status ||
      engine.score !== prev.score
    ) {
      if (engine.lastEvent === 'eat_food' || engine.lastEvent === 'level_up') {
        pendingBurstRef.current = { pt: prev.food, colorHex: 0xef4444 };
      } else if (engine.lastEvent === 'eat_bonus' && prev.bonusOrb) {
        pendingBurstRef.current = { pt: prev.bonusOrb.point, colorHex: 0xfacc15 };
      } else if (engine.lastEvent === 'game_over') {
        pendingBurstRef.current = { pt: prev.snake[0], colorHex: 0xf43f5e };
      }
      prevEngineRef.current = engineRef.current;
      engineRef.current = engine;
      lastTickTimeRef.current = performance.now();
    } else {
      engineRef.current = engine;
      prevEngineRef.current = engine;
    }
  }, [engine]);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const studio = createThreeStudioContext(mountEl, {
      backgroundHex: 0x051412,
      fogNear: 26,
      fogFar: 64,
      exposure: 1.18,
      shadowBound: 14,
      keyLightPos: [10, 22, 12],
      hemiSkyHex: 0x6ee7b7,
      hemiGroundHex: 0x064e3b,
      fov: 42,
    });
    const { scene, camera, renderer, isSoftwareGl } = studio;

    const gridSize = engineRef.current.gridSize;

    // 1. Surrounding temple stone plinth so arena sits in a grounded 3D environment
    const outerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 32, 1.5, 48),
      new THREE.MeshStandardMaterial({ color: 0x071d18, roughness: 0.85, metalness: 0.1 })
    );
    outerFloor.position.y = -0.95;
    outerFloor.receiveShadow = true;
    scene.add(outerFloor);

    const arenaBase = new THREE.Mesh(
      new THREE.BoxGeometry(gridSize + 1.2, 0.5, gridSize + 1.2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.4 })
    );
    arenaBase.position.y = -0.26;
    arenaBase.receiveShadow = true;
    scene.add(arenaBase);

    // 2. Instanced 3D Beveled Stone Checkerboard Tiles
    const tileCount = gridSize * gridSize;
    const tileGeo = new THREE.BoxGeometry(0.92, 0.12, 0.92);
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.12,
    });
    const tileInst = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
    tileInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const colorA = new THREE.Color(0x0c2420);
    const colorB = new THREE.Color(0x11322b);
    let idx = 0;
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const [wx, wz] = gridToWorld({ x, y }, gridSize);
        dummy.position.set(wx, -0.04, wz);
        dummy.updateMatrix();
        tileInst.setMatrixAt(idx, dummy.matrix);
        tileInst.setColorAt(idx, (x + y) % 2 === 0 ? colorA : colorB);
        idx++;
      }
    }
    tileInst.instanceMatrix.needsUpdate = true;
    if (tileInst.instanceColor) tileInst.instanceColor.needsUpdate = true;
    tileInst.computeBoundingSphere();
    scene.add(tileInst);

    // 3. Illuminated Perimeter Rim Walls with Gold Corner Caps
    const wallMat = new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      emissive: 0x065f46,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.65,
      clearcoat: 0.8,
    });
    const wallLen = gridSize + 0.8;
    const halfSpan = gridSize / 2 + 0.25;
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(wallLen, 0.45, 0.35), wallMat);
    northWall.position.set(0, 0.22, -halfSpan);
    const southWall = northWall.clone();
    southWall.position.set(0, 0.22, halfSpan);
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, wallLen), wallMat);
    westWall.position.set(-halfSpan, 0.22, 0);
    const eastWall = westWall.clone();
    eastWall.position.set(halfSpan, 0.22, 0);
    scene.add(northWall, southWall, westWall, eastWall);

    // 4. Obstacles Group (rebuilt only when difficulty changes)
    const obstaclesGroup = new THREE.Group();
    scene.add(obstaclesGroup);
    let renderedObstacleSig = '';

    // 5. Pickups (Ruby Apple + Golden Star Orb)
    const appleGroup = createRubyApple();
    scene.add(appleGroup);

    const bonusGroup = createBonusOrb();
    bonusGroup.visible = false;
    scene.add(bonusGroup);

    // 6. Player & AI Serpent Pools
    const playerHeadRig = createSerpentHead(false);
    scene.add(playerHeadRig.group);
    let playerYaw = directionToYaw(engineRef.current.direction);

    const aiHeadRig = createSerpentHead(true);
    aiHeadRig.group.visible = false;
    scene.add(aiHeadRig.group);
    let aiYaw = directionToYaw(engineRef.current.aiDirection);

    const segGeo = new THREE.SphereGeometry(0.42, 16, 14);
    const playerSegMatEven = new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      roughness: 0.25,
      metalness: 0.25,
      clearcoat: 0.9,
    });
    const playerSegMatGold = new THREE.MeshPhysicalMaterial({
      color: 0x34d399,
      emissive: 0x064e3b,
      emissiveIntensity: 0.3,
      roughness: 0.2,
      metalness: 0.45,
      clearcoat: 1.0,
    });
    const aiSegMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.25,
      metalness: 0.35,
      clearcoat: 0.9,
    });

    const playerBodyPool: THREE.Mesh[] = [];
    const aiBodyPool: THREE.Mesh[] = [];
    const bursts: BurstShard[] = [];
    const shardGeo = new THREE.OctahedronGeometry(0.16, 0);

    const ensurePool = (
      pool: THREE.Mesh[],
      needed: number,
      isAi: boolean
    ) => {
      while (pool.length < needed) {
        const idxSeg = pool.length;
        const mat = isAi
          ? aiSegMat
          : idxSeg % 3 === 0
          ? playerSegMatGold
          : playerSegMatEven;
        const m = new THREE.Mesh(segGeo, mat);
        m.castShadow = true;
        scene.add(m);
        pool.push(m);
      }
    };

    camera.position.set(0, 18.5, 13.8);
    camera.lookAt(0, 0, 1.0);

    let frameHandle: { id: number; isTimeout: boolean } | null = null;
    let disposed = false;
    let lastClock = performance.now();

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastClock) / 1000));
      lastClock = now;

      const cur = engineRef.current;
      const prev = prevEngineRef.current;
      const tickMs = getTickIntervalMs(cur.level, cur.difficulty);
      const rawAlpha =
        cur.status === 'PLAYING'
          ? Math.min(1, Math.max(0, (now - lastTickTimeRef.current) / tickMs))
          : 1;

      // Smooth Camera Preset Transition
      const targetCamPos =
        cameraPresetRef.current === 'top'
          ? { x: 0, y: 24.5, z: 3.5, lookZ: 0 }
          : { x: 0, y: 18.5, z: 13.8, lookZ: 1.0 };
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, 7, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, 7, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, 7, dt);
      camera.lookAt(0, 0, targetCamPos.lookZ);

      // Sync obstacles only when changed
      const obsSig = `${cur.difficulty}:${cur.obstacles.length}`;
      if (obsSig !== renderedObstacleSig) {
        renderedObstacleSig = obsSig;
        while (obstaclesGroup.children.length > 0) {
          obstaclesGroup.remove(obstaclesGroup.children[0]);
        }
        const pillarGeo = new THREE.BoxGeometry(0.84, 0.9, 0.84);
        const pillarMat = new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.4,
          metalness: 0.65,
        });
        const bandGeo = new THREE.BoxGeometry(0.9, 0.16, 0.9);
        const bandMat = new THREE.MeshStandardMaterial({
          color: 0xef4444,
          emissive: 0xdc2626,
          emissiveIntensity: 0.6,
        });
        for (const obs of cur.obstacles) {
          const [ox, oz] = gridToWorld(obs, cur.gridSize);
          const p = new THREE.Mesh(pillarGeo, pillarMat);
          p.position.set(ox, 0.45, oz);
          p.castShadow = true;
          const b = new THREE.Mesh(bandGeo, bandMat);
          b.position.set(ox, 0.72, oz);
          obstaclesGroup.add(p, b);
        }
      }

      // Animate Pickups
      const [fx, fz] = gridToWorld(cur.food, cur.gridSize);
      appleGroup.position.set(fx, Math.sin(now / 260) * 0.12, fz);
      appleGroup.rotation.y += dt * 1.9;

      if (cur.bonusOrb) {
        const [bx, bz] = gridToWorld(cur.bonusOrb.point, cur.gridSize);
        bonusGroup.visible = true;
        bonusGroup.position.set(bx, Math.sin(now / 180) * 0.15, bz);
        bonusGroup.rotation.y -= dt * 3.2;
      } else {
        bonusGroup.visible = false;
      }

      // Helper to render one interpolated serpent smoothly
      const renderSerpent = (
        headRig: { group: THREE.Group; tongue: THREE.Group },
        curSnake: GridPoint[],
        prevSnake: GridPoint[],
        dir: SnakeDirection,
        yawState: number,
        pool: THREE.Mesh[],
        isAi: boolean,
        alive: boolean
      ): number => {
        if (!alive || curSnake.length === 0) {
          headRig.group.visible = false;
          pool.forEach((m) => (m.visible = false));
          return yawState;
        }
        headRig.group.visible = true;

        const curH = curSnake[0];
        const prevH = prevSnake[0] || curH;
        const distJump = Math.abs(curH.x - prevH.x) + Math.abs(curH.y - prevH.y);
        const alpha = distJump <= 1 ? rawAlpha : 1;

        const interpHx = THREE.MathUtils.lerp(prevH.x, curH.x, alpha);
        const interpHz = THREE.MathUtils.lerp(prevH.y, curH.y, alpha);
        const [hx, hz] = gridToWorld({ x: interpHx, y: interpHz }, cur.gridSize);

        headRig.group.position.set(hx, 0.04, hz);
        const targetYaw = directionToYaw(dir);
        // Shortest angular wrap
        let diff = targetYaw - yawState;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextYaw = yawState + diff * Math.min(1, dt * 18);
        headRig.group.rotation.y = nextYaw;

        // Flick tongue gently
        headRig.tongue.position.z = 0.44 + Math.max(0, Math.sin(now / 150)) * 0.14;

        const bodyCount = Math.max(0, curSnake.length - 1);
        ensurePool(pool, bodyCount, isAi);

        for (let i = 0; i < pool.length; i++) {
          const segMesh = pool[i];
          if (i >= bodyCount) {
            segMesh.visible = false;
            continue;
          }
          segMesh.visible = true;
          const segIdx = i + 1;
          const cPt = curSnake[segIdx];
          const pPt = prevSnake[segIdx] || cPt;
          const jump = Math.abs(cPt.x - pPt.x) + Math.abs(cPt.y - pPt.y);
          const sa = jump <= 1 ? rawAlpha : 1;
          const ix = THREE.MathUtils.lerp(pPt.x, cPt.x, sa);
          const iz = THREE.MathUtils.lerp(pPt.y, cPt.y, sa);
          const [wx, wz] = gridToWorld({ x: ix, y: iz }, cur.gridSize);

          const taper = Math.max(0.54, 0.96 - (i / Math.max(bodyCount, 1)) * 0.36);
          const waveY = 0.32 + Math.sin(now / 160 - i * 0.7) * 0.04;
          segMesh.position.set(wx, waveY, wz);
          segMesh.scale.set(taper, taper * 0.88, taper);
        }

        return nextYaw;
      };

      playerYaw = renderSerpent(
        playerHeadRig,
        cur.snake,
        prev.snake,
        cur.direction,
        playerYaw,
        playerBodyPool,
        false,
        true
      );

      aiYaw = renderSerpent(
        aiHeadRig,
        cur.aiSnake,
        prev.aiSnake,
        cur.aiDirection,
        aiYaw,
        aiBodyPool,
        true,
        cur.mode === 'computer' && cur.aiAlive
      );

      // Spawn 3D gem shatter particles on fruit collect / crash
      if (pendingBurstRef.current) {
        const { pt, colorHex } = pendingBurstRef.current;
        pendingBurstRef.current = null;
        const [bx, bz] = gridToWorld(pt, cur.gridSize);
        const burstMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.7,
          roughness: 0.2,
        });
        for (let k = 0; k < 10; k++) {
          const ang = (Math.PI * 2 * k) / 10 + Math.random() * 0.3;
          const spd = 2.5 + Math.random() * 2.8;
          const mesh = new THREE.Mesh(shardGeo, burstMat);
          mesh.position.set(bx, 0.5, bz);
          scene.add(mesh);
          bursts.push({
            mesh,
            vx: Math.cos(ang) * spd,
            vy: 3.5 + Math.random() * 2.5,
            vz: Math.sin(ang) * spd,
            life: 0.45,
          });
        }
      }

      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life -= dt;
        b.vy -= 14 * dt;
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y = Math.max(0.05, b.mesh.position.y + b.vy * dt);
        b.mesh.position.z += b.vz * dt;
        b.mesh.rotation.x += dt * 8;
        b.mesh.rotation.y += dt * 6;
        const sc = Math.max(0.01, b.life / 0.45);
        b.mesh.scale.setScalar(sc);
        if (b.life <= 0) {
          scene.remove(b.mesh);
          bursts.splice(i, 1);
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
      studio.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none overscroll-none select-none"
      aria-label="3D Snake Arena"
    />
  );
};
