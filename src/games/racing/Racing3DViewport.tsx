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
import { RACE_FINISH_METERS, RacingEngineState } from './racingEngine';

interface Racing3DViewportProps {
  stateRef: React.MutableRefObject<RacingEngineState>;
  isPlaying: boolean;
  brandLogoUrl?: string;
}

const LANE_SPACING = 2.8;
const WORLD_SCALE_Z = 1.25;

function laneToWorldX(laneX: number): number {
  return (laneX - 1.5) * LANE_SPACING;
}

function buildCompositeCar(
  bodyHex: string | number,
  accentHex: string | number,
  isHero: boolean,
  withNitro: boolean
): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  flames: THREE.Mesh[];
  shieldRing: THREE.Mesh | null;
} {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const flames: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyHex,
    roughness: 0.08,
    metalness: 0.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: accentHex,
    roughness: 0.12,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.08,
    metalness: 0.85,
    clearcoat: 1,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.75,
    metalness: 0.2,
  });

  // Lower chassis skirt
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.28, 4.1), darkTrimMat);
  skirt.position.set(0, 0.34, 0);
  skirt.castShadow = true;
  group.add(skirt);

  // Main upper body
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.44, 3.95), bodyMat);
  chassis.position.set(0, 0.58, 0.02);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // Sloped front hood nose
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.24, 1.3), bodyMat);
  hood.position.set(0, 0.76, -1.25);
  hood.rotation.x = 0.12;
  hood.castShadow = true;
  group.add(hood);

  // Racing twin stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 3.9), accentMat);
  stripe.position.set(0, 0.82, 0);
  group.add(stripe);

  // Aerodynamic cockpit canopy
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.42, 1.75), glassMat);
  cabin.position.set(0, 0.98, 0.16);
  cabin.castShadow = true;
  group.add(cabin);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 1.1), bodyMat);
  roofCap.position.set(0, 1.2, 0.24);
  group.add(roofCap);

  // Rear GT wing spoiler
  if (isHero) {
    const pylonGeo = new THREE.BoxGeometry(0.08, 0.32, 0.2);
    const pylonL = new THREE.Mesh(pylonGeo, darkTrimMat);
    pylonL.position.set(-0.56, 0.96, 1.78);
    const pylonR = new THREE.Mesh(pylonGeo, darkTrimMat);
    pylonR.position.set(0.56, 0.96, 1.78);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.07, 0.4), accentMat);
    wing.position.set(0, 1.14, 1.84);
    wing.rotation.x = -0.1;
    group.add(pylonL, pylonR, wing);
  }

  // Headlights
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfef08a,
    emissiveIntensity: 1.6,
  });
  const hlGeo = new THREE.BoxGeometry(0.34, 0.12, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headMat);
  hlL.position.set(-0.58, 0.56, -1.97);
  const hlR = new THREE.Mesh(hlGeo, headMat);
  hlR.position.set(0.58, 0.56, -1.97);
  group.add(hlL, hlR);

  // Taillights
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xef4444,
    emissiveIntensity: 1.8,
  });
  const tlGeo = new THREE.BoxGeometry(0.46, 0.12, 0.08);
  const tlL = new THREE.Mesh(tlGeo, tailMat);
  tlL.position.set(-0.56, 0.62, 1.98);
  const tlR = new THREE.Mesh(tlGeo, tailMat);
  tlR.position.set(0.56, 0.62, 1.98);
  group.add(tlL, tlR);

  // 4 Tires + metallic rims
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.3, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: isHero ? 0xfacc15 : 0xcbd5e1,
    metalness: 0.85,
    roughness: 0.2,
  });

  const wheelPositions: [number, number, number][] = [
    [-0.92, 0.36, -1.25],
    [0.92, 0.36, -1.25],
    [-0.92, 0.36, 1.25],
    [0.92, 0.36, 1.25],
  ];
  for (const [wx, wy, wz] of wheelPositions) {
    const tire = new THREE.Mesh(tireGeo, darkTrimMat);
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.add(rim);
    group.add(tire);
    wheels.push(tire);
  }

  // Twin Nitro flame cones (hero only)
  if (withNitro) {
    const flameGeo = new THREE.ConeGeometry(0.18, 1.25, 10);
    flameGeo.rotateX(Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
    });
    for (const fx of [-0.36, 0.36]) {
      const f = new THREE.Mesh(flameGeo, flameMat);
      f.position.set(fx, 0.42, 2.55);
      f.visible = false;
      group.add(f);
      flames.push(f);
    }
  }

  let shieldRing: THREE.Mesh | null = null;
  if (isHero) {
    const ringGeo = new THREE.TorusGeometry(2.35, 0.07, 10, 36);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.75,
    });
    shieldRing = new THREE.Mesh(ringGeo, ringMat);
    shieldRing.position.set(0, 0.28, 0);
    shieldRing.visible = false;
    group.add(shieldRing);
  }

  return { group, wheels, flames, shieldRing };
}

