// Внешние устройства: модели на столе, порты задней панели и задачи «подключить кабель».
// Работает поверх сборки игры: добавляет в неё места, кабели и задачи, сама игра не меняется.
import * as THREE from 'three';
import { V, group, at, bake, box, rbox, cyl, tube, std, lathe, label, disposeTree, MAT } from '../js/kit.js';
import * as M from '../js/models.js';
import { CASE_POS } from '../js/steps.js';
import { ICONS } from '../js/icons.js';

const H = Math.PI / 2, UP = new THREE.Quaternion(), Z = V(0, 0, 1), X = V(1, 0, 0);

Object.assign(ICONS, {
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
  mouse: '<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 7v3"/>',
  printer: '<path d="M7 8V3h10v5M7 17H4a1.500 1.500 0 0 1-1.500-1.500v-5A2.500 2.500 0 0 1 5 8h14a2.500 2.500 0 0 1 2.500 2.500v5A1.500 1.500 0 0 1 20 17h-3"/><rect x="7" y="14" width="10" height="7"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="2.500" y="14" width="4.500" height="6" rx="1.500"/><rect x="17" y="14" width="4.500" height="6" rx="1.500"/>',
  speaker: '<rect x="6" y="2.500" width="12" height="19" rx="2"/><circle cx="12" cy="14.500" r="3.500"/><path d="M12 6.500h.01"/>',
  mic: '<rect x="9" y="2.500" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7"/>',
  webcam: '<circle cx="12" cy="10" r="7"/><circle cx="12" cy="10" r="2.500"/><path d="M7 21h10M12 17v4"/>',
  lan: '<rect x="9" y="2.500" width="6" height="5" rx="1"/><rect x="3" y="16.500" width="6" height="5" rx="1"/><rect x="15" y="16.500" width="6" height="5" rx="1"/><path d="M12 7.500V12M6 16.500V12h12v4.500"/>',
  monitor: '<rect x="2.500" y="4" width="19" height="12.500" rx="1.500"/><path d="M9 20.500h6M12 16.500v4"/>',
  printer3d: '<path d="M4 21V3h16v18zM4 7h16M12 7v4M10 11h4l-2 2.500z"/><path d="M8.500 18h7v-2.500h-7z"/>',
});

