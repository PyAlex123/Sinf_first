// Процедурные 3D-модели комплектующих. Единица длины — 10 см.
// Локальные оси каждой детали описаны у её функции.
import * as THREE from 'three';
import {
  V, MAT, std, grain, brushed, rng, box, rbox, cyl, lathe, tube, mesh, group, at, dyn, extrude, roundedRect, circlePath,
  bake, makeFan, makeRotor, makeScrew, ledMaterial, decal, label, textTexture, makeCanvas, toTexture,
  perfMaterial, pcbTexture, matTexture, woodTexture,
} from './kit.js';

const H = Math.PI / 2;

// ---------- опорные точки ----------
export const BOARD = V(-0.72, 2.95, -0.93);            // центр нижней стороны платы в корпусе
export const SOCKET = [-0.12, 0.55];
export const CPU_SIZE = { LGA1700: [0.375, 0.45], AM5: [0.4, 0.4] };   // ширина и высота подложки
export const DIMM_X = [0.62, 0.76, 0.9, 1.04];
export const DIMM_Y = 0.5;
export const M2 = [0.05, -0.17];
export const PCIE = [-0.1, -0.5];
export const MOUNTS = [[-0.3, 1.29], [1.18, 1.29], [-1.12, -0.12], [1.17, -0.06], [-1.12, -1.22], [1.12, -1.22]];
export const HEAD = { atx: [1.18, 0.42], eps: [-0.62, 1.25], fp: [0.8, -1.29], fan: [0.46, 1.2] };
export const GPU_AT = V(BOARD.x - 1.43, BOARD.y + PCIE[1], BOARD.z + 0.07);
export const PSU_AT = V(-1.4, 0.66, -0.05);
export const PSU_SCREWS = [[0.36, 0.66], [0.36, -0.66], [-0.36, 0.66], [-0.36, -0.66]];   // (y, z)
export const PANEL_AT = V(0, 2.44, 1.075);
export const REAR = -2.26;                             // наружная плоскость задней стенки
export const BOARD_PORT = [-1.455, 1.02, 0.28];
export const POWER_BTN = V(1.85, 4.79, 0.55);
export const USB_PORT = V(1.42, 4.785, 0.55);

// ---------- корпус ----------
export function buildCase({ body, inner, fans, led }) {
  const g = group();
  const W = grain(body, 0.48, 0.12, 0.35), I = grain(inner, 0.6, 0.15, 0.3);
  const hex = '#' + new THREE.Color(body).getHexString(), light = body > 0x888888;
  const perf = (tile) => perfMaterial(hex, light ? '#2a2e33' : '#050607', tile, 0.55, 0.15);

  g.add(
    rbox(4.56, 0.06, 2.32, 0.02, W, 0.02, 0.15, -0.11),
    rbox(4.56, 0.08, 2.32, 0.035, W, 0.02, 4.74, -0.11),
    box(4.4, 4.52, 0.04, I, 0, 2.44, -0.98),
    rbox(4.5, 4.6, 0.05, 0.02, W, 0.02, 2.44, -1.245),
    box(4.4, 0.05, 1.98, I, 0, 1.125, 0.04),
    rbox(2.55, 0.95, 0.05, 0.015, I, 0.925, 0.64, 1.0),
    box(0.04, 0.93, 1.98, I, -0.37, 0.64, 0.04),
    at(rbox(2.7, 0.02, 1.5, 0.008, perf(0.1)), -0.35, 4.785, -0.15),
    // рамка проёма, в которую ложится стекло
    box(4.5, 0.07, 0.05, W, 0.02, 4.68, 1.0), box(4.5, 0.07, 0.05, W, 0.02, 0.21, 1.0), box(0.07, 4.5, 0.05, W, 2.2, 2.44, 1.0),
  );
  // передняя панель: рама и сетка
  const face = roundedRect(2.3, 4.58, 0.06);
  face.holes.push(roundedRect(1.86, 4.12, 0.05, 0, 0, THREE.Path));
  g.add(at(extrude(face, 0.12, W, 0.015), 2.2, 2.44, -0.11, 0, H));
  g.add(box(0.012, 4.16, 1.9, perf(0.085), 2.28, 2.44, -0.11));

  // задняя стенка с вырезами: порты платы, вентилятор, слоты, блок питания (x фигуры = z корпуса)
  const rear = roundedRect(2.32, 4.56, 0.02, -0.11, 2.44);
  const rect = (z0, z1, y0, y1, c = 0) => {
    const p = new THREE.Path();
    p.moveTo(z0 + c, y0); p.lineTo(z1 - c, y0); p.lineTo(z1, y0 + c); p.lineTo(z1, y1 - c);
    p.lineTo(z1 - c, y1); p.lineTo(z0 + c, y1); p.lineTo(z0, y1 - c); p.lineTo(z0, y0 + c); p.closePath();
    return p;
  };
  rear.holes.push(rect(-0.9, -0.32, 2.99, 4.27), rect(-0.88, 0.33, 1.45, 2.545), rect(-0.74, 0.64, 0.27, 1.05, 0.17), circlePath(0.54, 0.36, 3.62));
  g.add(at(extrude(rear, 0.06, W, 0, 40), -2.2, 0, 0, 0, -H));
  // решётка заднего вентилятора
  for (const r of [0.12, 0.23, 0.34, 0.45, 0.54]) g.add(at(mesh(new THREE.TorusGeometry(r, 0.011, 6, 48), MAT.steel), REAR - 0.005, 3.62, 0.36, 0, H));
  for (const a of [Math.PI / 4, -Math.PI / 4]) g.add(at(box(0.014, 1.08, 0.022, MAT.steel), REAR, 3.62, 0.36, a));

  // заглушки слотов расширения: верхние две снимаются под видеокарту
  const cover = (k) => {
    const s = roundedRect(1.2, 0.185, 0.02);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) s.holes.push(roundedRect(0.07, 0.035, 0.015, -0.44 + i * 0.11, -0.035 + j * 0.07, THREE.Path));
    return at(extrude(s, 0.02, MAT.zinc, 0, 4), -2.2, 2.43 - k * 0.21, -0.275, 0, -H);
  };
  for (const k of [2, 3, 4]) g.add(cover(k));
  const covers = [0, 1].map((k) => dyn(bake(group(cover(k)))));
  g.add(...covers);

  // ножки
  for (const [x, z] of [[-1.9, -0.95], [1.9, -0.95], [-1.9, 0.75], [1.9, 0.75]]) {
    g.add(cyl(0.18, 0.07, MAT.steel, x, 0.09, z, 'y', 32), cyl(0.15, 0.06, MAT.rubber, x, 0.03, z, 'y', 32));
  }
  // кабельные окна с резиновыми мембранами
  const grommet = (w, h, x, y, z, rx = 0) => {
    const s = roundedRect(w, h, Math.min(w, h) * 0.48);
    const rim = at(extrude(s, 0.03, MAT.rubber, 0.01), x, y, z, rx);
    const slit = at(w > h ? box(w * 0.8, 0.012, 0.004, MAT.matte) : box(0.012, h * 0.85, 0.004, MAT.matte), 0, 0, 0.031);
    rim.add(slit);
    return rim;
  };
  g.add(
    grommet(0.24, 0.86, 0.95, 3.37, -0.965), grommet(0.24, 0.86, 0.95, 2.2, -0.965), grommet(0.8, 0.17, -1.34, 4.5, -0.965),
    grommet(0.62, 0.2, 0.3, 1.145, 0.72, -H), grommet(0.5, 0.17, 0.35, 1.145, -0.72, -H),
  );
  // стойки под плату
  for (const [x, y] of MOUNTS) {
    g.add(cyl(0.05, 0.035, MAT.gold, BOARD.x + x, BOARD.y + y, -0.948, 'z', 6), cyl(0.022, 0.037, MAT.matte, BOARD.x + x, BOARD.y + y, -0.947, 'z', 10));
  }
  // вентиляторы
  const list = fans === 0 ? [] : fans === 1 ? [[2.02, 2.6, 0]] : [[2.02, 1.98, 0], [2.02, 3.46, 0.1]];
  for (const [x, y, ph] of list) g.add(at(makeFan(1.4, 0.25, { led, phase: ph }), x, y, 0, 0, -H));
  g.add(at(makeFan(1.2, 0.25, { phase: 0.3 }), -2.06, 3.62, 0.36, 0, H));

  // верхняя панель: кнопка и порты
  const ring = std(0x8b939c, 0.4, 0, { emissive: 0xffffff, emissiveIntensity: 0 });
  g.add(at(mesh(new THREE.TorusGeometry(0.125, 0.013, 8, 40), ring), POWER_BTN.x, 4.784, POWER_BTN.z, H));
  for (const x of [1.42, 1.14]) {
    g.add(rbox(0.2, 0.012, 0.1, 0.005, MAT.steel, x, 4.781, 0.55), box(0.15, 0.014, 0.06, MAT.matte, x, 4.782, 0.55), box(0.12, 0.016, 0.018, std(0x2d62a8, 0.5), x, 4.782, 0.538));
  }
  g.add(cyl(0.035, 0.01, MAT.steel, 0.9, 4.783, 0.55), cyl(0.02, 0.014, MAT.matte, 0.9, 4.783, 0.55));
  const button = dyn(bake(group(cyl(0.105, 0.05, MAT.nickel, 0, 0, 0, 'y', 40, 0.1))));
  button.position.copy(POWER_BTN);
  g.add(button);

  bake(g);
  Object.assign(g.userData, { covers, button, ring });
  return g;
}

