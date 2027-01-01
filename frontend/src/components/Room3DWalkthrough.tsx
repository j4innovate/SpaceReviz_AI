import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Compass,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Eye,
  Footprints,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Sun,
  Sunset,
  Moon,
  Paintbrush,
} from 'lucide-react';

import { renderCategoryConceptDataUrl } from '../utils/categoryRenderGenerator';
import { getDefaultDesignSettings } from '../utils/parseDesignCommand';
import { calcOuterBoundsIn } from '../utils/floorPlanUtils';
import { BUDGET_TIERS, type BudgetTier } from '../data/budgetEstimates';
import type {
  CurtainFabric,
  DesignSettings,
  FloorFinish,
  FloorPlanData,
  LightingMode,
  SofaFabric,
  SpaceCategory,
} from '../types';

interface Room3DWalkthroughProps {
  roomTitle: string;
  category?: SpaceCategory;
  floorPlan?: FloorPlanData;
  conceptImageUrl?: string;
  emptyImageUrl?: string;
  budgetTier?: BudgetTier;
  designSettings?: DesignSettings;
  onChangeDesignSettings?: (next: DesignSettings) => void;
  preferWalk3D?: boolean;
}

interface PhotoZone {
  id: string;
  label: string;
  yaw: number;
  pitch: number;
  fov: number;
}

const WALL_PAINTS: { id: string; label: string; hex: string }[] = [
  { id: 'warm_white', label: 'Warm White', hex: '#f8f5ef' },
  { id: 'ivory_cream', label: 'Ivory Cream', hex: '#f5ebd6' },
  { id: 'sage_mist', label: 'Sage Mist', hex: '#d8e4da' },
  { id: 'sky_slate', label: 'Sky Slate', hex: '#d8e4f0' },
  { id: 'terracotta', label: 'Terracotta Blush', hex: '#edd2c4' },
  { id: 'greige', label: 'Slate Greige', hex: '#94a3b8' },
];

const FLOOR_FINISHES: { id: FloorFinish; label: string; roughness: number }[] = [
  { id: 'wood', label: 'Wood', roughness: 0.5 },
  { id: 'marble', label: 'Marble', roughness: 0.2 },
  { id: 'vitrified_tile', label: 'Vitrified Tile', roughness: 0.3 },
  { id: 'concrete', label: 'Concrete', roughness: 0.78 },
];

const SOFA_FABRIC_ROUGHNESS: Record<SofaFabric, number> = {
  linen: 0.85,
  velvet: 0.45,
  cotton: 0.9,
  leatherette: 0.28,
};

const CURTAIN_FABRIC_STYLE: Record<CurtainFabric, { opacity: number; roughness: number }> = {
  sheer: { opacity: 0.55, roughness: 0.85 },
  linen: { opacity: 0.85, roughness: 0.88 },
  cotton: { opacity: 0.92, roughness: 0.9 },
  blackout: { opacity: 1.0, roughness: 0.75 },
};

function createFloorTexture(finish: FloorFinish): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (finish === 'wood') {
    ctx.fillStyle = '#9c6b43';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? 'rgba(60, 30, 10, 0.14)' : 'rgba(255, 220, 180, 0.08)';
      ctx.fillRect(0, y, 512, 62);
      ctx.fillStyle = '#5c381c';
      ctx.fillRect(0, y + 62, 512, 2);
      for (let g = 8; g < 60; g += 12) {
        ctx.strokeStyle = 'rgba(70, 38, 16, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, y + g);
        ctx.bezierCurveTo(170, y + g + 3, 340, y + g - 3, 512, y + g);
        ctx.stroke();
      }
    }
  } else if (finish === 'marble') {
    ctx.fillStyle = '#f3efe8';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(155, 145, 130, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      let x = (i * 59) % 512;
      let y = (i * 97) % 512;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += 36;
        y += (s % 2 === 0 ? 1 : -1) * 22;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = '#d6cfc2';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 256) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  } else if (finish === 'vitrified_tile') {
    ctx.fillStyle = '#e7e2d8';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#c8c0b0';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  } else {
    // concrete
    ctx.fillStyle = '#b4b8be';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1400; i++) {
      const x = (i * 73) % 512;
      const y = (i * 137) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 510, 510);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

const LIGHTING_PRESETS: Record<
  LightingMode,
  {
    label: string;
    ambientColor: string;
    ambientIntensity: number;
    sunColor: string;
    sunIntensity: number;
    bgColor: string;
    photoTint: string;
  }
> = {
  day: {
    label: 'Day',
    ambientColor: '#ffffff',
    ambientIntensity: 0.85,
    sunColor: '#fffbeb',
    sunIntensity: 1.05,
    bgColor: '#dbeafe',
    photoTint: '#ffffff',
  },
  evening: {
    label: 'Evening',
    ambientColor: '#fed7aa',
    ambientIntensity: 0.65,
    sunColor: '#fb923c',
    sunIntensity: 0.9,
    bgColor: '#fde68a',
    photoTint: '#ffe3c2',
  },
  night: {
    label: 'Night',
    ambientColor: '#93c5fd',
    ambientIntensity: 0.35,
    sunColor: '#60a5fa',
    sunIntensity: 0.45,
    bgColor: '#0f172a',
    photoTint: '#9ab0d6',
  },
};

