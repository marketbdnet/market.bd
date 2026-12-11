import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  createBrandBannerTexture,
  createBrandLogoMedallionTexture,
  createCanvasTexture,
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
  brandLogoUrl?: string;
}

interface BurstShard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const SPINE_RINGS = 72;
const RADIAL_SEGS = 14;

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

function createSerpentScaleTexture(isAi: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  return createCanvasTexture(
    512,
    (ctx, s) => {
      // u = 0 / 1 is belly bottom (theta = 0 / 2*PI); u = 0.5 is top dorsal ridge (theta = PI)
      const grad = ctx.createLinearGradient(0, 0, s, 0);
      if (isAi) {
        grad.addColorStop(0.0, '#fef08a');
        grad.addColorStop(0.15, '#e0f2fe');
        grad.addColorStop(0.22, '#0284c7');
        grad.addColorStop(0.5, '#38bdf8');
        grad.addColorStop(0.78, '#0284c7');
        grad.addColorStop(0.85, '#e0f2fe');
        grad.addColorStop(1.0, '#fef08a');
      } else {
        grad.addColorStop(0.0, '#eff952');
        grad.addColorStop(0.14, '#d9f542');
        grad.addColorStop(0.22, '#1f8a00');
        grad.addColorStop(0.36, '#48c600');
        grad.addColorStop(0.5, '#8af000');
        grad.addColorStop(0.64, '#48c600');
        grad.addColorStop(0.78, '#1f8a00');
        grad.addColorStop(0.86, '#d9f542');
        grad.addColorStop(1.0, '#eff952');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Clean horizontal ribbed cartoon belly scutes on outer UV bands (u < 0.16 and u > 0.84)
      const bandW = s * 0.165;
      for (let y = 0; y < s; y += 22) {
        const ribGradL = ctx.createLinearGradient(0, y, 0, y + 20);
        ribGradL.addColorStop(0, isAi ? '#ffffff' : '#f7fc92');
        ribGradL.addColorStop(0.55, isAi ? '#bae6fd' : '#dcf43b');
        ribGradL.addColorStop(1, isAi ? '#38bdf8' : '#79bf0c');
        ctx.fillStyle = ribGradL;
        ctx.fillRect(0, y, bandW, 18);
        ctx.fillRect(s - bandW, y, bandW, 18);

        ctx.fillStyle = isAi ? 'rgba(3, 105, 161, 0.35)' : 'rgba(21, 94, 0, 0.38)';
        ctx.fillRect(0, y + 18, bandW, 4);
        ctx.fillRect(s - bandW, y + 18, bandW, 4);
      }

      // Organic Pixar-style soft-edged dark-green spots scattered along back & upper flanks
      const spots: Array<[number, number, number, number]> = [
        [0.50, 0.08, 0.052, 0.044],
        [0.33, 0.14, 0.040, 0.035],
        [0.68, 0.18, 0.045, 0.038],
        [0.47, 0.25, 0.058, 0.048],
        [0.27, 0.31, 0.034, 0.030],
        [0.72, 0.34, 0.038, 0.033],
        [0.54, 0.42, 0.050, 0.042],
        [0.35, 0.48, 0.044, 0.038],
        [0.65, 0.54, 0.048, 0.042],
        [0.44, 0.61, 0.038, 0.033],
        [0.29, 0.68, 0.036, 0.031],
        [0.71, 0.70, 0.040, 0.035],
        [0.51, 0.77, 0.056, 0.046],
        [0.36, 0.85, 0.040, 0.034],
        [0.64, 0.88, 0.044, 0.038],
        [0.48, 0.94, 0.036, 0.032],
      ];

      for (const [ux, vy, rx, ry] of spots) {
        const cx = ux * s;
        const cy = vy * s;
        const rad = Math.max(rx, ry) * s;
        const g = ctx.createRadialGradient(cx, cy, rad * 0.25, cx, cy, rad);
        if (isAi) {
          g.addColorStop(0, '#0f3c7a');
          g.addColorStop(0.75, '#154e99');
          g.addColorStop(1, 'rgba(21, 78, 153, 0)');
        } else {
          g.addColorStop(0, '#123e03');
          g.addColorStop(0.74, '#1d5606');
          g.addColorStop(1, 'rgba(29, 86, 6, 0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * s, ry * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    maxAnisotropy
  );
}

function createSerpentBumpTexture(): THREE.CanvasTexture {
  const tex = createCanvasTexture(256, (ctx, s) => {
    // Glossy smooth skin on back with gentle horizontal belly scute ribs on edges
    ctx.fillStyle = '#a0a0a0';
    ctx.fillRect(0, 0, s, s);
    const bandW = s * 0.16;
    for (let y = 0; y < s; y += 11) {
      ctx.fillStyle = '#ececec';
      ctx.fillRect(0, y, bandW, 8);
      ctx.fillRect(s - bandW, y, bandW, 8);
      ctx.fillStyle = '#606060';
      ctx.fillRect(0, y + 8, bandW, 3);
      ctx.fillRect(s - bandW, y + 8, bandW, 3);
    }
  });
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCartoonHeadBaseGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.48, 30, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Cute plump cartoon cheeks on back-sides, gently tapering forward toward snout
    const zn = z / 0.48;
    const cheekFlare = zn < 0.25 ? 1.08 - Math.abs(zn) * 0.12 : 1.0 - (zn - 0.25) * 0.28;
    x *= cheekFlare;
    y *= y > 0 ? 0.96 : 0.72;
    z *= 1.18;

    // Slight happy chin tuck underneath
    if (zn > 0.2 && y < -0.1) {
      y *= 0.85;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSerpentHead(isAi: boolean, _scaleTex: THREE.CanvasTexture): {
  group: THREE.Group;
  tongue: THREE.Group;
} {
  const group = new THREE.Group();

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: isAi ? 0x22b8ff : 0x58cf00,
    emissive: isAi ? 0x0369a1 : 0x166500,
    emissiveIntensity: 0.14,
    roughness: 0.08,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });

  const snoutMat = new THREE.MeshPhysicalMaterial({
    color: isAi ? 0x7dd3fc : 0xbef235,
    emissive: isAi ? 0x0284c7 : 0x4d7c0f,
    emissiveIntensity: 0.1,
    roughness: 0.09,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });

  const spotMat = new THREE.MeshPhysicalMaterial({
    color: isAi ? 0x1e3a8a : 0x1b5105,
    roughness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });

  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.08,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.01,
  });

  const irisMat = new THREE.MeshPhysicalMaterial({
    color: isAi ? 0x0284c7 : 0xb45309,
    emissive: isAi ? 0x0369a1 : 0x7c2d12,
    emissiveIntensity: 0.25,
    roughness: 0.06,
    clearcoat: 1.0,
  });

  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090d16 });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const nostrilMat = new THREE.MeshBasicMaterial({ color: isAi ? 0x0c4a6e : 0x1a4706 });

  // 1. Plump Glossy Cartoon Skull & Cheeks
  const skull = new THREE.Mesh(createCartoonHeadBaseGeometry(), skinMat);
  skull.position.set(0, 0.56, 0.02);
  skull.castShadow = true;
  group.add(skull);

  // Cute round spots on head temples / cheeks matching body spots
  const spotGeo = new THREE.SphereGeometry(0.068, 12, 10);
  spotGeo.scale(1, 0.72, 0.55);
  for (const side of [-1, 1]) {
    const cheekSpot = new THREE.Mesh(spotGeo, spotMat);
    cheekSpot.position.set(side * 0.44, 0.54, -0.05);
    cheekSpot.rotation.y = side * 1.1;
    group.add(cheekSpot);

    const napeSpot = new THREE.Mesh(spotGeo, spotMat);
    napeSpot.scale.setScalar(0.75);
    napeSpot.position.set(side * 0.28, 0.69, -0.32);
    group.add(napeSpot);
  }

  // 2. Wide Rounded Yellow-Lime Cartoon Snout / Muzzle
  const snoutGeo = new THREE.SphereGeometry(0.36, 26, 20);
  snoutGeo.scale(1.16, 0.68, 0.94);
  const snout = new THREE.Mesh(snoutGeo, snoutMat);
  snout.position.set(0, 0.44, 0.36);
  snout.castShadow = true;
  group.add(snout);

  // Lower smiling chin lip
  const chinGeo = new THREE.SphereGeometry(0.28, 22, 16);
  chinGeo.scale(1.1, 0.34, 0.85);
  const chin = new THREE.Mesh(chinGeo, snoutMat);
  chin.position.set(0, 0.28, 0.31);
  group.add(chin);

  // Dark maroon happy smiling mouth pocket between snout & chin
  const mouthGeo = new THREE.TorusGeometry(0.19, 0.055, 10, 22, Math.PI * 0.92);
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    roughness: 0.45,
  });
  const mouth = new THREE.Mesh(mouthGeo, mouthMat);
  mouth.rotation.x = Math.PI * 0.48;
  mouth.rotation.z = -Math.PI * 0.96;
  mouth.position.set(0, 0.33, 0.47);
  group.add(mouth);

  // Tiny cute white smile corner dimples (like the tiny tooth/lip highlight in reference)
  const cornerToothGeo = new THREE.SphereGeometry(0.032, 10, 10);
  const cornerToothMat = new THREE.MeshPhysicalMaterial({ color: 0xfefce8, roughness: 0.1, clearcoat: 1.0 });
  for (const side of [-1, 1]) {
    const cornerTooth = new THREE.Mesh(cornerToothGeo, cornerToothMat);
    cornerTooth.scale.set(0.7, 1.15, 0.7);
    cornerTooth.position.set(side * 0.2, 0.335, 0.46);
    group.add(cornerTooth);
  }

  // Twin recessed cartoon nostrils on snout
  const nostrilGeo = new THREE.SphereGeometry(0.03, 10, 10);
  nostrilGeo.scale(1, 0.8, 0.55);
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(nostrilGeo, nostrilMat);
    nostril.position.set(side * 0.105, 0.51, 0.67);
    group.add(nostril);
  }

  // 3. Tall Expressive Cartoon Eye Domes + Big White Eyes with Brown Irises & Catchlights
  const eyeSocketGeo = new THREE.SphereGeometry(0.20, 20, 18);
  eyeSocketGeo.scale(0.92, 1.24, 0.88);
  const eyeballGeo = new THREE.SphereGeometry(0.165, 22, 18);
  const irisGeo = new THREE.SphereGeometry(0.098, 16, 14);
  const pupilGeo = new THREE.SphereGeometry(0.058, 14, 12);
  const catchGeo = new THREE.SphereGeometry(0.026, 10, 10);

  for (const side of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.165, 0.84, 0.19);
    eyeGroup.rotation.y = side * 0.12;
    eyeGroup.rotation.x = -0.06;

    // Green eyebrow dome cradling eyeball
    const socket = new THREE.Mesh(eyeSocketGeo, skinMat);
    socket.position.set(0, 0.03, -0.045);
    socket.castShadow = true;

    // Big white cartoon eyeball
    const eyeball = new THREE.Mesh(eyeballGeo, scleraMat);
    eyeball.scale.set(0.92, 1.16, 0.82);
    eyeball.position.set(0, 0, 0.03);

    // Warm brown iris
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.scale.set(1, 1.08, 0.42);
    iris.position.set(-side * 0.015, -0.015, 0.138);

    // Black pupil
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.scale.set(1, 1.08, 0.36);
    pupil.position.set(-side * 0.015, -0.015, 0.168);

    // Specular white sparkle dot
    const catchlight = new THREE.Mesh(catchGeo, catchlightMat);
    catchlight.position.set(-side * 0.045, 0.032, 0.184);

    eyeGroup.add(socket, eyeball, iris, pupil, catchlight);
    group.add(eyeGroup);
  }

  // 4. Cute Rounded Pink Cartoon Tongue (peeking playfully in smile)
  const tongue = new THREE.Group();
  const tongueMat = new THREE.MeshPhysicalMaterial({
    color: 0xfb7185,
    emissive: 0xe11d48,
    emissiveIntensity: 0.25,
    roughness: 0.12,
    clearcoat: 1.0,
  });
  const tongueTipGeo = new THREE.SphereGeometry(0.075, 14, 12);
  tongueTipGeo.scale(1.18, 0.45, 1.55);
  const tongueMesh = new THREE.Mesh(tongueTipGeo, tongueMat);
  tongue.add(tongueMesh);
  tongue.position.set(0, 0.305, 0.52);
  group.add(tongue);

  return { group, tongue };
}

