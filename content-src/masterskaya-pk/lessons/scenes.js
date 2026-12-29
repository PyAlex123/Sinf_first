// Сцены уроков: что стоит на столе и на что можно нажать. Цель (target) — имя, рамка вокруг детали и ракурс.
import * as THREE from 'three';
import { V } from '../js/kit.js';
import * as M from '../js/models.js';
import { addDevices, deskView, wide, PORTS, REAR_VIEW } from './devices.js';

export const CART = { case: 'case-rgb', mobo: 'mobo-v-pro', cpu: 'cpu-v7', cooler: 'cooler-rgb', paste: 'paste-pro', ram: 'ram-5-32', ssd: 'ssd-1000', gpu: 'gpu-90', psu: 'psu-850', os: 'os-altair' };
export const BENCH_TASKS = ['cpu', 'ram', 'ssd', 'paste', 'cooler'];
export const CASE_TASKS = ['psu', 'mobo', 'c24', 'ceps', 'cfp', 'gpu', 'cpcie'];
export const NAMES = {
  cpu: 'процессор', ram: 'оперативная память', ssd: 'SSD-накопитель', cooler: 'кулер', psu: 'блок питания', mobo: 'материнская плата', gpu: 'видеокарта', paste: 'термопаста', case: 'корпус', flash: 'флешка',
  fans: 'вентиляторы корпуса', c24: 'кабель питания платы', ceps: 'кабель питания процессора',
  unit: 'системный блок', monitor: 'монитор', keyboard: 'клавиатура', mouse: 'мышь', printer: 'принтер', headphones: 'наушники', speakers: 'колонка', mic: 'микрофон', webcam: 'веб-камера', router: 'роутер', printer3d: '3D-принтер',
  usb: 'порт USB', lan: 'сетевой порт', green: 'выход звука', pink: 'разъём микрофона', video: 'видеовыход видеокарты', inlet: 'вход питания', socket: 'сокет процессора', dimm: 'слоты памяти', m2: 'слот M.2', pcie: 'слот PCIe x16', atx: 'разъём питания платы', eps: 'разъём питания процессора', button: 'кнопка питания',
};

const inCase = (p, dist, az = 0.12, pol = 1.3) => ({ frame: 'case', p, dist, az, pol, rot: 0 });
const onBoard = ([x, y], z = 0.1) => [M.BOARD.x + x, M.BOARD.y + y, M.BOARD.z + z];