// ---------- модели ----------
const WHITE = std(0xdfe3e7, 0.5), GREY = std(0x8d969f, 0.5), PAPER = std(0xf6f6f2, 0.9), ORANGE = std(0xe9962a, 0.45), GREEN = std(0x55b56a, 0.45), PINK = std(0xe07f96, 0.45), BLUE = std(0x2d62a8, 0.5);
const MODELS = {
  printer: () => bake(group(
    rbox(2.3, 0.95, 1.6, 0.08, WHITE, 0, 0.5, 0), rbox(2.0, 0.12, 1.3, 0.04, GREY, 0, 1.0, -0.05), box(1.7, 0.2, 0.05, MAT.matte, 0, 0.42, 0.79),
    at(box(1.45, 0.02, 1.0, PAPER), 0, 0.36, 1.05, 0.1), at(box(1.45, 1.0, 0.03, PAPER), 0, 1.4, -0.62, -0.25), rbox(0.5, 0.02, 0.24, 0.01, MAT.matte, 0.75, 1.07, 0.4), cyl(0.05, 0.03, GREEN, 0.38, 1.07, 0.4),
  )),
  headphones: () => bake(group(
    at(tube([[-0.62, 0, 0], [-0.6, 0.5, 0], [-0.32, 0.92, 0], [0, 1.02, 0], [0.32, 0.92, 0], [0.6, 0.5, 0], [0.62, 0, 0]], 0.06, MAT.plastic, 40), 0, 0.16, 0, -H),
    ...[-1, 1].flatMap((s) => [cyl(0.32, 0.2, MAT.rubber, s * 0.6, 0.3, 0.05, 'x', 32), cyl(0.27, 0.12, ORANGE, s * 0.74, 0.3, 0.05, 'x', 32)]),
  )),
  speaker: () => bake(group(rbox(0.85, 1.5, 0.8, 0.06, MAT.plastic, 0, 0.75, 0), cyl(0.3, 0.03, GREY, 0, 0.5, 0.4, 'z', 32), cyl(0.2, 0.04, MAT.matte, 0, 0.5, 0.41, 'z', 32), cyl(0.15, 0.03, GREY, 0, 1.12, 0.4, 'z', 24), cyl(0.08, 0.04, MAT.matte, 0, 1.12, 0.41, 'z', 24))),
  mic: () => bake(group(cyl(0.42, 0.06, MAT.dark, 0, 0.03, 0, 'y', 36), cyl(0.035, 1.0, MAT.dark, 0, 0.5, 0), at(group(cyl(0.17, 0.5, MAT.plastic, 0, 0.15, 0, 'y', 24, 0.19), at(lathe([[0.19, 0], [0.2, 0.1], [0.15, 0.25], [0, 0.31]], GREY, 24), 0, 0.4, 0)), 0, 0.98, 0, 0.35))),
  webcam: () => bake(group(rbox(0.9, 0.34, 0.3, 0.14, MAT.plastic, 0, 0.25, 0), cyl(0.12, 0.05, GREY, 0, 0.25, 0.15, 'z', 28), cyl(0.08, 0.06, MAT.matte, 0, 0.25, 0.16, 'z', 28), rbox(0.4, 0.1, 0.3, 0.03, MAT.plastic, 0, 0.05, -0.02), cyl(0.02, 0.02, GREEN, 0.3, 0.25, 0.15, 'z', 12))),
  router: () => bake(group(rbox(1.7, 0.24, 1.1, 0.07, WHITE, 0, 0.16, 0), ...[-0.7, 0, 0.7].map((x) => cyl(0.045, 1.2, GREY, x, 0.78, -0.48)), ...[-0.45, -0.25, -0.05, 0.15].map((x) => cyl(0.025, 0.02, GREEN, x, 0.29, 0.35)))),
  printer3d: () => bake(group(
    rbox(1.9, 0.22, 1.7, 0.05, MAT.dark, 0, 0.12, 0), box(0.1, 2.1, 0.1, MAT.alu, -0.85, 1.2, 0), box(0.1, 2.1, 0.1, MAT.alu, 0.85, 1.2, 0), box(1.8, 0.1, 0.1, MAT.alu, 0, 2.25, 0), box(1.7, 0.08, 0.08, MAT.steel, 0, 1.45, 0),
    rbox(0.32, 0.34, 0.26, 0.04, ORANGE, -0.1, 1.4, 0.1), cyl(0.02, 0.14, MAT.copper, -0.1, 1.18, 0.1, 'y', 12, 0.05), rbox(1.3, 0.05, 1.2, 0.01, GREY, 0, 0.36, 0),
    box(0.55, 0.36, 0.5, ORANGE, -0.05, 0.56, 0.1), at(cyl(0.3, 0.2, ORANGE, 0, 0, 0, 'z', 32), 0.45, 2.55, 0),
  )),
  keyboard: () => {
    const g = group(rbox(2.9, 0.09, 1.0, 0.03, MAT.plastic, 0, 0.05, 0)), k = std(0x3a4047, 0.6);
    for (let i = 0; i < 75; i++) g.add(box(0.155, 0.06, 0.155, k, -1.29 + (i % 15) * 0.184, 0.115, -0.37 + Math.floor(i / 15) * 0.184));
    return bake(g);
  },
  mouse: () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 18, 0, Math.PI * 2, 0, H), std(0x3a4047, 0.5)); m.scale.set(0.72, 0.62, 1.15); return bake(group(m, box(0.03, 0.06, 0.1, GREY, 0, 0.18, -0.14))); },
  monitor: () => bake(group(rbox(1.5, 0.05, 0.9, 0.015, MAT.dark, 0, 0.02, -0.12), rbox(0.3, 1.0, 0.08, 0.02, MAT.dark, 0, 0.5, -0.14), rbox(4.1, 2.42, 0.09, 0.025, MAT.plastic, 0, 2.05, 0), box(3.9, 2.2, 0.01, std(0x3f86c9, 0.4, 0, { emissive: 0x2a6098, emissiveIntensity: 0.6 }), 0, 2.07, 0.05))),
};
export const buildDevice = (id) => MODELS[id]();

// ---------- порты платы (координаты с рисунка задней панели) ----------
const io = (cx, cy) => V(M.BOARD.x + M.BOARD_PORT[0], M.BOARD.y + 0.68 + (0.5 - cy / 800) * 1.25, M.BOARD.z + 0.29 + (cx / 320 - 0.5) * 0.5);
const USB = [[250, 345], [250, 397], [90, 468], [230, 468], [90, 520], [230, 520], [90, 45], [230, 45], [90, 97], [230, 97]];
export const PORTS = {
  ...Object.fromEntries(USB.map(([x, y], i) => [`usb${i + 1}`, { title: 'порт USB', at: io(x, y), size: [0.12, 0.062, 0.175] }])),
  lan: { title: 'сетевой порт', at: io(115, 370), size: [0.12, 0.165, 0.185] },
  green: { title: 'зелёный разъём: выход звука', at: io(80, 610), size: [0.12, 0.12, 0.12] },
  pink: { title: 'розовый разъём: микрофон', at: io(200, 610), size: [0.12, 0.12, 0.12] },
  blue: { title: 'голубой разъём: линейный вход звука', at: io(80, 700), size: [0.12, 0.12, 0.12] },
};

