import * as THREE from 'three';
import { TRACK, trackPoint, type Race } from './race.ts';

function band(inner: number, outer: number, start: number, end: number, height: number, color: number) {
  const segments = Math.max(1, Math.ceil((end - start) * 44));
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const phase = start + (end - start) * i / segments;
    for (const scale of [inner, outer]) {
      const point = trackPoint(phase, scale);
      vertices.push(point.x, height, point.z);
    }
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }));
}

function box(parent: THREE.Object3D, color: number, size: [number, number, number], position: [number, number, number]) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color }),
  );
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function makeCar() {
  const car = new THREE.Group();
  box(car, 0x191d24, [4.4, .38, 2.26], [0, .49, 0]);
  box(car, 0xf65a39, [4.25, .66, 2.14], [0, .85, 0]);
  box(car, 0x273a49, [1.92, .67, 1.77], [-.36, 1.38, 0]);
  box(car, 0xf65a39, [1.6, .14, 1.72], [-.4, 1.76, 0]);
  box(car, 0xffe4aa, [4.22, .018, .22], [0, 1.19, 0]);
  box(car, 0xffe4aa, [1.58, .018, .22], [-.4, 1.84, 0]);
  box(car, 0x232831, [.4, .17, 2.27], [-2.02, 1.42, 0]);

  for (const side of [-1, 1]) {
    box(car, 0xff5738, [.09, .19, .56], [-2.15, .92, .68 * side]);
    box(car, 0xffedba, [.09, .21, .44], [2.15, .91, .69 * side]);
    for (const axle of [-1.35, 1.38]) {
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(.43, .43, .38, 16),
        new THREE.MeshStandardMaterial({ color: 0x171a20 }),
      );
      tire.rotation.x = Math.PI / 2;
      tire.position.set(axle, .45, 1.03 * side);
      car.add(tire);
      box(car, 0x8c99a0, [.36, .36, .04], [axle, .45, 1.235 * side]);
    }
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({ color: 0x171923, transparent: true, opacity: .28, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .065;
  shadow.scale.set(2.65, 1.48, 1);
  car.add(shadow);
  return car;
}

export function createView(canvas: HTMLCanvasElement) {
  const scene = new THREE.Scene();
  const sky = 0xcce5f4;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 63, 235);
  const camera = new THREE.PerspectiveCamera(59, 1, .1, 320);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });

  scene.add(new THREE.HemisphereLight(0xffe9d7, 0xb17c60, 2));
  const sunlight = new THREE.DirectionalLight(0xffd6a5, 2.5);
  sunlight.position.set(-45, 30, 18);
  scene.add(sunlight);

  box(scene, 0xd0ae84, [570, 1, 570], [0, -.54, 0]);
  scene.add(band(TRACK.inner - .035, TRACK.outer + .035, 0, Math.PI * 2, .018, 0x776054));
  scene.add(band(TRACK.inner, TRACK.outer, 0, Math.PI * 2, .025, 0x343942));
  for (const edge of [TRACK.inner, TRACK.outer]) {
    scene.add(band(edge - .026, edge + .026, 0, Math.PI * 2, .032, 0x913f32));
    for (let i = 0; i < 120; i += 2) {
      const step = Math.PI * 2 / 120;
      scene.add(band(edge - .026, edge + .026, i * step, (i + 1) * step, .038, 0xe8d2b5));
    }
  }

  for (let i = 1; i < 64; i++) {
    const phase = i * Math.PI / 32;
    scene.add(band(.997, 1.003, phase, phase + .034, .035, 0x817b76));
  }
  for (let row = 0; row < 2; row++) {
    for (let tile = 0; tile < 14; tile++) {
      const edge = TRACK.inner + (TRACK.outer - TRACK.inner) * tile / 14;
      scene.add(band(edge, edge + (TRACK.outer - TRACK.inner) / 14, -.014 + row * .014, row * .014,
        .045, (row + tile) % 2 ? 0x232730 : 0xf2e0c4));
    }
  }

  for (const scale of [.79, 1.21]) {
    const { z } = trackPoint(0, scale);
    box(scene, 0x2a333b, [.65, 5.2, .7], [0, 2.6, z]);
  }
  box(scene, 0x2a333b, [.7, .95, 16.7], [0, 5.3, -38]);
  box(scene, 0xde6043, [.74, .12, 16.7], [0, 5.71, -38]);
  for (let i = -2; i <= 2; i++) {
    box(scene, 0xf8d5a7, [.1, .26, .59], [-.4, 5.28, -38 + i * 1.25]);
  }

  for (let i = 0; i < 24; i++) {
    const phase = i * Math.PI / 12;
    const radius = 1.65 + .31 * (i % 4);
    const point = trackPoint(phase, radius);
    const mesa = new THREE.Mesh(
      new THREE.CylinderGeometry(2 + i % 4, 9 + i % 5, 6 + (i * 3) % 13, 5),
      new THREE.MeshStandardMaterial({ color: i % 2 ? 0xc28f75 : 0xae7d6c, flatShading: true }),
    );
    mesa.position.set(point.x, 1.2, point.z);
    mesa.rotation.y = phase;
    scene.add(mesa);
  }

  const car = makeCar();
  scene.add(car);
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const target = new THREE.Vector3();

  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    draw(race: Race, dt: number, snap: boolean) {
      const { x, z } = race.position;
      const { heading } = race;
      const forwardX = Math.cos(heading);
      const forwardZ = Math.sin(heading);
      car.position.set(x, 0, z);
      car.rotation.y = -heading;
      eye.set(x - forwardX * 9.4, 4.65, z - forwardZ * 9.4);
      aim.set(x + forwardX * 6.5, 1.25, z + forwardZ * 6.5);
      const blend = snap ? 1 : 1 - Math.exp(-12 * dt);
      camera.position.lerp(eye, blend);
      target.lerp(aim, blend);
      camera.lookAt(target);
      renderer.render(scene, camera);
    },
  };
}
