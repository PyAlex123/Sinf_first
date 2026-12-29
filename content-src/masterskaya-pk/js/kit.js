// Материалы, примитивы, крепёж и процедурные текстуры. Внешних ассетов нет: всё рисуется кодом.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Реестр текущей сборки: подсветка и крыльчатки. Магазин строит превью в отдельный реестр.
export const makeRegistry = () => ({ leds: [], rotors: [] });
let reg = makeRegistry();
export function withRegistry(r, fn) {
  const prev = reg; reg = r;
  try { return fn(); } finally { reg = prev; }
}
export const addRotor = (obj, speed) => reg.rotors.push({ obj, speed });

// ---------- фактуры ----------

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

export function toTexture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Карта нормалей из шума: зерно пластика (streak = 1) или шлифовка металла (streak > 1).
function noiseNormal(seed, streak, strength) {
  const n = 256, r = rng(seed), h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) h[y * n + x] = r();
  }
  const s = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let v = 0;
      for (let k = 0; k < streak; k++) v += h[y * n + ((x + k) % n)];
      v = v / streak * 0.7 + 0.3 * h[((y + 1) % n) * n + x] / streak;
      s[y * n + x] = v * Math.sqrt(streak);
    }
  }
  const [c, g] = makeCanvas(n, n), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (s[y * n + ((x + 1) % n)] - s[y * n + x]) * strength;
      const dy = (s[((y + 1) % n) * n + x] - s[y * n + x]) * strength;
      const l = 1 / Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
      img.data[i] = (-dx * l * 0.5 + 0.5) * 255;
      img.data[i + 1] = (-dy * l * 0.5 + 0.5) * 255;
      img.data[i + 2] = (l * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = toTexture(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const GRAIN = noiseNormal(3, 1, 0.5);
const BRUSH = noiseNormal(5, 22, 0.45);

export const std = (color, roughness = 0.5, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

// tile — размер повторения фактуры в единицах сцены, UV считаются при запекании.
function tiled(mat, tile) { mat.userData.tile = tile; return mat; }
export const grain = (color, roughness = 0.6, metalness = 0, k = 0.5) =>
  tiled(std(color, roughness, metalness, { normalMap: GRAIN, normalScale: new THREE.Vector2(k, k) }), 0.9);
export const brushed = (color, roughness = 0.32, metalness = 1, k = 0.35) =>
  tiled(std(color, roughness, metalness, { normalMap: BRUSH, normalScale: new THREE.Vector2(k, k) }), 1.1);

export const MAT = {
  plastic: grain(0x17191c, 0.52, 0, 0.45),
  matte: std(0x0b0c0e, 0.92),
  rubber: grain(0x141517, 0.95, 0, 0.8),
  slot: grain(0x1a1c20, 0.45, 0, 0.25),
  slotLight: grain(0x87919c, 0.45, 0, 0.25),
  steel: brushed(0xbfc5cb, 0.3),
  zinc: brushed(0xaab0b6, 0.42),
  nickel: brushed(0xd6dade, 0.2, 1, 0.18),
  alu: brushed(0xc3c9cf, 0.36, 0.95),
  dark: brushed(0x24282d, 0.42, 0.85),
  copper: std(0xc77f50, 0.24, 1),
  gold: std(0xe3b04f, 0.28, 1),
  contacts: std(0xc9a24a, 0.4, 1),
  tin: std(0xc9cdd1, 0.4, 0.9),
  chip: grain(0x121315, 0.62, 0, 0.35),
  ceramic: std(0x8c7355, 0.7),
  blade: std(0x1c1e22, 0.38, 0, { side: THREE.DoubleSide }),
  sleeve: grain(0x0f1012, 0.9, 0, 1.1),
  foam: grain(0x222429, 1, 0, 1.2),
  accent: std(0xffb23e, 0.45, 0.1),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0x20282e, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false,
    side: THREE.DoubleSide, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.02,
  }),
};

export function ledMaterial(phase = 0, gain = 1, base = 0xd6dade) {
  const mat = std(base, 0.35, 0, { emissive: 0x000000, emissiveIntensity: 0 });
  reg.leds.push({ mat, phase, gain });
  return mat;
}

// ---------- примитивы ----------

export function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}
export const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
export const rbox = (w, h, d, r, mat, x, y, z) =>
  mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.49, h * 0.49, d * 0.49)), mat, x, y, z);

