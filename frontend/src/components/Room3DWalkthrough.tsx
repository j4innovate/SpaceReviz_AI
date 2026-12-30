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
} from 'lucide-react';

import { renderCategoryConceptDataUrl } from '../utils/categoryRenderGenerator';
import type { SpaceCategory } from '../types';

interface Room3DWalkthroughProps {
  roomTitle: string;
  category?: SpaceCategory;
  conceptImageUrl?: string;
  emptyImageUrl?: string;
}

interface PhotoZone {
  id: string;
  label: string;
  yaw: number;
  pitch: number;
  fov: number;
}

const PHOTO_ZONES: PhotoZone[] = [
  { id: 'full', label: 'Full Room', yaw: 0, pitch: 0, fov: 62 },
  { id: 'sofa', label: 'Sofa & Rug', yaw: -0.18, pitch: -0.06, fov: 40 },
  { id: 'tv_pooja', label: 'TV & Pooja Corner', yaw: 0.22, pitch: -0.02, fov: 38 },
  { id: 'window', label: 'Sliding Window', yaw: 0.02, pitch: 0.04, fov: 36 },
];

export function Room3DWalkthrough({
  roomTitle,
  category = 'living_room',
  conceptImageUrl,
  emptyImageUrl,
}: Room3DWalkthroughProps) {
  const isLiving = category === 'living_room';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'photo' | 'walk3d'>('photo');
  const [photoVariant, setPhotoVariant] = useState<'pano' | 'v1' | 'v2' | 'empty'>(
    isLiving ? 'pano' : 'v1',
  );
  const [activeZone, setActiveZone] = useState('full');
  const [isAutoPlay, setIsAutoPlay] = useState(false);

  // Shared camera refs
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const fovRef = useRef(62);
  const targetYawRef = useRef(0);
  const targetPitchRef = useRef(0);
  const targetFovRef = useRef(62);

  // 3D Walk refs
  const posRef = useRef(new THREE.Vector3(0.2, 1.55, 1.9));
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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');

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

    const mat = new THREE.MeshBasicMaterial({ map: texture });
    const dome = new THREE.Mesh(cylinderGeo, mat);
    scene.add(dome);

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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e2e8f0');

    const camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 100);
    camera.position.copy(posRef.current);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const sun = new THREE.DirectionalLight(0xfffbeb, 1.0);
    sun.position.set(2, 4, -3);
    scene.add(sun);

    const wallMat = new THREE.MeshStandardMaterial({
      color: category === 'cafe' ? '#fae8d8' : category === 'office' ? '#f8fafc' : '#f8f5ef',
      side: THREE.DoubleSide,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: category === 'cafe' ? '#c7a98c' : category === 'office' ? '#d6d3d1' : '#e7e2d8',
      roughness: 0.35,
    });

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

    const woodMat = new THREE.MeshStandardMaterial({ color: '#6b3f24', roughness: 0.45 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35 });
    const accentMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.6 });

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
      const sofa = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.75, 0.9),
        accentMat,
      );
      sofa.position.set(-0.2, 0.38, 1.8);
      scene.add(sofa);

      const tv = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.45), woodMat);
      tv.position.set(-0.2, 0.25, -2.6);
      scene.add(tv);

      const bed = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.5, 2.1),
        woodMat,
      );
      bed.position.set(6.5, 0.25, -0.5);
      scene.add(bed);
    }

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let walkYaw = 0;
    let walkPitch = -0.04;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      walkYaw -= (e.clientX - lastX) * 0.005;
      walkPitch = Math.max(-0.7, Math.min(0.7, walkPitch - (e.clientY - lastY) * 0.004));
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
      const keys = keysRef.current;
      const forward = new THREE.Vector3(-Math.sin(walkYaw), 0, -Math.cos(walkYaw));
      const right = new THREE.Vector3(Math.cos(walkYaw), 0, -Math.sin(walkYaw));
      const next = posRef.current.clone();
      if (keys['w'] || keys['arrowup']) next.addScaledVector(forward, speed);
      if (keys['s'] || keys['arrowdown']) next.addScaledVector(forward, -speed);
      if (keys['a'] || keys['arrowleft']) next.addScaledVector(right, -speed);
      if (keys['d'] || keys['arrowright']) next.addScaledVector(right, speed);
      next.x = Math.max(-3.0, Math.min(7.8, next.x));
      next.z = Math.max(-2.4, Math.min(2.4, next.z));
      posRef.current.copy(next);

      camera.position.copy(posRef.current);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = walkYaw;
      camera.rotation.x = walkPitch;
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
      renderer.dispose();
    };
  }, [mode, category]);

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