class ContinuousSerpentBody {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly rawPts: THREE.Vector3[] = [];
  private readonly sampledPts: THREE.Vector3[] = [];
  private readonly tangents: THREE.Vector3[] = [];
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  constructor(material: THREE.Material) {
    const ringStride = RADIAL_SEGS + 1;
    const vertCount = SPINE_RINGS * ringStride;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i < SPINE_RINGS; i++) {
      const v = (i / (SPINE_RINGS - 1)) * 4.2;
      for (let j = 0; j <= RADIAL_SEGS; j++) {
        const u = j / RADIAL_SEGS;
        const idx = i * ringStride + j;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }

    for (let i = 0; i < SPINE_RINGS - 1; i++) {
      for (let j = 0; j < RADIAL_SEGS; j++) {
        const a = i * ringStride + j;
        const b = (i + 1) * ringStride + j;
        const c = (i + 1) * ringStride + (j + 1);
        const d = i * ringStride + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;

    for (let i = 0; i < 420; i++) this.rawPts.push(new THREE.Vector3());
    for (let i = 0; i < SPINE_RINGS; i++) {
      this.sampledPts.push(new THREE.Vector3());
      this.tangents.push(new THREE.Vector3(0, 0, 1));
    }
  }

  update(
    curSnake: GridPoint[],
    prevSnake: GridPoint[],
    gridSize: number,
    rawAlpha: number,
    nowMs: number,
    headYaw: number
  ): void {
    if (curSnake.length < 2) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;

    let ptCount = 0;
    const hCur = curSnake[0];
    const hPrev = prevSnake[0] || hCur;
    const hJump = Math.abs(hCur.x - hPrev.x) + Math.abs(hCur.y - hPrev.y);
    const ha = hJump <= 1 ? rawAlpha : 1;
    const [hx, hz] = gridToWorld(
      { x: THREE.MathUtils.lerp(hPrev.x, hCur.x, ha), y: THREE.MathUtils.lerp(hPrev.y, hCur.y, ha) },
      gridSize
    );

    // Graceful raised cartoon neck connecting smoothly into bottom of cartoon head
    this.rawPts[ptCount++].set(
      hx - Math.sin(headYaw) * 0.08,
      0.46,
      hz - Math.cos(headYaw) * 0.08
    );

    const limit = Math.min(curSnake.length, this.rawPts.length - 2);
    for (let i = 1; i < limit; i++) {
      const cPt = curSnake[i];
      const pPt = prevSnake[i] || cPt;
      const jump = Math.abs(cPt.x - pPt.x) + Math.abs(cPt.y - pPt.y);
      const sa = jump <= 1 ? rawAlpha : 1;
      const [wx, wz] = gridToWorld(
        {
          x: THREE.MathUtils.lerp(pPt.x, cPt.x, sa),
          y: THREE.MathUtils.lerp(pPt.y, cPt.y, sa),
        },
        gridSize
      );
      const bodyY = i === 1 ? 0.39 : 0.34;
      this.rawPts[ptCount++].set(wx, bodyY, wz);
    }

    // Playful curled upright cartoon tail tip (matches reference image)
    if (ptCount >= 2) {
      const last = this.rawPts[ptCount - 1];
      const before = this.rawPts[ptCount - 2];
      this.tmpDir.subVectors(last, before);
      if (this.tmpDir.lengthSq() > 0.0001) {
        this.tmpDir.normalize();
        this.rawPts[ptCount++].set(
          last.x + this.tmpDir.x * 0.36,
          0.52,
          last.z + this.tmpDir.z * 0.36
        );
      }
    }

    // Resample piecewise polyline smoothly with Catmull-Rom cubic interpolation
    for (let i = 0; i < SPINE_RINGS; i++) {
      const tGlobal = (i / (SPINE_RINGS - 1)) * (ptCount - 1);
      const seg = Math.min(ptCount - 2, Math.floor(tGlobal));
      const u = tGlobal - seg;

      const p0 = this.rawPts[Math.max(0, seg - 1)];
      const p1 = this.rawPts[seg];
      const p2 = this.rawPts[Math.min(ptCount - 1, seg + 1)];
      const p3 = this.rawPts[Math.min(ptCount - 1, seg + 2)];

      const u2 = u * u;
      const u3 = u2 * u;

      const cx =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * u +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3);
      const cy =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * u +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3);
      const cz =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * u +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u3);

      this.sampledPts[i].set(cx, cy, cz);
    }

