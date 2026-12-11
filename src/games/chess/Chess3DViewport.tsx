import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  createBrandBannerTexture,
  createBrandLogoMedallionTexture,
  createCanvasTexture,
  createThreeStudioContext,
  scheduleNextThreeFrame,
} from '../services/threeStudio';
import { ChessColor, ChessMove, ChessPieceType, ChessSquare, ChessState } from './chessEngine';

interface Chess3DViewportProps {
  chess: ChessState;
  selectedSq: ChessSquare | null;
  legalTargets: Map<string, ChessMove[]>;
  flippedBoard: boolean;
  cameraPreset: 'iso' | 'top';
  onSquareClick: (row: number, col: number) => void;
  brandLogoUrl?: string;
}

interface VisualPiece {
  color: ChessColor;
  type: ChessPieceType;
  row: number;
  col: number;
  group: THREE.Group;
  targetX: number;
  targetZ: number;
  targetY: number;
}

function squareToWorld(row: number, col: number): [number, number] {
  return [col - 3.5, row - 3.5];
}

function createStauntonPiece(
  type: ChessPieceType,
  color: ChessColor,
  bodyMat: THREE.Material,
  brassMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const buildLathe = (pts: [number, number][], segs = 22) =>
    new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(r, y)),
      segs
    );

  // Brass base ring on every piece
  const baseRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.37, 0.04, 24),
    brassMat
  );
  baseRing.position.y = 0.02;
  g.add(baseRing);

  if (type === 'p') {
    const profile: [number, number][] = [
      [0, 0.04],
      [0.33, 0.04],
      [0.33, 0.12],
      [0.26, 0.18],
      [0.19, 0.24],
      [0.13, 0.48],
      [0.18, 0.56],
      [0.11, 0.6],
      [0, 0.62],
    ];
    const body = new THREE.Mesh(buildLathe(profile), bodyMat);
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 16), bodyMat);
    head.position.y = 0.77;
    head.castShadow = true;
    g.add(body, head);
  } else if (type === 'r') {
    const profile: [number, number][] = [
      [0, 0.04],
      [0.36, 0.04],
      [0.36, 0.14],
      [0.28, 0.22],
      [0.24, 0.68],
      [0.3, 0.78],
      [0.3, 0.92],
      [0.21, 0.92],
      [0.21, 0.84],
      [0, 0.84],
    ];
    const body = new THREE.Mesh(buildLathe(profile), bodyMat);
    body.castShadow = true;
    g.add(body);

    const merlonGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const m = new THREE.Mesh(merlonGeo, bodyMat);
      m.position.set(Math.cos(a) * 0.24, 0.97, Math.sin(a) * 0.24);
      m.rotation.y = -a;
      m.castShadow = true;
      g.add(m);
    }
  } else if (type === 'n') {
    const baseProfile: [number, number][] = [
      [0, 0.04],
      [0.36, 0.04],
      [0.36, 0.14],
      [0.29, 0.22],
      [0.27, 0.3],
      [0, 0.3],
    ];
    const base = new THREE.Mesh(buildLathe(baseProfile), bodyMat);
    base.castShadow = true;
    g.add(base);

    // Sculpted horse head profile extruded symmetrically
    const shape = new THREE.Shape();
    shape.moveTo(-0.18, 0.26);
    shape.lineTo(0.2, 0.26);
    shape.quadraticCurveTo(0.24, 0.56, 0.1, 0.82);
    shape.lineTo(0.14, 1.06); // ear tip
    shape.lineTo(0.02, 1.01);
    shape.lineTo(-0.24, 0.88); // snout bridge
    shape.lineTo(-0.3, 0.76); // muzzle
    shape.lineTo(-0.2, 0.68); // jaw
    shape.lineTo(-0.07, 0.68);
    shape.quadraticCurveTo(-0.16, 0.5, -0.18, 0.26);

    const horseGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 3,
    });
    horseGeo.translate(0, 0, -0.11);
    // Rotate so snout points along -Z for White, +Z for Black
    horseGeo.rotateY(-Math.PI / 2);
    const headMesh = new THREE.Mesh(horseGeo, bodyMat);
    headMesh.castShadow = true;
    g.add(headMesh);
    if (color === 'b') {
      g.rotation.y = Math.PI;
    }
  } else if (type === 'b') {
    const profile: [number, number][] = [
      [0, 0.04],
      [0.35, 0.04],
      [0.35, 0.14],
      [0.26, 0.22],
      [0.16, 0.64],
      [0.22, 0.72],
      [0.14, 0.77],
      [0.22, 0.94],
      [0.14, 1.12],
      [0.05, 1.19],
      [0, 1.2],
    ];
    const body = new THREE.Mesh(buildLathe(profile), bodyMat);
    body.castShadow = true;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 12), brassMat);
    finial.position.y = 1.26;
    g.add(body, finial);
  } else if (type === 'q') {
    const profile: [number, number][] = [
      [0, 0.04],
      [0.38, 0.04],
      [0.38, 0.15],
      [0.29, 0.24],
      [0.17, 0.78],
      [0.26, 0.86],
      [0.16, 0.92],
      [0.27, 1.16],
      [0.18, 1.24],
      [0, 1.28],
    ];
    const body = new THREE.Mesh(buildLathe(profile), bodyMat);
    body.castShadow = true;
    g.add(body);

    const orbGeo = new THREE.SphereGeometry(0.055, 10, 10);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const orb = new THREE.Mesh(orbGeo, brassMat);
      orb.position.set(Math.cos(a) * 0.23, 1.21, Math.sin(a) * 0.23);
      g.add(orb);
    }
    const crownDome = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 14), brassMat);
    crownDome.position.y = 1.35;
    g.add(crownDome);
  } else {
    // King
    const profile: [number, number][] = [
      [0, 0.04],
      [0.4, 0.04],
      [0.4, 0.16],
      [0.31, 0.26],
      [0.19, 0.88],
      [0.28, 0.96],
      [0.18, 1.03],
      [0.28, 1.26],
      [0.2, 1.32],
      [0, 1.34],
    ];
    const body = new THREE.Mesh(buildLathe(profile), bodyMat);
    body.castShadow = true;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), brassMat);
    crossV.position.y = 1.48;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.08), brassMat);
    crossH.position.y = 1.5;
    g.add(body, crossV, crossH);
  }

  return g;
}

