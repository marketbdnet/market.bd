import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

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

export interface ThreeStudioOptions {
  backgroundHex: number;
  fogNear?: number;
  fogFar?: number;
  exposure?: number;
  shadowBound?: number;
  keyLightPos?: [number, number, number];
  hemiSkyHex?: number;
  hemiGroundHex?: number;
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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure ?? 1.15;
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

  // Procedural studio HDR reflection environment on all devices
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(opts.fov ?? 45, width / height, 0.1, 260);

  // Warm key + cool hemisphere + rim light rig
  const hemi = new THREE.HemisphereLight(
    opts.hemiSkyHex ?? 0xbae6fd,
    opts.hemiGroundHex ?? 0x1e293b,
    0.85
  );
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
  const [kx, ky, kz] = opts.keyLightPos ?? [10, 18, 12];
  keyLight.position.set(kx, ky, kz);
  if (!isSoftwareGl) {
    const b = opts.shadowBound ?? 14;
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 60;
    keyLight.shadow.camera.left = -b;
    keyLight.shadow.camera.right = b;
    keyLight.shadow.camera.top = b;
    keyLight.shadow.camera.bottom = -b;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.9);
  rimLight.position.set(-12, 10, -14);
  scene.add(rimLight);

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
    envTarget.dispose();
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