// Стеклянная панель: центр в начале координат, лицо в +Z.
export function buildPanel({ body }) {
  const W = grain(body, 0.48, 0.12, 0.35);
  const frame = roundedRect(4.42, 4.54, 0.05);
  frame.holes.push(roundedRect(4.14, 4.26, 0.04, 0, 0, THREE.Path));
  const glass = mesh(new THREE.BoxGeometry(4.42, 4.54, 0.035), MAT.glass, 0, 0, 0.018);
  const g = group(at(extrude(frame, 0.004, std(0x08090a, 0.25), 0), 0, 0, -0.004), rbox(0.05, 4.54, 0.09, 0.015, W, -2.23, 0, 0), glass);
  bake(g);
  g.children.forEach((m) => { if (m.material === MAT.glass) m.renderOrder = 5; });
  return g;
}

// ---------- материнская плата ----------
// Плата в плоскости XY, компоненты смотрят в +Z, начало — центр нижней стороны.
export function buildMobo({ look, ddr, socket, name }) {
  const g = group(), [cw, ch] = CPU_SIZE[socket];
  const ink = look.ink ?? 'rgba(232,238,243,0.85)';
  const map = pcbTexture({
    w: 2.5, h: 2.7, px: 640, seed: name.length * 7 + ddr, base: look.pcb, trace: look.trace,
    ink(c, px) {
      const t = (s, x, y, size = 0.05, align = 'left', weight = 600) => {
        c.font = `${weight} ${size * px}px system-ui, sans-serif`; c.textAlign = align; c.fillStyle = ink; c.fillText(s, x * px, -y * px);
      };
      c.strokeStyle = ink; c.lineWidth = 2.5;
      const r = (x, y, w, h) => c.strokeRect((x - w / 2) * px, (-y - h / 2) * px, w * px, h * px);
      r(...SOCKET, 0.86, 0.86); r(...M2, 0.98, 0.27);
      DIMM_X.forEach((x, i) => t(`${i < 2 ? 'A' : 'B'}${(i % 2) + 1}`, x, -0.36, 0.045, 'center'));
      t(`DDR${ddr}`, 0.83, -0.42, 0.05, 'center'); t('M.2 NVMe', 0.18, -0.35, 0.045); t('PCIE x16', -0.86, -0.63, 0.045);
      t('CPU_FAN', 0.4, 1.27, 0.035, 'center'); t('CPU 12V', -0.62, 1.13, 0.035, 'center'); t('24-PIN', 1.18, 0.08, 0.035, 'center'); t('F_PANEL', 0.8, -1.2, 0.035, 'center');
      t(`СОКЕТ ${socket}`, SOCKET[0], 0.02, 0.05, 'center'); t(look.print, -0.75, -0.87, 0.075, 'left', 800);
      for (const [x, y] of MOUNTS) { c.fillStyle = '#c4a463'; c.beginPath(); c.arc(x * px, -y * px, 0.062 * px, 0, 7); c.fill(); }
    },
  });
  const pcb = std(0xffffff, 0.42, 0.12, { map, bumpMap: map, bumpScale: 0.6 });
  g.add(box(2.5, 2.7, 0.038, std(0x2c3a30, 0.7), 0, 0, 0.019), mesh(new THREE.PlaneGeometry(2.5, 2.7), pcb, 0, 0, 0.0395));

  // --- сокет: контактное поле, рамка, прижимная крышка, рычаг ---
  const [sx, sy] = SOCKET;
  const [pc, pg] = makeCanvas(256, 256);
  pg.fillStyle = '#2b2a26'; pg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 36; y++) for (let x = 0; x < 36; x++) {
    if (x > 12 && x < 23 && y > 13 && y < 22) continue;
    pg.fillStyle = (x + y) % 2 ? '#d9b765' : '#b8934a'; pg.fillRect(6 + x * 6.8, 6 + y * 6.8, 4.2, 4.2);
  }
  const well = roundedRect(0.6, 0.62, 0.03);
  well.holes.push(roundedRect(cw + 0.02, ch + 0.02, 0.01, 0, 0, THREE.Path));
  g.add(
    at(extrude(well, 0.05, MAT.slot, 0.006), sx, sy, 0.04),
    at(mesh(new THREE.PlaneGeometry(cw + 0.02, ch + 0.02), std(0xffffff, 0.4, 0.75, { map: toTexture(pc) })), sx, sy, 0.047),
  );
  const tri = new THREE.Shape(); tri.moveTo(0, 0); tri.lineTo(0.075, 0); tri.lineTo(0, 0.075); tri.closePath();
  g.add(at(mesh(new THREE.ShapeGeometry(tri), std(0xffc04d, 0.35, 0.5)), sx - 0.295, sy - 0.3, 0.0915));
  const plate = roundedRect(0.62, 0.64, 0.05);
  plate.holes.push(roundedRect(cw - 0.06, ch - 0.06, 0.035, 0, 0, THREE.Path));
  const lid = dyn(bake(group(at(extrude(plate, 0.018, MAT.steel, 0.004), 0, -0.33, 0.0), box(0.2, 0.07, 0.018, MAT.steel, 0, -0.665, 0.009), cyl(0.02, 0.5, MAT.steel, 0, 0, 0.006, 'x', 10))));
  lid.position.set(sx, sy + 0.34, 0.098);
  const lever = dyn(bake(group(
    tube([[0, 0, 0], [0, -0.35, 0], [0, -0.68, 0], [0.05, -0.75, 0.015], [0.1, -0.75, 0.02]], 0.014, MAT.steel, 24, 8), cyl(0.026, 0.06, MAT.steel, 0, 0, 0, 'x', 10),
  )));
  lever.position.set(sx + 0.36, sy + 0.36, 0.085);
  g.add(lid, lever, box(0.05, 0.05, 0.05, MAT.steel, sx + 0.375, sy - 0.27, 0.06));

  // --- питание процессора: радиаторы, дроссели, конденсаторы ---
  const S = brushed(look.sink, 0.4, 0.85);
  const finned = (w, h, d, n, vertical) => {
    const s = new THREE.Shape(), step = w / n;
    s.moveTo(-w / 2, 0);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + i * step, k = 0.86 + 0.14 * Math.sin((i + 0.5) / n * Math.PI);
      s.lineTo(x, d * k); s.lineTo(x + step * 0.6, d * k); s.lineTo(x + step * 0.6, d * 0.42); s.lineTo(x + step, d * 0.42);
    }
    s.lineTo(w / 2, 0); s.closePath();
    const m = extrude(s, h, S, 0.004), o = group(at(m, 0, h / 2, 0, H));   // сечение XY → высота по +Z платы
    if (vertical) o.rotation.z = H;
    return o;
  };
  g.add(at(finned(0.86, 0.23, 0.3, 11, true), -0.68, 0.56, 0.045, 0, 0, H), at(finned(0.46, 0.2, 0.26, 7), -0.12, 1.12, 0.045));
  for (let i = 0; i < 7; i++) g.add(rbox(0.085, 0.085, 0.075, 0.012, MAT.dark, -0.51, 0.24 + i * 0.107, 0.078));
  for (let i = 0; i < 4; i++) g.add(rbox(0.085, 0.085, 0.075, 0.012, MAT.dark, -0.29 + i * 0.112, 0.985, 0.078));
  const cap = (x, y, r = 0.034, h = 0.09) => g.add(
    cyl(r, h, MAT.tin, x, y, 0.04 + h / 2, 'z', 18), cyl(r * 1.02, 0.02, MAT.matte, x, y, 0.05, 'z', 18),
    at(mesh(new THREE.CircleGeometry(r * 0.86, 18, 0, 1.5), std(0x3f4a9a, 0.5)), x, y, 0.0405 + h));
  for (const [x, y] of [[-0.42, 0.06], [-0.33, 0.06], [-0.24, 0.06], [0.33, 0.96], [0.33, 0.86], [0.44, 0.62], [0.44, 0.52], [0.44, 0.1], [0.35, 0.1], [0.52, -0.36], [-0.95, -0.36], [-0.85, -0.36], [-1.05, -0.66], [-1.05, -0.76], [-1.05, -0.96], [0.3, -1.2], [0.4, -1.2]]) cap(x, y);

  // --- порты на задней кромке ---
  g.add(rbox(0.34, 1.25, 0.5, 0.01, MAT.zinc, -1.28, 0.68, 0.29));
  const [ic, ig] = makeCanvas(320, 800);
  ig.fillStyle = '#1a1d21'; ig.fillRect(0, 0, 320, 800);
  const slot = (x, y, w, h, fill, inner) => {
    ig.fillStyle = '#b9bfc5'; ig.fillRect(x - 6, y - 6, w + 12, h + 12);
    ig.fillStyle = '#08090a'; ig.fillRect(x, y, w, h);
    if (fill) { ig.fillStyle = fill; ig.fillRect(x + w * 0.12, y + h * (inner ?? 0.55), w * 0.76, h * 0.25); }
  };
  // видно сзади: x холста идёт от платы к наблюдателю
  for (const y of [30, 82]) for (const x of [40, 180]) slot(x, y, 100, 30, '#e8e8e8');
  slot(70, 160, 170, 46); slot(70, 238, 170, 46, '#c9a24a', 0.4);
  slot(60, 322, 110, 96, '#c9a24a', 0.1); for (const y of [330, 382]) slot(205, y, 90, 28, '#2d62a8');
  for (const y of [452, 504]) for (const x of [40, 180]) slot(x, y, 100, 30, '#2d62a8');
  [['#7fc06b', 80, 610], ['#6aa3d9', 80, 700], ['#d97a8c', 200, 610], ['#1f2226', 200, 700]].forEach(([c, x, y]) => {
    ig.fillStyle = c; ig.beginPath(); ig.arc(x, y, 36, 0, 7); ig.fill(); ig.fillStyle = '#050505'; ig.beginPath(); ig.arc(x, y, 17, 0, 7); ig.fill();
  });
  g.add(at(decal(0.5, 1.25, toTexture(ic), { rough: 0.45, metal: 0.25, opaque: true }), -1.4515, 0.68, 0.29, 0, -H));
  const shroud = new THREE.Shape();
  shroud.moveTo(-0.24, 0); shroud.lineTo(0.2, 0); shroud.lineTo(0.2, 0.36); shroud.lineTo(0.1, 0.55); shroud.lineTo(-0.24, 0.55); shroud.closePath();
  g.add(at(extrude(shroud, 1.27, grain(look.shroud, 0.45, 0.2, 0.3), 0.02), -1.02, 1.315, 0.042, H));
  g.add(at(label(0.13, 0.62, [{ t: socket, size: 60, y: 90, x: 64, max: 116, align: 'center', color: look.shroud > 0x888888 ? '#30363d' : '#cfd6dc', weight: 800 }], { w: 128, h: 610 }), -1.08, 0.75, 0.5935));

  // --- слоты памяти ---
  const latches = [];
  DIMM_X.forEach((x, i) => {
    const m = i % 2 ? MAT.slotLight : MAT.slot;
    g.add(box(0.026, 1.36, 0.1, m, x - 0.024, DIMM_Y, 0.09), box(0.026, 1.36, 0.1, m, x + 0.024, DIMM_Y, 0.09), box(0.07, 1.36, 0.03, m, x, DIMM_Y, 0.055), box(0.024, 1.28, 0.004, MAT.contacts, x, DIMM_Y, 0.073));
    g.add(box(0.03, 0.03, 0.08, m, x, DIMM_Y + (ddr === 5 ? 0.03 : 0.12), 0.09));
    const pair = [1, -1].map((s) => {
      const post = (dx) => box(0.014, 0.085, 0.17, m, x + dx, DIMM_Y + s * 0.715, 0.125);
      g.add(post(-0.036), post(0.036));
      const l = dyn(bake(group(rbox(0.054, 0.06, 0.2, 0.012, m, 0, s * 0.012, 0.1), rbox(0.054, 0.1, 0.035, 0.012, m, 0, s * 0.045, 0.2), box(0.03, 0.03, 0.03, m, 0, -s * 0.03, 0.155))));
      l.position.set(x, DIMM_Y + s * 0.72, 0.055);
      l.userData.sign = s;
      g.add(l);
      return l;
    });
    latches.push(pair);
  });

  // --- разъёмы питания, M.2, PCIe и прочее ---
  const socketGrid = (nx, ny, x, y, d, rot = false) => {   // гнездо питания: сетка ячеек
    const p = 0.042, w = nx * p + 0.024, h = ny * p + 0.024, s = roundedRect(w, h, 0.01);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) s.holes.push(roundedRect(0.03, 0.03, 0.006, (i - (nx - 1) / 2) * p, (j - (ny - 1) / 2) * p, THREE.Path));
    const o = group(at(extrude(s, d, MAT.slot, 0, 2), 0, 0, 0.04), box(w - 0.02, h - 0.02, 0.02, MAT.matte, 0, 0, 0.05), box(Math.max(0.05, w * 0.18), 0.02, d * 0.6, MAT.slot, 0, h / 2 + 0.008, 0.04 + d * 0.5));
    if (rot) o.rotation.z = -H;
    return at(o, x, y, 0, 0, 0, o.rotation.z);
  };
  g.add(socketGrid(12, 2, ...HEAD.atx, 0.14, true), socketGrid(4, 2, ...HEAD.eps, 0.14));
  const pins = [];
  const header = (nx, ny, x, y, shell = false) => {
    const p = 0.0254 * 1.15;
    g.add(box(nx * p, ny * p, 0.03, MAT.slot, x, y, 0.055));
    if (shell) g.add(box(nx * p + 0.03, 0.012, 0.09, MAT.slot, x, y + ny * p / 2 + 0.01, 0.085));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) pins.push([x + (i - (nx - 1) / 2) * p, y + (j - (ny - 1) / 2) * p, 0.09]);
  };
  header(4, 1, ...HEAD.fan, true); header(9, 2, ...HEAD.fp); header(9, 2, 0.2, -1.29); header(9, 2, -0.25, -1.29); header(4, 1, -0.62, -1.29, true); header(4, 1, 1.1, 1.05, true);
  g.add(rbox(0.07, 0.25, 0.075, 0.008, MAT.slot, M2[0] - 0.45, M2[1], 0.078), box(0.02, 0.2, 0.03, MAT.contacts, M2[0] - 0.416, M2[1], 0.085));
  g.add(cyl(0.035, 0.055, MAT.gold, M2[0] + 0.32, M2[1], 0.066, 'z', 6), cyl(0.016, 0.056, MAT.matte, M2[0] + 0.32, M2[1], 0.067, 'z', 10));
  const pcie = (y, len, x, steel) => {
    const s = roundedRect(len, 0.082, 0.008); s.holes.push(roundedRect(len - 0.06, 0.02, 0.004, 0, 0, THREE.Path));
    g.add(at(extrude(s, 0.11, steel ? MAT.steel : MAT.slot, 0, 2), x, y, 0.04), box(len - 0.06, 0.03, 0.02, MAT.matte, x, y, 0.06), box(0.02, 0.03, 0.09, MAT.slot, x - len / 2 + 0.24, y, 0.095));
  };
  pcie(PCIE[1], 1.48, PCIE[0], true); pcie(-0.76, 0.42, -0.62); pcie(-1.02, 1.48, -0.1);
  const pl = dyn(bake(group(rbox(0.09, 0.07, 0.12, 0.015, MAT.slotLight, 0.03, 0, 0.06), box(0.1, 0.05, 0.02, MAT.slotLight, 0.07, 0, 0.12))));
  pl.position.set(PCIE[0] + 0.755, PCIE[1], 0.045);
  g.add(pl);

  // чипсет, батарейка, SATA, микросхемы
  const chipset = new THREE.Shape(); chipset.moveTo(-0.34, -0.27); chipset.lineTo(0.34, -0.27); chipset.lineTo(0.34, 0.27); chipset.lineTo(-0.14, 0.27); chipset.lineTo(-0.34, 0.1); chipset.closePath();
  g.add(at(extrude(chipset, 0.11, S, 0.015), 0.8, -0.88, 0.045));
  for (let i = 0; i < 4; i++) g.add(at(box(0.5, 0.012, 0.006, MAT.matte), 0.82, -0.98 + i * 0.05, 0.1555));
  g.add(cyl(0.125, 0.03, MAT.slot, 0.36, -0.77, 0.055, 'z', 32), cyl(0.1, 0.032, MAT.nickel, 0.36, -0.77, 0.058, 'z', 32), at(label(0.15, 0.15, [{ t: 'CR2032', size: 34, y: 64, x: 64, align: 'center', color: '#5c646c' }, { t: '+', size: 44, y: 28, x: 64, align: 'center', color: '#5c646c' }], { w: 128, h: 128 }), 0.36, -0.77, 0.0745));
  for (const y of [-0.3, -0.5]) g.add(rbox(0.16, 0.17, 0.14, 0.01, MAT.slot, 1.18, y - 0.15, 0.11), box(0.02, 0.12, 0.02, MAT.matte, 1.255, y - 0.15, 0.13));
  const ic2 = (x, y, w, h, t) => g.add(rbox(w, h, 0.03, 0.004, MAT.chip, x, y, 0.056), at(label(w * 0.8, h * 0.6, [{ t, size: 34, y: 32, x: 64, align: 'center', color: '#8d949b', weight: 500 }], { w: 128, h: 64 }), x, y, 0.0716));
  ic2(-0.92, -0.18, 0.16, 0.16, 'LAN'); ic2(-0.92, -1.12, 0.13, 0.13, 'AUDIO'); ic2(0.46, 0.34, 0.1, 0.1, 'PWM'); ic2(0.1, -0.98 + 0.11, 0.12, 0.09, 'BIOS'); ic2(0.62, -0.5, 0.1, 0.07, 'I/O');

  // --- мелочь: резисторы и конденсаторы россыпью ---
  const keep = [[...SOCKET, 0.95, 0.95], [-1.05, 0.68, 0.75, 1.32], [0.83, 0.45, 0.62, 1.62], [...HEAD.atx, 0.2, 0.66], [-0.1, -0.5, 1.6, 0.14], [-0.1, -1.02, 1.6, 0.14], [-0.62, -0.76, 0.5, 0.12], [0.8, -0.88, 0.75, 0.6], [0.36, -0.77, 0.28, 0.28], [M2[0], M2[1], 1.0, 0.26], [1.18, -0.5, 0.2, 0.5], [-0.12, 1.1, 0.52, 0.26], [-0.12, 0.03, 0.5, 0.1], [0.32, -0.34, 0.4, 0.09], [-0.7, -0.62, 0.4, 0.08], [-0.2, -0.86, 1.2, 0.12], [0.83, -0.4, 0.55, 0.14], [0.1, -1.29, 1.9, 0.12], [-0.62, 1.25, 0.3, 0.2]];
  const r = rng(77), spots = [];
  for (let i = 0; i < 2600 && spots.length < 330; i++) {
    const x = (r() - 0.5) * 2.4, y = (r() - 0.5) * 2.6;
    if (keep.some(([a, b, w, h]) => Math.abs(x - a) < w / 2 && Math.abs(y - b) < h / 2)) continue;
    if (MOUNTS.some(([a, b]) => Math.hypot(x - a, y - b) < 0.09)) continue;
    const row = 1 + Math.floor(r() * 4), rot = r() > 0.5;
    for (let k = 0; k < row; k++) spots.push([x + (rot ? k * 0.034 : 0), y + (rot ? 0 : k * 0.034), rot ? H : 0, r()]);
  }
  const inst = (geo, mat, n, fn) => {
    const m = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { fn(o, i); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
    return m;
  };
  g.add(
    inst(new THREE.BoxGeometry(0.04, 0.02, 0.014), MAT.tin, spots.length, (o, i) => { o.position.set(spots[i][0], spots[i][1], 0.046); o.rotation.z = spots[i][2]; }),
    inst(new THREE.BoxGeometry(0.024, 0.0205, 0.0155), MAT.ceramic, spots.length, (o, i) => { o.position.set(spots[i][0], spots[i][1], 0.046); o.rotation.z = spots[i][2]; }),
    inst(new THREE.BoxGeometry(0.0085, 0.0085, 0.085), MAT.gold, pins.length, (o, i) => { o.position.set(...pins[i]); o.rotation.z = 0; }),
  );
  if (look.led) {
    const strip = ledMaterial(0.2);
    g.add(at(box(0.022, 0.9, 0.008, strip), -0.86, 0.68, 0.545, 0, 0.5), at(box(0.44, 0.016, 0.006, ledMaterial(0.55)), 0.82, -0.67, 0.157));
  }
  bake(g);
  Object.assign(g.userData, { lid, lever, latches, pcieLatch: pl });
  return g;
}