export function cyl(r, h, mat, x = 0, y = 0, z = 0, axis = 'y', seg = 24, r2 = r) {
  const m = mesh(new THREE.CylinderGeometry(r2, r, h, seg), mat, x, y, z);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  return m;
}
export const lathe = (pts, mat, seg = 24) =>
  new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat);
export const tube = (pts, r, mat, seg = 32, rad = 8) =>
  new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal'), seg, r, rad), mat);

export function roundedRect(w, h, r, cx = 0, cy = 0, Type = THREE.Shape) {
  const x = cx - w / 2, y = cy - h / 2, s = new Type();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export function circlePath(r, x = 0, y = 0) {
  const p = new THREE.Path();
  p.absarc(x, y, r, 0, Math.PI * 2, true);
  return p;
}
export function extrude(shape, depth, mat, bevel = 0, seg = 10) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2, curveSegments: seg, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2,
  });
  if (bevel) geo.translate(0, 0, bevel);
  return new THREE.Mesh(geo, mat);
}
export function group(...children) {
  const g = new THREE.Group();
  if (children.length) g.add(...children);
  return g;
}
export function at(obj, x, y, z, rx = 0, ry = 0, rz = 0) {
  obj.position.set(x, y, z);
  obj.rotation.set(rx, ry, rz);
  return obj;
}
export function dyn(obj) { obj.userData.dyn = true; return obj; }

// ---------- запекание: сотни мелких мешей → один на материал ----------

const _n = new THREE.Vector3(), _p = new THREE.Vector3();
export function bake(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), buckets = new Map(), used = [];
  (function walk(o) {
    if (o !== root && o.userData.dyn) return;
    if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) {
      if (!buckets.has(o.material)) buckets.set(o.material, []);
      buckets.get(o.material).push(o); used.push(o);
    }
    o.children.forEach(walk);
  })(root);

  for (const [mat, list] of buckets) {
    let nv = 0, ni = 0;
    for (const m of list) { const g = m.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    let v = 0, i = 0;
    const tile = mat.userData.tile, mx = new THREE.Matrix4(), nm = new THREE.Matrix3();
    for (const m of list) {
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      mx.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(mx);
      for (let k = 0; k < P.count; k++) {
        const q = v + k;
        _n.fromBufferAttribute(N, k);
        if (tile) {
          // проекция по локальной оси детали — шлифовка всегда идёт вдоль детали
          _p.fromBufferAttribute(P, k);
          const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
          uv[q * 2] = (ax > ay && ax > az ? _p.z : _p.x) / tile;
          uv[q * 2 + 1] = (ay >= ax && ay > az ? _p.z : _p.y) / tile;
        } else if (U) { uv[q * 2] = U.getX(k); uv[q * 2 + 1] = U.getY(k); }
        _n.applyMatrix3(nm).normalize().toArray(nor, q * 3);
        _p.fromBufferAttribute(P, k).applyMatrix4(mx).toArray(pos, q * 3);
      }
      if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = g.index.getX(k) + v;
      else for (let k = 0; k < P.count; k++) idx[i++] = v + k;
      v += P.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const out = new THREE.Mesh(geo, mat);
    root.add(out);
  }
  for (const m of used) { m.removeFromParent(); m.geometry.dispose(); }
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = !o.material.transparent;
    o.receiveShadow = !o.material.transparent;
  });
  return root;
}

export function disposeTree(root) {
  root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  root.removeFromParent();
}

// ---------- вентиляторы ----------