export const Chess3DViewport: React.FC<Chess3DViewportProps> = ({
  chess,
  selectedSq,
  legalTargets,
  flippedBoard,
  cameraPreset,
  onSquareClick,
  brandLogoUrl,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const latestPropsRef = useRef({
    chess,
    selectedSq,
    legalTargets,
    flippedBoard,
    cameraPreset,
    onSquareClick,
  });
  latestPropsRef.current = {
    chess,
    selectedSq,
    legalTargets,
    flippedBoard,
    cameraPreset,
    onSquareClick,
  };

  const syncVisualBoardRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const studio = createThreeStudioContext(mount, {
      backgroundHex: 0x1e3a8a,
      fogNear: 28,
      fogFar: 64,
      exposure: 1.25,
      envIntensity: 0.9,
      shadowBound: 8,
      keyLightPos: [7, 17, 9],
      keyIntensity: 2.85,
      hemiSkyHex: 0xfffbeb,
      hemiGroundHex: 0x3b82f6,
      hemiIntensity: 1.25,
      fov: 42,
    });

    const { scene, camera, renderer, isSoftwareGl } = studio;
    camera.position.set(0, 9.2, 7.6);
    camera.lookAt(0, 0.2, 0.1);

    // Outer Tournament Piano-Lacquer Cherrywood Frame & 24K Gold Molding
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const frameTex = createCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#6b2410';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(255, 224, 150, 0.14)';
      for (let y = 0; y < s; y += 6) {
        ctx.fillRect(0, y, s, 2);
      }
    });
    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 0.56, 9.6),
      new THREE.MeshPhysicalMaterial({
        map: frameTex,
        roughness: 0.12,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
      })
    );
    frameMesh.position.y = -0.34;
    frameMesh.receiveShadow = true;
    scene.add(frameMesh);

    const brassTrimMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd600,
      metalness: 0.9,
      roughness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.05,
    });
    const brassFrame = new THREE.Mesh(
      new THREE.BoxGeometry(8.26, 0.58, 8.26),
      brassTrimMat
    );
    brassFrame.position.y = -0.31;
    scene.add(brassFrame);

    // MarketBD Official Crest Plaques mounted on South & North rims so always visible
    const crestBannerTex = createBrandBannerTexture(maxAniso, 'MARKETBD CHESS', brandLogoUrl);
    const crestMat = new THREE.MeshPhysicalMaterial({
      map: crestBannerTex,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });
    const medallionTex = createBrandLogoMedallionTexture(maxAniso, brandLogoUrl);
    const medallionMat = new THREE.MeshPhysicalMaterial({
      map: medallionTex,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    for (const sideZ of [4.82, -4.82]) {
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.44, 0.08), crestMat);
      plaque.position.set(0, -0.32, sideZ);
      if (sideZ < 0) plaque.rotation.y = Math.PI;
      scene.add(plaque);

      // Corner Gold Brand Medallions inlaid on left & right front rim
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 32), medallionMat);
      coin.position.set(sideZ > 0 ? 4.44 : -4.44, -0.04, sideZ > 0 ? 4.44 : -4.44);
      if (sideZ < 0) coin.rotation.y = Math.PI;
      scene.add(coin);
    }

    // High-contrast Lacquered Ivory-Maple & Warm Mahogany square textures
    const mapleTex = createCanvasTexture(128, (ctx, s) => {
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(245, 198, 120, 0.16)';
      for (let i = 0; i < 16; i++) {
        ctx.fillRect(0, i * 8, s, 2);
      }
    });
    const walnutTex = createCanvasTexture(128, (ctx, s) => {
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(255, 215, 160, 0.12)';
      for (let i = 0; i < 16; i++) {
        ctx.fillRect(0, i * 8, s, 2);
      }
    });

    // Coordinate Rim Plates (a-h along south/north, 1-8 along west/east)
    const filesLabelTex = createCanvasTexture(512, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.fillStyle = '#ffd600';
      ctx.font = 'bold 54px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const letters = 'ABCDEFGH';
      for (let i = 0; i < 8; i++) {
        ctx.fillText(letters[i], (i + 0.5) * (s / 8), s / 2);
      }
    });
    const filesStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 0.42),
      new THREE.MeshBasicMaterial({ map: filesLabelTex, transparent: true })
    );
    filesStrip.rotation.x = -Math.PI / 2;
    filesStrip.position.set(0, -0.05, 4.42);
    scene.add(filesStrip);

    const ranksLabelTex = createCanvasTexture(512, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.fillStyle = '#ffd600';
      ctx.font = 'bold 54px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 8; i++) {
        ctx.fillText(String(8 - i), s / 2, (i + 0.5) * (s / 8));
      }
    });
    const ranksStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 8),
      new THREE.MeshBasicMaterial({ map: ranksLabelTex, transparent: true })
    );
    ranksStrip.rotation.x = -Math.PI / 2;
    ranksStrip.position.set(-4.42, -0.05, 0);
    scene.add(ranksStrip);

    // 64 Interactive Board Tiles + Legal Move Markers
    const tileGeo = new THREE.BoxGeometry(0.985, 0.14, 0.985);
    const tileMeshes: THREE.Mesh[][] = [];
    const tileMats: THREE.MeshPhysicalMaterial[][] = [];
    const interactiveMeshes: THREE.Object3D[] = [];

    const legalDotGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.05, 20);
    const legalDotMat = new THREE.MeshStandardMaterial({
      color: 0x00e676,
      emissive: 0x00c853,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    });
    const captureRingGeo = new THREE.TorusGeometry(0.41, 0.05, 10, 28);
    captureRingGeo.rotateX(Math.PI / 2);
    const captureRingMat = new THREE.MeshStandardMaterial({
      color: 0x69f0ae,
      emissive: 0x00e676,
      emissiveIntensity: 1.2,
    });

    const legalDots: THREE.Mesh[][] = [];
    const captureRings: THREE.Mesh[][] = [];

    for (let r = 0; r < 8; r++) {
      tileMeshes[r] = [];
      tileMats[r] = [];
      legalDots[r] = [];
      captureRings[r] = [];
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        const mat = new THREE.MeshPhysicalMaterial({
          map: isLight ? mapleTex : walnutTex,
          roughness: 0.12,
          metalness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
        });
        const tile = new THREE.Mesh(tileGeo, mat);
        const [wx, wz] = squareToWorld(r, c);
        tile.position.set(wx, -0.07, wz);
        tile.receiveShadow = true;
        tile.userData = { row: r, col: c };
        scene.add(tile);
        tileMeshes[r][c] = tile;
        tileMats[r][c] = mat;
        interactiveMeshes.push(tile);

        const dot = new THREE.Mesh(legalDotGeo, legalDotMat);
        dot.position.set(wx, 0.035, wz);
        dot.visible = false;
        dot.userData = { row: r, col: c };
        scene.add(dot);
        legalDots[r][c] = dot;
        interactiveMeshes.push(dot);

        const ring = new THREE.Mesh(captureRingGeo, captureRingMat);
        ring.position.set(wx, 0.04, wz);
        ring.visible = false;
        ring.userData = { row: r, col: c };
        scene.add(ring);
        captureRings[r][c] = ring;
        interactiveMeshes.push(ring);
      }
    }

    // Hyper-Gloss Pearl Ivory & Midnight Obsidian Lacquer Staunton Materials
    const whitePieceMat = new THREE.MeshPhysicalMaterial({
      color: 0xfffdf5,
      emissive: 0x261d10,
      emissiveIntensity: 0.08,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    const blackPieceMat = new THREE.MeshPhysicalMaterial({
      color: 0x111827,
      emissive: 0x0f172a,
      emissiveIntensity: 0.24,
      roughness: 0.08,
      metalness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });

    const piecesLayer = new THREE.Group();
    scene.add(piecesLayer);
    let activePieces: VisualPiece[] = [];
    let lastMoveCount = -1;

    const rebuildFullPieces = (state: ChessState) => {
      for (const vp of activePieces) {
        piecesLayer.remove(vp.group);
      }
      activePieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = state.board[r][c];
          if (!p) continue;
          const [wx, wz] = squareToWorld(r, c);
          const group = createStauntonPiece(
            p.type,
            p.color,
            p.color === 'w' ? whitePieceMat : blackPieceMat,
            brassTrimMat
          );
          group.position.set(wx, 0, wz);
          group.traverse((obj) => {
            obj.userData = { pieceRef: true, row: r, col: c };
          });
          piecesLayer.add(group);
          activePieces.push({
            color: p.color,
            type: p.type,
            row: r,
            col: c,
            group,
            targetX: wx,
            targetZ: wz,
            targetY: 0,
          });
        }
      }
    };

    const syncBoardFromProps = () => {
      const { chess: state, selectedSq: sel, legalTargets: targets } = latestPropsRef.current;

      // Sync pieces smoothly on single move advance, else rebuild cleanly
      if (state.moveHistory.length === lastMoveCount + 1 && state.lastMove && lastMoveCount >= 0) {
        const mv = state.lastMove;
        // Remove any captured piece at destination (or en passant square)
        const capRow = mv.isEnPassant ? mv.from.row : mv.to.row;
        const capCol = mv.to.col;
        activePieces = activePieces.filter((vp) => {
          if (vp.row === capRow && vp.col === capCol) {
            piecesLayer.remove(vp.group);
            return false;
          }
          return true;
        });

        // Move primary piece
        const mover = activePieces.find((vp) => vp.row === mv.from.row && vp.col === mv.from.col);
        if (mover) {
          mover.row = mv.to.row;
          mover.col = mv.to.col;
          const [nx, nz] = squareToWorld(mv.to.row, mv.to.col);
          mover.targetX = nx;
          mover.targetZ = nz;
          // Handle pawn promotion mesh upgrade
          if (mv.promotion && mover.type !== mv.promotion) {
            const oldPos = mover.group.position.clone();
            piecesLayer.remove(mover.group);
            mover.type = mv.promotion;
            mover.group = createStauntonPiece(
              mv.promotion,
              mover.color,
              mover.color === 'w' ? whitePieceMat : blackPieceMat,
              brassTrimMat
            );
            mover.group.position.copy(oldPos);
            piecesLayer.add(mover.group);
          }
          mover.group.traverse((obj) => {
            obj.userData = { pieceRef: true, row: mover.row, col: mover.col };
          });
        } else {
          rebuildFullPieces(state);
        }

        // Handle castling rook slide
        if (mv.isCastle) {
          const rFromCol = mv.isCastle === 'K' ? 7 : 0;
          const rToCol = mv.isCastle === 'K' ? 5 : 3;
          const rook = activePieces.find((vp) => vp.row === mv.from.row && vp.col === rFromCol);
          if (rook) {
            rook.col = rToCol;
            const [rx, rz] = squareToWorld(mv.from.row, rToCol);
            rook.targetX = rx;
            rook.targetZ = rz;
            rook.group.traverse((obj) => {
              obj.userData = { pieceRef: true, row: rook.row, col: rook.col };
            });
          }
        }
      } else if (state.moveHistory.length !== lastMoveCount) {
        rebuildFullPieces(state);
      }
      lastMoveCount = state.moveHistory.length;

      // Update square highlight tints & legal markers
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = state.board[r][c];
          const isSelected = sel?.row === r && sel?.col === c;
          const isLastFrom =
            state.lastMove?.from.row === r && state.lastMove?.from.col === c;
          const isLastTo =
            state.lastMove?.to.row === r && state.lastMove?.to.col === c;
          const isCheckedKing = p?.type === 'k' && p.color === state.inCheckColor;
          const legalList = targets.get(`${r},${c}`);
          const isLegalDest = Boolean(legalList && legalList.length > 0);

          const mat = tileMats[r][c];
          if (isCheckedKing) {
            mat.emissive.setHex(0xe11d48);
            mat.emissiveIntensity = 0.72;
          } else if (isSelected) {
            mat.emissive.setHex(0xfacc15);
            mat.emissiveIntensity = 0.65;
          } else if (isLastFrom || isLastTo) {
            mat.emissive.setHex(0xca8a04);
            mat.emissiveIntensity = 0.35;
          } else {
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }

          legalDots[r][c].visible = isLegalDest && !p;
          captureRings[r][c].visible = isLegalDest && Boolean(p);
        }
      }

      // Lift selected piece gently above board
      for (const vp of activePieces) {
        const selected = sel?.row === vp.row && sel?.col === vp.col;
        vp.targetY = selected ? 0.24 : 0;
      }
    };

    syncVisualBoardRef.current = syncBoardFromProps;
    syncBoardFromProps();

    // WebGL Raycaster Tap/Click Handling (ignores drag gestures)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 10) return;

      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(ndc, camera);
      const targetsToTest = [...interactiveMeshes, ...activePieces.map((vp) => vp.group)];
      const hits = raycaster.intersectObjects(targetsToTest, true);
      for (const h of hits) {
        const data = h.object.userData;
        if (typeof data?.row === 'number' && typeof data?.col === 'number') {
          latestPropsRef.current.onSquareClick(data.row, data.col);
          break;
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

      const { flippedBoard: flipped, cameraPreset: preset } = latestPropsRef.current;
      const signZ = flipped ? -1 : 1;
      const desiredCamPos =
        preset === 'top'
          ? new THREE.Vector3(0, 12.2, 0.85 * signZ)
          : new THREE.Vector3(0, 8.9, 7.6 * signZ);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, 8, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, 8, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, 8, dt);
      camera.lookAt(0, 0.15, 0.1 * signZ);

      // Smooth damped piece gliding
      for (const vp of activePieces) {
        const dx = vp.targetX - vp.group.position.x;
        const dz = vp.targetZ - vp.group.position.z;
        const glideDist = Math.hypot(dx, dz);
        vp.group.position.x = THREE.MathUtils.damp(vp.group.position.x, vp.targetX, 16, dt);
        vp.group.position.z = THREE.MathUtils.damp(vp.group.position.z, vp.targetZ, 16, dt);
        const hopLift = glideDist > 0.06 ? Math.min(0.45, glideDist * 0.28) : 0;
        vp.group.position.y = THREE.MathUtils.damp(
          vp.group.position.y,
          vp.targetY + hopLift,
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
    syncVisualBoardRef.current?.();
  }, [chess, selectedSq, legalTargets]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full touch-none overscroll-none bg-[#1e3a8a] cursor-pointer"
      aria-label="3D Staunton Chessboard"
    />
  );
};