export function makeScenes(W) {
  let key = null, helpers = [];
  const clear = () => { helpers.forEach((h) => { h.removeFromParent(); h.geometry.dispose(); h.material.dispose(); }); helpers = []; };
  const helper = (parent, c, s, id) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshBasicMaterial({ color: 0xffb23e, transparent: true, opacity: 0.28, depthTest: false, depthWrite: false, fog: false }));
    m.position.set(...c); m.renderOrder = 20; m.visible = false; m.userData.target = id; m.userData.volume = s[0] * s[1] * s[2];
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffb23e, transparent: true, depthTest: false, fog: false })));
    parent.add(m); helpers.push(m); return m;
  };
  const around = (objs, id, pad = 0.06) => objs.map((o) => { o.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(o), s = b.getSize(V()).addScalar(pad), c = b.getCenter(V()); return helper(W.scene, c.toArray(), s.toArray(), id); });

  const hideRest = (B) => B.movable.forEach((o) => { const t = o.userData.task; if (t && !t.done && !B.tasks.includes(t)) o.visible = false; });
  const start = (cart, done, opt) => { clear(); W.state.mistakes = 0; W.startBuild(cart, done, { quiet: true, ...opt }); hideRest(W.build); W.touch(6); };

  const SCENES = {
    // детали разложены на столе
    table(B) {
      const t = {}, add = (id, objs) => { t[id] = { boxes: around(objs, id), lift: objs[0] }; };
      for (const id of ['cpu', 'ram', 'ssd', 'paste', 'psu', 'mobo', 'gpu', 'flash']) add(id, B.byId[id].items);
      t.case = { boxes: [helper(B.pc, [0, 2.4, -0.1], [4.6, 4.8, 2.4], 'case')] };
      return t;
    },
    // собранный компьютер без стекла
    inside(B) {
      const p = B.pc, len = B.items.gpu.look?.len ?? 0, box = (id, c, s, view) => ({ boxes: [helper(p, c, s, id)], view });
      return {
        cooler: box('cooler', onBoard(M.SOCKET, 0.7), [1.3, 1.35, 1.2], inCase([-0.8, 3.4, 0], 6)),
        ram: box('ram', onBoard([0.83, 0.5], 0.35), [0.5, 1.5, 0.6], inCase([0.1, 3.4, -0.4], 5, 0.35)),
        ssd: box('ssd', onBoard(M.M2, 0.1), [0.95, 0.3, 0.14], inCase([-0.6, 2.8, -0.6], 4.2, 0.2, 1.15)),
        gpu: box('gpu', [M.GPU_AT.x + len / 2, M.GPU_AT.y - 0.12, M.GPU_AT.z + 0.6], [len + 0.1, 0.55, 1.35], inCase([-0.6, 2.3, 0], 6.4, 0.2, 1.2)),
        psu: box('psu', M.PSU_AT.toArray(), [1.65, 0.9, 1.55], inCase([-1.2, 1.0, 0.4], 6, -0.1, 1.2)),
        mobo: box('mobo', [M.BOARD.x, M.BOARD.y, M.BOARD.z], [2.5, 2.7, 0.08], inCase([-0.6, 2.9, -0.4], 7.4)),
        fans: { boxes: [helper(p, [2.0, 2.75, 0.02], [0.32, 3.1, 1.5], 'fans'), helper(p, [-2.06, 3.62, 0.36], [0.3, 1.25, 1.25], 'fans')], view: inCase([0.4, 2.7, 0], 9.5, -0.1) },
        c24: box('c24', onBoard(M.HEAD.atx, 0.22), [0.3, 0.75, 0.45], inCase([0.4, 3.3, -0.6], 4.8, 0.4)),
        ceps: box('ceps', onBoard(M.HEAD.eps, 0.2), [0.35, 0.4, 0.45], inCase([-1.25, 4.05, -0.5], 4.4, -0.1, 1.42)),
        button: box('button', [M.POWER_BTN.x, M.POWER_BTN.y, M.POWER_BTN.z], [0.3, 0.1, 0.3], inCase([1.5, 4.7, 0.5], 5.6, 0.22, 0.95)),
      };
    },
    // материнская плата крупно: разъёмы
    board(B) {
      const b = B.mobo, box = (id, x, y, s, z = 0.12) => ({ boxes: [helper(b, [x, y, z], s, id)] });
      return {
        socket: box('socket', ...M.SOCKET, [0.7, 0.72, 0.14]), dimm: box('dimm', 0.83, M.DIMM_Y, [0.5, 1.56, 0.3]), m2: box('m2', ...M.M2, [0.98, 0.28, 0.1]), pcie: box('pcie', ...M.PCIE, [1.55, 0.16, 0.18]),
        atx: box('atx', ...M.HEAD.atx, [0.18, 0.62, 0.24]), eps: box('eps', ...M.HEAD.eps, [0.3, 0.2, 0.24]),
      };
    },
    // рабочее место: всё снаружи
    desk(B) {
      const d = B.device, t = { unit: { boxes: [helper(B.pc, [0, 2.4, -0.1], [4.6, 4.8, 2.4], 'unit')] }, monitor: { boxes: around([W.monitor], 'monitor') } };
      t.keyboard = { boxes: [helper(W.scene, [8.1, 0.1, 2.0], [3.2, 0.35, 1.7], 'keyboard')] };
      t.mouse = { boxes: [helper(W.scene, [10.2, 0.12, 2.7], [0.65, 0.45, 0.9], 'mouse')] };
      for (const [id, o] of Object.entries(d)) t[id === 'lan' ? 'router' : id] = { boxes: around([o], id === 'lan' ? 'router' : id) };
      return t;
    },
    // задняя стенка: порты
    rear(B) {
      const p = B.pc, port = (id, keys) => ({ boxes: keys.map((k) => helper(p, PORTS[k].at.clone().add(V(-0.05, 0, 0)).toArray(), PORTS[k].size, id)) }), slot = (id, s) => ({ boxes: [helper(p, s.center.toArray(), [0.14, s.size[1] + 0.04, s.size[2] + 0.04], id)] });
      return { usb: port('usb', Object.keys(PORTS).filter((k) => k.startsWith('usb'))), lan: port('lan', ['lan']), green: port('green', ['green']), pink: port('pink', ['pink']), video: slot('video', B.slots.hdmi), inlet: slot('inlet', B.slots.mains) };
    },
  };
  const VIEWS = {
    table: () => wide(W, V(-0.4, 1.45, 1.8), 15.6, 1.7, 0, 1.02),
    inside: () => { W.turnCase(0); W.look(V(-0.1, 2.2, -0.6), 11.5 * Math.min(1.9, Math.max(1, 1.3 / W.aspect)), 0.12, 1.28); },
    board: () => W.focus({ frame: 'bench', p: [-0.1, 0.05, 0.1], dist: 6.4, pol: 0.5, az: 0 }),
    desk: () => deskView(W),
    rear: () => W.focus({ frame: 'case', p: [M.REAR, 2.5, -0.1], dist: 7.2, pol: 1.32, az: -0.14, rot: 1.22 }),
  };
  const ASSEMBLED = [...BENCH_TASKS, ...CASE_TASKS];

  let targets = {};
  function open(kind, { devices = [], power = false } = {}) {
    const id = `${kind}:${devices}`;
    W.state.lesson.view = VIEWS[kind];
    if (key !== id) {
      W.setMode('learn');
      if (kind === 'table' || kind === 'board') start(CART, [], { only: [] });
      else if (kind === 'inside') start(CART, ASSEMBLED, { only: [] });
      else start(CART, [...ASSEMBLED, 'panel'], { only: [], extend: (B) => { addDevices(B, W.scene, devices); B.movable.forEach((o) => { if (!o.userData.task?.done) o.visible = false; }); } });
      if (kind === 'table') W.build.movable.forEach((o) => { if (['cpu', 'ram', 'ssd', 'paste', 'psu', 'mobo', 'gpu', 'flash'].includes(o.userData.task.id)) o.visible = true; });
      if (kind === 'board') W.build.mobo.visible = true;
      if (kind !== 'table') W.build.byId.paste.obj.visible = false;
      targets = SCENES[kind](W.build); key = id;
    }
    W.state.power = power ? 1 : 0; W.state.powered = power;
    if (power) W.drawScreen('desktop', { lines: [['Процессор', '12 ядер'], ['Память', '32 ГБ'], ['Накопитель', '1 ТБ'], ['Графика', '16 ГБ']] });
    show(null); VIEWS[kind]();
    return targets;
  }
  const COLORS = { hint: 0xffb23e, good: 0x63dba1, bad: 0xff5a48 };
  function show(id, tone = 'hint') {
    helpers.forEach((h) => { h.visible = h.userData.target === id; h.material.color.setHex(COLORS[tone]); h.children[0].material.color.setHex(COLORS[tone]); });
    W.touch(1);
  }
  // Что под указателем: ближняя деталь, а среди перекрытых — самая маленькая.
  function pick(ray, ids, e) {
    const list = helpers.filter((h) => ids.includes(h.userData.target)), hits = ray.intersectObjects(list, false);
    if (hits.length) return hits.filter((h) => h.distance < hits[0].distance + 1.2).sort((a, b) => a.object.userData.volume - b.object.userData.volume)[0].object.userData.target;
    const best = list.map((h) => { const p = W.project(h.getWorldPosition(V()), V()); return [Math.hypot(p.x - e.clientX, p.y - e.clientY), h.userData.target]; }).sort((a, b) => a[0] - b[0])[0];
    return best && best[0] < 24 ? best[1] : null;
  }
  // метка платы стоит в углу, чтобы не закрывать другие детали
  const center = (id) => { const h = helpers.find((x) => x.userData.target === id); return h && (id === 'mobo' && h.parent !== W.scene ? h.localToWorld(V(1.17, -0.18, 0)) : h.getWorldPosition(V())); };
  return { open, show, pick, center, start, get targets() { return targets; }, reset() { clear(); key = null; targets = {}; }, REAR_VIEW };
}
