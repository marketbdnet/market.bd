import * as THREE from 'three';
import officialMarketLogoImg from '../../assets/images/marketbd_official_logo.jpg';

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Generates a bright, joyful arcade-studio equirectangular reflection texture
 * so glossy clearcoat candies, gold dice, cars, and board pieces reflect crisp
 * white highlights and cheerful sky bounce instead of dull grey RoomEnvironment walls.
 */
function createVibrantStudioEnvTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0.0, '#ffffff');
  sky.addColorStop(0.28, '#e0f2fe');
  sky.addColorStop(0.52, '#bae6fd');
  sky.addColorStop(0.68, '#fef3c7');
  sky.addColorStop(1.0, '#334155');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Crisp studio softbox specular panels for gleaming candy/enamel reflections
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(72, 22, 145, 58, 16);
  ctx.roundRect(298, 28, 152, 54, 16);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 250, 220, 0.85)';
  ctx.beginPath();
  ctx.ellipse(256, 42, 92, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

export interface ThreeStudioOptions {
  backgroundHex: number;
  fogNear?: number;
  fogFar?: number;
  exposure?: number;
  envIntensity?: number;
  shadowBound?: number;
  keyLightPos?: [number, number, number];
  keyIntensity?: number;
  hemiSkyHex?: number;
  hemiGroundHex?: number;
  hemiIntensity?: number;
  fov?: number;
}

export interface ThreeStudioHandle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  keyLight: THREE.DirectionalLight;
  resize: () => void;
  dispose: () => void;
}

export function createThreeStudioContext(
  mountEl: HTMLElement,
  opts: ThreeStudioOptions
): ThreeStudioHandle {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(280, mountEl.clientWidth || 400);
  const height = Math.max(260, mountEl.clientHeight || 400);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // NeutralToneMapping with bright exposure keeps jewel & candy hues luminous and pure
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = opts.exposure ?? 1.24;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';

  mountEl.innerHTML = '';
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(opts.backgroundHex);
  if (opts.fogNear !== undefined && opts.fogFar !== undefined) {
    scene.fog = new THREE.Fog(opts.backgroundHex, opts.fogNear, opts.fogFar);
  }

  const envTexture = createVibrantStudioEnvTexture();
  scene.environment = envTexture;
  scene.environmentIntensity = opts.envIntensity ?? 0.85;

  const camera = new THREE.PerspectiveCamera(opts.fov ?? 45, width / height, 0.1, 280);

  // Bright Sunlit Arcade Studio 4-Light Rig
  const hemi = new THREE.HemisphereLight(
    opts.hemiSkyHex ?? 0xffffff,
    opts.hemiGroundHex ?? 0x94a3b8,
    opts.hemiIntensity ?? 1.22
  );
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffdf7, opts.keyIntensity ?? 2.85);
  const [kx, ky, kz] = opts.keyLightPos ?? [10, 22, 12];
  keyLight.position.set(kx, ky, kz);
  if (!isSoftwareGl) {
    const b = opts.shadowBound ?? 14;
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -b;
    keyLight.shadow.camera.right = b;
    keyLight.shadow.camera.top = b;
    keyLight.shadow.camera.bottom = -b;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  // Crisp Studio Rim Light
  const rimLight = new THREE.DirectionalLight(0xe0f2fe, 1.35);
  rimLight.position.set(-12, 15, -14);
  scene.add(rimLight);

  // Top Specular Softbox Light for Candy & Enamel Gloss Sheen
  const sheenLight = new THREE.DirectionalLight(0xffffff, 1.05);
  sheenLight.position.set(-3, 25, 4);
  scene.add(sheenLight);

  const resize = () => {
    const nextW = Math.max(280, mountEl.clientWidth || 400);
    const nextH = Math.max(260, mountEl.clientHeight || 400);
    camera.aspect = nextW / nextH;
    camera.updateProjectionMatrix();
    renderer.setSize(nextW, nextH, false);
  };

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(mountEl);
  }

  const dispose = () => {
    ro?.disconnect();
    disposeThreeTree(scene);
    envTexture.dispose();
    renderer.dispose();
    if (renderer.domElement.parentElement === mountEl) {
      mountEl.removeChild(renderer.domElement);
    }
  };

  return {
    scene,
    camera,
    renderer,
    isSoftwareGl,
    keyLight,
    resize,
    dispose,
  };
}

export function createBrandLogoMedallionTexture(
  maxAnisotropy = 4,
  customLogoUrl?: string
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const drawFallback = () => {
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.48;

    const ringGrad = ctx.createLinearGradient(0, 0, size, size);
    ringGrad.addColorStop(0, '#ffe066');
    ringGrad.addColorStop(0.5, '#fff7cc');
    ringGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = ringGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.89, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ff1744';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, -Math.PI * 0.85, Math.PI * 0.15);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 92px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MBD', cx, cy + 4);
  };

  drawFallback();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.48;

      ctx.clearRect(0, 0, size, size);
      const goldGrad = ctx.createLinearGradient(0, 0, size, size);
      goldGrad.addColorStop(0, '#ffe066');
      goldGrad.addColorStop(0.5, '#ffffff');
      goldGrad.addColorStop(1, '#f59e0b');
      ctx.fillStyle = goldGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.89, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);

      const gloss = ctx.createLinearGradient(0, 0, 0, size * 0.55);
      gloss.addColorStop(0, 'rgba(255,255,255,0.28)');
      gloss.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gloss;
      ctx.beginPath();
      ctx.ellipse(cx, cy * 0.56, r * 0.72, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      tex.needsUpdate = true;
    };
    img.src = customLogoUrl || officialMarketLogoImg;
  }

  return tex;
}

export function createBrandBannerTexture(
  maxAnisotropy = 4,
  label = 'MARKETBD.NET',
  customLogoUrl?: string
): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const paintBase = () => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#ff1744';
    ctx.fillRect(22, 22, 18, h - 44);
    ctx.fillRect(w - 40, 22, 18, h - 44);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 74px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2 + 76, h / 2 + 4);
  };

  paintBase();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      paintBase();
      const logoR = 90;
      const lx = 175;
      const ly = h / 2;
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.arc(lx, ly, logoR + 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, logoR, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, lx - logoR, ly - logoR, logoR * 2, logoR * 2);
      ctx.restore();
      tex.needsUpdate = true;
    };
    img.src = customLogoUrl || officialMarketLogoImg;
  }

  return tex;
}

export function disposeThreeTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.bumpMap?.dispose();
        std.roughnessMap?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      }
    }
  });
}

export function createCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function scheduleNextThreeFrame(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  cb: () => void
): { id: number; isTimeout: boolean } {
  if (!isSoftwareGl) {
    return { id: window.requestAnimationFrame(cb), isTimeout: false };
  }
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (gl && typeof gl.fenceSync === 'function') {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let timer = 0;
    const poll = () => {
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        timer = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        timer = window.setTimeout(cb, 80);
      }
    };
    timer = window.setTimeout(poll, 5);
    return { id: timer, isTimeout: true };
  }
  return { id: window.setTimeout(cb, 80), isTimeout: true };
}