// Лопасть — изогнутая поверхность с закруткой, как у настоящей крыльчатки.
function bladesGeometry(r0, r1, n, { depth, chord, sweep }) {
  const U = 9, W = 5, pos = [], idx = [];
  for (let b = 0; b < n; b++) {
    const base = pos.length / 3;
    for (let u = 0; u <= U; u++) {
      const k = u / U, r = r0 + (r1 - r0) * k, ch = chord * (1 - 0.32 * k);
      for (let w = 0; w <= W; w++) {
        const t = w / W, a = (b / n) * Math.PI * 2 + sweep * k * k + (t - 0.5) * ch;
        const rr = r - (u === U ? (t - 0.5) ** 2 * r1 * 0.05 : 0);
        pos.push(Math.cos(a) * rr, Math.sin(a) * rr, (t - 0.5) * depth * (1 - 0.35 * k) + Math.sin(Math.PI * t) * depth * 0.14);
      }
    }
    for (let u = 0; u < U; u++) {
      for (let w = 0; w < W; w++) {
        const a = base + u * (W + 1) + w, c = a + W + 1;
        idx.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function makeRotor(R, { mat = MAT.blade, n = 9, depth = R * 0.42, ring = false, speed = 13, hub = 0.32 } = {}) {
  const h = R * hub;
  const g = group(
    new THREE.Mesh(bladesGeometry(h * 0.96, R * (ring ? 0.97 : 1), n, { depth, chord: 5.4 / n, sweep: 0.42 }), mat),
    at(lathe([[0, 0], [h * 0.86, 0], [h * 0.97, -h * 0.06], [h, -h * 0.16], [h, -depth * 0.9], [0, -depth * 0.9]], MAT.plastic, 36), 0, 0, depth * 0.5, Math.PI / 2),
    mesh(new THREE.CircleGeometry(h * 0.66, 32), MAT.dark, 0, 0, depth * 0.5 + 0.0015),
  );
  if (ring) {
    const t = mesh(new THREE.CylinderGeometry(R, R, depth * 0.5, 48, 1, true), mat);
    t.rotation.x = Math.PI / 2;
    g.add(t);
  }
  dyn(bake(g));
  addRotor(g, speed);
  return g;
}

// Корпусной вентилятор: ось вдоль Z, лицевая сторона смотрит в +Z.
export function makeFan(size = 1.2, depth = 0.25, { led = false, speed = 13, phase = 0, frame = MAT.plastic } = {}) {
  const sh = roundedRect(size, size, size * 0.07);
  sh.holes.push(circlePath(size * 0.472));
  const g = group(at(extrude(sh, depth, frame, 0.012, 32), 0, 0, -depth / 2));
  const c = size * 0.437;
  for (const [x, y] of [[c, c], [-c, c], [c, -c], [-c, -c]]) {
    g.add(cyl(size * 0.03, 0.004, MAT.matte, x, y, depth / 2 + 0.001, 'z', 16), cyl(size * 0.052, 0.012, MAT.rubber, x, y, -depth / 2 - 0.004, 'z', 16));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.5;
    g.add(at(box(size * 0.36, size * 0.032, 0.022, frame), Math.cos(a) * size * 0.3, Math.sin(a) * size * 0.3, -depth / 2 + 0.013, 0, 0, a));
  }
  g.add(cyl(size * 0.15, 0.03, frame, 0, 0, -depth / 2 + 0.016, 'z', 32));
  g.add(makeRotor(size * 0.455, {
    mat: led ? ledMaterial(phase + 0.1, 0.16, 0xe4e8ec) : MAT.blade, depth: depth * 0.72, speed, n: 9,
  }));
  if (led) {
    const m = mesh(new THREE.TorusGeometry(size * 0.476, size * 0.017, 8, 72), ledMaterial(phase), 0, 0, depth / 2 - 0.006);
    g.add(m);
  }
  return g;
}

// ---------- крепёж и инструмент ----------

// Винт: шляпка в +Y, резьба вниз, y = 0 — плоскость прижима.
export function makeScrew(r = 0.05, len = 0.16, mat = MAT.steel, thumb = false) {
  const g = group();
  if (thumb) {
    g.add(cyl(r, r * 1.3, mat, 0, r * 0.65, 0, 'y', 18));
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      g.add(at(box(r * 0.12, r * 1.2, r * 0.2, mat), Math.cos(a) * r, r * 0.65, Math.sin(a) * r, 0, -a));
    }
    g.add(at(box(r * 1.1, 0.004, r * 0.2, MAT.matte), 0, r * 1.302, 0), at(box(r * 0.2, 0.004, r * 1.1, MAT.matte), 0, r * 1.302, 0));
  } else {
    g.add(lathe([[0, r * 0.62], [r * 0.45, r * 0.6], [r * 0.82, r * 0.42], [r, r * 0.12], [r, 0], [0, 0]], mat, 20));
    g.add(box(r * 1.0, r * 0.05, r * 0.2, MAT.matte, 0, r * 0.61, 0), box(r * 0.2, r * 0.05, r * 1.0, MAT.matte, 0, r * 0.61, 0));
  }
  const pts = [[0, 0]], turns = 6;
  for (let i = 0; i <= turns * 2; i++) pts.push([r * (i % 2 ? 0.52 : 0.38), -len * (i / (turns * 2))]);
  pts.push([0, -len]);
  g.add(lathe(pts, mat, 12));
  return bake(g);
}

// Отвёртка: кончик жала в начале координат, ручка вверх по +Y.
export function makeDriver() {
  const grip = grain(0xe9962a, 0.42, 0, 0.3);
  const g = group(
    lathe([[0, 0], [0.012, 0.004], [0.026, 0.05], [0.026, 1.35], [0, 1.35]], MAT.nickel, 12),
    lathe([[0, 1.3], [0.05, 1.3], [0.075, 1.36], [0.062, 1.47], [0.085, 1.56], [0.105, 1.75], [0.1, 1.98], [0.085, 2.06], [0, 2.09]], grip, 12),
    lathe([[0.066, 1.44], [0.07, 1.47], [0.066, 1.5]], MAT.rubber, 16),
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(at(rbox(0.03, 0.4, 0.022, 0.01, MAT.rubber), Math.cos(a) * 0.098, 1.79, Math.sin(a) * 0.098, 0, -a + Math.PI / 2));
  }
  return bake(g);
}

// ---------- надписи и рисунки ----------

export function textTexture(lines, { w = 512, h = 256, bg = null, border = null, draw = null } = {}) {
  const [c, g] = makeCanvas(w, h);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  if (border) { g.strokeStyle = border; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); }
  draw?.(g, w, h);
  for (const l of lines) {
    g.font = `${l.weight ?? 700} ${l.size ?? 40}px system-ui, "Segoe UI", Roboto, sans-serif`;
    g.fillStyle = l.color ?? '#14181c';
    g.textAlign = l.align ?? 'left';
    g.textBaseline = 'middle';
    g.fillText(l.t, l.x ?? 28, l.y, l.max);
  }
  return toTexture(c);
}

export function decal(w, h, map, { rough = 0.55, metal = 0, opaque = false } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std(0xffffff, rough, metal, {
    map, transparent: !opaque, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  return m;
}
export const label = (w, h, lines, opts = {}) =>
  decal(w, h, textTexture(lines, opts), { opaque: !!opts.bg, ...opts });

// Перфорация: шестигранные отверстия.
export function perfMaterial(color = '#dfe4e9', hole = '#15181b', tile = 0.16, rough = 0.5, metal = 0.2) {
  const [c, g] = makeCanvas(64, 112);
  g.fillStyle = color; g.fillRect(0, 0, 64, 112);
  const hex = (x, y) => {
    g.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; g.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26); }
    g.closePath();
    g.fillStyle = hole; g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.stroke();
  };
  hex(32, 28); hex(0, 84); hex(64, 84);
  const map = toTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 64 / 112);
  return tiled(std(0xffffff, rough, metal, { map }), tile);
}

// Плата: шины дорожек, переходные отверстия и шелкография. ink(g, px) рисует подписи в координатах платы.
export function pcbTexture({ w, h, px = 600, seed = 11, base, trace, ink }) {
  const [c, g] = makeCanvas(Math.round(w * px), Math.round(h * px));
  const r = rng(seed), W = c.width, H = c.height;
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const n = 3 + Math.floor(r() * 9), gap = 7;
    const x = r() * W, y = r() * H, l1 = 40 + r() * 260, l2 = 30 + r() * 240, d = r() > 0.5 ? 1 : -1, hz = r() > 0.5, bend = 20 + r() * 50;
    g.strokeStyle = `rgba(${trace},${0.1 + r() * 0.13})`; g.lineWidth = 2.4;
    for (let k = 0; k < n; k++) {
      const o = k * gap, p = hz
        ? [[x, y + o], [x + l1 - o * d * 0.4, y + o], [x + l1 + bend - o * d * 0.4, y + o + bend * d], [x + l1 + bend + l2, y + o + bend * d]]
        : [[x + o, y], [x + o, y + l1 - o * d * 0.4], [x + o + bend * d, y + l1 + bend - o * d * 0.4], [x + o + bend * d, y + l1 + bend + l2]];
      g.beginPath(); p.forEach(([a, b], j) => (j ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke();
      if (r() > 0.45) { g.fillStyle = `rgba(${trace},0.42)`; g.beginPath(); g.arc(p[3][0], p[3][1], 4, 0, 7); g.fill(); }
    }
  }
  for (let i = 0; i < 520; i++) {
    const x = r() * W, y = r() * H;
    g.fillStyle = `rgba(${trace},${0.25 + r() * 0.25})`; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fill();
  }
  if (ink) { g.save(); g.translate(W / 2, H / 2); g.scale(1, 1); ink(g, px); g.restore(); }
  return toTexture(c);
}

export function matTexture(w, h) {
  const px = 128, [c, g] = makeCanvas(w * px, h * px), r = rng(8);
  g.fillStyle = '#25414f'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.035)';
    g.fillRect(r() * c.width, r() * c.height, 2 + r() * 5, 2 + r() * 5);
  }
  for (let k = 0; k <= w * 2; k++) { g.fillStyle = `rgba(220,238,248,${k % 2 ? 0.05 : 0.13})`; g.fillRect(k * px / 2 - 1, 0, 2, c.height); }
  for (let k = 0; k <= h * 2; k++) { g.fillStyle = `rgba(220,238,248,${k % 2 ? 0.05 : 0.13})`; g.fillRect(0, k * px / 2 - 1, c.width, 2); }
  g.strokeStyle = 'rgba(220,238,248,0.3)'; g.lineWidth = 3; g.strokeRect(36, 36, c.width - 72, c.height - 72);
  g.fillStyle = 'rgba(220,238,248,0.45)'; g.font = '600 24px system-ui, sans-serif';
  for (let i = 1; i < w; i++) g.fillText(String(i * 10), i * px + 7, c.height - 48);
  return toTexture(c);
}