const plug = (kind) => {
  const g = group();   // контакты смотрят в −Z, провод выходит из +Z
  if (kind === 'usb') g.add(box(0.12, 0.045, 0.14, MAT.nickel, 0, 0, 0.02), box(0.1, 0.014, 0.142, BLUE, 0, 0.012, 0.0195), rbox(0.15, 0.075, 0.2, 0.015, MAT.plastic, 0, 0, 0.18));
  else if (kind === 'lan') g.add(rbox(0.13, 0.1, 0.2, 0.01, std(0xc8d4dc, 0.25), 0, 0, 0.08), box(0.1, 0.02, 0.04, MAT.gold, 0, -0.045, -0.005), at(box(0.05, 0.012, 0.16, WHITE), 0, 0.065, 0.09, 0.15), rbox(0.11, 0.08, 0.14, 0.02, BLUE, 0, 0, 0.24));
  else g.add(cyl(0.02, 0.16, MAT.nickel, 0, 0, 0.02, 'z', 16), cyl(0.045, 0.2, kind === 'pink' ? PINK : GREEN, 0, 0, 0.19, 'z', 20, 0.035));
  return g;
};
const wire = (kind) => (kind === 'lan' ? BLUE : MAT.rubber);

function buildCord(kind) {
  const pts = [];
  for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 4.2; pts.push([Math.cos(a) * 0.34, 0.04 + i * 0.0012, Math.sin(a) * 0.34]); }
  pts.push([0.34, 0.12, 0.5], [0.2, 0.13, 0.72]);
  return bake(group(tube(pts, 0.032, wire(kind), 180, 8), at(plug(kind), 0.13, 0.13, 1.12, 0, 0.12 + Math.PI)));
}

// Проложенный кабель от устройства к порту; aim меняет порт до установки.
function buildCable(pc, kind, from, lane) {
  const g = group(), p = bake(group(plug(kind))), src = V(...from).sub(CASE_POS);
  p.rotation.y = -H; p.rotation.z = 0;                       // −Z вилки → +X корпуса
  let t = null;
  const right = src.x > 0, zb = -1.75 - lane * 0.07;
  g.add(p); pc.add(g); g.visible = false;
  g.userData = {
    dir: X.clone(), end: V(),
    aim(port) {
      const tip = port.clone(); this.end.copy(tip).add(V(-0.02, 0, 0));
      if (t) { t.removeFromParent(); t.geometry.dispose(); }
      const tail = tip.x - 0.32, out = -2.75 - lane * 0.06;
      const way = right ? [[src.x, src.y, src.z], [src.x * 0.7 + 0.8, 0.05, (src.z + zb) / 2 - 0.3], [2.6, 0.05, zb], [-2.2, 0.05, zb], [out - 0.25, 0.08, zb + 0.5]] : [[src.x, src.y, src.z], [(src.x + out) / 2, 0.05, src.z - 0.3], [out - 0.3, 0.08, -0.5]];
      t = tube([...way, [out, tip.y * 0.55, tip.z - 0.05], [out + 0.12, tip.y - 0.04, tip.z], [tail, tip.y, tip.z]], kind === 'lan' ? 0.03 : 0.024, wire(kind), 110, 7);
      t.castShadow = true; g.add(t);
    },
    set(grow, seat) { g.visible = grow > 0; if (t) t.geometry.setDrawRange(0, Math.floor(t.geometry.index.count * grow / 42) * 42); p.visible = grow >= 0.98; p.position.copy(this.end).addScaledVector(X, -0.1 * (1 - seat)); },
  };
  return g;
}