// ---------- процессор: лежит в XZ, крышка смотрит в +Y ----------
export function buildCPU({ look, socket }) {
  const g = group(), intel = socket === 'LGA1700', [w, h] = CPU_SIZE[socket];
  g.add(at(extrude(roundedRect(w, h, 0.008), 0.018, std(intel ? 0x1f5a3f : 0x23483a, 0.5, 0.1), 0.002), 0, 0, 0, -H));
  if (intel) {
    // крышка с узким бортиком, на который ложится прижимная рамка
    g.add(at(extrude(roundedRect(w - 0.035, h - 0.035, 0.02), 0.018, MAT.nickel, 0.005), 0, 0.018, 0, -H), at(extrude(roundedRect(w - 0.095, h - 0.09, 0.022), 0.03, MAT.nickel, 0.007), 0, 0.034, 0, -H));
    for (const [x, z] of [[1, -0.12], [1, -0.07], [1, 0.1], [-1, -0.12], [-1, 0]]) g.add(box(0.01, 0.01, 0.024, MAT.ceramic, x * (w / 2 - 0.009), 0.022, z));
  } else {
    // крышка AM5 с вырезами, в которых видны конденсаторы
    g.add(at(extrude(roundedRect(0.3, 0.3, 0.015), 0.046, MAT.nickel, 0.007), 0, 0.018, 0, -H));
    for (let i = 0; i < 4; i++) {
      const side = group();
      for (const x of [-0.125, 0, 0.125]) side.add(rbox(0.055, 0.018, 0.05, 0.005, MAT.nickel, x, 0.027, 0.162));
      for (const x of [-0.075, -0.052, 0.052, 0.075]) side.add(box(0.014, 0.01, 0.024, MAT.ceramic, x, 0.022, 0.168));
      g.add(at(side, 0, 0, 0, 0, i * H));
    }
  }
  const tri = new THREE.Shape(); tri.moveTo(0, 0); tri.lineTo(0.05, 0); tri.lineTo(0, 0.05); tri.closePath();
  g.add(at(mesh(new THREE.ShapeGeometry(tri), std(0xffc04d, 0.35, 0.5)), -w / 2 + 0.004, 0.0372, h / 2 - 0.004, -H));
  const c = '#4a5158';
  g.add(at(label(0.26, 0.26, [
    { t: look.brand, size: 27, y: 66, x: 128, max: 236, align: 'center', color: c, weight: 700 },
    { t: look.mark, size: 52, y: 116, x: 128, max: 236, align: 'center', color: c, weight: 800 },
    { t: socket, size: 24, y: 160, x: 128, align: 'center', color: c, weight: 500 },
    { t: '▪▫▪▪▫▪▫▫▪▫▪▪', size: 18, y: 200, x: 128, align: 'center', color: c },
  ], { w: 256, h: 256, rough: 0.35 }), 0, 0.0645, 0, -H));
  g.add(at(mesh(new THREE.PlaneGeometry(w - 0.03, h - 0.03), MAT.contacts), 0, -0.0005, 0, H));
  return bake(g);
}

