import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { SpaceCategory } from '../types';

/**
 * Generates an offscreen Three.js PBR perspective render (data URL)
 * tailored to the selected SpaceCategory (office, cafe, retail) when
 * no backend AI image provider is connected yet.
 */
export function renderCategoryConceptDataUrl(
  category: SpaceCategory,
  variant: 'empty' | 'furnished' | 'alt' = 'furnished',
): string {
  const width = 960;
  const height = 600;

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e2e8f0');

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 100);
  camera.position.set(0, 1.65, 3.3);
  camera.lookAt(0, 1.2, -1.5);

  // Lights
  const sun = new THREE.DirectionalLight(0xfff8eb, 2.0);
  sun.position.set(2, 4.5, -4);
  sun.castShadow = true;
  scene.add(sun);

  const fill = new THREE.PointLight(0xffe4b5, 1.6, 12);
  fill.position.set(0, 2.8, 0.5);
  scene.add(fill);

  // Room Shell
  const wallColor =
    variant === 'empty'
      ? '#f1f5f9'
      : category === 'cafe'
        ? variant === 'alt'
          ? '#f5ebe0'
          : '#fae8d8'
        : category === 'office'
          ? '#f8fafc'
          : '#f5f0e6';

  const floorColor =
    variant === 'empty'
      ? '#cbd5e1'
      : category === 'cafe'
        ? '#c7a98c'
        : category === 'office'
          ? '#d6d3d1'
          : '#e7e2d8';

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85, side: THREE.DoubleSide });
  const floorMat = new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.35 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 7), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 7),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.2;
  scene.add(ceiling);

  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.2), wallMat);
  backWall.position.set(0, 1.6, -3.2);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.2), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-4, 1.6, 0);
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.2), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(4, 1.6, 0);
  scene.add(rightWall);

  // Back glass window
  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 1.5),
    new THREE.MeshBasicMaterial({ color: '#bae6fd' }),
  );
  win.position.set(0.5, 1.75, -3.18);
  scene.add(win);

  if (variant !== 'empty') {
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6b3f24', roughness: 0.45 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35 });
    const accentColor =
      category === 'cafe'
        ? variant === 'alt'
          ? '#0f766e'
          : '#b45309'
        : category === 'office'
          ? variant === 'alt'
            ? '#0f766e'
            : '#334155'
          : '#92400e';
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.6 });

    if (category === 'cafe') {
      // Coffee & Order Counter on back-left
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 0.75), woodMat);
      counter.position.set(-1.9, 0.525, -2.2);
      counter.castShadow = true;
      scene.add(counter);

      // Menu board on back wall
      const menu = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 0.06), darkMat);
      menu.position.set(-1.9, 2.05, -3.15);
      scene.add(menu);

      // Pendant lights over counter
      [-2.5, -1.9, -1.3].forEach((lx) => {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8), darkMat);
        cord.position.set(lx, 2.8, -2.2);
        scene.add(cord);
        const shade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 16), accentMat);
        shade.position.set(lx, 2.35, -2.2);
        scene.add(shade);
      });

      // 3 Café Dining Tables + Chairs
      [
        [-1.3, 0.4],
        [1.1, 0.4],
        [1.4, -1.4],
      ].forEach(([tx, tz]) => {
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 24), woodMat);
        top.position.set(tx, 0.75, tz);
        top.castShadow = true;
        scene.add(top);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.75), darkMat);
        pole.position.set(tx, 0.375, tz);
        scene.add(pole);

        [-0.68, 0.68].forEach((cx) => {
          const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.42), accentMat);
          seat.position.set(tx + cx, 0.225, tz);
          seat.castShadow = true;
          scene.add(seat);
        });
      });
    } else if (category === 'office') {
      // Workstations row
      [-1.5, 0.3].forEach((dx) => {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.75), woodMat);
        desk.position.set(dx, 0.75, -0.5);
        desk.castShadow = true;
        scene.add(desk);

        const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.4, 0.04), darkMat);
        monitor.position.set(dx, 1.05, -0.75);
        scene.add(monitor);

        const chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.85, 0.5), accentMat);
        chair.position.set(dx, 0.425, 0.15);
        chair.castShadow = true;
        scene.add(chair);
      });

      // Glass Meeting Cabin partition on right
      const glassWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 2.7, 3.0),
        new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.32 }),
      );
      glassWall.position.set(1.8, 1.35, -1.3);
      scene.add(glassWall);

      const confTable = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 2.0), woodMat);
      confTable.position.set(2.9, 0.75, -1.3);
      scene.add(confTable);
    } else {
      // Retail / Showroom display racks & billing counter
      const rack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.45), darkMat);
      rack.position.set(-1.5, 1.1, -2.9);
      scene.add(rack);

      const island = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 0.9), accentMat);
      island.position.set(0, 0.425, -0.4);
      island.castShadow = true;
      scene.add(island);

      const billing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.05, 0.65), woodMat);
      billing.position.set(2.3, 0.525, 0.5);
      scene.add(billing);
    }
  }

  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  pmrem.dispose();
  renderer.dispose();
  return dataUrl;
}
