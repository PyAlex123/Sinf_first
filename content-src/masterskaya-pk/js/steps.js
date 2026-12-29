// Сценарий сборки: из корзины магазина создаёт детали и задачи в правильном порядке.
// Каждая задача — цепочка шагов: place (поставить), click (щёлкнуть), hold (дожать), screws (винты), paste (паста).
import * as THREE from 'three';
import { V, group, disposeTree, makeScrew, MAT } from './kit.js';
import * as M from './models.js';
import { itemById } from './catalog.js';

const H = Math.PI / 2;
const qE = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const qB = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(...x), V(...y), V(...z)));
const FLAT = qE(-H), UP = qE();
const RAM_FLAT = qB([1, 0, 0], [0, 0, -1], [0, 1, 0]), RAM_IN = qB([0, 1, 0], [0, 0, 1], [1, 0, 0]);
const Y = V(0, 1, 0);

export const CASE_POS = V(0, 0, -0.9);
export const BENCH = V(0, 0.1, 3.5);

// Ракурсы. frame: bench — координаты платы на столе, case — координаты корпуса; rot — поворот корпуса.
const bench = (x, y, z, dist, pol = 0.66, az = 0) => ({ frame: 'bench', p: [x, y, z], dist, pol, az });
const inCase = (x, y, z, dist, { az = 0.12, pol = 1.3, rot = 0 } = {}) => ({ frame: 'case', p: [x, y, z], dist, pol, az, rot });
const rear = (x, y, z, dist, pol = 1.3, az = -0.12) => inCase(x, y, z, dist, { rot: 1.22, az, pol });