// ---------- кулер: подошва на y = 0, вверх по +Y, вентилятор со стороны +X ----------
export const COOLER_SCREWS = { tower: 0.34, low: 0.375 };
export function buildCooler({ look, height }) {
  const g = group();
  if (look.type === 'low') {
    // радиальный алюминиевый радиатор с вентилятором сверху
    const pts = [], n = 40;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = a + (Math.PI * 2 / n) * 0.42;
      const tw = 0.22;
      pts.push([Math.cos(a) * 0.16, Math.sin(a) * 0.16], [Math.cos(a + tw) * 0.43, Math.sin(a + tw) * 0.43], [Math.cos(b + tw) * 0.43, Math.sin(b + tw) * 0.43], [Math.cos(b) * 0.16, Math.sin(b) * 0.16]);
    }
    const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)));
    g.add(at(extrude(s, 0.3, MAT.alu, 0, 2), 0, 0.03, 0, -H), cyl(0.2, 0.05, MAT.copper, 0, 0.022, 0, 'y', 40));
    const c = COOLER_SCREWS.low;
    const fr = new THREE.Shape(); fr.absarc(0, 0, 0.47, 0, Math.PI * 2); fr.holes.push(circlePath(0.435));
    g.add(at(extrude(fr, 0.2, MAT.plastic, 0.01, 40), 0, 0.33, 0, -H));
    for (const [x, z] of [[c, c], [-c, c], [c, -c], [-c, -c]]) {
      const a = Math.atan2(z, x);
      g.add(cyl(0.05, 0.05, MAT.plastic, x, 0.1, z, 'y', 16), at(rbox(0.05, 0.3, 0.05, 0.01, MAT.plastic), Math.cos(a) * 0.46, 0.22, Math.sin(a) * 0.46), at(rbox(0.16, 0.04, 0.05, 0.01, MAT.plastic), Math.cos(a) * 0.49, 0.1, Math.sin(a) * 0.49, 0, -a));
    }
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; g.add(at(box(0.3, 0.02, 0.03, MAT.plastic), Math.cos(a) * 0.29, 0.34, Math.sin(a) * 0.29, 0, -a)); }
    const rot = makeRotor(0.42, { n: 7, depth: 0.15, speed: 17, hub: 0.36 });
    g.add(at(rot, 0, 0.45, 0, -H));
    bake(g);
    return { heatsink: g, fan: null };
  }
  const fin = brushed(look.fin, 0.38, 0.9, 0.25), topH = height / 100;
  g.add(rbox(0.42, 0.07, 0.42, 0.012, MAT.nickel, 0, 0.036, 0), rbox(0.36, 0.09, 0.4, 0.015, MAT.alu, 0, 0.11, 0));
  const c = COOLER_SCREWS.tower;
  for (const z of [c, -c]) {
    const s = roundedRect(0.84, 0.1, 0.045);
    for (const x of [-c, c]) s.holes.push(circlePath(0.026, x, 0));
    g.add(at(extrude(s, 0.028, MAT.steel, 0.005), 0, 0.095, z, -H));
  }
  g.add(box(0.1, 0.025, 0.76, MAT.steel, 0, 0.168, 0));
  // U-образные тепловые трубки
  [-0.165, -0.055, 0.055, 0.165].forEach((x, i) => {
    const out = i % 2 ? 0.43 : 0.31, xo = x * 1.05;
    g.add(tube([[xo, topH - 0.06, -out], [xo, 0.5, -out], [xo, 0.24, -out + 0.02], [x, 0.085, -out + 0.16], [x, 0.075, 0], [x, 0.085, out - 0.16], [xo, 0.24, out - 0.02], [xo, 0.5, out], [xo, topH - 0.06, out]], 0.03, MAT.copper, 60, 10));
    for (const z of [out, -out]) g.add(at(lathe([[0.03, 0], [0.026, 0.02], [0, 0.034]], MAT.copper, 12), xo, topH - 0.06, z));
  });
  // пластины с вырезом под поток
  const f = new THREE.Shape(), wx = 0.24, wz = 0.6;
  f.moveTo(-wx, -wz + 0.05); f.lineTo(-wx + 0.05, -wz); f.lineTo(wx, -wz); f.lineTo(wx, -0.3); f.lineTo(wx - 0.05, -0.2); f.lineTo(wx - 0.05, 0.2); f.lineTo(wx, 0.3); f.lineTo(wx, wz); f.lineTo(-wx + 0.05, wz); f.lineTo(-wx, wz - 0.05); f.lineTo(-wx, 0.2); f.lineTo(-wx + 0.045, 0.1); f.lineTo(-wx + 0.045, -0.1); f.lineTo(-wx, -0.2); f.closePath();
  const geo = new THREE.ExtrudeGeometry(f, { depth: 0.006, bevelEnabled: false }); geo.rotateX(-H);
  const n = 40, y0 = 0.36, y1 = topH - 0.1, fins = new THREE.InstancedMesh(geo, fin, n), m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) fins.setMatrixAt(i, m.makeTranslation(0, y0 + (y1 - y0) * (i / (n - 1)), 0));
  g.add(fins);
  for (const z of [wz, -wz]) g.add(box(0.05, y1 - y0, 0.005, fin, 0, (y0 + y1) / 2, z));
  g.add(at(extrude(f, 0.03, grain(look.top, 0.45, 0.3, 0.3), 0.006), 0, topH - 0.09, 0, -H));
  g.add(at(label(0.75, 0.12, [{ t: look.tag, size: 62, y: 44, x: 256, max: 470, align: 'center', color: '#cfd6dc', weight: 800 }], { w: 512, h: 82 }), 0.02, topH - 0.0595, 0, -H, 0, H));
  bake(g);

  const fan = group(makeFan(1.2, 0.25, { led: look.led, phase: 0.45, speed: 16 }));
  for (const s of [1, -1]) fan.add(tube([[s * 0.5, 0.5, 0.1], [s * 0.62, 0.45, 0.02], [s * 0.62, 0.3, -0.3], [s * 0.6, 0, -0.34], [s * 0.62, -0.3, -0.3], [s * 0.62, -0.45, 0.02], [s * 0.5, -0.5, 0.1]], 0.009, MAT.steel, 40, 6));
  bake(fan);
  return { heatsink: g, fan };
}