function createNameplateSprite(name: string, colorHex: string): THREE.Sprite {
  const tex = createCanvasTexture(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(16, 92, s - 32, 68, 20);
    ctx.fill();
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 12), s / 2, 126);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 3.2, 1);
  sprite.position.set(0, 2.25, 0);
  return sprite;
}

export const Racing3DViewport: React.FC<Racing3DViewportProps> = ({
  stateRef,
  isPlaying,
  brandLogoUrl,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const studio = createThreeStudioContext(mount, {
      backgroundHex: 0x0284c7,
      fogNear: 95,
      fogFar: 260,
      exposure: 1.26,
      envIntensity: 0.92,
      shadowBound: 18,
      keyLightPos: [14, 26, 16],
      keyIntensity: 2.9,
      hemiSkyHex: 0xffffff,
      hemiGroundHex: 0x38bdf8,
      hemiIntensity: 1.32,
      fov: 52,
    });

    const { scene, camera, renderer, isSoftwareGl } = studio;
    camera.position.set(0, 5.2, 10.6);
    camera.lookAt(0, 1.1, -18);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Repeating glossy Grand Prix asphalt with bright red/white kerbs & gold shoulders
    const roadTex = createCanvasTexture(
      512,
      (ctx, s) => {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, s, s);

        ctx.fillStyle = 'rgba(147, 197, 253, 0.04)';
        for (let i = 0; i < 650; i++) {
          ctx.fillRect(Math.random() * s, Math.random() * s, 2, 3);
        }

        // Red & white rumble kerbs on outer edges
        const kerbW = 28;
        const stripes = 8;
        const segH = s / stripes;
        for (let i = 0; i < stripes; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#ff1744' : '#ffffff';
          ctx.fillRect(0, i * segH, kerbW, segH);
          ctx.fillRect(s - kerbW, i * segH, kerbW, segH);
        }

        // Solid 24K gold outer shoulder lines
        ctx.fillStyle = '#ffd600';
        ctx.fillRect(kerbW + 4, 0, 5, s);
        ctx.fillRect(s - kerbW - 9, 0, 5, s);

        // Bright lane dividers (3 inner dividers for 4 lanes)
        const laneSpan = (s - kerbW * 2 - 18) / 4;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        for (let l = 1; l <= 3; l++) {
          const lx = kerbW + 9 + laneSpan * l - 3;
          ctx.fillRect(lx, 32, 6, s * 0.42);
          ctx.fillRect(lx, s * 0.54 + 16, 6, s * 0.38);
        }
      },
      maxAniso
    );
    roadTex.wrapS = THREE.ClampToEdgeWrapping;
    roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.repeat.set(1, 14);

    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(12.6, 320),
      new THREE.MeshPhysicalMaterial({
        map: roadTex,
        roughness: 0.3,
        metalness: 0.14,
        clearcoat: 0.72,
        clearcoatRoughness: 0.12,
      })
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, -130);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    // Bright coastal turf & turquoise bay shoulder ground outside track
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      roughness: 0.72,
    });
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(160, 340), apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.04, -135);
    apron.receiveShadow = true;
    scene.add(apron);

    // Glossy Metallic Electric-Blue Guardrails with Bright Silver Trim
    const railMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      roughness: 0.2,
      metalness: 0.5,
      clearcoat: 0.9,
    });
    const railGeo = new THREE.BoxGeometry(0.45, 0.7, 320);
    const railL = new THREE.Mesh(railGeo, railMat);
    railL.position.set(-6.55, 0.35, -130);
    const railR = new THREE.Mesh(railGeo, railMat);
    railR.position.set(6.55, 0.35, -130);
    scene.add(railL, railR);

    // Scrolling Light Poles + MarketBD Grand Prix Overhead Sponsor Gantries
    const gantryBannerTex = createBrandBannerTexture(
      maxAniso,
      'MARKETBD GRAND PRIX',
      brandLogoUrl
    );
    const gantryBannerMat = new THREE.MeshPhysicalMaterial({
      map: gantryBannerTex,
      roughness: 0.14,
      clearcoat: 1.0,
    });

    const poleGroupList: THREE.Group[] = [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x60a5fa, metalness: 0.78, roughness: 0.22 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.3,
    });
    const POLE_COUNT = 10;
    const POLE_STEP = 26;
    for (let i = 0; i < POLE_COUNT; i++) {
      const pair = new THREE.Group();
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 8), poleMat);
        post.position.set(side * 7.1, 2.6, 0);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.16), poleMat);
        arm.position.set(side * 6.3, 5.15, 0);
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.28), lampMat);
        bulb.position.set(side * 5.9, 5.06, 0);
        pair.add(post, arm, bulb);
      }
      // Every 3rd pole pair holds an overhead MarketBD Branded Gantry Banner
      if (i % 3 === 1) {
        const archPostGeo = new THREE.BoxGeometry(0.24, 5.8, 0.24);
        const pL = new THREE.Mesh(archPostGeo, poleMat);
        pL.position.set(-6.6, 2.9, 0);
        const pR = new THREE.Mesh(archPostGeo, poleMat);
        pR.position.set(6.6, 2.9, 0);
        const sign = new THREE.Mesh(new THREE.BoxGeometry(12.8, 1.5, 0.24), gantryBannerMat);
        sign.position.set(0, 5.5, 0);
        pair.add(pL, pR, sign);
      }
      scene.add(pair);
      poleGroupList.push(pair);
    }

    // Lit futuristic skyline blocks along left & right horizon
    const buildingTex = createCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#0b1530';
      ctx.fillRect(0, 0, s, s);
      for (let y = 14; y < s - 12; y += 20) {
        for (let x = 14; x < s - 14; x += 22) {
          if ((x * 7 + y * 13) % 5 !== 0) {
            ctx.fillStyle = (x + y) % 3 === 0 ? '#00b0ff' : '#ffd600';
            ctx.globalAlpha = 0.4 + ((x * y) % 5) * 0.12;
            ctx.fillRect(x, y, 12, 11);
          }
        }
      }
      ctx.globalAlpha = 1;
    });
    const buildingMat = new THREE.MeshStandardMaterial({
      map: buildingTex,
      emissiveMap: buildingTex,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.52,
      roughness: 0.65,
    });
    const skylineTowers: { mesh: THREE.Mesh; baseZ: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = 5 + ((i * 3) % 5);
      const h = 11 + ((i * 7) % 18);
      const d = 6 + ((i * 5) % 4);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), buildingMat);
      const bx = side * (13 + (i % 3) * 5.5);
      const bz = -i * 18;
      tower.position.set(bx, h / 2 - 0.1, bz);
      scene.add(tower);
      skylineTowers.push({ mesh: tower, baseZ: bz });
    }

    // Checkered + MarketBD Official Logo Finish Arch
    const finishTex = createCanvasTexture(256, (ctx, s) => {
      const sq = 32;
      for (let r = 0; r < s / sq; r++) {
        for (let c = 0; c < s / sq; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#090d16';
          ctx.fillRect(c * sq, r * sq, sq, sq);
        }
      }
    });
    const finishBannerTex = createBrandBannerTexture(
      maxAniso,
      'MARKETBD FINISH',
      brandLogoUrl
    );
    const finishArch = new THREE.Group();
    const pillarGeo = new THREE.BoxGeometry(0.65, 5.5, 0.65);
    const pillarMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd600,
      metalness: 0.85,
      roughness: 0.15,
      clearcoat: 0.9,
    });
    const fPillarL = new THREE.Mesh(pillarGeo, pillarMat);
    fPillarL.position.set(-6.3, 2.75, 0);
    const fPillarR = new THREE.Mesh(pillarGeo, pillarMat);
    fPillarR.position.set(6.3, 2.75, 0);
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(13.2, 1.55, 0.42),
      new THREE.MeshPhysicalMaterial({
        map: finishBannerTex,
        roughness: 0.16,
        clearcoat: 1.0,
      })
    );
    banner.position.set(0, 5.1, 0);
    const groundStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(12.2, 1.8),
      new THREE.MeshBasicMaterial({ map: finishTex })
    );
    groundStrip.rotation.x = -Math.PI / 2;
    groundStrip.position.set(0, 0.03, 0);
    finishArch.add(fPillarL, fPillarR, banner, groundStrip);
    finishArch.visible = false;
    scene.add(finishArch);

    // Player Hero Electric-Blue Gloss Supercar + MarketBD Hood Logo Seal
    const playerCar = buildCompositeCar('#007bff', '#ffd600', true, true);
    const hoodMedallionTex = createBrandLogoMedallionTexture(maxAniso, brandLogoUrl);
    const hoodBadge = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 32),
      new THREE.MeshPhysicalMaterial({
        map: hoodMedallionTex,
        roughness: 0.08,
        clearcoat: 1.0,
      })
    );
    hoodBadge.rotation.x = -Math.PI / 2 + 0.12;
    hoodBadge.position.set(0, 0.895, -1.25);
    playerCar.group.add(hoodBadge);
    scene.add(playerCar.group);

    // Dynamic pools for Traffic/Obstacles/Nitro + Rivals
    const trafficMap = new Map<
      number,
      {
        kind: 'traffic' | 'barrier' | 'nitro';
        group: THREE.Group;
        wheels: THREE.Mesh[];
        orb?: THREE.Mesh;
      }
    >();
    const rivalMap = new Map<
      string,
      {
        group: THREE.Group;
        wheels: THREE.Mesh[];
      }
    >();

    // Shared obstacle builders
    const createBarrierGroup = () => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(2.15, 0.85, 0.68),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 })
      );
      base.position.y = 0.44;
      base.castShadow = true;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.28, 0.72),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.45 })
      );
      stripe.position.y = 0.52;
      const beaconGeo = new THREE.SphereGeometry(0.16, 10, 10);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xf97316,
        emissiveIntensity: 1.8,
      });
      const b1 = new THREE.Mesh(beaconGeo, beaconMat);
      b1.position.set(-0.78, 0.98, 0);
      const b2 = new THREE.Mesh(beaconGeo, beaconMat);
      b2.position.set(0.78, 0.98, 0);
      g.add(base, stripe, b1, b2);
      return g;
    };

    const createNitroPadGroup = () => {
      const g = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.05, 0.14, 18),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.2,
          roughness: 0.25,
        })
      );
      pad.position.y = 0.08;
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.56, 0),
        new THREE.MeshPhysicalMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 1.1,
          clearcoat: 1,
          roughness: 0.12,
        })
      );
      orb.position.y = 1.05;
      g.add(pad, orb);
      return { g, orb };
    };

    let disposed = false;
    let frameHandle: { id: number; isTimeout: boolean } | null = null;
    let lastNow = performance.now();

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const s = stateRef.current;

      // 1. Scroll asphalt & light poles with player distance
      roadTex.offset.y = -(s.playerDistance * 0.14);
      const cycleSpan = POLE_COUNT * POLE_STEP;
      const distZ = s.playerDistance * WORLD_SCALE_Z;
      for (let i = 0; i < poleGroupList.length; i++) {
        const rawZ = -(i * POLE_STEP) + (distZ % POLE_STEP);
        poleGroupList[i].position.z = rawZ > 15 ? rawZ - cycleSpan : rawZ;
      }
      for (let i = 0; i < skylineTowers.length; i++) {
        const t = skylineTowers[i];
        const span = 16 * 18;
        let z = (t.baseZ + (distZ * 0.55) % span);
        if (z > 20) z -= span;
        t.mesh.position.z = z;
      }

      // 2. Player car steering lean, wheel spin & nitro jets
      const targetPlayerX = laneToWorldX(s.playerLaneX);
      const prevPlayerX = playerCar.group.position.x;
      playerCar.group.position.x = THREE.MathUtils.damp(prevPlayerX, targetPlayerX, 16, dt);
      const lateralVel = targetPlayerX - playerCar.group.position.x;
      playerCar.group.rotation.z = THREE.MathUtils.clamp(-lateralVel * 0.22, -0.24, 0.24);
      playerCar.group.rotation.y = THREE.MathUtils.clamp(-lateralVel * 0.14, -0.18, 0.18);

      // Flicker/aura on shield hit recovery
      if (s.invulnerableMs > 0) {
        playerCar.group.visible = Math.floor(now / 75) % 2 === 0;
        if (playerCar.shieldRing) playerCar.shieldRing.visible = true;
      } else {
        playerCar.group.visible = true;
        if (playerCar.shieldRing) playerCar.shieldRing.visible = false;
      }

      const wheelSpin = (s.playerSpeedKmh * 0.16) * dt;
      for (const w of playerCar.wheels) {
        w.rotation.x -= wheelSpin;
      }

      const nitroActive = s.nitroActiveMs > 0;
      for (const f of playerCar.flames) {
        f.visible = nitroActive;
        if (nitroActive) {
          const pulse = 0.85 + Math.sin(now * 0.04) * 0.28;
          f.scale.set(1, 1, pulse);
        }
      }

      // Dynamic Chase Camera & Speed FOV
      const desiredFov = nitroActive ? 63 : 51 + Math.min(7, (s.playerSpeedKmh - 90) * 0.04);
      if (Math.abs(camera.fov - desiredFov) > 0.1) {
        camera.fov = THREE.MathUtils.damp(camera.fov, desiredFov, 7, dt);
        camera.updateProjectionMatrix();
      }
      const camX = playerCar.group.position.x * 0.56;
      const shakeX = nitroActive ? Math.sin(now * 0.09) * 0.05 : 0;
      const shakeY = nitroActive ? Math.cos(now * 0.11) * 0.04 : 0;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, camX, 9, dt) + shakeX;
      camera.position.y = 5.15 + shakeY;
      camera.lookAt(playerCar.group.position.x * 0.42, 1.15, -18);

      // 3. Finish Arch visibility
      const distToFinish = (RACE_FINISH_METERS - s.playerDistance) * WORLD_SCALE_Z;
      if (distToFinish < 220 && distToFinish > -25) {
        finishArch.visible = true;
        finishArch.position.z = -distToFinish;
      } else {
        finishArch.visible = false;
      }

      // 4. Sync Traffic, Barriers & Nitro Pads
      const activeTrafficIds = new Set<number>();
      for (const ent of s.traffic) {
        const relZ = -(ent.distance - s.playerDistance) * WORLD_SCALE_Z;
        if (relZ > 24 || relZ < -220) continue;
        activeTrafficIds.add(ent.id);

        let entry = trafficMap.get(ent.id);
        if (!entry) {
          if (ent.kind === 'nitro') {
            const { g, orb } = createNitroPadGroup();
            scene.add(g);
            entry = { kind: 'nitro', group: g, wheels: [], orb };
          } else if (ent.kind === 'barrier') {
            const g = createBarrierGroup();
            scene.add(g);
            entry = { kind: 'barrier', group: g, wheels: [] };
          } else {
            const c = buildCompositeCar(ent.color, '#e2e8f0', false, false);
            scene.add(c.group);
            entry = { kind: 'traffic', group: c.group, wheels: c.wheels };
          }
          trafficMap.set(ent.id, entry);
        }

        entry.group.position.set(laneToWorldX(ent.lane), 0, relZ);
        if (entry.orb) {
          entry.orb.rotation.y += dt * 3.2;
          entry.orb.position.y = 1.05 + Math.sin(now * 0.006 + ent.id) * 0.16;
        }
        for (const w of entry.wheels) {
          w.rotation.x -= dt * 8;
        }
      }

      for (const [id, entry] of trafficMap.entries()) {
        if (!activeTrafficIds.has(id)) {
          scene.remove(entry.group);
          disposeThreeTree(entry.group);
          trafficMap.delete(id);
        }
      }

      // 5. Sync Rivals (Computer or Online)
      const activeRivalIds = new Set<string>();
      for (const rival of s.rivals) {
        activeRivalIds.add(rival.id);
        let rEntry = rivalMap.get(rival.id);
        if (!rEntry) {
          const built = buildCompositeCar(rival.color, '#ffffff', true, false);
          built.group.add(createNameplateSprite(rival.name, rival.color));
          scene.add(built.group);
          rEntry = { group: built.group, wheels: built.wheels };
          rivalMap.set(rival.id, rEntry);
        }

        const relZ = -(rival.distance - s.playerDistance) * WORLD_SCALE_Z;
        const visible = relZ <= 24 && relZ >= -220;
        rEntry.group.visible = visible;
        if (visible) {
          rEntry.group.position.set(laneToWorldX(rival.laneX), 0, relZ);
          for (const w of rEntry.wheels) {
            w.rotation.x -= dt * 11;
          }
        }
      }

      for (const [rid, entry] of rivalMap.entries()) {
        if (!activeRivalIds.has(rid)) {
          scene.remove(entry.group);
          disposeThreeTree(entry.group);
          rivalMap.delete(rid);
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
      trafficMap.clear();
      rivalMap.clear();
      studio.dispose();
    };
  }, [stateRef, brandLogoUrl]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none overscroll-none bg-[#0284c7]"
      aria-label="3D Highway Racing Viewport"
    />
  );
};