// ---------- устройства ----------
const anyUsb = Object.keys(PORTS).filter((k) => k.startsWith('usb'));
export const DEVICES = {
  keyboard: { title: 'Клавиатура', plug: 'usb', ports: anyUsb, pos: null, from: [8.0, 0.08, 1.5], easy: 'Штекер USB плоский. Найди такой же прямоугольный порт.', text: 'Вставьте штекер в любой порт USB.', desc: 'Устройство ввода: передаёт в компьютер буквы, цифры и команды.' },
  mouse: { title: 'Мышь', plug: 'usb', ports: anyUsb, first: 1, from: [10.2, 0.08, 2.35], easy: 'У мыши тоже штекер USB. Вставь его рядом с клавиатурой.', text: 'Вставьте штекер в свободный порт USB.', desc: 'Устройство ввода: двигает указатель и нажимает кнопки на экране.' },
  headphones: { title: 'Наушники', icon: 'headphones', plug: 'green', ports: ['green'], model: 'headphones', pos: [3.9, 0, 2.7, 0.5], from: [3.6, 0.1, 2.3], easy: 'Штекер зелёный и круглый. Разъём такого же цвета.', text: 'Вставьте зелёный штекер в зелёный разъём: это выход звука.', desc: 'Устройство вывода: через него мы слышим звук.' },
  speakers: { title: 'Колонки', icon: 'speaker', plug: 'green', ports: ['green'], model: 'speaker', pos: [4.6, 0, -0.9, 0.1], from: [4.6, 0.1, -1.3], easy: 'Зелёный штекер ставим в зелёный разъём.', text: 'Вставьте зелёный штекер в выход звука.', desc: 'Устройство вывода звука.' },
  mic: { title: 'Микрофон', icon: 'mic', plug: 'pink', ports: ['pink'], model: 'mic', pos: [5.3, 0, 2.3, -0.4], from: [5.3, 0.06, 1.9], easy: 'Розовый штекер ставим в розовый разъём.', text: 'Вставьте розовый штекер в розовый разъём.', desc: 'Устройство ввода: превращает голос в сигнал для компьютера.' },
  printer: { title: 'Принтер', icon: 'printer', plug: 'usb', ports: anyUsb, first: 2, model: 'printer', pos: [-5.3, 0, 0.9, 0.35], from: [-5.0, 0.2, 0.1], easy: 'Принтер тоже подключают по USB.', text: 'Вставьте штекер в свободный порт USB.', desc: 'Устройство вывода: печатает тексты и картинки на бумаге.' },
  webcam: { title: 'Веб-камера', icon: 'webcam', plug: 'usb', ports: anyUsb, first: 3, model: 'webcam', pos: [2.9, 0, 1.6, 0.2], from: [2.9, 0.08, 1.3], easy: 'Камере нужен порт USB.', text: 'Вставьте штекер в свободный порт USB.', desc: 'Устройство ввода: передаёт в компьютер изображение.' },
  printer3d: { title: '3D-принтер', icon: 'printer3d', plug: 'usb', ports: anyUsb, first: 4, model: 'printer3d', pos: [-5.2, 0, 3.7, 0.4], from: [-4.9, 0.12, 2.9], text: 'Вставьте штекер в свободный порт USB.', desc: 'Устройство вывода: печатает объёмные модели из пластика.' },
  lan: { title: 'Кабель интернета', icon: 'lan', plug: 'lan', ports: ['lan'], model: 'router', pos: [-6.6, 0, -2.6, 0.4], from: [-6.2, 0.15, -3.0], easy: 'Синий кабель от роутера. Его разъём почти квадратный.', text: 'Вставьте сетевой кабель от роутера в порт LAN до щелчка.', desc: 'Соединяет компьютер с роутером, а через него с интернетом.' },
};
Object.entries(DEVICES).forEach(([id, d]) => { d.icon ??= id; });

export const REAR_VIEW = { frame: 'case', p: [M.REAR, 3.5, -0.62], dist: 3.7, pol: 1.36, az: -0.16, rot: 1.22 };
// Весь стол в кадре. На узком экране камера отходит дальше, туман отодвигаем вместе с ней.
export function wide(W, target, dist, ratio, az, pol) {
  const k = Math.min(3.2, Math.max(1, ratio / W.aspect)), f = Math.max(1, k * dist / 26);
  W.scene.fog.near = 24 * f; W.scene.fog.far = 60 * f;
  W.turnCase(0); W.look(target, dist * k, az, pol);
}
export const deskView = (W) => wide(W, V(W.aspect < 1 ? 1.9 : 2.3, 1.5, 0.5), 18.5, 1.6, 0.1, W.aspect < 1 ? 0.95 : 1.1);