// ---------- термопаста ----------
// Шприц: кончик в начале координат, корпус вверх по +Y.
export function buildSyringe({ look }) {
  const clear = std(0xdfe8ee, 0.12, 0, { transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
  const g = group(
    lathe([[0.008, 0], [0.012, 0], [0.02, 0.16], [0.035, 0.18], [0.035, 0.2]], MAT.slotLight, 16),
    lathe([[0.03, 0.2], [0.085, 0.25], [0.085, 1.0], [0.16, 1.0], [0.16, 1.03], [0.08, 1.03]], clear, 28),
    lathe([[0, 0.2], [0.025, 0.2], [0.076, 0.25], [0.076, 0.62], [0, 0.62]], std(look.color, 0.35, 0.3), 24),
  );
  const tag = mesh(new THREE.CylinderGeometry(0.0865, 0.0865, 0.34, 28, 1, true, 0, Math.PI * 1.5), std(0xffffff, 0.5, 0, {
    map: textTexture([{ t: look.print, size: 62, y: 76, x: 256, max: 380, align: 'center', color: '#fff', weight: 800 }, { t: 'ТЕРМОПАСТА', size: 34, y: 146, x: 256, align: 'center', color: '#fff' }], { w: 512, h: 210, bg: look.band }), side: THREE.DoubleSide,
  }), 0, 0.74, 0);
  g.add(tag);
  const plunger = dyn(bake(group(cyl(0.074, 0.05, MAT.rubber, 0, 0.645, 0, 'y', 24), box(0.02, 0.62, 0.11, MAT.slotLight, 0, 0.97, 0), box(0.11, 0.62, 0.02, MAT.slotLight, 0, 0.97, 0), cyl(0.12, 0.03, MAT.slotLight, 0, 1.29, 0, 'y', 28))));
  g.add(plunger);
  bake(g);
  g.userData.plunger = plunger;
  return g;
}
export function buildBlob({ look }) {
  const geo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 5);
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, std(look.color, 0.32, 0.25));
  m.castShadow = m.receiveShadow = true;
  m.visible = false;
  return m;
}

// ---------- память: длина по X, контакты на y = 0, вверх по +Y ----------
export function buildRAM({ look, ddr, gb }, phase = 0) {
  const g = group();
  const [c, x2] = makeCanvas(1024, 64);
  x2.fillStyle = '#17351f'; x2.fillRect(0, 0, 1024, 64);
  x2.fillStyle = '#d8b15a';
  for (let i = 0; i < 100; i++) { const x = 14 + i * 10; if (Math.abs(x - (ddr === 5 ? 535 : 602)) > 16) x2.fillRect(x, 4, 6.5, 60); }
  const pcb = std(look.bare ? 0x1d5a38 : 0x14181b, 0.5, 0.1), key = ddr === 5 ? 0.03 : 0.12;
  const s = new THREE.Shape();
  s.moveTo(-0.665, 0); s.lineTo(key - 0.02, 0); s.lineTo(key - 0.02, 0.045); s.lineTo(key + 0.02, 0.045); s.lineTo(key + 0.02, 0); s.lineTo(0.665, 0);
  s.lineTo(0.665, 0.12); s.lineTo(0.645, 0.13); s.lineTo(0.645, 0.16); s.lineTo(0.665, 0.17); s.lineTo(0.665, 0.31); s.lineTo(-0.665, 0.31); s.lineTo(-0.665, 0.17); s.lineTo(-0.645, 0.16); s.lineTo(-0.645, 0.13); s.lineTo(-0.665, 0.12); s.closePath();
  g.add(at(extrude(s, 0.013, pcb), 0, 0, -0.0065));
  const pads = toTexture(c);
  g.add(at(decal(1.3, 0.05, pads, { rough: 0.3, metal: 0.7, opaque: true }), 0, 0.026, 0.0068), at(decal(1.3, 0.05, pads, { rough: 0.3, metal: 0.7, opaque: true }), 0, 0.026, -0.0068, 0, Math.PI));
  const sticker = (z, ry) => at(label(0.44, 0.12, [{ t: `DDR${ddr}`, size: 58, y: 44, weight: 800 }, { t: `${gb / 2} ГБ`, size: 46, y: 46, x: 480, align: 'right', color: '#c27a12' }, { t: look.brand, size: 32, y: 104, weight: 600, max: 456 }], { w: 512, h: 140, bg: '#eef1f3' }), 0, 0.2, z, 0, ry);
  if (look.bare) {
    for (let i = 0; i < 8; i++) {
      const x = -0.56 + i * 0.16;
      for (const z of [0.016, -0.016]) g.add(rbox(0.11, 0.13, 0.02, 0.004, MAT.chip, x, 0.2, z));
    }
    g.add(sticker(0.0275, 0));
  } else {
    const h = new THREE.Shape();
    h.moveTo(-0.66, 0.075); h.lineTo(0.66, 0.075); h.lineTo(0.66, 0.3); h.lineTo(0.56, 0.4); h.lineTo(0.2, 0.4); h.lineTo(0.14, 0.36); h.lineTo(-0.14, 0.36); h.lineTo(-0.2, 0.4); h.lineTo(-0.56, 0.4); h.lineTo(-0.66, 0.3); h.closePath();
    const spr = brushed(look.color, 0.42, 0.8, 0.3);
    for (const [z, k] of [[0.008, 1], [-0.032, -1]]) {
      g.add(at(extrude(h, 0.024, spr, 0.006), 0, 0, z));
      for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) g.add(at(box(0.012, 0.18, 0.006, MAT.dark), sx * (0.33 + i * 0.05), 0.24, k > 0 ? 0.033 : -0.033, 0, 0, sx * -0.45));
    }
    g.add(sticker(0.0325, 0), sticker(-0.0325, Math.PI));
    g.add(look.led ? rbox(1.1, 0.05, 0.036, 0.014, ledMaterial(phase), 0, 0.4, 0) : box(1.1, 0.02, 0.018, MAT.dark, 0, 0.37, 0));
  }
  return bake(g);
}