    // Compute smooth tangents
    for (let i = 0; i < SPINE_RINGS; i++) {
      const a = this.sampledPts[Math.max(0, i - 1)];
      const b = this.sampledPts[Math.min(SPINE_RINGS - 1, i + 1)];
      this.tangents[i].subVectors(b, a);
      if (this.tangents[i].lengthSq() < 1e-6) {
        this.tangents[i].set(0, 0, 1);
      } else {
        this.tangents[i].normalize();
      }
    }

    const posArr = this.posAttr.array as Float32Array;
    const ringStride = RADIAL_SEGS + 1;

    for (let i = 0; i < SPINE_RINGS; i++) {
      const t = i / (SPINE_RINGS - 1);
      const center = this.sampledPts[i];
      const tan = this.tangents[i];

      this.tmpRight.crossVectors(tan, this.worldUp);
      if (this.tmpRight.lengthSq() < 1e-6) this.tmpRight.set(1, 0, 0);
      else this.tmpRight.normalize();
      this.tmpUp.crossVectors(this.tmpRight, tan).normalize();

      // Plump cartoon proportions: slender neck -> round glossy body -> cute tapered tail
      let radius = 0.40;
      if (t < 0.08) {
        radius = 0.25 + (t / 0.08) * 0.15;
      } else if (t > 0.62) {
        const tailT = (t - 0.62) / 0.38;
        radius = 0.40 * (1 - Math.pow(tailT, 1.25)) + 0.035;
      } else {
        radius = 0.40 + Math.sin(t * Math.PI * 4 - nowMs * 0.008) * 0.018;
      }

      // Smooth playful slither wave
      const slitherEnv = Math.sin(t * Math.PI) * 0.095;
      const slither = Math.sin(t * Math.PI * 5.0 - nowMs * 0.011) * slitherEnv;
      const cx = center.x + this.tmpRight.x * slither;
      const cy = Math.max(radius * 0.82, center.y + Math.sin(t * Math.PI * 3 - nowMs * 0.009) * 0.025 * Math.sin(t * Math.PI));
      const cz = center.z + this.tmpRight.z * slither;

      for (let j = 0; j <= RADIAL_SEGS; j++) {
        // Theta = 0 at belly bottom (-up), PI at dorsal spine (+up) so u=0.5 aligns with top back
        const theta = (j / RADIAL_SEGS) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // Plump round cartoon cross-section
        const rHoriz = radius * 1.03;
        const rVert = cosT > 0.25 ? radius * 0.84 : radius * 0.98;

        const vx = cx + this.tmpRight.x * sinT * rHoriz - this.tmpUp.x * cosT * rVert;
        const vy = cy + this.tmpRight.y * sinT * rHoriz - this.tmpUp.y * cosT * rVert;
        const vz = cz + this.tmpRight.z * sinT * rHoriz - this.tmpUp.z * cosT * rVert;

        const outIdx = (i * ringStride + j) * 3;
        posArr[outIdx] = vx;
        posArr[outIdx + 1] = Math.max(0.05, vy);
        posArr[outIdx + 2] = vz;
      }
    }

