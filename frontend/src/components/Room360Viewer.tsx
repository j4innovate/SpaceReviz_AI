import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Compass, RotateCcw } from 'lucide-react';

interface Room360ViewerProps {
  roomTitle: string;
}

const VIEWPOINTS = [
  { id: 'center', label: 'Center View', yaw: 0, pitch: 0 },
  { id: 'sofa', label: 'Sofa & Living', yaw: 2.4, pitch: -0.08 },
  { id: 'tv', label: 'TV & Pooja Wall', yaw: -0.35, pitch: -0.05 },
];

export function Room360Viewer({ roomTitle }: Room360ViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const [activeView, setActiveView] = useState('center');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f1f5f9');

    const camera = new THREE.PerspectiveCamera(70, width / height, 0.1, 100);
    camera.position.set(0, 1.5, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.9);
    dirLight.position.set(3, 5, 2);
    scene.add(dirLight);

    // Room shell (walls, floor, ceiling)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 6),
      new THREE.MeshStandardMaterial({ color: '#d6d3d1' }),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 6),
      new THREE.MeshStandardMaterial({ color: '#ffffff' }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 3;
    scene.add(ceiling);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', side: THREE.DoubleSide });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), wallMat);
    backWall.position.set(0, 1.5, -3);
    scene.add(backWall);

    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), wallMat);
    frontWall.position.set(0, 1.5, 3);
    scene.add(frontWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-4, 1.5, 0);
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(4, 1.5, 0);
    scene.add(rightWall);

    // Window on back wall
    const winMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 1.3),
      new THREE.MeshBasicMaterial({ color: '#bae6fd' }),
    );
    winMesh.position.set(0, 1.7, -2.98);
    scene.add(winMesh);

    // Sofa
    const sofa = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.75, 0.95),
      new THREE.MeshStandardMaterial({ color: '#0f766e' }),
    );
    sofa.position.set(0, 0.38, 1.8);
    scene.add(sofa);

    // Coffee table
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.4, 0.6),
      new THREE.MeshStandardMaterial({ color: '#78350f' }),
    );
    table.position.set(0, 0.2, 0.7);
    scene.add(table);

    // TV unit
    const tvUnit = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.55, 0.45),
      new THREE.MeshStandardMaterial({ color: '#1e293b' }),
    );
    tvUnit.position.set(0, 0.28, -2.6);
    scene.add(tvUnit);

    // Pointer drag look-around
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
      yawRef.current -= (e.clientX - lastX) * 0.005;
      pitchRef.current = Math.max(
        -0.7,
        Math.min(0.7, pitchRef.current - (e.clientY - lastY) * 0.004),
      );
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yawRef.current;
      camera.rotation.x = pitchRef.current;
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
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
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, []);

  const jumpToView = (vp: (typeof VIEWPOINTS)[number]) => {
    yawRef.current = vp.yaw;
    pitchRef.current = vp.pitch;
    setActiveView(vp.id);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-brand-teal-dark" />
          <h3 className="font-semibold text-brand-navy text-sm">
            360° Interactive Tour — {roomTitle}
          </h3>
        </div>

        <button
          type="button"
          onClick={() => jumpToView(VIEWPOINTS[0])}
          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-brand-navy"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset View
        </button>
      </div>

      <div
        ref={mountRef}
        className="w-full h-[360px] rounded-lg overflow-hidden border border-slate-200 cursor-grab active:cursor-grabbing"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-500">Drag inside the room to look around 360°</span>
        <div className="flex flex-wrap gap-1.5">
          {VIEWPOINTS.map((vp) => (
            <button
              key={vp.id}
              type="button"
              onClick={() => jumpToView(vp)}
              className={`px-2.5 py-1 rounded-md font-medium border ${
                activeView === vp.id
                  ? 'bg-brand-navy text-white border-brand-navy'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {vp.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