// ---------- SSD M.2: лежит в XZ, контакты на −X, начало — край контактов ----------
export function buildSSD({ look }) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.1); s.lineTo(0.04, -0.1); s.lineTo(0.045, -0.11); s.lineTo(0.8, -0.11); s.lineTo(0.8, -0.03); s.absarc(0.8, 0, 0.03, -H, H, true); s.lineTo(0.8, 0.11); s.lineTo(0.045, 0.11); s.lineTo(0.04, 0.1); s.lineTo(0, 0.1); s.lineTo(0, 0.066); s.lineTo(0.035, 0.066); s.lineTo(0.035, 0.05); s.lineTo(0, 0.05); s.closePath();
  const g = group(at(extrude(s, 0.01, std(0x10242f, 0.45, 0.15)), 0, 0, 0, -H));
  for (let i = 0; i < 26; i++) { const z = -0.094 + i * 0.0074; if (z < -0.066 || z > -0.05) g.add(box(0.034, 0.0116, 0.0045, MAT.gold, 0.018, 0.005, z)); }
  g.add(rbox(0.13, 0.016, 0.15, 0.003, MAT.chip, 0.16, 0.017, 0), rbox(0.18, 0.018, 0.17, 0.003, MAT.chip, 0.38, 0.018, 0), rbox(0.18, 0.018, 0.17, 0.003, MAT.chip, 0.62, 0.018, 0));
  for (let i = 0; i < 9; i++) g.add(box(0.014, 0.008, 0.008, i % 3 ? MAT.ceramic : MAT.tin, 0.075, 0.013, -0.08 + i * 0.02));
  g.add(at(label(0.56, 0.18, [
    { t: look.label, size: 66, y: 58, weight: 800 }, { t: look.print, size: 30, y: 122, weight: 700, color: '#3d454d', max: 262 },
  ], { w: 512, h: 165, bg: '#f1f3f5', draw: (c, w, h) => { c.fillStyle = look.band; c.fillRect(w - 90, 0, 90, h); c.fillStyle = '#1b1f24'; for (let i = 0; i < 22; i++) c.fillRect(300 + i * 5, 100, i % 3 ? 2 : 3.5, 44); } }), 0.43, 0.0275, 0, -H));
  return bake(g);
}

// ---------- видеокарта: длина по +X от планки, вентиляторы вниз (−Y), контакты на z = 0 ----------
export function buildGPU({ look, vram, power, pins }) {
  const L = look.len, nf = look.fans, g = group();
  const body = grain(look.color, 0.42, 0.25, 0.3), back = brushed(look.back, 0.4, 0.75, 0.25);
  const pcb = roundedRect(L - 0.12, 1.08, 0.02, L / 2 + 0.02, -0.62);
  g.add(at(extrude(pcb, 0.014, std(0x101316, 0.5, 0.1)), 0, -0.007, 0, -H));
  g.add(box(0.86, 0.012, 0.1, std(0x14392f, 0.5), 1.18, 0, 0.045));
  for (let i = 0; i < 40; i++) if (i !== 5 && i !== 6) g.add(box(0.012, 0.0135, 0.07, MAT.gold, 0.77 + i * 0.021, 0, 0.034));
  // задняя пластина с рёбрами и сквозным окном
  const bp = new THREE.Shape(); bp.moveTo(0.05, -0.1); bp.lineTo(L, -0.1); bp.lineTo(L, -1.12); bp.lineTo(L - 0.08, -1.19); bp.lineTo(0.05, -1.19); bp.closePath();
  const cutX = L - 0.42;
  if (nf > 1) for (let i = 0; i < 8; i++) bp.holes.push(roundedRect(0.5, 0.05, 0.02, cutX, -0.3 - i * 0.1, THREE.Path));
  g.add(at(extrude(bp, 0.03, back, 0.006), 0, 0.014, 0, -H));
  for (const [x, z] of [[0.3, 0.3], [1.0, 0.36], [1.0, 1.0], [1.4, 0.36], [1.4, 1.0], [0.3, 1.05]]) if (x < L - 0.3) g.add(cyl(0.026, 0.006, MAT.steel, x, 0.046, z, 'y', 14), box(0.03, 0.007, 0.006, MAT.matte, x, 0.0465, z));
  g.add(at(label(0.9, 0.2, [{ t: look.print, size: 72, y: 50, max: 510, color: look.back > 0x303030 ? '#d9dee3' : '#aeb7c1', weight: 800 }, { t: `${vram} ГБ`, size: 40, y: 108, color: '#ffb23e' }], { w: 560, h: 130 }), 0.62, 0.0445, 0.66, -H));
  // рёбра радиатора и трубки
  const fins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.007, 0.25, 1.0), MAT.alu, Math.floor((L - 0.3) / 0.024)), m = new THREE.Matrix4();
  for (let i = 0; i < fins.count; i++) fins.setMatrixAt(i, m.makeTranslation(0.18 + i * 0.024, -0.15, 0.62));
  g.add(fins);
  for (const z of [0.3, 0.52, 0.74, 0.96]) g.add(cyl(0.028, L - 0.3, MAT.copper, L / 2, -0.12, z, 'x', 12));
  // кожух с отверстиями вентиляторов
  const sh = new THREE.Shape(), z0 = 0.06, z1 = 1.2;
  sh.moveTo(0.06, -z0); sh.lineTo(L - 0.1, -z0); sh.lineTo(L, -z0 - 0.1); sh.lineTo(L, -z1 + 0.16); sh.lineTo(L - 0.12, -z1); sh.lineTo(0.16, -z1); sh.lineTo(0.06, -z1 + 0.1); sh.closePath();
  const R = nf === 1 ? 0.47 : Math.min(0.46, (L - 0.24) / nf / 2 - 0.02), step = (L - 0.12) / nf;
  const fx = Array.from({ length: nf }, (_, i) => 0.09 + step * (i + 0.5));
  fx.forEach((x) => sh.holes.push(circlePath(R, x, -0.63)));
  g.add(at(extrude(sh, 0.16, body, 0.025, 36), 0, -0.45, 0, -H));
  g.add(box(L - 0.2, 0.09, 0.02, body, L / 2, -0.06, 1.185), box(L - 0.36, 0.05, 0.02, body, L / 2, -0.27, 1.18), box(0.02, 0.3, 0.9, body, L - 0.02, -0.17, 0.62));
  for (let i = 0; i < nf - 1; i++) g.add(at(rbox(0.05, 0.02, 0.9, 0.008, MAT.dark), 0.09 + step * (i + 1), -0.452, 0.63, 0, 0.25));
  for (const x of fx) {
    g.add(at(makeRotor(R * 0.95, { n: 11, ring: true, depth: 0.14, speed: 19, hub: 0.34 }), x, -0.37, 0.63, H));
    for (let k = 0; k < 3; k++) { const a = k * 2.094; g.add(at(box(R * 0.75, 0.02, 0.03, MAT.plastic), x + Math.cos(a) * R * 0.6, -0.29, 0.63 + Math.sin(a) * R * 0.6, 0, -a)); }
  }
  // светящаяся надпись на торце
  if (look.led) g.add(box(L * 0.42, 0.035, 0.008, ledMaterial(0.75), L * 0.45, -0.165, 1.198));
  g.add(at(label(0.62, 0.1, [{ t: look.tag, size: 66, y: 42, x: 256, max: 480, align: 'center', color: '#e9edf0', weight: 800 }], { w: 512, h: 82 }), 0.55, -0.36, 1.2015));
  if (power) {
    const n = pins === 16 ? 6 : 4, s = roundedRect(n * 0.044 + 0.024, 0.108, 0.01);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) s.holes.push(roundedRect(0.03, 0.03, 0.005, (i - (n - 1) / 2) * 0.044, (j - 0.5) * 0.044, THREE.Path));
    g.add(at(extrude(s, 0.12, MAT.slot, 0, 2), L - 0.5, -0.06, 1.1), box(n * 0.044, 0.09, 0.02, MAT.matte, L - 0.5, -0.06, 1.12));
  }
  // планка с видеовыходами
  g.add(rbox(0.02, 0.42, 1.22, 0.006, MAT.zinc, 0, -0.135, 0.57), rbox(0.15, 0.42, 0.02, 0.006, MAT.zinc, 0.065, -0.135, 1.19));
  const [pc, pg] = makeCanvas(600, 210);
  pg.fillStyle = '#aeb4ba'; pg.fillRect(0, 0, 600, 210);
  const port = (x, y, w, h) => { pg.fillStyle = '#e3e6e9'; pg.fillRect(x - 5, y - 5, w + 10, h + 10); pg.fillStyle = '#07080a'; pg.fillRect(x, y, w, h); pg.fillStyle = '#c9a24a'; pg.fillRect(x + 10, y + h * 0.45, w - 20, 5); };
  for (const x of [70, 230, 390]) port(x, 40, 100, 32);
  for (let i = 0; i < 13; i++) for (let j = 0; j < 2; j++) { pg.fillStyle = '#0b0c0e'; pg.fillRect(50 + i * 38, 115 + j * 38, 22, 24); }
  g.add(at(decal(1.16, 0.4, toTexture(pc), { rough: 0.45, metal: 0.4, opaque: true }), -0.0115, -0.135, 0.57, 0, -H));
  return bake(g);
}
export const GPU_PORT = V(-0.02, -0.042, 0.53);

