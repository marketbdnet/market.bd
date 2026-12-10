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
      // Top dorsal center is u = 0.5; sides are 0.25 & 0.75; belly scutes near u = 0 / 1
      const grad = ctx.createLinearGradient(0, 0, s, 0);
      if (isAi) {
        grad.addColorStop(0.0, '#e0f2fe');
        grad.addColorStop(0.16, '#0284c7');
        grad.addColorStop(0.5, '#00b0ff');
        grad.addColorStop(0.84, '#0284c7');
        grad.addColorStop(1.0, '#e0f2fe');
      } else {
        grad.addColorStop(0.0, '#fef08a');
        grad.addColorStop(0.16, '#00a844');
        grad.addColorStop(0.5, '#00e676');
        grad.addColorStop(0.84, '#00a844');
        grad.addColorStop(1.0, '#fef08a');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Ribbed glossy belly scutes on outer edges (u near 0 and 1)
      ctx.fillStyle = isAi ? 'rgba(255,255,255,0.45)' : 'rgba(255,235,130,0.45)';
      for (let y = 0; y < s; y += 20) {
        ctx.fillRect(0, y, s * 0.14, 10);
        ctx.fillRect(s * 0.86, y, s * 0.14, 10);
      }

      // Glossy overlapping diamondback scale rows across flanks & back
      const rows = 16;
      const cols = 12;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * cw;
          const cy = (r + 0.5) * rh;
          if (cx < s * 0.13 || cx > s * 0.87) continue;

          const distFromSpine = Math.abs(cx - s * 0.5) / (s * 0.35);
          ctx.beginPath();
          ctx.moveTo(cx, cy - rh * 0.48);
          ctx.lineTo(cx + cw * 0.45, cy);
          ctx.lineTo(cx, cy + rh * 0.48);
          ctx.lineTo(cx - cw * 0.45, cy);
          ctx.closePath();

          if (distFromSpine < 0.32) {
            ctx.fillStyle = isAi
              ? r % 2 === 0
                ? 'rgba(224, 247, 250, 0.72)'
                : 'rgba(0, 85, 255, 0.55)'
              : r % 2 === 0
              ? 'rgba(255, 214, 0, 0.75)'
              : 'rgba(0, 120, 50, 0.5)';
          } else {
            ctx.fillStyle = isAi
              ? 'rgba(0, 60, 170, 0.25)'
              : 'rgba(0, 95, 40, 0.25)';
          }
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
    maxAnisotropy
  );
}