    this.posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

function createRubyApple(): THREE.Group {
  const g = new THREE.Group();

  // Lathe sculpted glossy apple silhouette
  const pts: [number, number][] = [
    [0, 0.12],
    [0.18, 0.08],
    [0.38, 0.22],
    [0.44, 0.48],
    [0.37, 0.74],
    [0.18, 0.86],
    [0.05, 0.8],
    [0, 0.76],
  ];
  const appleGeo = new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    24
  );
  const appleMat = new THREE.MeshPhysicalMaterial({
    color: 0xff1744,
    emissive: 0x99001f,
    emissiveIntensity: 0.28,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
  });
  const body = new THREE.Mesh(appleGeo, appleMat);
  body.castShadow = true;
  g.add(body);

  const stemMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.6 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 8), stemMat);
  stem.position.set(0, 0.88, 0);
  stem.rotation.z = -0.18;
  g.add(stem);

  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.16, 0.14, 0.3, 0.04);
  leafShape.quadraticCurveTo(0.14, -0.09, 0, 0);
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.02, bevelEnabled: false });
  const leafMat = new THREE.MeshPhysicalMaterial({
    color: 0x00e676,
    emissive: 0x006622,
    emissiveIntensity: 0.25,
    roughness: 0.12,
    clearcoat: 1.0,
  });
  const leaf = new THREE.Mesh(leafGeo, leafMat);
  leaf.position.set(0.03, 0.9, 0);
  leaf.rotation.x = 0.6;
  leaf.rotation.z = 0.2;
  g.add(leaf);

  return g;
}