// ---------- блок питания: центр в начале, вентилятор вниз (−Y), задняя сторона −X ----------
export function buildPSU({ look, watt }) {
  const body = grain(look.body, 0.5, 0.35, 0.6), g = group();
  g.add(rbox(1.6, 0.86, 1.5, 0.02, body));
  g.add(cyl(0.66, 0.006, MAT.matte, 0, -0.43, 0, 'y', 48));
  g.add(at(makeRotor(0.6, { n: 9, depth: 0.05, speed: 9, hub: 0.3 }), 0, -0.452, 0, H));
  for (const r of [0.14, 0.27, 0.4, 0.53, 0.66]) g.add(at(mesh(new THREE.TorusGeometry(r, 0.012, 8, 56), MAT.steel), 0, -0.488, 0, H));
  for (const a of [0, 1.047, 2.094]) g.add(at(box(1.32, 0.014, 0.022, MAT.steel), 0, -0.483, 0, 0, a));
  for (const a of [0.785, 2.356, 3.927, 5.498]) g.add(cyl(0.04, 0.02, MAT.steel, Math.cos(a) * 0.68, -0.44, Math.sin(a) * 0.68, 'y', 16));
  const side = () => label(1.2, 0.5, [
    { t: `${watt}`, size: 150, y: 92, x: 34, weight: 800, color: '#f2f4f6' }, { t: 'Вт', size: 60, y: 116, x: 330, weight: 700, color: '#ffb23e' },
    { t: `${look.tag} · 80 PLUS GOLD`, size: 32, max: 570, y: 200, x: 38, weight: 600, color: '#aab3bb' },
  ], { w: 640, h: 266 });
  g.add(at(side(), 0.05, 0.02, 0.752), at(side(), -0.05, 0.02, -0.752, 0, Math.PI, Math.PI));
  g.add(at(label(1.1, 1.0, [
    { t: 'БЛОК ПИТАНИЯ ATX', size: 40, y: 50, weight: 800 }, { t: `Мощность ${watt} Вт · вход 220–240 В, 50 Гц`, size: 24, y: 100, weight: 500 },
    { t: '+12 В     +5 В     +3,3 В', size: 30, y: 180, weight: 700 }, { t: `${Math.round(watt / 12)} А       20 А       20 А`, size: 30, y: 226, weight: 500 },
    { t: 'Не вскрывать: внутри высокое напряжение', size: 22, y: 320, weight: 600, color: '#a33a3a' },
  ], { w: 560, h: 510, bg: '#e8ebee', border: '#7b858e' }), 0, 0.4305, 0, -H));
  // модульные гнёзда (+X)
  const conn = (y, z, n) => {
    const s = roundedRect(n * 0.044 + 0.03, 0.11, 0.01);
    for (let i = 0; i < n; i++) for (const j of [-1, 1]) s.holes.push(roundedRect(0.03, 0.03, 0.005, (i - (n - 1) / 2) * 0.044, j * 0.022, THREE.Path));
    g.add(at(extrude(s, 0.03, MAT.slot, 0, 2), 0.8, y, z, 0, H), box(0.01, 0.1, n * 0.044, MAT.matte, 0.801, y, z));
  };
  conn(0.2, -0.3, 10); conn(0.2, 0.35, 4); conn(-0.05, -0.45, 4); conn(-0.05, -0.1, 4); conn(-0.05, 0.25, 4); conn(-0.27, -0.4, 5); conn(-0.27, 0, 5);
  // задняя сторона (−X): сетка, вход 220 В, выключатель
  g.add(at(mesh(new THREE.PlaneGeometry(0.92, 0.66), perfMaterial('#' + new THREE.Color(look.body).getHexString(), '#020303', 0.085)), -0.8015, 0, -0.2, 0, -H));
  const inlet = roundedRect(0.3, 0.24, 0.03); inlet.holes.push(roundedRect(0.24, 0.17, 0.05, 0, 0, THREE.Path));
  g.add(at(extrude(inlet, 0.03, MAT.slot, 0.005), -0.8, 0.14, 0.44, 0, -H), box(0.012, 0.18, 0.25, MAT.matte, -0.8, 0.14, 0.44));
  for (const [y, z] of [[0.17, 0.44], [0.115, 0.38], [0.115, 0.5]]) g.add(box(0.03, 0.05, 0.016, MAT.tin, -0.808, y, z));
  g.add(rbox(0.02, 0.16, 0.26, 0.008, MAT.slot, -0.802, -0.17, 0.44));
  const sw = dyn(bake(group(rbox(0.05, 0.11, 0.2, 0.012, MAT.plastic), at(label(0.16, 0.08, [{ t: 'I', size: 60, y: 34, x: 30, align: 'center', color: '#fff' }, { t: 'O', size: 56, y: 34, x: 100, align: 'center', color: '#fff' }], { w: 128, h: 64 }), -0.0255, 0, 0, 0, -H))));
  sw.position.set(-0.806, -0.17, 0.44);
  sw.rotation.y = 0.22;
  g.add(sw);
  bake(g);
  g.userData.sw = sw;
  return g;
}
export const PSU_INLET = V(-0.8, 0.14, 0.44), PSU_SWITCH = V(-0.83, -0.17, 0.44);

// ---------- флешка: штекер вниз (−Y), край штекера в y = 0 ----------
export function buildFlash({ look, name }) {
  const shell = roundedRect(0.12, 0.045, 0.004); shell.holes.push(roundedRect(0.108, 0.033, 0.003, 0, 0, THREE.Path));
  const g = group(at(extrude(shell, 0.12, MAT.nickel), 0, 0, 0, -H), box(0.1, 0.11, 0.014, std(0xe8e8e8, 0.6), 0, 0.06, -0.008));
  g.add(rbox(0.19, 0.4, 0.085, 0.03, grain(look.color, 0.4, 0.05, 0.25), 0, 0.31, 0), rbox(0.13, 0.03, 0.09, 0.01, MAT.steel, 0, 0.47, 0));
  g.add(at(label(0.15, 0.26, [{ t: 'ОС', size: 64, y: 60, x: 75, align: 'center', color: '#fff', weight: 800 }, { t: '16 ГБ', size: 34, y: 130, x: 75, align: 'center', color: '#fff' }], { w: 150, h: 260 }), 0, 0.3, 0.0435));
  return bake(g);
}

// ---------- кабели ----------
const WIRES = { c24: [12, 2], ceps: [4, 2], cpcie: [4, 2], cpcie16: [6, 2], cfp: [4, 1], cfan: [4, 1], hdmi: [1, 1], mains: [1, 1] };
const cableMat = (kind, i) => (kind === 'cfp' || kind === 'cfan' ? WIRE_COLORS[i % 4] : kind === 'hdmi' || kind === 'mains' ? MAT.rubber : MAT.sleeve);
const WIRE_COLORS = [0x16181b, 0xa33a3a, 0x3f6f9e, 0xc9ced3].map((c) => std(c, 0.6));

function plug(kind) {
  // Вилка: сторона контактов смотрит в −Z, провода выходят из +Z.
  const g = group();
  if (kind === 'hdmi') g.add(rbox(0.2, 0.09, 0.22, 0.02, MAT.plastic, 0, 0, 0.13), box(0.14, 0.045, 0.06, MAT.gold, 0, 0, 0), cyl(0.05, 0.12, MAT.rubber, 0, 0, 0.28, 'z', 14, 0.035));
  else if (kind === 'mains') g.add(rbox(0.23, 0.16, 0.26, 0.025, MAT.plastic, 0, 0, 0.12), cyl(0.07, 0.14, MAT.rubber, 0, 0, 0.3, 'z', 14, 0.045));
  else {
    const [n, m] = WIRES[kind], p = kind === 'cfp' || kind === 'cfan' ? 0.03 : 0.042, w = n * p + 0.012, h = m * p + 0.012;
    g.add(rbox(w, h, 0.17, 0.008, MAT.slot, 0, 0, 0.085));
    if (m === 2) {
      g.add(rbox(Math.max(0.06, w * 0.16), 0.018, 0.13, 0.005, MAT.slot, 0, h / 2 + 0.014, 0.08));
      for (let i = 1; i < n; i++) g.add(box(0.004, h + 0.002, 0.15, MAT.matte, -w / 2 + 0.006 + i * p, 0, 0.08));
    }
  }
  return g;
}

// Моток на столе.
export function buildCoil(kind) {
  const big = kind === 'c24', cord = kind === 'mains' || kind === 'hdmi';
  const g = group(), R = big ? 0.42 : cord ? 0.4 : 0.32, r = big ? 0.055 : cord ? 0.036 : kind === 'cfp' ? 0.02 : 0.038;
  const strands = big ? 5 : cord ? 1 : 3, pts = [];
  for (let i = 0; i <= 70; i++) { const k = i / 70, a = k * 2.35 * Math.PI * 2; pts.push([a, R - k * 0.09, r + k * r * 2.2]); }
  for (let s = 0; s < strands; s++) {
    const o = (s / strands) * Math.PI * 2, rr = strands > 1 ? r * 0.62 : 0;
    g.add(tube(pts.map(([a, q, y]) => { const t = a * 1.5 + o; return [Math.cos(a) * (q + Math.cos(t) * rr), y + Math.sin(t) * rr * 0.8, Math.sin(a) * (q + Math.cos(t) * rr)]; }), strands > 1 ? r * 0.56 : r, cableMat(kind, s), 150, 8));
  }
  const strap = at(rbox(0.16, r * 7, 0.03, 0.01, MAT.rubber), R - 0.04, r * 2.4, 0, 0, H);
  g.add(strap);
  for (const [i, d] of [[0, -1], [70, 1]]) {
    const [a, q, y] = pts[i], pl = plug(kind);
    pl.position.set(Math.cos(a) * q - Math.sin(a) * 0.17 * d, y + 0.03, Math.sin(a) * q + Math.cos(a) * 0.17 * d);
    pl.rotation.y = -a + (d > 0 ? Math.PI : 0);
    g.add(pl);
  }
  return bake(g);
}