export function woodTexture() {
  const [c, g] = makeCanvas(1024, 1024), r = rng(21);
  g.fillStyle = '#6a4a33'; g.fillRect(0, 0, 1024, 1024);
  for (let p = 0; p < 6; p++) {
    const y0 = p * 171, tone = r();
    g.fillStyle = `rgba(${tone > 0.5 ? '30,14,5' : '190,130,84'},${0.05 + r() * 0.1})`; g.fillRect(0, y0, 1024, 171);
    for (let i = 0; i < 95; i++) {
      const y = y0 + r() * 171, amp = 2 + r() * 7, ph = r() * 7;
      g.strokeStyle = `rgba(${r() > 0.35 ? '34,17,7' : '205,150,102'},${0.04 + r() * 0.12})`; g.lineWidth = 0.6 + r() * 2.2;
      g.beginPath();
      for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x / 1024 * Math.PI * 2 + ph) * amp);
      g.stroke();
    }
    g.fillStyle = 'rgba(18,8,2,0.6)'; g.fillRect(0, y0, 1024, 2);
  }
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function glowTexture() {
  const [c, g] = makeCanvas(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return toTexture(c);
}

// Студийный свет для отражений: тёмная комната с мягкими световыми панелями.
export function studioScene() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: 0x23282e, side: THREE.BackSide })));
  const panel = (w, h, x, y, z, k, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(9, 5, 0, 5.8, 1, 5.5, 0xfff3e2);
  panel(3, 7, -9, 2, 3, 5, 0xffe9cf);
  panel(3, 7, 9, 2, 1, 3.2, 0xcfe2ff);
  panel(8, 2, 0, 3, 9.5, 2.6);
  panel(20, 20, 0, -5.9, 0, 0.3, 0x8a6a50);
  return s;
}