function createBonusOrb(): THREE.Group {
  const g = new THREE.Group();
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0xffd600,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
    metalness: 0.9,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), coreMat);
  star.position.y = 0.62;
  g.add(star);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffd600,
    emissiveIntensity: 0.75,
    metalness: 0.92,
    roughness: 0.12,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.045, 10, 28), ringMat);
  ring.position.y = 0.62;
  g.add(ring);
  return g;
}

export const Snake3DViewport: React.FC<Snake3DViewportProps> = ({
  engine,
  cameraPreset,
  brandLogoUrl,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnakeEngineState>(engine);
  const prevEngineRef = useRef<SnakeEngineState>(engine);
  const lastTickTimeRef = useRef<number>(performance.now());
  const cameraPresetRef = useRef<'iso' | 'top'>(cameraPreset);
  const pendingBurstRef = useRef<{ pt: GridPoint; colorHex: number } | null>(null);

  cameraPresetRef.current = cameraPreset;

  useEffect(() => {
    const prev = prevEngineRef.current;
    if (
      engine.tickCount !== prev.tickCount ||
      engine.status !== prev.status ||
      engine.score !== prev.score
    ) {
      if (engine.lastEvent === 'eat_food' || engine.lastEvent === 'level_up') {
        pendingBurstRef.current = { pt: prev.food, colorHex: 0xff1744 };
      } else if (engine.lastEvent === 'eat_bonus' && prev.bonusOrb) {
        pendingBurstRef.current = { pt: prev.bonusOrb.point, colorHex: 0xffd600 };
      } else if (engine.lastEvent === 'game_over') {
        pendingBurstRef.current = { pt: prev.snake[0], colorHex: 0xff1744 };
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
      backgroundHex: 0x0d9488,
      fogNear: 38,
      fogFar: 86,
      exposure: 1.24,
      envIntensity: 0.9,
      shadowBound: 14,
      keyLightPos: [10, 22, 12],
      keyIntensity: 2.85,
      hemiSkyHex: 0xffffff,
      hemiGroundHex: 0x10b981,
      hemiIntensity: 1.28,
      fov: 42,
    });
    const { scene, camera, renderer, isSoftwareGl } = studio;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const gridSize = engineRef.current.gridSize;

    // 1. Vibrant Sun-Lit Jade Crystal Plinth
    const outerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 32, 1.5, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x059669,
        roughness: 0.14,
        metalness: 0.12,
        clearcoat: 1.0,
      })
    );
    outerFloor.position.y = -0.95;
    outerFloor.receiveShadow = true;
    scene.add(outerFloor);

    const arenaBase = new THREE.Mesh(
      new THREE.BoxGeometry(gridSize + 1.35, 0.52, gridSize + 1.35),
      new THREE.MeshPhysicalMaterial({
        color: 0x064e3b,
        roughness: 0.1,
        metalness: 0.35,
        clearcoat: 1.0,
      })
    );
    arenaBase.position.y = -0.27;
    arenaBase.receiveShadow = true;
    scene.add(arenaBase);

    // 2. Bright Candy-Mint & Vivid Emerald Glossy Checkerboard Tiles
    const tileCount = gridSize * gridSize;
    const tileGeo = new THREE.BoxGeometry(0.94, 0.12, 0.94);
    const tileMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.06,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    const tileInst = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
    tileInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const colorA = new THREE.Color(0x34d399);
    const colorB = new THREE.Color(0x10b981);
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

    // 3. Center Arena Official MarketBD Logo Medallion (Embedded Flush)
    const centerLogoTex = createBrandLogoMedallionTexture(maxAniso, brandLogoUrl);
    const centerMedallion = new THREE.Mesh(
      new THREE.CircleGeometry(2.35, 48),
      new THREE.MeshPhysicalMaterial({
        map: centerLogoTex,
        roughness: 0.08,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.92,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    centerMedallion.rotation.x = -Math.PI / 2;
    centerMedallion.position.set(0, 0.025, 0);
    scene.add(centerMedallion);

    // 4. Polished 24K Gold Perimeter Rails & North MarketBD Crest Banner
    const wallMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd600,
      emissive: 0x9a6b00,
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.88,
      clearcoat: 1.0,
    });
    const wallLen = gridSize + 0.9;
    const halfSpan = gridSize / 2 + 0.28;
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(wallLen, 0.45, 0.35), wallMat);
    northWall.position.set(0, 0.22, -halfSpan);
    const southWall = northWall.clone();
    southWall.position.set(0, 0.22, halfSpan);
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, wallLen), wallMat);
    westWall.position.set(-halfSpan, 0.22, 0);
    const eastWall = westWall.clone();
    eastWall.position.set(halfSpan, 0.22, 0);
    scene.add(northWall, southWall, westWall, eastWall);

    // North MarketBD Crest Archway Signboard
    const bannerTex = createBrandBannerTexture(maxAniso, 'MARKETBD SNAKE', brandLogoUrl);
    const bannerBoard = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.5, 0.24),
      new THREE.MeshPhysicalMaterial({
        map: bannerTex,
        roughness: 0.12,
        clearcoat: 1.0,
      })
    );
    bannerBoard.position.set(0, 1.2, -halfSpan - 0.15);
    scene.add(bannerBoard);

    // 5. Obstacles Group
    const obstaclesGroup = new THREE.Group();
    scene.add(obstaclesGroup);
    let renderedObstacleSig = '';

    // 6. Pickups
    const appleGroup = createRubyApple();
    scene.add(appleGroup);

    const bonusGroup = createBonusOrb();
    bonusGroup.visible = false;
    scene.add(bonusGroup);

    // 7. Continuous Sculpted Player & AI Serpents
    const scaleBumpTex = createSerpentBumpTexture();
    scaleBumpTex.repeat.set(1, 5.2);

    const playerScaleTex = createSerpentScaleTexture(false, maxAniso);
    playerScaleTex.wrapS = THREE.RepeatWrapping;
    playerScaleTex.wrapT = THREE.RepeatWrapping;

    const aiScaleTex = createSerpentScaleTexture(true, maxAniso);
    aiScaleTex.wrapS = THREE.RepeatWrapping;
    aiScaleTex.wrapT = THREE.RepeatWrapping;

    const playerBodyMat = new THREE.MeshPhysicalMaterial({
      map: playerScaleTex,
      bumpMap: scaleBumpTex,
      bumpScale: 0.008,
      emissive: 0x166500,
      emissiveIntensity: 0.14,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.15,
      iridescenceIOR: 1.32,
    });
    const aiBodyMat = new THREE.MeshPhysicalMaterial({
      map: aiScaleTex,
      bumpMap: scaleBumpTex,
      bumpScale: 0.008,
      emissive: 0x0369a1,
      emissiveIntensity: 0.14,
      roughness: 0.08,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.15,
      iridescenceIOR: 1.32,
    });

    const playerHeadRig = createSerpentHead(false, playerScaleTex);
    scene.add(playerHeadRig.group);
    const playerBodyMesh = new ContinuousSerpentBody(playerBodyMat);
    scene.add(playerBodyMesh.mesh);
    let playerYaw = directionToYaw(engineRef.current.direction);

    const aiHeadRig = createSerpentHead(true, aiScaleTex);
    aiHeadRig.group.visible = false;
    scene.add(aiHeadRig.group);
    const aiBodyMesh = new ContinuousSerpentBody(aiBodyMat);
    aiBodyMesh.mesh.visible = false;
    scene.add(aiBodyMesh.mesh);
    let aiYaw = directionToYaw(engineRef.current.aiDirection);

    const bursts: BurstShard[] = [];
    const shardGeo = new THREE.OctahedronGeometry(0.18, 0);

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

      const targetCamPos =
        cameraPresetRef.current === 'top'
          ? { x: 0, y: 24.5, z: 3.5, lookZ: 0 }
          : { x: 0, y: 18.5, z: 13.8, lookZ: 1.0 };
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, 7, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, 7, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, 7, dt);
      camera.lookAt(0, 0, targetCamPos.lookZ);

      // Sync obstacles
      const obsSig = `${cur.difficulty}:${cur.obstacles.length}`;
      if (obsSig !== renderedObstacleSig) {
        renderedObstacleSig = obsSig;
        while (obstaclesGroup.children.length > 0) {
          obstaclesGroup.remove(obstaclesGroup.children[0]);
        }
        const pillarGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.95, 16);
        const pillarMat = new THREE.MeshPhysicalMaterial({
          color: 0x1e293b,
          roughness: 0.12,
          metalness: 0.72,
          clearcoat: 1.0,
        });
        const bandGeo = new THREE.TorusGeometry(0.45, 0.07, 8, 20);
        bandGeo.rotateX(Math.PI / 2);
        const bandMat = new THREE.MeshStandardMaterial({
          color: 0xff1744,
          emissive: 0xff1744,
          emissiveIntensity: 0.9,
        });
        for (const obs of cur.obstacles) {
          const [ox, oz] = gridToWorld(obs, cur.gridSize);
          const p = new THREE.Mesh(pillarGeo, pillarMat);
          p.position.set(ox, 0.47, oz);
          p.castShadow = true;
          const b = new THREE.Mesh(bandGeo, bandMat);
          b.position.set(ox, 0.78, oz);
          obstaclesGroup.add(p, b);
        }
      }

      // Animate Pickups
      const [fx, fz] = gridToWorld(cur.food, cur.gridSize);
      appleGroup.position.set(fx, Math.sin(now / 240) * 0.12 + 0.04, fz);
      appleGroup.rotation.y += dt * 2.2;

      if (cur.bonusOrb) {
        const [bx, bz] = gridToWorld(cur.bonusOrb.point, cur.gridSize);
        bonusGroup.visible = true;
        bonusGroup.position.set(bx, Math.sin(now / 170) * 0.16, bz);
        bonusGroup.rotation.y -= dt * 3.4;
      } else {
        bonusGroup.visible = false;
      }

      const updateSerpent = (
        headRig: { group: THREE.Group; tongue: THREE.Group },
        bodyMesh: ContinuousSerpentBody,
        curSnake: GridPoint[],
        prevSnake: GridPoint[],
        dir: SnakeDirection,
        yawState: number,
        alive: boolean
      ): number => {
        if (!alive || curSnake.length === 0) {
          headRig.group.visible = false;
          bodyMesh.mesh.visible = false;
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

        headRig.group.position.set(hx, 0.02 + Math.sin(now / 190) * 0.02, hz);
        const targetYaw = directionToYaw(dir);
        let diff = targetYaw - yawState;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextYaw = yawState + diff * Math.min(1, dt * 18);
        headRig.group.rotation.y = nextYaw;

        // Playful peeking rounded cartoon tongue
        headRig.tongue.position.z = 0.49 + Math.max(0, Math.sin(now / 150)) * 0.07;

        bodyMesh.update(curSnake, prevSnake, cur.gridSize, rawAlpha, now, nextYaw);
        return nextYaw;
      };

      playerYaw = updateSerpent(
        playerHeadRig,
        playerBodyMesh,
        cur.snake,
        prev.snake,
        cur.direction,
        playerYaw,
        true
      );

      aiYaw = updateSerpent(
        aiHeadRig,
        aiBodyMesh,
        cur.aiSnake,
        prev.aiSnake,
        cur.aiDirection,
        aiYaw,
        cur.mode === 'computer' && cur.aiAlive
      );

      // 3D Crystal Particle Bursts
      if (pendingBurstRef.current) {
        const { pt, colorHex } = pendingBurstRef.current;
        pendingBurstRef.current = null;
        const [bx, bz] = gridToWorld(pt, cur.gridSize);
        const burstMat = new THREE.MeshPhysicalMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.9,
          roughness: 0.08,
          clearcoat: 1.0,
        });
        for (let k = 0; k < 10; k++) {
          const ang = (Math.PI * 2 * k) / 10 + Math.random() * 0.3;
          const spd = 2.6 + Math.random() * 2.8;
          const mesh = new THREE.Mesh(shardGeo, burstMat);
          mesh.position.set(bx, 0.5, bz);
          scene.add(mesh);
          bursts.push({
            mesh,
            vx: Math.cos(ang) * spd,
            vy: 3.6 + Math.random() * 2.5,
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
  }, [brandLogoUrl]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none overscroll-none select-none bg-[#0d9488]"
      aria-label="3D Snake Arena"
    />
  );
};