// Проложенный кабель. pts — путь к разъёму, dir — куда втыкается вилка, up — ориентация вилки.
export function buildRun({ kind, pts, dir, up, spread }) {
  const g = group(), tubes = [], [n, m] = WIRES[kind];
  const z = V(...dir).negate().normalize(), y = V(...up).normalize(), x = V().crossVectors(y, z);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  const thick = kind === 'hdmi' ? 0.032 : kind === 'mains' ? 0.042 : n === 4 && m === 1 ? 0.0095 : 0.0185;
  const pw = m === 1 && n > 1 ? 0.03 : 0.042, sp = spread ? V(...spread).normalize() : x;
  const r = rng(n * 7 + m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = (i - (n - 1) / 2) * pw, b = (j - (m - 1) / 2) * pw, last = pts.length - 1;
    const path = pts.map(([px, py, pz], k) => {
      const e = k / last, o = V(px, py, pz), wob = k > 0 && k < last ? (r() - 0.5) * 0.02 : 0;
      return o.addScaledVector(sp.clone().lerp(x, e), a * (e < 1 ? 1.12 : 1) + wob).addScaledVector(y, b * e + wob).addScaledVector(z, b * (1 - e)).toArray();
    });
    const t = tube(path, thick, cableMat(kind, i), kind === 'hdmi' || kind === 'mains' ? 70 : 34, 7);
    t.castShadow = t.receiveShadow = true;
    tubes.push(t);
  }
  const p = bake(group(plug(kind)));
  p.quaternion.copy(q);
  const end = V(...pts[pts.length - 1]).addScaledVector(V(...dir), 0.17 + (kind === 'hdmi' || kind === 'mains' ? 0.1 : 0));
  p.position.copy(end);
  g.add(...tubes, p);
  g.userData = { tubes, plug: p, end, dir: V(...dir).normalize() };
  g.visible = false;
  return g;
}
export function setRun(run, grow, seat) {
  const u = run.userData;
  for (const t of u.tubes) { const c = t.geometry.index.count; t.geometry.setDrawRange(0, Math.floor(c * grow / 42) * 42); }
  u.plug.visible = grow >= 0.98;
  u.plug.position.copy(u.end).addScaledVector(u.dir, -0.09 * (1 - seat));
}

// ---------- монитор, клавиатура, мышь ----------
export function buildMonitor(screenTexture) {
  const g = group(
    rbox(1.5, 0.035, 0.9, 0.015, MAT.dark, 0, 0.02, -0.12), at(rbox(0.3, 1.35, 0.06, 0.02, MAT.dark), 0, 0.68, -0.24, 0.05),
    rbox(4.1, 2.42, 0.07, 0.025, MAT.plastic, 0, 2.05, 0), rbox(2.6, 1.3, 0.12, 0.05, MAT.plastic, 0, 1.95, -0.08), rbox(0.5, 0.012, 0.01, 0.004, MAT.steel, 0, 0.87, 0.037),
  );
  const screen = dyn(mesh(new THREE.PlaneGeometry(4.0, 2.25), new THREE.MeshBasicMaterial({ map: screenTexture }), 0, 2.09, 0.0365));
  g.add(screen);
  bake(g);
  screen.castShadow = false;
  g.userData.screen = screen;
  return g;
}

export function buildWorld() {
  const g = group();
  const wood = woodTexture(); wood.repeat.set(3.2, 3.4);
  const desk = mesh(new THREE.BoxGeometry(34, 0.5, 26), std(0xffffff, 0.5, 0, { map: wood, bumpMap: wood, bumpScale: 1.2 }), 0, -0.295, 6.4);
  const mw = 15, mh = 9, mg = new THREE.ExtrudeGeometry(roundedRect(mw, mh, 0.3), { depth: 0.035, bevelEnabled: false, curveSegments: 10 });
  const uv = mg.attributes.uv, p = mg.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / mw + 0.5, p.getY(i) / mh + 0.5);
  mg.rotateX(-H);
  const mat = mesh(mg, std(0xffffff, 0.86, 0, { map: matTexture(mw, mh) }), -1.1, -0.04, 1.75);

  // стена с перфопанелью и инструментом
  const wall = mesh(new THREE.PlaneGeometry(70, 26), grain(0x59646d, 0.92, 0, 0.7), 0, 9, -6.4);
  const [pc, pg] = makeCanvas(64, 64);
  pg.fillStyle = '#39434b'; pg.fillRect(0, 0, 64, 64); pg.fillStyle = '#161b1f'; pg.beginPath(); pg.arc(32, 32, 7, 0, 7); pg.fill();
  const pt = toTexture(pc); pt.wrapS = pt.wrapT = THREE.RepeatWrapping; pt.repeat.set(26, 12);
  const peg = group(mesh(new THREE.BoxGeometry(9.2, 4.2, 0.08), std(0xffffff, 0.75, 0.05, { map: pt }), 1.2, 6.2, -6.32));
  const hook = (x, y) => peg.add(cyl(0.03, 0.24, MAT.steel, x, y, -6.2, 'z', 8));
  // моток проводов, катушка изоленты, кисть, пассатижи
  for (const [x, c] of [[-1.7, 0xa33a3a], [-0.7, 0x2d62a8]]) {
    hook(x, 7.35);
    peg.add(at(mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 40), std(c, 0.6)), x, 6.98, -6.2), at(mesh(new THREE.TorusGeometry(0.31, 0.045, 8, 40), std(c, 0.6)), x + 0.02, 7.0, -6.14));
  }
  for (const [x, c] of [[0.5, 0xffb23e], [1.05, 0x1d2023], [1.6, 0xe4e7ea]]) { hook(x, 7.3); peg.add(at(mesh(new THREE.TorusGeometry(0.17, 0.08, 10, 36), std(c, 0.45)), x, 7.14, -6.17)); }
  for (let i = 0; i < 5; i++) {
    const x = 2.7 + i * 0.42, c = [0xe9962a, 0xe9962a, 0x2f7d5b, 0x2f7d5b, 0xa33a3a][i], s = 1 - i * 0.09;
    peg.add(at(lathe([[0, 0], [0.08, 0.02], [0.1, 0.3], [0.07, 0.62], [0.05, 0.7], [0, 0.7]], std(c, 0.4), 14), x, 6.75, -6.18), cyl(0.024, 1.1 * s, MAT.nickel, x, 6.75 - 0.55 * s, -6.18, 'y', 8));
  }
  peg.add(rbox(2.4, 0.06, 0.24, 0.01, MAT.steel, 3.55, 6.78, -6.18));

  // клавиатура и мышь
  const kb = group(rbox(2.9, 0.09, 1.0, 0.03, MAT.plastic, 0, 0.05, 0));
  const keys = new THREE.InstancedMesh(new THREE.BoxGeometry(0.155, 0.06, 0.155), grain(0x2a2e33, 0.6, 0, 0.3), 75), m = new THREE.Matrix4();
  for (let i = 0; i < 75; i++) keys.setMatrixAt(i, m.makeTranslation(-1.29 + (i % 15) * 0.184, 0.115, -0.37 + Math.floor(i / 15) * 0.184));
  kb.add(keys);
  at(kb, 8.1, 0.02, 2.0, 0.03, -0.28);
  const mouse = mesh(new THREE.SphereGeometry(0.3, 28, 18, 0, Math.PI * 2, 0, H), MAT.plastic); mouse.scale.set(0.72, 0.62, 1.15);
  g.add(desk, mat, wall, peg, kb, group(at(mouse, 10.2, -0.04, 2.7, 0, -0.3)));
  mouse.scale.set(0.72, 0.62, 1.15);

  // подложка под плату и лоток для процессора
  g.add(rbox(2.95, 0.1, 3.0, 0.04, MAT.foam, -0.07, 0.045, 3.5), rbox(0.72, 0.05, 0.72, 0.03, MAT.foam, -2.45, 0.02, 2.55));
  // чашка с винтами
  const dish = group(lathe([[0, 0], [0.42, 0], [0.5, 0.14], [0.47, 0.14], [0.4, 0.03], [0, 0.03]], MAT.dark, 40)), r = rng(4);
  for (let i = 0; i < 16; i++) { const a = r() * 7, q = r() * 0.3; dish.add(at(makeScrew(0.045, 0.14, i % 3 ? MAT.steel : MAT.dark), Math.cos(a) * q, 0.07 + r() * 0.05, Math.sin(a) * q, r() * 3, r() * 3, r() * 3)); }
  g.add(at(dish, 2.45, 0, 5.35));
  bake(g);
  return g;
}
