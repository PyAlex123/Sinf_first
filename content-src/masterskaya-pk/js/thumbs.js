// Картинки товаров для магазина: рендерятся из тех же 3D-моделей, что стоят в игре.
import * as THREE from 'three';
import { makeRegistry, withRegistry, studioScene, disposeTree, group, at } from './kit.js';
import * as M from './models.js';

const H = Math.PI / 2;
// Модель и ракурс: поворот детали вокруг осей перед камерой.
export const VIEW = {
  case: (i) => [M.buildCase(i.look), [0.12, 0.62, 0]],
  mobo: (i) => [M.buildMobo(i), [-0.62, 0.42, 0.12]],
  cpu: (i) => [M.buildCPU(i), [0.85, 0.5, 0]],
  cooler: (i) => {
    const { heatsink, fan } = M.buildCooler(i);
    if (fan) heatsink.add(at(fan, 0.385, i.height / 100 - 0.68, 0, 0, H));
    return [heatsink, [0.32, -0.75, 0]];
  },
  paste: (i) => [M.buildSyringe(i), [0.3, 0.4, -0.9]],
  ram: (i) => [group(at(M.buildRAM(i), 0, 0.09, 0.14), at(M.buildRAM(i), 0.1, -0.09, -0.14)), [0.25, -0.5, 0.08]],
  ssd: (i) => [M.buildSSD(i), [0.95, 0.35, 0]],
  gpu: (i) => [i.none ? group() : M.buildGPU(i), [-1.0, 0.35, 0.1]],
  psu: (i) => [M.buildPSU(i), [Math.PI + 0.55, 0.6, 0]],
  os: (i) => [M.buildFlash(i), [0.25, 0.45, -0.55]],
};

const cache = new Map();
let gl = null;

function setup(w, h) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studioScene(), 0.03).texture;
  scene.environmentIntensity = 0.85;
  const key = new THREE.DirectionalLight(0xfff2e0, 2.4); key.position.set(-3, 5, 6);
  const rim = new THREE.DirectionalLight(0xbcd6ff, 1.2); rim.position.set(5, 3, -4);
  scene.add(key, rim);
  return { renderer, scene, camera: new THREE.PerspectiveCamera(24, w / h, 0.05, 80), w, h };
}

export const thumb = (id) => cache.get(id);

// Рендерит недостающие картинки по одной за кадр и сообщает о каждой.
export async function renderThumbs(items, onReady, { w = 320, h = 220 } = {}) {
  const todo = items.filter((i) => !cache.has(i.id) && !i.none);
  if (!todo.length) return;
  gl ??= setup(w, h);
  const box = new THREE.Box3(), size = new THREE.Vector3(), c = new THREE.Vector3();
  for (const item of todo) {
    if (!gl) return;                       // магазин уже закрыт
    if (cache.has(item.id)) continue;
    const [obj, rot] = withRegistry(makeRegistry(), () => VIEW[item.cat](item));
    const pivot = group(obj);
    pivot.rotation.set(...rot, 'XYZ');
    gl.scene.add(pivot);
    pivot.updateMatrixWorld(true);
    box.setFromObject(pivot, true); box.getSize(size); box.getCenter(c);
    const half = Math.tan((gl.camera.fov / 2) * Math.PI / 180);
    const d = Math.max(size.y / 2 / half, size.x / 2 / half / gl.camera.aspect) * 1.1 + size.z / 2;
    gl.camera.position.set(c.x, c.y, c.z + d); gl.camera.lookAt(c);
    gl.renderer.render(gl.scene, gl.camera);
    cache.set(item.id, gl.renderer.domElement.toDataURL('image/webp', 0.9));
    disposeTree(pivot);
    onReady?.(item);
    await new Promise((r) => setTimeout(r));
  }
}

// После магазина второй контекст WebGL не нужен.
export function releaseThumbs() {
  if (!gl) return;
  gl.renderer.dispose();
  gl.renderer.forceContextLoss();
  gl = null;
}