// Ставит модели на стол и возвращает задачи. ids: ключи DEVICES, а также 'hdmi', 'mains' (кабели самой игры) и 'on'.
export function addDevices(B, scene, ids, { easy = false } = {}) {
  const made = [], put = (obj, p, ry = 0) => { obj.position.set(...p); obj.rotation.y = ry; obj.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); scene.add(obj); made.push(obj); return obj; };
  const { pc } = B, slots = B.slots;
  B.device = {};
  for (const [id, p] of Object.entries(PORTS)) slots[id] = { id, zone: 'rear', parent: pc, title: p.title, center: p.at.clone().add(V(-0.05, 0, 0)), size: V(...p.size), filled: false };
  let n = 0;
  ids.forEach((id) => {
    const d = DEVICES[id];
    if (!d) return;
    if (d.model) { B.device[id] = put(MODELS[d.model](), d.pos.slice(0, 3), d.pos[3]); if (id === 'speakers') put(MODELS.speaker(), [10.1, 0, -2.6], -0.5); }
    if (B.byId[id]) return;
    const cord = buildCord(d.plug), lane = n++;
    cord.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(cord), size = b.getSize(V()), home = { p: V(-3.2 + (lane % 4) * 1.9, 0, 4.6 + Math.floor(lane / 4) * 1.0), q: UP.clone() };
    cord.userData.item = { obj: cord, home, center: b.getCenter(V()), present: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0.35, 0)), scale: THREE.MathUtils.clamp(0.95 / (size.length() / 2), 0.42, 2.4), steady: true };
    put(cord, home.p.toArray()); B.movable.push(cord);
    const run = buildCable(pc, d.plug, d.from, lane), first = d.ports[d.first ?? 0];
    run.userData.aim(PORTS[first].at);
    const seat = { type: 'hold', parent: pc, pos: V(), text: easy ? 'Нажми и держи, пока штекер не войдёт.' : 'Дожмите штекер до конца.', label: easy ? 'Нажать' : 'Дожать', tick: (k) => run.userData.set(1, k), view: REAR_VIEW, dur: 0.45, sound: 'usb' };
    const place = { type: 'place', obj: cord, run, slot: slots[first], text: easy ? d.easy : d.text, view: REAR_VIEW,
      accepts: (sid) => d.ports.includes(sid) && !slots[sid].filled,
      choose: (sid) => { place.slot = slots[sid]; run.userData.aim(PORTS[sid].at); seat.pos.copy(PORTS[sid].at).add(V(-0.12, 0, 0)); } };
    seat.pos.copy(PORTS[first].at).add(V(-0.12, 0, 0));
    const t = { id, icon: d.icon, name: d.title, title: d.title, stage: 'Внешние устройства', after: [], obj: cord, items: [cord], done: false, desc: d.desc, steps: [place, seat] };
    // если порт по умолчанию уже занят другим устройством, берём следующий свободный
    Object.defineProperty(t, 'ready', { value() { if (place.slot.filled) place.choose(d.ports.find((x) => !slots[x].filled)); } });
    cord.userData.task = t; B.byId[id] = t; B.tasks.push(t);
  });
  if (ids.includes('hdmi')) { const t = B.byId.hdmi; Object.assign(t, { title: 'Монитор', name: 'Кабель монитора', icon: 'monitor', stage: 'Внешние устройства', after: [] }); if (easy) { t.steps[0].text = 'Кабель монитора ставим в широкий разъём видеокарты.'; t.desc = 'Монитор показывает картинку. Это устройство вывода.'; } t.steps.forEach((s) => { s.view = { ...REAR_VIEW, p: [M.REAR, 2.6, -0.4], dist: 5.4 }; }); }
  if (ids.includes('mains')) { const t = B.byId.mains; Object.assign(t, { title: 'Питание', stage: 'Включение', after: ids.filter((x) => x !== 'mains' && x !== 'on'), why: 'Сначала подключаем все устройства, а питание последним.' }); if (easy) { t.steps[0].text = 'Кабель питания ставим внизу. Его подключаем последним!'; t.desc = 'Без электричества компьютер не включится.'; } }
  if (ids.includes('on')) {
    const p = B.byId.power, t = { id: 'on', icon: 'power', name: 'Кнопка питания', title: 'Кнопка питания', stage: 'Включение', after: ids.filter((x) => x !== 'on'), why: 'Сначала подключите все устройства.', desc: easy ? 'Всё подключено. Можно включать!' : 'Все устройства подключены, питание подано.', items: [], done: false, steps: [{ ...p.steps[0], text: easy ? 'Нажми кнопку на корпусе.' : 'Нажмите кнопку питания.' }] };
    B.byId.on = t; B.tasks.push(t);
  }
  const dispose = B.dispose;
  B.dispose = () => { dispose(); made.forEach(disposeTree); };
  // мотки, которые в этом занятии не нужны, убираем со стола
  return made;
}