function createSerpentBumpTexture(): THREE.CanvasTexture {
  const tex = createCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    const rows = 14;
    const cols = 10;
    const rh = s / rows;
    const cw = s / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * cw;
        const cy = (r + 0.5) * rh;
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, cw * 0.48);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.85, '#8a8a8a');
        g.addColorStop(1, '#303030');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw * 0.46, rh * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSculptedUpperSkullGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.5, 28, 22);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Flatten lower mandible plane so skull meets jaw cleanly
    if (y < 0) y *= 0.36;
    else y *= 0.62;

    // Taper smoothly toward +Z (snout), flare outward at -Z (cheek venom glands)
    const zn = z / 0.5; // -1..1
    const widthScale = zn > 0 ? 1.02 - zn * 0.54 : 1.02 + Math.sin((-zn) * Math.PI * 0.75) * 0.24;
    x *= widthScale;
    z *= 1.38;

    // Subtle snout downturn tip & brow crest ridge
    if (zn > 0.35) {
      y -= (zn - 0.35) * 0.08;
    }
    if (Math.abs(x) > 0.22 && zn > -0.1 && zn < 0.45 && y > 0.08) {
      y += 0.055; // sculpted superciliary ridge above eyes
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSerpentHead(isAi: boolean, scaleTex: THREE.CanvasTexture): {
  group: THREE.Group;
  tongue: THREE.Group;
} {
  const group = new THREE.Group();
  const primaryHex = isAi ? 0x00b0ff : 0x00e676;
  const trimHex = isAi ? 0xe0f7fa : 0xffd600;

  const skullMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    map: scaleTex,
    emissive: isAi ? 0x003c99 : 0x005522,
    emissiveIntensity: 0.16,
    roughness: 0.12,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    iridescence: 0.55,
    iridescenceIOR: 1.38,
  });

  const jawMat = new THREE.MeshPhysicalMaterial({
    color: isAi ? 0x38bdf8 : 0xfde047,
    emissive: isAi ? 0x0284c7 : 0x9a6b00,
    emissiveIntensity: 0.12,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const crestMat = new THREE.MeshStandardMaterial({
    color: trimHex,
    metalness: 0.85,
    roughness: 0.16,
  });

  const eyeIrisMat = new THREE.MeshStandardMaterial({
    color: isAi ? 0x7dd3fc : 0xfbbf24,
    emissive: isAi ? 0x00b0ff : 0xf59e0b,
    emissiveIntensity: 1.25,
    roughness: 0.08,
  });

  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.02,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.25,
  });

  // 1. Sculpted Anatomical Upper Skull
  const skull = new THREE.Mesh(createSculptedUpperSkullGeometry(), skullMat);
  skull.position.set(0, 0.42, 0.04);
  skull.castShadow = true;
  group.add(skull);

  // 2. Sculpted Rounded Lower Mandible
  const jawGeo = new THREE.SphereGeometry(0.42, 22, 14);
  jawGeo.scale(0.86, 0.24, 1.32);
  const jaw = new THREE.Mesh(jawGeo, jawMat);
  jaw.position.set(0, 0.27, 0.04);
  jaw.castShadow = true;
  group.add(jaw);

  // 3. Curved Metallic Brow Crest Arcs (left & right)
  for (const side of [-1, 1]) {
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.22, 0.53, 0.36),
      new THREE.Vector3(side * 0.34, 0.58, 0.08),
      new THREE.Vector3(side * 0.46, 0.49, -0.32),
    ]);
    const browMesh = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 12, 0.036, 8, false), crestMat);
    group.add(browMesh);
  }

  // 4. Center Crown Scale Accent
  const crownCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.54, 0.3),
    new THREE.Vector3(0, 0.62, -0.02),
    new THREE.Vector3(0, 0.54, -0.44),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(crownCurve, 10, 0.032, 8, false), crestMat));

  // 5. Predator Slit-Pupil Eyes + Glossy Cornea
  const irisGeo = new THREE.SphereGeometry(0.105, 16, 14);
  const corneaGeo = new THREE.SphereGeometry(0.115, 14, 12);
  const slitMat = new THREE.MeshBasicMaterial({ color: 0x05070b });
  const slitGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8);

  for (const side of [-1, 1]) {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(side * 0.29, 0.49, 0.26);
    eyePivot.rotation.y = side * 0.38;

    const iris = new THREE.Mesh(irisGeo, eyeIrisMat);
    const cornea = new THREE.Mesh(corneaGeo, corneaMat);
    const slit = new THREE.Mesh(slitGeo, slitMat);
    slit.scale.set(1, 1, 0.45);
    slit.position.set(0, 0, 0.092);

    eyePivot.add(iris, cornea, slit);
    group.add(eyePivot);
  }

  // 6. Recessed Nostril Pits + Twin Pearl Fangs
  const nostrilMat = new THREE.MeshBasicMaterial({ color: 0x090d16 });
  const fangMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const fangGeo = new THREE.ConeGeometry(0.025, 0.12, 8);
  fangGeo.rotateX(Math.PI);

  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), nostrilMat);
    nostril.position.set(side * 0.1, 0.42, 0.63);
    group.add(nostril);

    const fang = new THREE.Mesh(fangGeo, fangMat);
    fang.position.set(side * 0.11, 0.26, 0.52);
    group.add(fang);
  }

  // 7. Curved Forked Crimson Tongue (using smooth TubeGeometry)
  const tongue = new THREE.Group();
  const tongueMat = new THREE.MeshPhysicalMaterial({
    color: 0xff1744,
    emissive: 0xd50032,
    emissiveIntensity: 0.65,
    roughness: 0.12,
    clearcoat: 1.0,
  });

  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.02, 0.18),
    new THREE.Vector3(0, 0.01, 0.34),
  ]);
  tongue.add(new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 8, 0.022, 6, false), tongueMat));

  for (const side of [-1, 1]) {
    const forkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.01, 0.33),
      new THREE.Vector3(side * 0.055, 0.01, 0.44),
      new THREE.Vector3(side * 0.1, 0.03, 0.52),
    ]);
    tongue.add(new THREE.Mesh(new THREE.TubeGeometry(forkCurve, 6, 0.014, 6, false), tongueMat));
  }
  tongue.position.set(0, 0.27, 0.46);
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
      const v = (i / (SPINE_RINGS - 1)) * 5.2;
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

    // Start spine neatly tucked inside the back of the viper skull collar
    this.rawPts[ptCount++].set(
      hx - Math.sin(headYaw) * 0.22,
      0.34,
      hz - Math.cos(headYaw) * 0.22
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
      this.rawPts[ptCount++].set(wx, 0.34, wz);
    }

    // Add pointed tail tip extension
    if (ptCount >= 2) {
      const last = this.rawPts[ptCount - 1];
      const before = this.rawPts[ptCount - 2];
      this.tmpDir.subVectors(last, before);
      if (this.tmpDir.lengthSq() > 0.0001) {
        this.tmpDir.normalize();
        this.rawPts[ptCount++].set(
          last.x + this.tmpDir.x * 0.24,
          0.16,
          last.z + this.tmpDir.z * 0.24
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

    // Compute smooth tangents & organic slither offset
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

      // Taper profile: neck -> muscular mid torso -> whip tail tip
      let radius = 0.42;
      if (t < 0.08) {
        radius = 0.25 + (t / 0.08) * 0.17;
      } else if (t > 0.62) {
        const tailT = (t - 0.62) / 0.38;
        radius = 0.42 * (1 - Math.pow(tailT, 1.28)) + 0.045;
      } else {
        radius = 0.42 + Math.sin(t * Math.PI * 4 - nowMs * 0.008) * 0.02;
      }

      // Natural sinuous slither wave damped to zero at head and tail tip
      const slitherEnv = Math.sin(t * Math.PI) * 0.095;
      const slither = Math.sin(t * Math.PI * 5.0 - nowMs * 0.011) * slitherEnv;
      const cx = center.x + this.tmpRight.x * slither;
      const cy = Math.max(radius * 0.85, center.y + Math.sin(t * Math.PI * 3 - nowMs * 0.009) * 0.025 * Math.sin(t * Math.PI));
      const cz = center.z + this.tmpRight.z * slither;

      for (let j = 0; j <= RADIAL_SEGS; j++) {
        // Theta = 0 at belly bottom (-up), PI at dorsal spine (+up) so u=0.5 aligns with top ridge
        const theta = (j / RADIAL_SEGS) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // Slightly flattened muscular cross-section (wider horizontally, flatter belly)
        const rHoriz = radius * 1.06;
        const rVert = cosT > 0 ? radius * 0.72 : radius * 0.96;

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
      backgroundHex: 0x05281f,
      fogNear: 34,
      fogFar: 78,
      exposure: 1.15,
      envIntensity: 0.62,
      shadowBound: 14,
      keyLightPos: [10, 22, 12],
      keyIntensity: 2.6,
      hemiSkyHex: 0xa7f3d0,
      hemiGroundHex: 0x064e3b,
      hemiIntensity: 1.0,
      fov: 42,
    });
    const { scene, camera, renderer, isSoftwareGl } = studio;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const gridSize = engineRef.current.gridSize;

    // 1. Rich Glossy Jade Temple Plinth
    const outerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 32, 1.5, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x064e3b,
        roughness: 0.16,
        metalness: 0.18,
        clearcoat: 0.9,
      })
    );
    outerFloor.position.y = -0.95;
    outerFloor.receiveShadow = true;
    scene.add(outerFloor);

    const arenaBase = new THREE.Mesh(
      new THREE.BoxGeometry(gridSize + 1.35, 0.52, gridSize + 1.35),
      new THREE.MeshPhysicalMaterial({
        color: 0x0b0f17,
        roughness: 0.12,
        metalness: 0.45,
        clearcoat: 1.0,
      })
    );
    arenaBase.position.y = -0.27;
    arenaBase.receiveShadow = true;
    scene.add(arenaBase);

    // 2. High-Gloss Crystal Emerald & Teal Checkerboard Tiles
    const tileCount = gridSize * gridSize;
    const tileGeo = new THREE.BoxGeometry(0.94, 0.12, 0.94);
    const tileMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });
    const tileInst = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
    tileInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const colorA = new THREE.Color(0x059669);
    const colorB = new THREE.Color(0x047857);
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
      bumpScale: 0.025,
      emissive: 0x004d25,
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.6,
      iridescenceIOR: 1.38,
    });
    const aiBodyMat = new THREE.MeshPhysicalMaterial({
      map: aiScaleTex,
      bumpMap: scaleBumpTex,
      bumpScale: 0.025,
      emissive: 0x003388,
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.6,
      iridescenceIOR: 1.38,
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

        // Flick forked tongue
        headRig.tongue.position.z = 0.42 + Math.max(0, Math.sin(now / 135)) * 0.18;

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
      className="w-full h-full touch-none overscroll-none select-none"
      aria-label="3D Snake Arena"
    />
  );
};