const PHOTO_ZONES: PhotoZone[] = [
  { id: 'full', label: 'Full Room', yaw: 0, pitch: 0, fov: 62 },
  { id: 'sofa', label: 'Sofa & Rug', yaw: -0.18, pitch: -0.06, fov: 40 },
  { id: 'tv_pooja', label: 'TV & Pooja Corner', yaw: 0.22, pitch: -0.02, fov: 38 },
  { id: 'window', label: 'Sliding Window', yaw: 0.02, pitch: 0.04, fov: 36 },
];

export function Room3DWalkthrough({
  roomTitle,
  category = 'living_room',
  floorPlan,
  conceptImageUrl,
  emptyImageUrl,
  budgetTier = 'standard',
  designSettings,
  onChangeDesignSettings,
  preferWalk3D = false,
}: Room3DWalkthroughProps) {
  const isLiving = category === 'living_room';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'photo' | 'walk3d'>(
    preferWalk3D || Boolean(floorPlan) ? 'walk3d' : 'photo',
  );
  const [photoVariant, setPhotoVariant] = useState<'pano' | 'v1' | 'v2' | 'empty'>(
    isLiving ? 'pano' : 'v1',
  );
  const [activeZone, setActiveZone] = useState('full');
  const [isAutoPlay, setIsAutoPlay] = useState(false);

  useEffect(() => {
    if (preferWalk3D || floorPlan) {
      setMode('walk3d');
    }
  }, [preferWalk3D, floorPlan]);

  const [localSettings, setLocalSettings] = useState<DesignSettings>(() =>
    getDefaultDesignSettings(category),
  );
  const activeSettings = designSettings ?? localSettings;

  const updateSettings = (patch: Partial<DesignSettings>) => {
    const next = { ...activeSettings, ...patch };
    if (onChangeDesignSettings) {
      onChangeDesignSettings(next);
    } else {
      setLocalSettings(next);
    }
  };

  const lightingMode = activeSettings.lighting;
  const wallColor = activeSettings.wallColor;
  const floorFinish = activeSettings.floorTile;
  const sofaColor = activeSettings.sofaColor;
  const sofaFabric = activeSettings.sofaFabric;
  const curtainColor = activeSettings.curtainColor;
  const curtainFabric = activeSettings.curtainFabric;

  const lightingModeRef = useRef<LightingMode>(lightingMode);
  const wallColorRef = useRef(wallColor);
  const floorFinishRef = useRef<FloorFinish>(floorFinish);
  const sofaColorRef = useRef(sofaColor);
  const sofaFabricRef = useRef<SofaFabric>(sofaFabric);
  const curtainColorRef = useRef(curtainColor);
  const curtainFabricRef = useRef<CurtainFabric>(curtainFabric);

  const wallMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const floorTexRef = useRef<THREE.CanvasTexture | null>(null);
  const sofaMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const curtainMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const budgetTierRef = useRef<BudgetTier>(budgetTier);
  const woodMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const accentMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const darkMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useEffect(() => {
    budgetTierRef.current = budgetTier;
    const tierMeta = BUDGET_TIERS.find((t) => t.id === budgetTier) ?? BUDGET_TIERS[1];
    if (woodMatRef.current) {
      woodMatRef.current.color.set(tierMeta.woodHex);
      woodMatRef.current.roughness = tierMeta.woodRoughness;
    }
    if (accentMatRef.current) {
      accentMatRef.current.color.set(tierMeta.accentHex);
      accentMatRef.current.roughness = tierMeta.accentRoughness;
    }
    if (darkMatRef.current) {
      darkMatRef.current.color.set(tierMeta.darkHex);
    }
  }, [budgetTier]);

  useEffect(() => {
    lightingModeRef.current = lightingMode;
  }, [lightingMode]);

  useEffect(() => {
    wallColorRef.current = wallColor;
    if (wallMatRef.current) {
      wallMatRef.current.color.set(wallColor);
    }
  }, [wallColor]);

  useEffect(() => {
    sofaColorRef.current = sofaColor;
    sofaFabricRef.current = sofaFabric;
    if (sofaMatRef.current) {
      sofaMatRef.current.color.set(sofaColor);
      sofaMatRef.current.roughness = SOFA_FABRIC_ROUGHNESS[sofaFabric];
    }
  }, [sofaColor, sofaFabric]);

  useEffect(() => {
    curtainColorRef.current = curtainColor;
    curtainFabricRef.current = curtainFabric;
    if (curtainMatRef.current) {
      const style = CURTAIN_FABRIC_STYLE[curtainFabric];
      curtainMatRef.current.color.set(curtainColor);
      curtainMatRef.current.opacity = style.opacity;
      curtainMatRef.current.transparent = style.opacity < 1;
      curtainMatRef.current.roughness = style.roughness;
      curtainMatRef.current.needsUpdate = true;
    }
  }, [curtainColor, curtainFabric]);

  useEffect(() => {
    floorFinishRef.current = floorFinish;
    if (floorMatRef.current) {
      const nextTex = createFloorTexture(floorFinish);
      floorTexRef.current?.dispose();
      floorTexRef.current = nextTex;
      floorMatRef.current.map = nextTex;
      floorMatRef.current.color.set('#ffffff');
      floorMatRef.current.roughness =
        FLOOR_FINISHES.find((f) => f.id === floorFinish)?.roughness ?? 0.35;
      floorMatRef.current.needsUpdate = true;
    }
  }, [floorFinish]);

  // Shared camera refs
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const fovRef = useRef(62);
  const targetYawRef = useRef(0);
  const targetPitchRef = useRef(0);
  const targetFovRef = useRef(62);

  // 3D Walk refs (kept across lighting/view switches)
  const posRef = useRef(new THREE.Vector3(0.4, 1.55, 2.35));
  const walkYawRef = useRef(0.08);
  const walkPitchRef = useRef(-0.08);
  const keysRef = useRef<Record<string, boolean>>({});

  // Photorealistic Three.js Curved Panorama Renderer
  useEffect(() => {
    if (mode !== 'photo') return;
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = 450;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const initialPreset = LIGHTING_PRESETS[lightingModeRef.current];
    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(initialPreset.bgColor);
    scene.background = bgColor;

    const camera = new THREE.PerspectiveCamera(fovRef.current, width / height, 0.1, 100);
    camera.position.set(0, 0, 0.1);

    const imgUrl = isLiving
      ? photoVariant === 'pano'
        ? '/renders/living_panorama.jpg'
        : photoVariant === 'v1'
          ? '/renders/concept_v1.jpg'
          : photoVariant === 'v2'
            ? '/renders/concept_v2.jpg'
            : '/renders/empty_room.jpg'
      : photoVariant === 'empty'
        ? emptyImageUrl || renderCategoryConceptDataUrl(category, 'empty')
        : photoVariant === 'v2'
          ? renderCategoryConceptDataUrl(category, 'alt')
          : conceptImageUrl || renderCategoryConceptDataUrl(category, 'furnished');

    const loader = new THREE.TextureLoader();
    const texture = loader.load(imgUrl);
    texture.colorSpace = THREE.SRGBColorSpace;

    // Curved panoramic cylinder segment for natural perspective without distortion
    const cylinderGeo = new THREE.CylinderGeometry(
      5,
      5,
      4.4,
      64,
      1,
      true,
      Math.PI * 0.65,
      Math.PI * 0.7,
    );
    cylinderGeo.scale(-1, 1, 1);

    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      color: new THREE.Color(initialPreset.photoTint),
    });
    const dome = new THREE.Mesh(cylinderGeo, mat);
    scene.add(dome);
    const targetBgColor = new THREE.Color();
    const targetTintColor = new THREE.Color();

    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      targetYawRef.current = Math.max(
        -0.42,
        Math.min(0.42, targetYawRef.current - (e.clientX - lastX) * 0.0025),
      );
      targetPitchRef.current = Math.max(
        -0.24,
        Math.min(0.24, targetPitchRef.current - (e.clientY - lastY) * 0.002),
      );
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetFovRef.current = Math.max(
        26,
        Math.min(68, targetFovRef.current + e.deltaY * 0.03),
      );
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const preset = LIGHTING_PRESETS[lightingModeRef.current];
      targetBgColor.set(preset.bgColor);
      targetTintColor.set(preset.photoTint);
      bgColor.lerp(targetBgColor, 0.08);
      mat.color.lerp(targetTintColor, 0.08);

      yawRef.current += (targetYawRef.current - yawRef.current) * 0.12;
      pitchRef.current += (targetPitchRef.current - pitchRef.current) * 0.12;
      fovRef.current += (targetFovRef.current - fovRef.current) * 0.12;

      camera.fov = fovRef.current;
      camera.updateProjectionMatrix();
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yawRef.current;
      camera.rotation.x = pitchRef.current;
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      texture.dispose();
      mat.dispose();
      cylinderGeo.dispose();
      renderer.dispose();
    };
  }, [mode, photoVariant]);

  // 3D Free-Walk Mode (WASD between Living Room & Bedroom)
  useEffect(() => {
    if (mode !== 'walk3d') return;
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = 450;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const initialPreset = LIGHTING_PRESETS[lightingModeRef.current];
    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(initialPreset.bgColor);
    scene.background = bgColor;

    const camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 100);
    camera.position.copy(posRef.current);

    const ambient = new THREE.AmbientLight(initialPreset.ambientColor, initialPreset.ambientIntensity);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(initialPreset.sunColor, initialPreset.sunIntensity);
    sun.position.set(2, 4, -3);
    scene.add(sun);

    const targetBgColor = new THREE.Color();
    const targetAmbientColor = new THREE.Color();
    const targetSunColor = new THREE.Color();

    const wallMat = new THREE.MeshStandardMaterial({
      color: wallColorRef.current,
      side: THREE.DoubleSide,
    });
    wallMatRef.current = wallMat;

    const initialFloorTex = createFloorTexture(floorFinishRef.current);
    floorTexRef.current = initialFloorTex;
    const floorMat = new THREE.MeshStandardMaterial({
      map: initialFloorTex,
      roughness: FLOOR_FINISHES.find((f) => f.id === floorFinishRef.current)?.roughness ?? 0.35,
    });
    floorMatRef.current = floorMat;

    const tierMeta = BUDGET_TIERS.find((t) => t.id === budgetTierRef.current) ?? BUDGET_TIERS[1];
    const woodMat = new THREE.MeshStandardMaterial({
      color: tierMeta.woodHex,
      roughness: tierMeta.woodRoughness,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: tierMeta.darkHex,
      roughness: 0.35,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: tierMeta.accentHex,
      roughness: tierMeta.accentRoughness,
    });
    woodMatRef.current = woodMat;
    darkMatRef.current = darkMat;
    accentMatRef.current = accentMat;

    const sofaMat = new THREE.MeshStandardMaterial({
      color: sofaColorRef.current,
      roughness: SOFA_FABRIC_ROUGHNESS[sofaFabricRef.current],
    });
    sofaMatRef.current = sofaMat;

    const curtainStyle = CURTAIN_FABRIC_STYLE[curtainFabricRef.current];
    const curtainMat = new THREE.MeshStandardMaterial({
      color: curtainColorRef.current,
      roughness: curtainStyle.roughness,
      transparent: curtainStyle.opacity < 1,
      opacity: curtainStyle.opacity,
    });
    curtainMatRef.current = curtainMat;

    let minBoundX = -3.0;
    let maxBoundX = 7.8;
    let minBoundZ = -2.4;
    let maxBoundZ = 2.4;

    if (floorPlan && floorPlan.rooms.length > 0) {
      const IN_TO_M = 0.0254;
      const boundsIn = calcOuterBoundsIn(floorPlan);
      const outerW = boundsIn.widthIn * IN_TO_M;
      const outerL = boundsIn.lengthIn * IN_TO_M;
      const halfW = outerW / 2;
      const halfL = outerL / 2;
      const wallH = 3.05;

      minBoundX = -halfW + 0.4;
      maxBoundX = halfW - 0.4;
      minBoundZ = -halfL + 0.4;
      maxBoundZ = halfL - 0.4;

      // Start camera inside Hall or first room
      const entryRoom =
        floorPlan.rooms.find((r) => r.type === 'Hall') ?? floorPlan.rooms[0];
      posRef.current.set(
        (entryRoom.xIn + entryRoom.widthIn / 2) * IN_TO_M - halfW,
        1.6,
        (entryRoom.yIn + entryRoom.lengthIn / 2) * IN_TO_M - halfL,
      );
      camera.position.copy(posRef.current);

      const fpFloor = new THREE.Mesh(new THREE.PlaneGeometry(outerW, outerL), floorMat);
      fpFloor.rotation.x = -Math.PI / 2;
      scene.add(fpFloor);

      const fpCeiling = new THREE.Mesh(
        new THREE.PlaneGeometry(outerW, outerL),
        new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide }),
      );
      fpCeiling.rotation.x = Math.PI / 2;
      fpCeiling.position.set(0, wallH, 0);
      scene.add(fpCeiling);

      // Outer perimeter walls
      const outerWalls: Array<[number, number, number, number, number]> = [
        [outerW, wallH, 0.12, 0, -halfL],
        [outerW, wallH, 0.12, 0, halfL],
        [0.12, wallH, outerL, -halfW, 0],
        [0.12, wallH, outerL, halfW, 0],
      ];
      outerWalls.forEach(([w, h, d, px, pz]) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
        mesh.position.set(px, h / 2, pz);
        scene.add(mesh);
      });

      // Rooms: low-profile partition walls & room-type furniture
      const partitionMat = new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        transparent: true,
        opacity: 0.72,
      });

      for (const room of floorPlan.rooms) {
        const rw = room.widthIn * IN_TO_M;
        const rl = room.lengthIn * IN_TO_M;
        const cx = (room.xIn + room.widthIn / 2) * IN_TO_M - halfW;
        const cz = (room.yIn + room.lengthIn / 2) * IN_TO_M - halfL;

        // Partition wall borders (2.4m height so space feels open while showing room layout)
        const partH = 2.4;
        const borders: Array<[number, number, number, number, number]> = [
          [rw, partH, 0.06, cx, cz - rl / 2],
          [rw, partH, 0.06, cx, cz + rl / 2],
          [0.06, partH, rl, cx - rw / 2, cz],
          [0.06, partH, rl, cx + rw / 2, cz],
        ];
        borders.forEach(([w, h, d, px, pz]) => {
          const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), partitionMat);
          wallMesh.position.set(px, h / 2, pz);
          scene.add(wallMesh);
        });

        // Room-specific furniture
        if (room.type === 'Hall') {
          const sofaW = Math.min(2.1, rw * 0.65);
          const sofa = new THREE.Mesh(new THREE.BoxGeometry(sofaW, 0.45, 0.85), sofaMat);
          sofa.position.set(cx, 0.225, cz - rl * 0.2);
          scene.add(sofa);

          const table = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.35, 0.55), woodMat);
          table.position.set(cx, 0.175, cz + 0.35);
          scene.add(table);

          const tv = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.35), darkMat);
          tv.position.set(cx, 0.225, cz + rl * 0.35);
          scene.add(tv);
        } else if (room.type === 'Bedroom') {
          const bedW = Math.min(1.8, rw * 0.65);
          const bedL = Math.min(2.0, rl * 0.65);
          const bed = new THREE.Mesh(new THREE.BoxGeometry(bedW, 0.48, bedL), woodMat);
          bed.position.set(cx, 0.24, cz);
          scene.add(bed);
        } else if (room.type === 'Kitchen') {
          const counter = new THREE.Mesh(
            new THREE.BoxGeometry(Math.min(rw * 0.85, 2.4), 0.85, 0.6),
            darkMat,
          );
          counter.position.set(cx, 0.425, cz - rl * 0.3);
          scene.add(counter);
        } else if (room.type === 'Pooja') {
          const mandir = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.2, 0.45), accentMat);
          mandir.position.set(cx, 0.6, cz);
          scene.add(mandir);
        } else if (room.type === 'Toilet') {
          const vanity = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 0.45), darkMat);
          vanity.position.set(cx, 0.375, cz - rl * 0.25);
          scene.add(vanity);
        } else if (room.type === 'Staircase') {
          for (let s = 0; s < 5; s++) {
            const step = new THREE.Mesh(
              new THREE.BoxGeometry(rw * 0.75, 0.22 * (s + 1), rl * 0.14),
              woodMat,
            );
            step.position.set(cx, 0.11 * (s + 1), cz - rl * 0.32 + s * (rl * 0.15));
            scene.add(step);
          }
        }
      }

      // Doors (D, MD) & Windows (W) on exact walls
      const winGlassMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });
      const doorLeafMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.45 });
      const mainDoorMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.35 });

      for (const op of floorPlan.openings) {
        const room = floorPlan.rooms.find((r) => r.id === op.roomId);
        if (!room) continue;
        const rx = room.xIn * IN_TO_M - halfW;
        const rz = room.yIn * IN_TO_M - halfL;
        const rw = room.widthIn * IN_TO_M;
        const rl = room.lengthIn * IN_TO_M;
        const ow = op.widthIn * IN_TO_M;
        const off = op.offsetIn * IN_TO_M;
        const isHorizontal = op.wall === 'top' || op.wall === 'bottom';

        let px = rx;
        let pz = rz;
        if (op.wall === 'top') {
          px = rx + off + ow / 2;
          pz = rz;
        } else if (op.wall === 'bottom') {
          px = rx + off + ow / 2;
          pz = rz + rl;
        } else if (op.wall === 'left') {
          px = rx;
          pz = rz + off + ow / 2;
        } else {
          px = rx + rw;
          pz = rz + off + ow / 2;
        }

        if (op.kind === 'W') {
          const winMesh = new THREE.Mesh(
            new THREE.BoxGeometry(isHorizontal ? ow : 0.1, 1.25, isHorizontal ? 0.1 : ow),
            winGlassMat,
          );
          winMesh.position.set(px, 1.55, pz);
          scene.add(winMesh);
        } else {
          const dMat = op.kind === 'MD' ? mainDoorMat : doorLeafMat;
          const dHeight = op.kind === 'MD' ? 2.25 : 2.1;
          const doorMesh = new THREE.Mesh(
            new THREE.BoxGeometry(isHorizontal ? ow : 0.1, dHeight, isHorizontal ? 0.1 : ow),
            dMat,
          );
          doorMesh.position.set(px, dHeight / 2, pz);
          scene.add(doorMesh);
        }
      }
    } else {
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(2.5, 0, 0);
      scene.add(floor);

      const ceiling = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 6),
        new THREE.MeshStandardMaterial({ color: '#ffffff' }),
      );
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(2.5, 3.1, 0);
      scene.add(ceiling);

      const backWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.1), wallMat);
      backWall.position.set(2.5, 1.55, -3);
      scene.add(backWall);

      const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.1), wallMat);
      frontWall.position.set(2.5, 1.55, 3);
      scene.add(frontWall);

      const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.1), wallMat);
      leftWall.rotation.y = Math.PI / 2;
      leftWall.position.set(-3.5, 1.55, 0);
      scene.add(leftWall);

      const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.1), wallMat);
      rightWall.rotation.y = -Math.PI / 2;
      rightWall.position.set(8.5, 1.55, 0);
      scene.add(rightWall);

      // Window & Curtains on back wall (visible across categories)
      const winGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 1.4),
        new THREE.MeshBasicMaterial({ color: '#bae6fd' }),
      );
      winGlass.position.set(1.2, 1.65, -2.97);
      scene.add(winGlass);

      [-0.25, 2.65].forEach((cx) => {
        const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.5, 0.08), curtainMat);
        curtain.position.set(cx, 1.5, -2.9);
        scene.add(curtain);
      });

      if (category === 'cafe') {
        const counter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.05, 0.8), woodMat);
        counter.position.set(-1.6, 0.525, -2.0);
        scene.add(counter);

        const menu = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 0.06), darkMat);
        menu.position.set(-1.6, 2.05, -2.95);
        scene.add(menu);

        [-2.2, -1.6, -1.0].forEach((lx) => {
          const shade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 16), accentMat);
          shade.position.set(lx, 2.35, -2.0);
          scene.add(shade);
        });

        [
          [-1.2, 0.5],
          [1.4, 0.5],
          [1.4, -1.4],
          [4.0, -0.4],
        ].forEach(([tx, tz]) => {
          const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 24), woodMat);
          top.position.set(tx, 0.75, tz);
          scene.add(top);

          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.75), darkMat);
          pole.position.set(tx, 0.375, tz);
          scene.add(pole);

          [-0.68, 0.68].forEach((cx) => {
            const chair = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.42), accentMat);
            chair.position.set(tx + cx, 0.225, tz);
            scene.add(chair);
          });
        });
      } else if (category === 'office') {
        const reception = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.05, 0.7), darkMat);
        reception.position.set(-1.8, 0.525, 1.2);
        scene.add(reception);

        [-1.4, 0.4, 2.2].forEach((dx) => {
          const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.75), woodMat);
          desk.position.set(dx, 0.75, -0.6);
          scene.add(desk);

          const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.4, 0.04), darkMat);
          monitor.position.set(dx, 1.05, -0.85);
          scene.add(monitor);

          const chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.85, 0.5), accentMat);
          chair.position.set(dx, 0.425, 0.1);
          scene.add(chair);
        });

        const glassWall = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 2.7, 3.2),
          new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.35 }),
        );
        glassWall.position.set(4.0, 1.35, -1.2);
        scene.add(glassWall);

        const confTable = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 2.2), woodMat);
        confTable.position.set(5.6, 0.75, -1.2);
        scene.add(confTable);
      } else if (category === 'retail') {
        const rack = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.2, 0.45), darkMat);
        rack.position.set(-1.2, 1.1, -2.7);
        scene.add(rack);

        const island = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.85, 0.95), accentMat);
        island.position.set(0.5, 0.425, -0.2);
        scene.add(island);

        const billing = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.7), woodMat);
        billing.position.set(3.8, 0.525, 0.6);
        scene.add(billing);
      } else {
        // Sofa positioned in clear view on the left/center so colour & fabric changes are immediately visible
        const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.42, 0.9), sofaMat);
        sofaBase.position.set(-1.35, 0.21, -0.35);
        sofaBase.rotation.y = 0.45;
        scene.add(sofaBase);

        const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 0.2), sofaMat);
        sofaBack.position.set(-1.55, 0.55, -0.7);
        sofaBack.rotation.y = 0.45;
        scene.add(sofaBack);

        const coffee = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 0.6), woodMat);
        coffee.position.set(-0.75, 0.18, 0.45);
        coffee.rotation.y = 0.45;
        scene.add(coffee);

        const tv = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.45), woodMat);
        tv.position.set(1.3, 0.25, -2.6);
        scene.add(tv);

        const bed = new THREE.Mesh(
          new THREE.BoxGeometry(2.0, 0.5, 2.1),
          woodMat,
        );
        bed.position.set(6.5, 0.25, -0.5);
        scene.add(bed);
      }
    }

    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      walkYawRef.current -= (e.clientX - lastX) * 0.005;
      walkPitchRef.current = Math.max(
        -0.7,
        Math.min(0.7, walkPitchRef.current - (e.clientY - lastY) * 0.004),
      );
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let rafId = 0;
    const speed = 0.055;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const preset = LIGHTING_PRESETS[lightingModeRef.current];
      targetBgColor.set(preset.bgColor);
      targetAmbientColor.set(preset.ambientColor);
      targetSunColor.set(preset.sunColor);

      bgColor.lerp(targetBgColor, 0.08);
      ambient.color.lerp(targetAmbientColor, 0.08);
      ambient.intensity += (preset.ambientIntensity - ambient.intensity) * 0.08;
      sun.color.lerp(targetSunColor, 0.08);
      sun.intensity += (preset.sunIntensity - sun.intensity) * 0.08;

      const keys = keysRef.current;
      const forward = new THREE.Vector3(-Math.sin(walkYawRef.current), 0, -Math.cos(walkYawRef.current));
      const right = new THREE.Vector3(Math.cos(walkYawRef.current), 0, -Math.sin(walkYawRef.current));
      const next = posRef.current.clone();
      if (keys['w'] || keys['arrowup']) next.addScaledVector(forward, speed);
      if (keys['s'] || keys['arrowdown']) next.addScaledVector(forward, -speed);
      if (keys['a'] || keys['arrowleft']) next.addScaledVector(right, -speed);
      if (keys['d'] || keys['arrowright']) next.addScaledVector(right, speed);
      next.x = Math.max(minBoundX, Math.min(maxBoundX, next.x));
      next.z = Math.max(minBoundZ, Math.min(maxBoundZ, next.z));
      posRef.current.copy(next);

      camera.position.copy(posRef.current);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = walkYawRef.current;
      camera.rotation.x = walkPitchRef.current;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      wallMatRef.current = null;
      floorMatRef.current = null;
      sofaMatRef.current = null;
      curtainMatRef.current = null;
      woodMatRef.current = null;
      darkMatRef.current = null;
      accentMatRef.current = null;
      floorTexRef.current?.dispose();
      floorTexRef.current = null;
      wallMat.dispose();
      floorMat.dispose();
      sofaMat.dispose();
      curtainMat.dispose();
      woodMat.dispose();
      darkMat.dispose();
      accentMat.dispose();
      renderer.dispose();
    };
  }, [mode, category, floorPlan]);

  const jumpToZone = (z: PhotoZone) => {
    targetYawRef.current = z.yaw;
    targetPitchRef.current = z.pitch;
    targetFovRef.current = z.fov;
    setActiveZone(z.id);
  };

  const activeIndex = Math.max(
    0,
    PHOTO_ZONES.findIndex((z) => z.id === activeZone),
  );

  const goStep = (delta: number) => {
    const nextIdx = (activeIndex + delta + PHOTO_ZONES.length) % PHOTO_ZONES.length;
    jumpToZone(PHOTO_ZONES[nextIdx]);
  };

  // Auto-play slideshow timer in Photorealistic Tour mode
  useEffect(() => {
    if (mode !== 'photo' || !isAutoPlay) return;
    const timer = setInterval(() => {
      setActiveZone((prevId) => {
        const idx = Math.max(
          0,
          PHOTO_ZONES.findIndex((z) => z.id === prevId),
        );
        const next = PHOTO_ZONES[(idx + 1) % PHOTO_ZONES.length];
        targetYawRef.current = next.yaw;
        targetPitchRef.current = next.pitch;
        targetFovRef.current = next.fov;
        return next.id;
      });
    }, 3200);
    return () => clearInterval(timer);
  }, [mode, isAutoPlay]);

  const holdMove = (key: string, pressed: boolean) => {
    keysRef.current[key] = pressed;
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-brand-teal-dark" />
          <h3 className="font-semibold text-brand-navy text-sm">
            {mode === 'photo' ? 'Photorealistic Tour' : '3D Free-Walk'} — {roomTitle}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {mode === 'photo' && (
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
              {isLiving && (
                <button
                  type="button"
                  onClick={() => setPhotoVariant('pano')}
                  className={`px-2.5 py-1 font-medium ${
                    photoVariant === 'pano' ? 'bg-brand-navy text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  Wide Panorama
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhotoVariant('v1')}
                className={`px-2.5 py-1 font-medium ${
                  photoVariant === 'v1' ? 'bg-brand-navy text-white' : 'bg-white text-slate-700'
                }`}
              >
                {isLiving ? 'Teal Sofa' : 'Concept 1'}
              </button>
              <button
                type="button"
                onClick={() => setPhotoVariant('v2')}
                className={`px-2.5 py-1 font-medium ${
                  photoVariant === 'v2' ? 'bg-brand-navy text-white' : 'bg-white text-slate-700'
                }`}
              >
                {isLiving ? 'Beige Sofa' : 'Concept 2'}
              </button>
              <button
                type="button"
                onClick={() => setPhotoVariant('empty')}
                className={`px-2.5 py-1 font-medium ${
                  photoVariant === 'empty' ? 'bg-brand-navy text-white' : 'bg-white text-slate-700'
                }`}
              >
                Empty
              </button>
            </div>
          )}

          {/* Day / Evening / Night Lighting Toggle */}
          <div
            className="inline-flex rounded-lg border border-slate-200 overflow-hidden"
            role="group"
            aria-label="Lighting time of day"
          >
            {(
              [
                { id: 'day', label: 'Day', icon: Sun },
                { id: 'evening', label: 'Evening', icon: Sunset },
                { id: 'night', label: 'Night', icon: Moon },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => updateSettings({ lighting: id })}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-medium transition-colors ${
                  lightingMode === id
                    ? 'bg-brand-teal text-brand-navy font-semibold'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMode((m) => (m === 'photo' ? 'walk3d' : 'photo'))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 font-medium text-brand-navy"
          >
            {mode === 'photo' ? (
              <>
                <Footprints className="w-3.5 h-3.5 text-brand-teal-dark" />
                Switch to 3D Walk
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-brand-teal-dark" />
                Photorealistic Tour
              </>
            )}
          </button>

          {mode === 'photo' && (
            <>
              <button
                type="button"
                onClick={() => setIsAutoPlay((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-medium ${
                  isAutoPlay
                    ? 'bg-brand-teal text-brand-navy border-brand-teal'
                    : 'bg-slate-50 text-brand-navy border-slate-200 hover:bg-slate-100'
                }`}
              >
                {isAutoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isAutoPlay ? 'Pause Tour' : 'Play Tour'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAutoPlay(false);
                  jumpToZone(PHOTO_ZONES[0]);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-brand-navy"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </>
          )}
        </div>
      </div>

      {/* Wall Paint & Flooring Picker (applies instantly in 3D Walk & persists across views/lighting) */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-brand-navy">
            <Paintbrush className="w-3.5 h-3.5 text-brand-teal-dark" />
            Wall Paint:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {WALL_PAINTS.map((paint) => (
              <button
                key={paint.id}
                type="button"
                title={paint.label}
                aria-label={`Wall paint ${paint.label}`}
                aria-pressed={wallColor === paint.hex}
                onClick={() => {
                  updateSettings({ wallColor: paint.hex });
                  if (mode === 'photo') setMode('walk3d');
                }}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  wallColor === paint.hex
                    ? 'border-brand-navy scale-110 ring-2 ring-brand-teal'
                    : 'border-slate-300 hover:scale-105'
                }`}
                style={{ backgroundColor: paint.hex }}
              />
            ))}
          </div>
          <span className="text-slate-500">
            {WALL_PAINTS.find((p) => p.hex === wallColor)?.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-brand-navy">Flooring:</span>
          <div className="flex flex-wrap gap-1.5">
            {FLOOR_FINISHES.map((fin) => (
              <button
                key={fin.id}
                type="button"
                aria-pressed={floorFinish === fin.id}
                onClick={() => {
                  updateSettings({ floorTile: fin.id });
                  if (mode === 'photo') setMode('walk3d');
                }}
                className={`px-2.5 py-1 rounded-md font-medium border transition-colors ${
                  floorFinish === fin.id
                    ? 'bg-brand-navy text-white border-brand-navy'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {fin.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Sofa & Curtain state pills synced with Chat */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 px-1">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-full border border-slate-300 inline-block"
            style={{ backgroundColor: sofaColor }}
          />
          <strong>Sofa:</strong> <span className="capitalize">{sofaFabric}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-full border border-slate-300 inline-block"
            style={{ backgroundColor: curtainColor }}
          />
          <strong>Curtains:</strong> <span className="capitalize">{curtainFabric}</span>
        </span>
      </div>

      {/* Viewer Canvas */}
      <div className="relative">
        <div
          ref={mountRef}
          className="w-full h-[450px] rounded-lg overflow-hidden border border-slate-200 cursor-grab active:cursor-grabbing"
        />

        {mode === 'photo' ? (
          <>
            {/* Slideshow Left / Right Navigation Arrows */}
            <button
              type="button"
              aria-label="Previous view"
              onClick={() => {
                setIsAutoPlay(false);
                goStep(-1);
              }}
              className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-brand-navy shadow-md border border-slate-200 flex items-center justify-center transition-transform active:scale-95"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              aria-label="Next view"
              onClick={() => {
                setIsAutoPlay(false);
                goStep(1);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-brand-navy shadow-md border border-slate-200 flex items-center justify-center transition-transform active:scale-95"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            {/* Slide Indicator Pill */}
            <div className="absolute bottom-3 left-3 bg-brand-navy/85 backdrop-blur text-white text-xs font-medium px-3 py-1.5 rounded-full flex items-center gap-2 shadow-sm">
              <span>
                {activeIndex + 1} / {PHOTO_ZONES.length}
              </span>
              <span className="text-brand-teal font-semibold">
                {PHOTO_ZONES[activeIndex]?.label}
              </span>
            </div>

            {/* Zoom Controls */}
            <div className="absolute bottom-3 right-3 flex gap-1 bg-white/90 backdrop-blur rounded-lg border border-slate-200 p-1 shadow-sm">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => {
                  targetFovRef.current = Math.max(26, targetFovRef.current - 8);
                }}
                className="p-1.5 rounded hover:bg-slate-100 text-brand-navy"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => {
                  targetFovRef.current = Math.min(68, targetFovRef.current + 8);
                }}
                className="p-1.5 rounded hover:bg-slate-100 text-brand-navy"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="absolute bottom-3 right-3 bg-white/90 backdrop-blur rounded-xl border border-slate-200 p-2 grid grid-cols-3 gap-1 shadow-sm">
            <div />
            <button
              type="button"
              aria-label="Walk forward"
              onPointerDown={() => holdMove('w', true)}
              onPointerUp={() => holdMove('w', false)}
              onPointerLeave={() => holdMove('w', false)}
              className="p-2 rounded bg-slate-100 hover:bg-brand-teal text-brand-navy"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <div />
            <button
              type="button"
              aria-label="Walk left"
              onPointerDown={() => holdMove('a', true)}
              onPointerUp={() => holdMove('a', false)}
              onPointerLeave={() => holdMove('a', false)}
              className="p-2 rounded bg-slate-100 hover:bg-brand-teal text-brand-navy"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Walk backward"
              onPointerDown={() => holdMove('s', true)}
              onPointerUp={() => holdMove('s', false)}
              onPointerLeave={() => holdMove('s', false)}
              className="p-2 rounded bg-slate-100 hover:bg-brand-teal text-brand-navy"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Walk right"
              onPointerDown={() => holdMove('d', true)}
              onPointerUp={() => holdMove('d', false)}
              onPointerLeave={() => holdMove('d', false)}
              className="p-2 rounded bg-slate-100 hover:bg-brand-teal text-brand-navy"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom zone / hotspot bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-500">
          {mode === 'photo'
            ? 'Drag to pan · Scroll or +/- to zoom · Click a zone below to inspect'
            : 'Drag to look around · Use W A S D or touch pad to walk'}
        </span>

        {mode === 'photo' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {PHOTO_ZONES.map((z, idx) => (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setIsAutoPlay(false);
                  jumpToZone(z);
                }}
                className={`px-2.5 py-1 rounded-md font-medium border ${
                  activeZone === z.id
                    ? 'bg-brand-navy text-white border-brand-navy'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {idx + 1}. {z.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