export function createBuild(cart, scene) {
  const it = Object.fromEntries(Object.entries(cart).map(([k, id]) => [k, itemById[id]]));
  const hasGpu = !it.gpu.none, tower = it.cooler.look.type === 'tower', topH = it.cooler.height / 100;
  const objects = [], runs = [], movable = [];

  const put = (obj, p, q, present, extra = {}) => {
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(obj), size = b.getSize(V());
    obj.userData.item = { obj, home: { p, q }, present, center: b.getCenter(V()), scale: THREE.MathUtils.clamp(0.8 / (size.length() / 2), 0.42, 2.4), ...extra };
    obj.position.copy(p); obj.quaternion.copy(q);
    scene.add(obj); objects.push(obj); movable.push(obj);
    return obj;
  };

  const pc = M.buildCase(it.case.look);
  pc.position.copy(CASE_POS);
  scene.add(pc); objects.push(pc);

  const mobo = put(M.buildMobo(it.mobo), BENCH.clone(), FLAT, qE(0.1, 0, 0));
  const cpu = put(M.buildCPU(it.cpu), V(-2.45, 0.055, 2.55), UP, qE(H * 0.82), { steady: true });
  const { heatsink, fan } = M.buildCooler(it.cooler);
  put(heatsink, V(2.45, -0.004, 4.0), qE(0, -0.35, 0), qE(0.25, -0.8, 0));
  if (fan) put(fan, V(3.95, 0.125, 3.75), FLAT, qE(0, -0.4, 0));
  const ram = [0, 1].map((i) => put(M.buildRAM(it.ram, 0.05 + i * 0.15), V(2.5, 0.036, 2.35 + i * 0.55), RAM_FLAT, qE(0.12)));
  const ssd = put(M.buildSSD(it.ssd), V(-2.95, 0, 4.45), UP, qE(H * 0.8));
  const syringe = put(M.buildSyringe(it.paste), V(-1.98, 0.09, 3.75), qE(0, 0.08, H), qE(0, 0, 0.5));
  const psu = put(M.buildPSU(it.psu), V(5.05, 0.49, 2.35), qE(Math.PI), qE(Math.PI + 0.5));
  const gpu = hasGpu ? put(M.buildGPU(it.gpu), V(-6.75, 0.08, 4.6), qE(Math.PI), qE(-H + 0.45)) : null;
  const panel = put(M.buildPanel(it.case.look), V(-5.3, 2.22, -5.72), qE(-0.12), UP);
  const flash = put(M.buildFlash(it.os), V(-2.6, 0.045, 5.55), qE(H, 0, 0.9), qE(0.2, 0, Math.PI - 0.35));
  const COILS = { c24: [5.35, 4.15], ceps: [3.95, 5.25], cfp: [4.95, 5.4], hdmi: [-4.05, 5.45], mains: [-5.25, 5.45] };
  if (it.gpu.power) COILS.cpcie = [5.95, 5.25];
  const coil = Object.fromEntries(Object.entries(COILS).map(([k, [x, z]]) => [k, put(M.buildCoil(k === 'cpcie' && it.gpu.pins === 16 ? 'cpcie16' : k), V(x, 0, z), UP, qE(1.0))]));

  const blob = M.buildBlob(it.paste);
  blob.position.set(M.SOCKET[0], M.SOCKET[1], 0.114);
  blob.quaternion.copy(qE(H));
  mobo.add(blob);
  // объём пасты k: 1 — в самый раз
  const setBlob = (k) => { const r = 0.085 * Math.cbrt(Math.max(k, 0.0001)); blob.visible = k > 0.01; blob.scale.set(r, r * 0.42, r); };
  const setPlunger = (k) => { syringe.userData.plunger.position.y = -0.13 * k; };

  // ---------- крепёж ----------
  const screwSet = (parent, list, { r = 0.05, len = 0.16, thumb = false, mat, turns = 5 } = {}) => list.map(([pos, dir]) => {
    const pivot = group();
    pivot.position.set(...pos);
    pivot.quaternion.setFromUnitVectors(Y, V(...dir));
    const screw = makeScrew(r, len, mat, thumb);
    pivot.add(screw);
    pivot.visible = false;
    parent.add(pivot);
    const head = thumb ? r * 1.3 : r * 0.62, lift = len * 0.85;
    const s = { pivot, screw, head, r, k: 0, set(k) { s.k = k; screw.position.y = lift * (1 - k); screw.rotation.y = -k * Math.PI * 2 * turns; } };
    s.set(0);
    return s;
  });

  // ---------- кабели ----------
  const run = (parent, spec) => {
    const r = M.buildRun(spec);
    parent.add(r); runs.push(r);
    r.userData.set = (grow, seat) => { r.visible = grow > 0; M.setRun(r, grow, seat); };
    return r;
  };
  const B = M.BOARD, bx = (h) => B.x + h[0], by = (h) => B.y + h[1];
  const R = {};
  R.c24 = run(pc, { kind: 'c24', dir: [0, 0, -1], up: [1, 0, 0], spread: [0, -1, 0], pts: [[0.95, 3.37, -1.0], [0.95, 3.37, -0.62], [0.78, 3.37, -0.37], [0.53, 3.37, -0.36], [bx(M.HEAD.atx), by(M.HEAD.atx), -0.63]] });
  R.ceps = run(pc, { kind: 'ceps', dir: [0, 0, -1], up: [0, 1, 0], pts: [[-1.34, 4.5, -1.0], [-1.34, 4.52, -0.64], [-1.34, 4.42, -0.42], [-1.34, 4.25, -0.42], [bx(M.HEAD.eps), by(M.HEAD.eps), -0.63]] });
  R.cfp = run(pc, { kind: 'cfp', dir: [0, 0, -1], up: [0, 1, 0], pts: [[0.35, 1.1, -0.72], [0.33, 1.34, -0.6], [0.2, 1.55, -0.46], [0.1, 1.65, -0.48], [bx(M.HEAD.fp), by(M.HEAD.fp), -0.685]] });
  R.cfan = run(mobo, { kind: 'cfan', dir: [0, 0, -1], up: [0, 1, 0], pts: tower
    ? [[0.24, 1.06, topH - 1.1], [0.36, 1.19, topH - 1.07], [0.46, 1.24, 0.4], [...M.HEAD.fan, 0.245]]
    : [[0.2, 0.92, 0.5], [0.33, 1.08, 0.48], [0.45, 1.22, 0.4], [...M.HEAD.fan, 0.245]] });
  if (it.gpu.power) {
    const x = M.GPU_AT.x + it.gpu.look.len - 0.5, y = M.GPU_AT.y - 0.06;
    R.cpcie = run(pc, { kind: it.gpu.pins === 16 ? 'cpcie16' : 'cpcie', dir: [0, 0, -1], up: [0, 1, 0], pts: [[0.3, 1.1, 0.72], [0.3, 1.5, 0.74], [(x + 0.3) / 2, 1.95, 0.8], [x, 2.36, 0.74], [x, y, 0.48]] });
  }
  const port = hasGpu ? M.GPU_AT.clone().add(M.GPU_PORT) : V(B.x + M.BOARD_PORT[0], B.y + M.BOARD_PORT[1], B.z + M.BOARD_PORT[2]);
  R.hdmi = run(pc, { kind: 'hdmi', dir: [1, 0, 0], up: [0, 1, 0], pts: [[7.4, 0.5, -0.8], [6.9, 0.05, -1.6], [1.5, 0.045, -2.1], [-1.6, 0.045, -2.1], [-2.6, 0.07, -1.9], [-3.15, 0.4, -1.2], [-3.1, port.y * 0.6, -0.5], [-2.85, port.y - 0.03, port.z], [port.x - 0.27, port.y, port.z]] });
  const inlet = M.PSU_AT.clone().add(M.PSU_INLET);
  R.mains = run(pc, { kind: 'mains', dir: [1, 0, 0], up: [0, 1, 0], pts: [[9.5, 0.05, -3.6], [2, 0.05, -2.8], [-2.6, 0.05, -2.4], [-3.4, 0.05, -1.1], [-3.35, 0.12, -0.2], [-3.1, 0.5, 0.25], [-2.85, 0.79, inlet.z], [inlet.x - 0.27, inlet.y, inlet.z]] });

  // ---------- посадочные места (в экзамене подсвечиваются все свободные из той же зоны) ----------
  const S = {};
  const slot = (id, zone, parent, title, center, size, wrong) => { S[id] = { id, zone, parent, title, center: V(...center), size, wrong, filled: false }; };
  slot('socket', 'bench', mobo, 'сокет процессора', [...M.SOCKET, 0.1], [0.62, 0.62, 0.1]);
  M.DIMM_X.forEach((x, i) => slot(`dimm${i + 1}`, 'bench', mobo, 'слот оперативной памяти', [x, M.DIMM_Y, 0.17], [0.11, 1.5, 0.26],
    i % 2 ? null : 'Пару планок ставят через один слот — во 2-й и 4-й (A2 и B2), они светлее. Так включается двухканальный режим.'));
  slot('m2', 'bench', mobo, 'слот M.2 для SSD', [-0.03, M.M2[1], 0.1], [0.86, 0.26, 0.09]);
  slot('pcie', 'bench', mobo, 'слот PCIe для видеокарты', [...M.PCIE, 0.1], [1.5, 0.13, 0.13]);
  slot('cooler', 'bench', mobo, 'место кулера на процессоре', [...M.SOCKET, 0.2], [0.84, 0.84, 0.18]);
  slot('fan', 'bench', heatsink, 'место вентилятора на радиаторе', [0.385, topH - 0.68, 0], [0.26, 1.2, 1.2]);
  slot('cfan', 'bench', mobo, 'разъём CPU_FAN', [...M.HEAD.fan, 0.1], [0.18, 0.12, 0.14]);
  slot('psu', 'case', pc, 'отсек блока питания', M.PSU_AT.toArray(), [1.6, 0.86, 1.5]);
  slot('tray', 'case', pc, 'место материнской платы', [B.x, B.y, B.z + 0.06], [2.5, 2.7, 0.14]);
  slot('c24', 'case', pc, 'разъём питания платы, 24 контакта', [bx(M.HEAD.atx), by(M.HEAD.atx), -0.8], [0.17, 0.6, 0.2]);
  slot('ceps', 'case', pc, 'разъём питания процессора, 8 контактов', [bx(M.HEAD.eps), by(M.HEAD.eps), -0.8], [0.26, 0.16, 0.2]);
  slot('cfp', 'case', pc, 'колодка передней панели F_PANEL', [bx(M.HEAD.fp), by(M.HEAD.fp), -0.82], [0.32, 0.12, 0.16]);
  slot('gpu', 'case', pc, 'слот PCIe x16', [B.x + M.PCIE[0], B.y + M.PCIE[1], B.z + 0.12], [1.56, 0.17, 0.17]);
  if (R.cpcie) slot('cpcie', 'case', pc, 'разъём питания видеокарты', [M.GPU_AT.x + it.gpu.look.len - 0.5, M.GPU_AT.y - 0.06, 0.36], [it.gpu.pins === 16 ? 0.36 : 0.28, 0.16, 0.14]);
  slot('panel', 'panel', pc, 'проём боковой панели', M.PANEL_AT.toArray(), [4.4, 4.52, 0.08]);
  slot('hdmi', 'rear', pc, hasGpu ? 'видеовыход видеокарты' : 'видеовыход платы', [port.x - 0.06, port.y, port.z], [0.12, 0.13, 0.24]);
  if (hasGpu) slot('hdmiBoard', 'rear', pc, 'видеовыход платы', [B.x + M.BOARD_PORT[0] - 0.06, B.y + M.BOARD_PORT[1], B.z + M.BOARD_PORT[2]], [0.12, 0.13, 0.3],
    'Это видеовыход материнской платы. Если есть видеокарта, монитор подключают к ней — иначе она не будет работать в играх.');
  slot('mains', 'rear', pc, 'вход питания 220 В', [inlet.x - 0.06, inlet.y, inlet.z], [0.12, 0.26, 0.32]);
  slot('usb', 'top', pc, 'порт USB', [M.USB_PORT.x, M.USB_PORT.y + 0.05, M.USB_PORT.z], [0.24, 0.12, 0.16]);

  // ---------- шаги ----------
  const place = (obj, id, pos, q, approach, text, view, extra = {}) => ({ type: 'place', obj, slot: S[id], pos: V(...pos), q, approach: V(...approach), text, view, ...extra });
  const click = (parent, pos, text, label, tick, view, extra = {}) => ({ type: 'click', parent, pos: V(...pos), text, label, tick, view, ...extra });
  const hold = (parent, pos, text, label, tick, view, extra = {}) => ({ type: 'hold', parent, pos: V(...pos), text, label, tick, view, dur: 0.6, ...extra });
  const screws = (list, text, view, extra = {}) => ({ type: 'screws', list, text, view, label: 'Закрутить', ...extra });
  const cable = (kind, id, text, view, seat) => [
    { type: 'place', obj: coil[kind], run: R[kind], slot: S[id], text, view },
    hold(R[kind].parent, R[kind].userData.end.clone().addScaledVector(R[kind].userData.dir, -0.12).toArray(), seat ?? 'Дожмите разъём до щелчка.', 'Дожать', (k) => R[kind].userData.set(1, k), view, { sound: 'latch' }),
  ];

  const { lid, lever, latches, pcieLatch } = mobo.userData;
  const setLever = (k) => { lever.rotation.x = -1.95 * Math.min(1, k * 1.8); lid.rotation.x = -1.72 * THREE.MathUtils.clamp(k * 1.8 - 0.8, 0, 1); };
  const setLatch = (i, k) => latches[i].forEach((l) => { l.rotation.x = -l.userData.sign * 0.55 * k; });

  const socketView = bench(-0.05, 0.5, 0.15, 4.3, 0.6), ramView = bench(0.75, 0.45, 0.2, 5.0, 0.72, 0.18);
  const csPos = M.COOLER_SCREWS[it.cooler.look.type];
  const coolerScrews = screwSet(heatsink, [[1, 1], [-1, -1], [-1, 1], [1, -1]].map(([a, b]) => [[a * csPos, 0.124, b * csPos], [0, 1, 0]]), it.cooler.pins ? { r: 0.05, len: 0.13, thumb: true, mat: MAT.slot, turns: 0 } : { r: 0.055, len: 0.13 });
  const ssdScrew = screwSet(ssd, [[[0.8, 0.0105, 0], [0, 1, 0]]], { r: 0.042, len: 0.06 });
  const psuScrews = screwSet(pc, M.PSU_SCREWS.map(([y, z]) => [[M.REAR, M.PSU_AT.y + y, M.PSU_AT.z + z], [-1, 0, 0]]), { r: 0.058, len: 0.15, mat: MAT.dark });
  const moboScrews = screwSet(mobo, M.MOUNTS.map(([x, y]) => [[x, y, 0.04], [0, 0, 1]]), { r: 0.055, len: 0.12 });
  const panelScrews = screwSet(pc, [[[M.REAR, 4.3, 0.96], [-1, 0, 0]], [[M.REAR, 0.55, 0.96], [-1, 0, 0]]], { r: 0.085, len: 0.18, thumb: true, mat: MAT.dark });
  const gpuScrews = gpu && screwSet(gpu, [[[0.07, -0.04, 1.2], [0, 0, 1]], [[0.07, -0.23, 1.2], [0, 0, 1]]], { r: 0.052, len: 0.13 });

  // Какая планка в каком слоте: на экзамене игрок может начать и с B2.
  const ramSlot = [1, 3], ramPlace = [], ramPress = [];
  const aimRam = () => [0, 1].forEach((n) => {
    ramPlace[n].slot = S[`dimm${ramSlot[n] + 1}`];
    ramPlace[n].pos.x = ramPress[n].pos.x = M.DIMM_X[ramSlot[n]];
  });
  const ramSteps = (n) => {
    const x = M.DIMM_X[ramSlot[n]], seated = 0.07;
    ramPlace[n] = place(ram[n], `dimm${ramSlot[n] + 1}`, [x, M.DIMM_Y, seated + 0.1], RAM_IN, [0, 0, 0.9], n ? 'Поставьте вторую планку в слот B2.' : 'Поставьте планку в слот A2. Вырез на контактах должен совпасть с выступом слота.', ramView,
      { accepts: (id) => id === 'dimm2' || id === 'dimm4', choose: (id) => { ramSlot[n] = id === 'dimm2' ? 1 : 3; ramSlot[1 - n] = 4 - ramSlot[n]; aimRam(); } });
    ramPress[n] = hold(mobo, [x, M.DIMM_Y, 0.55], 'Прижмите планку с усилием, пока защёлки не закроются.', 'Прижать', (k) => { ram[n].position.z = seated + 0.1 * (1 - k); setLatch(ramSlot[n], 1 - Math.max(0, k - 0.6) / 0.4); }, ramView, { sound: 'latch' });
    return [ramPlace[n], ramPress[n]];
  };
  const caseMid = inCase(-0.5, 2.8, -0.2, 8.6), boardIn = inCase(B.x, B.y, -0.5, 7.2, { az: 0.16 });
  const tasks = [];
  const task = (t) => { tasks.push(t); return t; };

  task({
    id: 'cpu', icon: 'cpu', name: it.cpu.name, title: 'Процессор', stage: 'Плата на столе', after: [], obj: cpu,
    desc: 'Выполняет команды программ. Держите его за края: контакты трогать нельзя.',
    steps: [
      click(mobo, [M.SOCKET[0] + 0.36, M.SOCKET[1] - 0.3, 0.12], 'Откройте сокет: поднимите рычаг и прижимную рамку.', 'Открыть сокет', setLever, socketView, { sound: 'click' }),
      place(cpu, 'socket', [...M.SOCKET, 0.05], qE(H), [0, 0, 0.8], 'Совместите золотой треугольник на углу с треугольником у сокета и опустите процессор.', socketView, { turn: true }),
      click(mobo, [M.SOCKET[0] + 0.36, M.SOCKET[1] + 0.3, 0.35], 'Опустите рамку и зафиксируйте рычаг.', 'Закрыть сокет', (k) => setLever(1 - k), socketView, { sound: 'latch' }),
    ],
  });
  task({
    id: 'ram', icon: 'ram', name: it.ram.name, title: 'Оперативная память', stage: 'Плата на столе', after: [], obj: ram[0], objs: ram,
    desc: 'Хранит данные запущенных программ. Две планки в слотах A2 и B2 работают в двухканальном режиме — это быстрее.',
    steps: [
      click(mobo, [M.DIMM_X[1], M.DIMM_Y + 0.75, 0.25], 'Откройте защёлки слота A2.', 'Открыть защёлки', (k) => setLatch(1, k), ramView, { sound: 'click' }),
      click(mobo, [M.DIMM_X[3], M.DIMM_Y + 0.75, 0.25], 'Откройте защёлки слота B2.', 'Открыть защёлки', (k) => setLatch(3, k), ramView, { sound: 'click' }),
      ...ramSteps(0), ...ramSteps(1),
    ],
  });
  const ssdQ = (a) => qE(0, a, 0).multiply(qE(H)), ssdView = bench(0, -0.15, 0.1, 3.7, 0.7, 0.1);
  task({
    id: 'ssd', icon: 'ssd', name: it.ssd.name, title: 'SSD-накопитель', stage: 'Плата на столе', after: [], obj: ssd,
    desc: 'Здесь будут система, программы и файлы. M.2 вставляется прямо в плату, без кабелей.',
    steps: [
      place(ssd, 'm2', [M.M2[0] - 0.48, M.M2[1], 0.094], ssdQ(-0.36), [0.35, 0, 0.35], 'Вставьте накопитель в разъём M.2 под небольшим углом.', ssdView),
      hold(mobo, [M.M2[0] + 0.32, M.M2[1], 0.3], 'Прижмите свободный край к стойке.', 'Прижать', (k) => ssd.quaternion.copy(ssdQ(-0.36 * (1 - k))), ssdView, { dur: 0.45, sound: 'click' }),
      screws(ssdScrew, 'Закрепите накопитель винтом.', ssdView),
    ],
  });
  task({
    id: 'paste', icon: 'paste', name: it.paste.name, title: 'Термопаста', stage: 'Плата на столе', after: ['cpu'], obj: syringe,
    desc: 'Заполняет микрозазоры между крышкой процессора и кулером. Наносится после установки процессора, на его крышку, перед самым кулером.',
    why: 'Пасту наносят на крышку процессора, когда он уже стоит в сокете.',
    steps: [{ type: 'paste', parent: mobo, pos: V(...M.SOCKET, 0.13), text: 'Удерживайте, чтобы выдавить каплю размером с горошину. Отпустите в зелёной зоне.', label: 'Выдавить пасту', view: bench(...M.SOCKET, 0.15, 3.4, 0.62, 0.1), setBlob, setPlunger, syringe }],
  });
  const cv = bench(...M.SOCKET, tower ? 0.6 : 0.3, tower ? 6.0 : 4.6, 0.85, 0.4), cvs = bench(...M.SOCKET, tower ? 0.7 : 0.3, tower ? 6.2 : 4.0, tower ? 0.78 : 0.62, tower ? 0.6 : 0.2);
  task({
    id: 'cooler', icon: 'fan', name: it.cooler.name, title: 'Кулер', stage: 'Плата на столе', after: ['paste', 'ram', 'ssd'], obj: heatsink, objs: [heatsink, fan].filter(Boolean),
    desc: 'Отводит тепло от процессора. Крепления затягивают крест-накрест, чтобы паста распределилась ровно.',
    why: 'Кулер ставят на свежую термопасту и после памяти с SSD: он закроет к ним доступ.',
    steps: [
      place(heatsink, 'cooler', [...M.SOCKET, 0.114], qE(H), [0, 0, 1.0], 'Опустите радиатор на процессор ровно, не сдвигая.', cv, { after: () => setBlob(0) }),
      it.cooler.pins
        ? screws(coolerScrews, 'Нажмите на четыре клипсы крест-накрест, пока они не защёлкнутся.', cvs, { cross: true, clip: true, label: 'Защёлкнуть' })
        : screws(coolerScrews, 'Закрутите винты крест-накрест, чтобы прижим был равномерным.', cvs, { cross: true }),
      ...(fan ? [place(fan, 'fan', [0.385, topH - 0.68, 0], qE(0, H, 0), [0.9, 0.2, 0], 'Закрепите вентилятор на радиаторе скобами.', cv, { sound: 'latch' })] : []),
      click(mobo, [...M.HEAD.fan, 0.3], 'Подключите вентилятор к разъёму CPU_FAN: без него компьютер не запустится.', 'Подключить', (k) => R.cfan.userData.set(Math.min(1, k * 1.25), k > 0.8 ? (k - 0.8) / 0.2 : 0), bench(0.3, 1.0, 0.3, 3.9, 0.75, 0.3), { dur: 0.8, sound: 'latch' }),
    ],
  });
  const psuFront = inCase(-1.1, 1.1, 0.2, 7.8, { az: -0.62, pol: 1.08 }), psuRear = rear(M.REAR, 0.75, 0, 5.4, 1.06, -0.55);
  task({
    id: 'psu', icon: 'psu', name: it.psu.name, title: 'Блок питания', stage: 'Корпус', after: [], obj: psu,
    desc: 'Преобразует 220 В из розетки в 12, 5 и 3,3 В для компонентов. Ставится вентилятором к нижней решётке.',
    steps: [
      place(psu, 'psu', M.PSU_AT.toArray(), UP, [0, 0, 2.3], 'Задвиньте блок в нижний отсек вентилятором вниз.', psuFront),
      screws(psuScrews, 'Корпус повёрнут задней стенкой. Закрепите блок четырьмя винтами.', psuRear),
    ],
  });
  task({
    id: 'mobo', icon: 'mobo', name: it.mobo.name, title: 'Материнская плата', stage: 'Корпус', after: ['cpu', 'ram', 'ssd', 'paste', 'cooler'], obj: mobo,
    desc: 'Соединяет все компоненты. В корпус ставится уже собранной: процессор, память и кулер удобнее ставить на столе.',
    why: 'Сначала соберите плату на столе: в тесном корпусе ставить процессор, память и кулер неудобно.',
    steps: [
      place(mobo, 'tray', B.toArray(), UP, [0, 0, 2.1], 'Заведите порты в окно задней стенки и положите плату на латунные стойки.', caseMid),
      screws(moboScrews, 'Прикрутите плату к стойкам. Не перетягивайте: текстолит может треснуть.', boardIn),
    ],
  });
  const cab = ['mobo', 'psu'];
  task({
    id: 'c24', icon: 'cable', name: 'Кабель питания платы', title: 'Кабель платы, 24 контакта', stage: 'Кабели', after: cab, obj: coil.c24,
    desc: 'Самый широкий кабель блока питания: через него питается вся плата.', why: 'Кабель соединяет блок питания с платой — обе детали должны быть в корпусе.',
    steps: cable('c24', 'c24', 'Выведите кабель через окно и поднесите к разъёму на правом краю платы.', inCase(0.4, 3.3, -0.6, 4.8, { az: 0.42 })),
  });
  task({
    id: 'ceps', icon: 'cable', name: 'Кабель питания процессора', title: 'Кабель процессора, 8 контактов', stage: 'Кабели', after: cab, obj: coil.ceps,
    desc: 'Отдельная линия 12 В для процессора. Её часто забывают — тогда компьютер не стартует.', why: 'Кабель соединяет блок питания с платой — обе детали должны быть в корпусе.',
    steps: cable('ceps', 'ceps', 'Разъём находится в верхнем левом углу платы.', inCase(-1.25, 4.05, -0.5, 4.4, { az: -0.1, pol: 1.45 })),
  });
  task({
    id: 'cfp', icon: 'cable', name: 'Провода передней панели', title: 'Провода кнопки питания', stage: 'Кабели', after: ['mobo'], obj: coil.cfp,
    desc: 'Соединяют кнопку и индикаторы корпуса с платой. Без них кнопка питания не сработает.', why: 'Провода подключаются к плате, а её ещё нет в корпусе.',
    steps: cable('cfp', 'cfp', 'Колодка F_PANEL — на нижнем краю платы справа.', inCase(0.1, 1.75, -0.6, 4.0, { az: 0.2, pol: 1.2 }), 'Наденьте колодку на штырьки до упора.'),
  });
  if (hasGpu) {
    const gv = inCase(-0.8, 2.4, 0, 6.6, { az: 0.14, pol: 1.2 }), z = M.GPU_AT.z, x0 = M.GPU_AT.x;
    task({
      id: 'gpu', icon: 'gpu', name: it.gpu.name, title: 'Видеокарта', stage: 'Видеокарта', after: ['mobo', 'c24', 'ceps', 'cfp'], obj: gpu,
      desc: 'Строит изображение для монитора. Ставится в верхний длинный слот PCIe x16: он самый быстрый.',
      why: 'Видеокарта большая и закроет доступ к разъёмам, поэтому сначала подключают кабели платы.',
      steps: [
        click(pc, [-2.24, 2.32, -0.28], 'Снимите две заглушки напротив слота: там будут видеовыходы.', 'Снять заглушки', (k) => {
          pc.userData.covers.forEach((c, i) => { const q = THREE.MathUtils.clamp(k * 1.4 - i * 0.4, 0, 1); c.position.set(-q * 1.1, -q * q * 1.6, q * 0.5); c.rotation.x = q * 1.5; c.visible = q < 1; });
        }, rear(M.REAR, 2.3, -0.2, 5.0), { dur: 0.9, sound: 'click' }),
        place(gpu, 'gpu', [x0, M.GPU_AT.y, z + 0.09], UP, [0, 0, 1.6], 'Вставьте видеокарту в верхний слот PCIe x16.', gv),
        hold(gpu, [1.2, 0.05, 0.8], 'Надавите на карту, пока защёлка слота не закроется.', 'Прижать', (k) => { gpu.position.z = z + 0.09 * (1 - k); pcieLatch.rotation.y = 0.5 * (1 - k); }, gv, { sound: 'latch' }),
        screws(gpuScrews, 'Прикрутите планку видеокарты к корпусу.', inCase(-1.9, 2.3, 0.3, 4.0, { az: 0.35, pol: 1.3 })),
      ],
    });
    if (R.cpcie) task({
      id: 'cpcie', icon: 'cable', name: 'Кабель питания видеокарты', title: `Кабель видеокарты, ${it.gpu.pins} контактов`, stage: 'Видеокарта', after: ['gpu', 'psu'], obj: coil.cpcie,
      desc: 'Слот даёт только 75 Вт. Остальную энергию мощная карта берёт по этому кабелю.', why: 'Кабель подключают к видеокарте, а она ещё не установлена.',
      steps: cable('cpcie', 'cpcie', 'Разъём — на торце видеокарты, со стороны стекла.', inCase(M.GPU_AT.x + it.gpu.look.len - 0.5, 2.2, 0.3, 4.6, { az: 0.3 })),
    });
  }
  const inside = tasks.map((t) => t.id);
  task({
    id: 'panel', icon: 'door', name: 'Боковая панель', title: 'Стеклянная панель', stage: 'Закрытие и подключение', after: inside, obj: panel,
    desc: 'Защищает от пыли и направляет поток воздуха от передних вентиляторов к заднему.', why: 'Корпус закрывают, когда внутри всё установлено и подключено.',
    steps: [
      place(panel, 'panel', M.PANEL_AT.toArray(), UP, [0, 0, 1.5], 'Поставьте стекло в проём корпуса.', inCase(0, 2.4, 0.6, 10.5, { az: -0.15 }), { sound: 'door' }),
      screws(panelScrews, 'Закрутите два винта с накаткой на задней стенке.', rear(M.REAR, 2.4, 0.3, 8.6)),
    ],
  });
  const rearView = rear(M.REAR, 2.35, 0, 8.4);
  task({
    id: 'hdmi', icon: 'plug', name: 'Кабель монитора', title: 'Кабель монитора', stage: 'Закрытие и подключение', after: ['panel'], obj: coil.hdmi,
    desc: hasGpu ? 'Монитор подключают к видеокарте, а не к плате: иначе она будет простаивать.' : 'Видеокарты нет, поэтому монитор подключают к видеовыходу платы.', why: 'Внешние кабели подключают, когда корпус собран и закрыт.',
    steps: cable('hdmi', 'hdmi', hasGpu ? 'Вставьте кабель в видеовыход видеокарты.' : 'Вставьте кабель в видеовыход платы.', rearView, 'Вставьте штекер до конца.'),
  });
  const sw = psu.userData.sw;
  task({
    id: 'mains', icon: 'plug', name: 'Сетевой кабель', title: 'Сетевой кабель', stage: 'Закрытие и подключение', after: ['panel', 'hdmi'], obj: coil.mains,
    desc: 'Питание 220 В подключают последним, когда корпус закрыт, — так безопаснее.', why: 'К розетке компьютер подключают в последнюю очередь.',
    steps: [
      ...cable('mains', 'mains', 'Подключите сетевой кабель к блоку питания.', rearView, 'Вставьте вилку до конца.'),
      click(psu, M.PSU_SWITCH.toArray(), 'Включите блок питания: переключатель в положение «I».', 'Включить блок', (k) => { sw.rotation.y = 0.22 - 0.44 * k; }, rear(M.REAR, 0.8, 0.2, 5.0), { sound: 'click' }),
    ],
  });
  const topView = inCase(1.5, 4.7, 0.5, 5.6, { az: 0.22, pol: 0.95 }), usbQ = UP;
  task({
    id: 'flash', icon: 'usb', name: `Флешка: ${it.os.name}`, title: 'Флешка с системой', stage: 'Операционная система', after: ['mains', 'hdmi'], obj: flash,
    desc: 'На флешке — установщик операционной системы. Компьютер загрузится с неё, потому что SSD пока пустой.', why: 'Сначала закончите сборку и подключите кабели.',
    steps: [
      place(flash, 'usb', [M.USB_PORT.x, M.USB_PORT.y + 0.0, M.USB_PORT.z], usbQ, [0, 0.8, 0], 'Вставьте флешку в порт USB на верхней панели.', topView),
      hold(pc, [M.USB_PORT.x, M.USB_PORT.y + 0.4, M.USB_PORT.z], 'Нажмите, чтобы штекер вошёл полностью.', 'Вставить', (k) => { flash.position.y = M.USB_PORT.y - 0.105 * k; }, topView, { dur: 0.4, sound: 'usb' }),
    ],
  });
  const btn = pc.userData.button;
  task({
    id: 'power', icon: 'power', name: 'Запуск и установка ОС', title: 'Первый запуск', stage: 'Операционная система', after: ['flash'],
    desc: 'Компьютер включится, и вы установите операционную систему.', why: 'Сначала вставьте флешку с системой: SSD пустой, загружаться не с чего.',
    steps: [click(pc, [M.POWER_BTN.x, M.POWER_BTN.y + 0.04, M.POWER_BTN.z], 'Нажмите кнопку питания.', 'Включить компьютер', (k) => { btn.position.y = M.POWER_BTN.y - 0.025 * Math.sin(Math.PI * k); }, topView, { dur: 0.3, sound: 'click', os: true })],
  });

  tasks.forEach((t) => { t.done = false; t.items = t.objs ?? (t.obj ? [t.obj] : []); t.items.forEach((o) => { o.userData.task = t; }); });

  return {
    pc, mobo, flash, tasks, slots: S, items: it, movable, hasGpu,
    byId: Object.fromEntries(tasks.map((t) => [t.id, t])),
    flashView: topView, flashPos: V(M.USB_PORT.x, M.USB_PORT.y + 0.45, M.USB_PORT.z),
    dispose() { objects.forEach(disposeTree); },
  };
}

// Мгновенно приводит шаг в конечное состояние.
export function finishStep(step) {
  if (step.type === 'place') {
    step.slot.filled = true;
    if (step.run) { step.obj.visible = false; step.run.userData.set(1, 0); return; }
    step.slot.parent.attach(step.obj);
    step.obj.position.copy(step.pos); step.obj.quaternion.copy(step.q); step.obj.scale.setScalar(1);
    step.after?.();
  } else if (step.type === 'screws') step.list.forEach((s) => { s.pivot.visible = true; s.set(1); });
  else if (step.type === 'paste') { step.setBlob(step.k || 1); step.setPlunger(step.k || 1); } else step.tick(1);
}
