// Мастерская ПК — сцена, камера, взаимодействие с деталями и ход игры.
import * as THREE from 'three';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/postprocessing/RenderPass.js';
import { GTAOPass } from '../vendor/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from '../vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';
import { V, makeRegistry, withRegistry, studioScene, makeDriver, glowTexture, makeCanvas, toTexture } from './kit.js';
import { buildWorld, buildMonitor } from './models.js';
import { createBuild, finishStep, CASE_POS, BENCH } from './steps.js';
import { ORDERS, itemById, money, total, suggest } from './catalog.js';
import { ICONS } from './icons.js';
import { createShop } from './shop.js';
import { releaseThumbs } from './thumbs.js';
import { createOS } from './os.js';
import { sfx, isMuted, setMuted } from './audio.js';

const $ = (s) => document.querySelector(s);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeIn = (k) => k * k, linear = (k) => k;
const params = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const T = (s) => (calm ? 0.01 : s);
const Y = V(0, 1, 0);

// ---------- рендер ----------
const canvas = $('#scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) { document.body.classList.add('no-webgl'); throw err; }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20272d);
scene.fog = new THREE.Fog(0x20272d, 24, 60);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studioScene(), 0.03).texture;
const camera = new THREE.PerspectiveCamera(34, 1, 0.2, 90);

const LIGHT = { key: 2.5, fill: 0.35, rim: 0.7, env: 0.68 };
const key = new THREE.DirectionalLight(0xffeed8, LIGHT.key);
key.position.set(-5.5, 13, 9);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -11, right: 11, top: 10, bottom: -8, near: 2, far: 34 });
key.shadow.bias = -0.0003; key.shadow.normalBias = 0.018; key.shadow.radius = 3.5;
const fill = new THREE.HemisphereLight(0xcfdff0, 0x3a2a1e, LIGHT.fill);
const rim = new THREE.DirectionalLight(0xa9c8ff, LIGHT.rim); rim.position.set(9, 7, 1);
const glowA = new THREE.PointLight(0x66ccff, 0, 6, 1.6), glowB = new THREE.PointLight(0x9a7bff, 0, 6, 1.6);
glowA.position.set(0.9, 3.0, -0.2); glowB.position.set(-1.0, 1.9, 0);
const screenLight = new THREE.PointLight(0x9fd0ff, 0, 9, 1.8); screenLight.position.set(6.6, 2.2, 0.6);
scene.add(key, fill, rim, glowA, glowB, screenLight);

// Уровни качества: 3 — затенение в стыках и свечение, 2 — без них, 1 — обычное разрешение, 0 — без теней.
const forced = params.get('q');
let quality = forced != null ? clamp(+forced, 0, 3) : matchMedia('(pointer: coarse)').matches ? 2 : 3;
let composer = null, ao = null, bloom = null;
function setupComposer() {
  if (quality < 3) { composer?.dispose(); composer = null; return; }
  if (composer) return;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  ao = new GTAOPass(scene, camera, 4, 4);
  ao.updateGtaoMaterial({ radius: 0.38, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
  // стекло и свечение не должны затенять то, что за ними
  const hide = ao._overrideVisibility.bind(ao);
  ao._overrideVisibility = () => {
    hide();
    scene.traverse((o) => { if ((o.isSprite || (o.isMesh && o.material.transparent)) && o.visible) { o.visible = false; ao._visibilityCache.push(o); } });
  };
  bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.5, 1.0);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(ao); composer.addPass(bloom); composer.addPass(new OutputPass());
}

// ---------- экран монитора ----------
const [scr, sg] = makeCanvas(640, 360), scrTex = toTexture(scr);
const WALL = { altair: ['#0d2c57', '#3f86c9'], vega: ['#321a38', '#b5603f'] };
function drawScreen(kind, info, theme = 'altair', p = 0) {
  const g = sg, grad = g.createLinearGradient(0, 0, 640, 360);
  grad.addColorStop(0, WALL[theme][0]); grad.addColorStop(1, WALL[theme][1]);
  g.fillStyle = kind === 'off' ? '#040506' : kind === 'post' || kind === 'error' ? '#07090c' : kind === 'bios' ? '#101c33' : grad;
  g.fillRect(0, 0, 640, 360);
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#dfe8f0'; g.font = '500 20px ui-monospace, Menlo, Consolas, monospace';
  if (kind === 'post' || kind === 'bios') info.lines.forEach(([k, v], i) => { g.fillText(k, 34, 80 + i * 38); g.fillText(v, 190, 80 + i * 38, 430); });
  if (kind === 'error') { g.textAlign = 'center'; g.fillText('Операционная система не найдена', 320, 180); }
  if (kind === 'install' || kind === 'logo') {
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillRect(140, 90, 360, 180); g.fillStyle = '#1b2733'; g.textAlign = 'center'; g.font = '600 24px system-ui, sans-serif';
    g.fillText(kind === 'logo' ? 'Запуск системы' : 'Установка системы', 320, 150); g.fillStyle = '#cfd8e0'; g.fillRect(180, 200, 280, 12); g.fillStyle = WALL[theme][1]; g.fillRect(180, 200, 280 * p, 12);
  }
  if (kind === 'desktop') {
    g.fillStyle = 'rgba(245,248,250,0.96)'; g.fillRect(150, 50, 350, 240); g.fillStyle = '#d5dde4'; g.fillRect(150, 50, 350, 26);
    g.fillStyle = '#1b2733'; g.font = '700 20px system-ui, sans-serif'; g.fillText('О компьютере', 170, 104); g.font = '500 14px system-ui, sans-serif';
    info.lines.forEach(([k, v], i) => { g.fillStyle = '#6a7783'; g.fillText(k, 170, 140 + i * 28); g.fillStyle = '#1b2733'; g.fillText(v, 270, 140 + i * 28, 216); });
    g.fillStyle = 'rgba(10,16,24,0.7)'; g.fillRect(0, 332, 640, 28); g.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) g.fillRect(12 + i * 30, 338, 16, 16);
  }
  scrTex.needsUpdate = true;
}
drawScreen('off');

// ---------- неизменная часть сцены ----------
scene.add(buildWorld());
const monitor = buildMonitor(scrTex);
monitor.position.set(7.7, -0.04, -1.7); monitor.rotation.y = -0.4;
scene.add(monitor);
const driver = makeDriver(); driver.visible = false; scene.add(driver);

const glowMap = glowTexture(), glows = [[2.0, 1.98, 0, 0], [2.0, 3.46, 0, 0.1], [-2.0, 3.62, 0.36, 0.3], [-0.4, 3.4, 0, 0.45]].map(([x, y, z, phase]) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  s.position.set(x, y, z).add(CASE_POS); s.scale.setScalar(2.4); s.userData.phase = phase; s.visible = false; scene.add(s);
  return s;
});

const COLOR = { hint: 0xffb23e, exam: 0xa9d4ff, bad: 0xff5a48 };
const makeMarker = () => {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, depthTest: false, depthWrite: false, fog: false }));
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ transparent: true, depthTest: false, fog: false }));
  m.add(e); m.renderOrder = 20; e.renderOrder = 21; m.userData.flash = 0;
  return m;
};

// ---------- состояние ----------
const state = {
  screen: 'menu', mode: 'learn', order: 'study', cart: null, task: null, step: 0, busy: false, mistakes: 0, hints: 0, elapsed: 0,
  power: 0, powered: false, os: false, turn: 0, lesson: null,
};
let B = null, reg = makeRegistry(), epoch = 0, cur = null, held = null, markers = [], spots = [], shadowDirty = 10, bulk = false;
const learn = () => state.mode === 'learn';

// ---------- анимации ----------
const tweens = new Set();
function tween(dur, fn, ease = easeInOut) {
  return new Promise((res) => { if (dur <= 0.02) { fn(1); res(); } else tweens.add({ t: 0, dur, fn, ease, res }); });
}
const wait = (s) => tween(s, () => {});
function flyLocal(o, p, q, s, dur, ease = easeInOut, lift = 0) {
  const p0 = o.position.clone(), q0 = o.quaternion.clone(), s0 = o.scale.x;
  return tween(T(dur), (k) => { o.position.lerpVectors(p0, p, k); o.position.y += Math.sin(Math.PI * k) * lift; o.quaternion.slerpQuaternions(q0, q, k); o.scale.setScalar(lerp(s0, s, k)); }, ease);
}

// ---------- камера ----------
const rig = { target: V(0, 1.6, 1), az: 0.4, pol: 1.15, dist: 17, g: { target: V(0, 1.6, 1), az: 0.4, pol: 1.15, dist: 17 }, home: 0 };
let aspect = 1;
const fit = (wide = 1.55) => clamp(wide / aspect, 1, 2.1);
function look(target, dist, az, pol) { rig.g.target.copy(target); rig.g.dist = dist; rig.g.az = rig.home = az; rig.g.pol = pol; }
function turnCase(rot) {
  if (!B || Math.abs(B.pc.rotation.y - rot) < 0.001) return;
  const a = B.pc.rotation.y, id = (B.turnId = (B.turnId ?? 0) + 1), pc = B.pc;
  tween(T(0.9), (k) => { if (B?.turnId === id && B.pc === pc) pc.rotation.y = lerp(a, rot, k); });
}
function focus(v) {
  const t = V(...v.p);
  if (v.frame === 'bench') t.set(t.x, t.z, -t.y).add(BENCH);
  else { t.applyAxisAngle(Y, v.rot ?? 0).add(CASE_POS); }
  turnCase(v.frame === 'case' ? v.rot ?? 0 : 0);
  look(t, v.dist * clamp(1.12 / aspect, 1, 1.75), v.az, v.pol);
}
function overview() {
  turnCase(0);
  if (state.lesson?.view) { state.lesson.view(); return; }
  if (!B || !B.tasks.some((t) => !t.done && t.stage === 'Плата на столе')) look(V(0.1, 1.9, 0.6), 14.5 * fit(), 0.08, 1.2);
  else look(V(-0.1, 1.45, 1.8), 15.6 * fit(1.7), 0, 1.02);
}
function updateRig(dt, t) {
  if (state.screen === 'menu' || state.screen === 'result') rig.g.az = rig.home + (calm ? 0 : Math.sin(t * 0.2) * 0.16);
  const k = calm ? 1 : 1 - Math.exp(-dt * 5);
  rig.target.lerp(rig.g.target, k);
  for (const n of ['az', 'pol', 'dist']) rig[n] = lerp(rig[n], rig.g[n], k);
  const sp = Math.sin(rig.pol);
  camera.position.set(rig.target.x + rig.dist * sp * Math.sin(rig.az), rig.target.y + rig.dist * Math.cos(rig.pol), rig.target.z + rig.dist * sp * Math.cos(rig.az));
  camera.position.z = Math.max(camera.position.z, -5.6);
  camera.lookAt(rig.target);
  return Math.abs(rig.az - rig.g.az) + Math.abs(rig.pol - rig.g.pol) + Math.abs(rig.dist - rig.g.dist) + rig.target.distanceTo(rig.g.target) > 0.002;
}
function limitRig() {
  rig.g.az = clamp(rig.g.az, rig.home - 1.15, rig.home + 1.15); rig.g.pol = clamp(rig.g.pol, 0.25, 1.52); rig.g.dist = clamp(rig.g.dist, 2.4, 32);
}

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  aspect = w / h;
  const dpr = Math.min(devicePixelRatio || 1, quality >= 3 ? 1.6 : quality === 2 ? 1.75 : 1);
  setupComposer();
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); }
  camera.aspect = aspect;
  const narrow = w <= 760, off = state.screen === 'build' ? (narrow ? 90 : 26) : state.screen === 'menu' || state.screen === 'result' ? (narrow ? 130 : 0) : 0;
  const side = state.screen === 'menu' && !narrow ? -w * 0.2 : state.screen === 'result' && !narrow ? -w * 0.1 : 0;
  camera.setViewOffset(w, h, side, off, w, h);
  camera.updateProjectionMatrix();
  shadowDirty = 2; idle = 0;
}
new ResizeObserver(() => { resize(); if (state.screen === 'build' && !state.task) overview(); if (state.screen === 'menu') menuView(); }).observe(canvas);

// ---------- деталь в руке ----------
const tv = V(), tv2 = V(), tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion();
const drag = { on: false, x: 0, y: 0 };
function updateHeld(dt, t) {
  if (!held || state.busy) return;
  const it = held.userData.item, step = cur?.step, slot = step?.type === 'place' ? step.slot : null;
  const portrait = aspect < 0.9, d = clamp(rig.dist * 0.45, 1.7, 6);
  let s = it.scale * (d / 6.2) * (portrait ? 0.62 : 1);
  tq.copy(camera.quaternion).multiply(tq2.setFromAxisAngle(Y, calm || it.steady ? Math.sin(t * 0.8) * 0.14 : Math.sin(t * 0.8) * 0.4)).multiply(it.present);
  if (it.steady) tq.multiply(tq2.setFromAxisAngle(Y, state.turn * Math.PI / 2));
  if (drag.on && slot) {
    // деталь едет за указателем в плоскости места установки и постепенно принимает нужное положение
    const c = slot.parent.localToWorld(slot.center.clone()), n = camera.getWorldDirection(tv2);
    const ndc = V(drag.x, drag.y, 0.5).unproject(camera).sub(camera.position).normalize();
    const lift = 0.7, dist = c.clone().addScaledVector(n, -lift).sub(camera.position).dot(n) / ndc.dot(n);
    tv.copy(camera.position).addScaledVector(ndc, dist);
    const near = 1 - clamp((screenDist(c) - 40) / 260, 0, 1);
    if (step.q && !step.run) { slot.parent.getWorldQuaternion(tq2).multiply(step.q); if (step.turn) tq2.multiply(new THREE.Quaternion().setFromAxisAngle(Y, state.turn * Math.PI / 2)); tq.slerp(tq2, near); }
    s = lerp(s, 1, near);
  } else {
    tv.set(portrait ? 0.05 : 0.56, portrait ? 0.62 : 0.3, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(d).add(camera.position);
  }
  tv.sub(tv2.copy(it.center).multiplyScalar(s).applyQuaternion(tq));
  const k = calm ? 1 : 1 - Math.exp(-dt * (drag.on ? 18 : 9));
  held.position.lerp(tv, k); held.quaternion.slerp(tq, k); held.scale.setScalar(lerp(held.scale.x, s, k));
}
function project(world, out = tv2) {
  out.copy(world).project(camera);
  return { x: (out.x + 1) / 2 * canvas.clientWidth, y: (1 - out.y) / 2 * canvas.clientHeight, behind: out.z > 1 };
}
const screenDist = (world) => { const p = project(world, V()); return Math.hypot(p.x - (drag.x + 1) / 2 * canvas.clientWidth, p.y - (1 - drag.y) / 2 * canvas.clientHeight); };

function pickUp(obj) {
  if (!obj || held === obj) return;
  if (held) putDown(held);
  held = obj; scene.attach(obj); state.turn = 0;
}
function putDown(obj) {
  if (held === obj) held = null;
  const h = obj.userData.item.home;
  scene.attach(obj);
  return flyLocal(obj, h.p, h.q, 1, 0.5, easeInOut, 0.5);
}

// ---------- подсветка мест ----------
function clearMarkers() { markers.forEach((m) => { m.removeFromParent(); m.geometry.dispose(); m.children[0].geometry.dispose(); }); markers = []; }
function showMarkers(step, hinted = false) {
  clearMarkers();
  const own = learn() || hinted;
  const list = own ? [step.slot] : Object.values(B.slots).filter((s) => s.zone === step.slot.zone && !s.filled);
  for (const s of list) {
    const m = makeMarker(), c = own ? COLOR.hint : COLOR.exam;
    m.scale.copy(s.size.clone ? s.size : V(...s.size)); m.position.copy(s.center);
    m.material.color.setHex(c); m.children[0].material.color.setHex(c); m.userData.color = c; m.userData.slot = s;
    s.parent.add(m); markers.push(m);
  }
}

// ---------- точки взаимодействия (кнопки поверх сцены) ----------
const spotBox = $('#spots');
const RING = 2 * Math.PI * 25;
function addSpot(parent, pos, label, kind, onDown, onUp) {
  const el = document.createElement('button');
  el.type = 'button'; el.className = `spot ${kind}${learn() ? '' : ' plain'}`; el.setAttribute('aria-label', label);
  el.innerHTML = `<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="25"/><circle class="p" cx="30" cy="30" r="25" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/></svg><i></i>`;
  bindHold(el, onDown, onUp);
  spotBox.append(el);
  const s = { el, parent, pos, ring: el.querySelector('.p') };
  spots.push(s);
  return s;
}
// Нажатие мышью, пальцем или клавишей: onDown при нажатии, onUp при отпускании.
function bindHold(el, onDown, onUp) {
  const up = () => { if (el.dataset.down) { delete el.dataset.down; onUp?.(); } };
  const down = () => { if (!el.dataset.down) { el.dataset.down = '1'; onDown(); } };
  el.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ } down(); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) el.addEventListener(n, up);
  el.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) down(); } });
  el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') up(); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
function clearSpots() { spots.forEach((s) => s.el.remove()); spots = []; }
const ring = (s, k) => s && s.ring.setAttribute('stroke-dashoffset', RING * (1 - k));
function updateSpots() {
  for (const s of spots) {
    const p = project(s.parent.localToWorld(tv.copy(s.pos)));
    s.el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
    s.el.style.visibility = p.behind ? 'hidden' : '';
  }
}

// ---------- интерфейс ----------
const ui = { dock: $('#dock'), card: $('#card'), toast: $('#toast'), bar: $('#bar'), count: $('#count'), time: $('#time'), mistakes: $('#mistakes'), main: $('#btn-main'), next: $('#next') };
function setScreen(name) {
  state.screen = name;
  document.body.className = `${name} ${state.mode}`;
  $('#menu').hidden = name !== 'menu'; $('#shop').hidden = name !== 'shop'; $('#result').hidden = name !== 'result';
  resize();
}
const nextTask = () => B?.tasks.find((t) => !t.done);
const unmet = (t) => t.after.map((id) => B.byId[id]).find((x) => x && !x.done);

function renderDock() {
  const list = learn() ? B.tasks : B.shuffled;
  let stage = '';
  ui.dock.innerHTML = list.map((t) => {
    const head = learn() && t.stage !== stage ? `<h3>${stage = t.stage}</h3>` : '';
    return `${head}<button type="button" class="chip" data-id="${t.id}">${learn() ? `<em>${B.tasks.indexOf(t) + 1}</em>` : ''}<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[t.icon]}</svg><span>${t.title.replace(/, \d+ контакт\S*/, '')}</span></button>`;
  }).join('');
  B.tasks.forEach((t) => { t.chip = ui.dock.querySelector(`[data-id="${t.id}"]`); });
}
function renderUI() {
  if (!B) return;
  const done = B.tasks.filter((t) => t.done).length, next = nextTask();
  ui.bar.style.width = `${done / B.tasks.length * 100}%`;
  ui.count.textContent = `${done} из ${B.tasks.length}`;
  ui.mistakes.textContent = state.mistakes;
  for (const t of B.tasks) {
    const c = t.chip, cls = c.classList;
    cls.toggle('is-done', t.done); cls.toggle('is-selected', state.task === t);
    cls.toggle('is-locked', learn() && !t.done && t !== next); cls.toggle('is-next', learn() && t === next && !state.task);
    c.disabled = t.done;
    c.setAttribute('aria-label', `${t.title}${t.done ? ' — готово' : ''}`);
  }
  const idleBuild = state.screen === 'build' && !state.task && !state.busy && next;
  ui.next.hidden = !idleBuild;
  if (idleBuild) {
    $('#next-text').textContent = learn() ? `Дальше: ${next.title.toLowerCase().replace('ssd', 'SSD')}` : 'Выберите деталь, которую пора ставить';
    $('#btn-next').hidden = !learn();
  }
  (state.task ?? next)?.chip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'auto' : 'smooth' });
}
let toastTimer = 0;
const hideToast = () => ui.toast.classList.remove('show');
function toast(text, kind = '') {
  ui.toast.textContent = text; ui.toast.className = `toast show ${kind}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2600 + text.length * 32);
}
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function mistake(text, n = 1) { state.mistakes += n; sfx.error(); toast(text, 'bad'); renderUI(); }

function renderCard() {
  const t = state.task, step = cur?.step;
  ui.card.hidden = !t || !step;
  if (!t || !step) return;
  $('#card-kind').textContent = t.title;
  $('#card-name').textContent = t.name;
  $('#card-desc').textContent = t.desc;
  $('#card-step').innerHTML = t.steps.length > 1 ? t.steps.map((_, i) => `<i class="${i < state.step ? 'done' : i === state.step ? 'now' : ''}"></i>`).join('') : '';
  const exam = !learn() && step.type === 'place';
  $('#card-text').textContent = exam ? 'Выберите место для детали.' : step.text;
  const label = step.type === 'place' ? 'Установить' : step.type === 'screws' ? `Удерживайте: ${step.label.toLowerCase()}` : step.type === 'hold' || step.type === 'paste' ? `Удерживайте: ${step.label.toLowerCase()}` : step.label;
  ui.main.textContent = label; ui.main.hidden = exam;
  $('#btn-turn').hidden = !step.turn;
  $('#btn-hint').hidden = !exam;
  $('#btn-back').hidden = state.step > 0 || !t.items.length;
  $('#btn-rest').hidden = !(step.type === 'screws' && step.list.length >= 4 && step.list.filter((s) => s.k >= 1).length >= 2);
  $('#gauge').hidden = step.type !== 'paste';
}

// ---------- выполнение задач ----------
function select(t) {
  if (state.screen !== 'build' || state.busy || t.done || state.os) return;
  if (state.task === t) { cancel(); return; }
  if (state.task && state.step > 0) { toast(`Сначала закончите: ${state.task.title.toLowerCase()}.`); sfx.error(); return; }
  const need = unmet(t), next = nextTask();
  if (learn() ? t !== next : need) {
    const why = need ? `${t.why ?? ''} Сначала: ${need.title.toLowerCase()}.` : `Собираем по порядку. Сейчас очередь: ${next.title.toLowerCase()}.`;
    if (learn()) { toast(why.trim()); sfx.error(); } else mistake(`Рано. ${why}`);
    t.chip.classList.remove('shake'); void t.chip.offsetWidth; t.chip.classList.add('shake');
    return;
  }
  if (state.task) cancel(true);
  hideToast();
  sfx.pick();
  runTask(t);
}
function cancel(quiet) {
  if (!state.task || state.step > 0 || state.busy) return;
  cur = null; clearMarkers(); clearSpots(); driver.visible = false;
  if (held) putDown(held);
  state.task = null; ui.card.hidden = true;
  if (!quiet) { sfx.drop(); overview(); }
  renderUI();
}

async function runTask(t) {
  const e = epoch;
  state.task = t; state.step = 0;
  renderUI();
  for (let i = 0; i < t.steps.length; i++) {
    state.step = i;
    const step = t.steps[i], nextPlace = t.steps.slice(i).find((s) => s.type === 'place');
    if (step.type === 'paste') pickUp(null); else if (nextPlace && (i === 0 || step.type === 'place')) pickUp(nextPlace.obj);
    focus(step.view);
    await new Promise((res) => { cur = { step, res }; begin(step); });
    if (e !== epoch) return;
    cur = null; clearMarkers(); clearSpots();
  }
  t.done = true;
  state.task = null; ui.card.hidden = true; driver.visible = false;
  notify('progress', { installed: B.tasks.filter((x) => x.done).length, total: B.tasks.length, part: t.id });
  save();
  if (t.id === 'power') { runOS(); return; }
  toast(`Готово: ${t.title.toLowerCase().replace('ssd', 'SSD')}.`, 'good');
  overview(); renderUI();
}

// Завершает текущий шаг.
function complete(step) {
  if (cur?.step !== step) return;
  finishStep(step);
  shadowDirty = 3;
  cur.res();
}

function begin(step) {
  bulk = false;
  if (step.type === 'place') {
    if (step.turn) state.turn = learn() ? 1 : 1 + Math.floor(Math.random() * 3);
    showMarkers(step);
  } else if (step.type === 'click') {
    addSpot(step.parent, step.pos, step.label, 'tap', () => doClick(step));
  } else if (step.type === 'hold') {
    step.k = 0; step.tick(0);
    step.spot = addSpot(step.parent, step.pos, step.label, 'press', () => { step.on = true; }, () => { step.on = false; });
  } else if (step.type === 'screws') {
    step.list.forEach((s, i) => {
      s.pivot.visible = true; s.set(0);
      s.spot = addSpot(s.pivot, V(0, 0.05, 0), `${step.label}: крепление ${i + 1}`, 'press', () => grabScrew(step, s), () => { s.on = false; });
    });
    updateScrews(step);
  } else if (step.type === 'paste') {
    step.k = 0; step.setBlob(0);
    const sy = step.syringe;
    step.parent.attach(sy);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + 0.28, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -0.3));
    state.busy = true;
    flyLocal(sy, step.pos.clone().add(V(0, 0, 0.03)), q, 1, 0.8, easeInOut, 0).then(() => { state.busy = false; });
    step.spot = addSpot(step.parent, step.pos, step.label, 'press', () => { step.on = true; }, () => releasePaste(step));
  }
  renderCard(); renderUI();
}

// --- поставить деталь ---
function tryPlace(slot) {
  const step = cur?.step;
  if (!step || step.type !== 'place' || state.busy) return;
  const ok = slot === step.slot || step.accepts?.(slot.id);
  if (!ok) {
    const m = markers.find((x) => x.userData.slot === slot); if (m) m.userData.flash = 1;
    const special = slot.wrong && state.task.id === (slot.id === 'hdmiBoard' ? 'hdmi' : 'ram');
    mistake(special ? slot.wrong : `Это ${slot.title}. Сюда не подходит: ${state.task.title.toLowerCase().replace('ssd', 'SSD')}.`);
    return;
  }
  if (step.turn && state.turn % 4) {
    if (learn()) { sfx.error(); toast('Процессор повёрнут не так. Поверните его, чтобы золотой треугольник встал к треугольнику у сокета.'); } else mistake('Процессор повёрнут не так: золотые треугольники должны совпасть. Силой его ставить нельзя — погнутся контакты.');
    return;
  }
  step.choose?.(slot.id);
  install(step);
}
async function install(step) {
  const e = epoch, o = step.obj;
  state.busy = true; held = null; clearMarkers(); renderCard();
  ui.main.disabled = true;
  if (step.run) {
    const p = step.run.parent.localToWorld(step.run.userData.end.clone());
    await flyLocal(o, p, o.quaternion.clone(), 0.3, 0.45);
    if (e !== epoch) return;
    o.visible = false;
    await tween(T(0.7), (k) => step.run.userData.set(k, 0));
    sfx.click();
  } else {
    step.slot.parent.attach(o);
    const far = step.pos.clone().add(step.approach);
    await flyLocal(o, far, step.q, 1, 0.55);
    if (e !== epoch) return;
    await flyLocal(o, step.pos, step.q, 1, 0.3, easeIn);
    (sfx[step.sound] ?? sfx.place)();
  }
  if (e !== epoch) return;
  state.busy = false; ui.main.disabled = false;
  complete(step);
}

// --- щёлкнуть ---
async function doClick(step) {
  if (cur?.step !== step || state.busy) return;
  const e = epoch;
  state.busy = true; clearSpots(); ui.main.disabled = true;
  await tween(T(step.dur ?? 0.55), (k) => step.tick(k));
  if (e !== epoch) return;
  (sfx[step.sound] ?? sfx.click)();
  state.busy = false; ui.main.disabled = false;
  complete(step);
}

// --- винты ---
const pendingScrews = (step) => step.list.filter((s) => s.k < 1);
function nextScrew(step) { return pendingScrews(step)[0]; }
function grabScrew(step, s) {
  if (state.busy || s.k >= 1) return;
  const done = step.list.filter((x) => x.k >= 1);
  if (step.cross && done.length === 1 && s !== step.list[step.list.indexOf(done[0]) ^ 1]) {
    if (learn()) { toast('Теперь — крепление по диагонали от первого: так кулер прижмётся ровно.'); sfx.error(); } else mistake('Кулер крепят крест-накрест, иначе он встанет с перекосом.');
    return;
  }
  step.list.forEach((x) => { x.on = false; });
  s.on = true; step.active = s;
}
function updateScrews(step) {
  const n = nextScrew(step);
  step.list.forEach((s) => { s.spot?.el.classList.toggle('dim', learn() && s !== n); s.spot?.el.classList.toggle('done', s.k >= 1); });
  renderCard();
}
let tickAcc = 0;
function driveScrew(step, dt) {
  const s = step.list.find((x) => x.on);
  const tool = s ?? step.active ?? nextScrew(step);
  if (s) {
    s.set(Math.min(1, s.k + dt / (bulk ? 0.28 : step.clip ? 0.4 : 0.75)));
    ring(s.spot, s.k); shadowDirty = 1;
    tickAcc += dt; if (tickAcc > 0.075 && !step.clip) { tickAcc = 0; sfx.ratchet(); }
    if (s.k >= 1) {
      s.on = false; step.active = null; (step.clip ? sfx.latch : sfx.tight)(); navigator.vibrate?.(12);
      if (!pendingScrews(step).length) { complete(step); return; }
      updateScrews(step);
      if (bulk) nextScrew(step).on = true;
      else if (ui.main.dataset.down) { const n = nextScrew(step); n.on = true; }
    }
  }
  // отвёртка подлетает к текущему винту и вращается вместе с ним
  if (step.clip) { driver.visible = false; return; }
  if (tool) {
    const fresh = !driver.visible;
    driver.visible = true;
    tool.pivot.getWorldQuaternion(tq2);
    tv2.set(0, tool.screw.position.y + tool.head + (tool.on ? 0 : 0.16), 0).applyQuaternion(tq2);
    tool.pivot.getWorldPosition(tv).add(tv2);
    const k = fresh ? 1 : 1 - Math.exp(-dt * (tool.on ? 26 : 9));
    driver.position.lerp(tv, k);
    tq.setFromAxisAngle(Y, -tool.k * Math.PI * 10); tq2.multiply(tq);
    if (tool.on) driver.quaternion.copy(tq2); else driver.quaternion.slerp(tq2, k);
  }
}

// --- термопаста ---
const PASTE = { min: 0.75, max: 1.3, full: 2 };
function releasePaste(step) {
  if (!step.on) return;
  step.on = false;
  if (cur?.step !== step || state.busy) return;
  if (step.k < PASTE.min) { toast('Маловато: паста не покроет всю крышку. Добавьте ещё.'); return; }
  if (step.k > PASTE.max) {
    const text = 'Слишком много: излишки вытекут на плату. Протираем салфеткой и пробуем снова.';
    if (learn()) { toast(text); sfx.error(); } else mistake(text);
    state.busy = true;
    const from = step.k;
    tween(T(0.7), (k) => step.setBlob(from * (1 - k))).then(() => { step.k = 0; step.setPlunger(0); state.busy = false; });
    return;
  }
  const e = epoch, sy = step.syringe;
  state.busy = true; sfx.click(); clearSpots();
  scene.attach(sy);
  putDown(sy).then(() => { if (e !== epoch) return; state.busy = false; complete(step); });
}

function updateStep(dt) {
  const step = cur?.step;
  if (!step) return;
  if (step.type === 'screws') { if (!state.busy) driveScrew(step, dt); return; }
  driver.visible = false;
  if (state.busy) return;
  if (step.type === 'hold' && step.on) {
    step.k = Math.min(1, step.k + dt / step.dur); step.tick(easeIn(step.k)); ring(step.spot, step.k); shadowDirty = 1;
    if (step.k >= 1) { step.on = false; (sfx[step.sound] ?? sfx.place)(); navigator.vibrate?.(12); complete(step); }
  } else if (step.type === 'paste') {
    if (step.on) {
      step.k = Math.min(PASTE.full, step.k + dt * 0.62); step.setBlob(step.k); step.setPlunger(step.k); shadowDirty = 1;
      tickAcc += dt; if (tickAcc > 0.12) { tickAcc = 0; sfx.squeeze(); }
      if (step.k >= PASTE.full) releasePaste(step);
    }
    ring(step.spot, step.k / PASTE.full);
    $('#gauge b').style.left = `${step.k / PASTE.full * 100}%`;
  }
}

// Главная кнопка карточки повторяет действие в сцене — удобно с клавиатуры и на телефоне.
bindHold(ui.main, () => {
  const step = cur?.step;
  if (!step || state.busy) return;
  if (step.type === 'screws') { const s = step.active ?? nextScrew(step); if (s) grabScrew(step, s); } else if (step.type === 'hold' || step.type === 'paste') step.on = true;
}, () => {
  const step = cur?.step;
  if (!step) return;
  if (step.type === 'place') tryPlace(step.slot);
  else if (step.type === 'click') doClick(step);
  else if (step.type === 'screws') step.list.forEach((s) => { if (!bulk) s.on = false; });
  else if (step.type === 'hold') step.on = false;
  else if (step.type === 'paste') releasePaste(step);
});
$('#btn-rest').addEventListener('click', () => { const s = cur?.step; if (s?.type === 'screws') { bulk = true; s.active = null; const n = nextScrew(s); if (n) n.on = true; $('#btn-rest').hidden = true; } });
$('#btn-turn').addEventListener('click', turnPart);
function turnPart() { if (cur?.step?.turn && !state.busy) { state.turn = (state.turn + 1) % 4; sfx.key(); } }
$('#btn-back').addEventListener('click', () => cancel());
$('#btn-hint').addEventListener('click', () => { if (cur?.step.type === 'place') { state.hints++; state.mistakes++; showMarkers(cur.step, true); $('#card-text').textContent = cur.step.text; renderUI(); $('#btn-hint').hidden = true; } });
$('#btn-next').addEventListener('click', () => { const n = nextTask(); if (n) select(n); });
ui.dock.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) select(B.byId[b.dataset.id]); });

// ---------- запуск системы ----------
const os = createOS({
  root: $('#os'), screen: $('#os-screen'), draw: drawScreen, speed: +params.get('os') || 1,
  onMistake: (text) => { if (learn()) toast(text); else mistake(text); },
  removeFlash: () => new Promise((res) => {
    const e = epoch, f = B.flash;
    focus(B.flashView);
    addSpot(B.pc, B.flashPos, 'Извлечь флешку', 'tap', async () => {
      if (state.busy) return;
      state.busy = true; clearSpots(); hideToast(); sfx.usb();
      scene.attach(f);
      await flyLocal(f, f.position.clone().add(V(0, 1.1, 0.3)), f.quaternion.clone(), 1, 0.4);
      await flyLocal(f, f.userData.item.home.p, f.userData.item.home.q, 1, 0.7);
      if (e !== epoch) return;
      state.busy = false; viewMonitor(); await wait(T(0.5)); if (e === epoch) res();
    });
    toast('Извлеките флешку из порта на корпусе.');
  }),
});
function viewMonitor() {
  turnCase(0);
  const m = monitor.rotation.y;
  look(V(0, 2.05, 0).applyAxisAngle(Y, m).add(monitor.position), 6.4 * clamp(1.5 / aspect, 1, 2.4), m, 1.5);
}
async function runOS() {
  const e = epoch;
  state.os = true; state.powered = true;
  sfx.power(); renderUI();
  look(V(1.4, 2.1, -0.4), 14 * fit(), 0.2, 1.25);
  tween(1.6, (k) => { state.power = k; });
  await wait(T(2.0)); if (e !== epoch) return;
  viewMonitor();
  await wait(T(0.9)); if (e !== epoch) return;
  await os.start(state.cart, { exam: !learn() }); if (e !== epoch) return;
  showResult();
}
function showResult() {
  if (state.lesson) { notify('complete', { seconds: Math.round(state.elapsed), mistakes: state.mistakes, cart: state.cart }); return; }
  const exam = !learn(), m = state.mistakes, stars = !exam ? 0 : m === 0 ? 3 : m <= 3 ? 2 : 1, order = ORDERS.find((o) => o.id === state.order);
  setScreen('result');
  look(V(1.5, 2.1, -0.4), 14.6 * fit(), 0.2, 1.27);
  const star = '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/>';
  $('#stars').hidden = !exam;
  $('#stars').innerHTML = [1, 2, 3].map((i) => `<svg viewBox="0 0 24 24" class="${i <= stars ? 'on' : ''}">${star}</svg>`).join('');
  $('#result-title').textContent = exam ? 'Экзамен сдан' : 'Заказ выполнен';
  $('#result-text').textContent = exam ? (stars === 3 ? 'Ни одной ошибки — так собирают мастера.' : stars === 2 ? 'Компьютер работает. Пара неточностей — и будет идеально.' : 'Компьютер работает, но ошибок многовато. Попробуйте ещё раз.')
    : `«${order.name}»: компьютер собран, система установлена. Теперь попробуйте без подсказок.`;
  $('#result-time').textContent = fmt(state.elapsed);
  $('#result-price').textContent = money(total(state.cart));
  $('#result-mistakes').textContent = m; $('#fact-mistakes').hidden = !exam;
  $('#btn-again').textContent = exam ? 'Новый заказ' : 'Пройти экзамен';
  $('#btn-other').hidden = exam;
  $('#btn-again').focus({ preventScroll: true });
  notify('complete', { mode: state.mode, order: state.order, seconds: Math.round(state.elapsed), mistakes: m, stars, price: total(state.cart), cart: state.cart });
  save(true);
}

// ---------- создание сборки и переходы ----------
function clearBuild() {
  epoch++;
  for (const t of tweens) t.res(); tweens.clear();
  os.stop(); sfx.stop();
  cur = null; held = null; drag.on = false; driver.visible = false; bulk = false;
  clearMarkers(); clearSpots();
  B?.dispose(); B = null;
  Object.assign(state, { task: null, step: 0, busy: false, power: 0, powered: false, os: false, turn: 0 });
  ui.card.hidden = true; ui.next.hidden = true; ui.main.disabled = false; ui.toast.classList.remove('show');
  drawScreen('off');
}
function makeBuild(cart) {
  clearBuild();
  reg = makeRegistry();
  B = withRegistry(reg, () => createBuild(cart, scene));
  shadowDirty = 10;
}
function finishTask(t) { t.steps.forEach(finishStep); t.done = true; }

const DEMO = { case: 'case-rgb', mobo: 'mobo-v-pro', cpu: 'cpu-v7', cooler: 'cooler-rgb', paste: 'paste-pro', ram: 'ram-5-32', ssd: 'ssd-1000', gpu: 'gpu-90', psu: 'psu-850', os: 'os-altair' };
function menuView() { look(V(0.5, 2.05, -0.6), 12.4 * fit(1.7), 0.3, 1.24); }
function toMenu() {
  makeBuild(DEMO);
  B.tasks.filter((t) => t.id !== 'flash' && t.id !== 'power').forEach(finishTask);
  B.flash.visible = false;
  B.byId.paste.obj.visible = false;
  state.power = 1; state.powered = true;
  drawScreen('desktop', { lines: [['Процессор', '12 ядер'], ['Память', '32 ГБ'], ['Накопитель', '1 ТБ'], ['Графика', '16 ГБ'], ['Питание', '850 Вт']] });
  setScreen('menu'); menuView();
  Object.assign(rig, { az: rig.g.az, pol: rig.g.pol, dist: rig.g.dist }); rig.target.copy(rig.g.target);
  save(true);
}
function toShop(order) {
  Object.assign(state, { order, mistakes: 0, hints: 0, elapsed: 0, cart: null });
  setScreen('shop');
  shop.open(state.mode, order);
  notify('start', { mode: state.mode, order });
}
// opt — для уроков: only — какие задачи оставить, extend — добавить свои, quiet — без приветствия.
function startBuild(cart, done = [], opt = {}) {
  state.cart = cart;
  makeBuild(cart);
  releaseThumbs();
  done.forEach((id) => B.byId[id] && finishTask(B.byId[id]));
  opt.extend?.(B);
  if (opt.only) { B.all = B.tasks; B.tasks = opt.only.map((id) => B.byId[id]).filter(Boolean); }
  B.shuffled = B.tasks.map((t) => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  setScreen('build');
  renderDock(); overview(); renderUI();
  if (!done.length && !opt.quiet) {
    // детали «выкладываются» на стол
    B.movable.forEach((o, i) => { const y = o.position.y; if (calm) return; o.position.y = y + 3 + i * 0.25; const y0 = o.position.y; tween(0.5 + i * 0.05, (k) => { if (held !== o && o.parent === scene) o.position.y = lerp(y0, y, k); }, (k) => 1 - (1 - k) ** 3); });
    toast(learn() ? 'Детали доставлены. Начинаем с платы на столе.' : 'Детали доставлены. Соберите компьютер в правильном порядке.');
  }
  save();
}
const shop = createShop({ onBuild: (cart) => (state.lesson?.onCart ? state.lesson.onCart(cart) : startBuild(cart)), onMistake: (n) => { state.mistakes += Math.max(1, n); toast(`В заказе есть проблемы. Ошибок: ${state.mistakes}.`, 'bad'); } });

// Прогресс хранится в браузере, чтобы сборку можно было продолжить.
const KEY = 'pcw-build-2';
const snapshot = () => (!state.lesson && state.screen === 'build' && B && !state.os ? { mode: state.mode, order: state.order, cart: state.cart, mistakes: state.mistakes, elapsed: Math.round(state.elapsed), done: B.tasks.filter((t) => t.done).map((t) => t.id) } : null);
function save(clear) { if (state.lesson) return; try { const s = clear ? null : snapshot(); if (s) localStorage.setItem(KEY, JSON.stringify(s)); else if (clear) localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } }
function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
function resume(s) {
  if (!s?.cart || !Object.values(s.cart).every((id) => itemById[id])) return false;
  Object.assign(state, { mode: s.mode === 'exam' ? 'exam' : 'learn', order: s.order, mistakes: s.mistakes | 0, elapsed: +s.elapsed || 0 });
  startBuild(s.cart, (s.done ?? []).filter((id) => id !== 'power'));
  return true;
}
function notify(event, detail = {}) { if (state.lesson) { state.lesson.on?.(event, detail); return; } if (window.parent !== window) window.parent.postMessage({ source: 'pc-workshop', event, ...detail }, '*'); }

// ---------- меню ----------
$('#orders').innerHTML = ORDERS.map((o) => `<button type="button" data-order="${o.id}"><b>${o.name}</b><small>${o.text}</small><span>${o.budget ? `до ${money(o.budget)}` : 'без бюджета'}</span></button>`).join('');
$('#orders').addEventListener('click', (e) => { const b = e.target.closest('[data-order]'); if (b) { sfx.pick(); toShop(b.dataset.order); } });
function setMode(m) { state.mode = m; document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m))); $('#mode-text').textContent = m === 'learn' ? 'Подсказки ведут по шагам и объясняют, зачем нужна каждая деталь.' : 'Без подсказок: совместимость, порядок и места выбираете сами. Ошибки считаются.'; }
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { sfx.key(); setMode(b.dataset.mode); }));
$('#btn-resume').addEventListener('click', () => resume(pendingSave));
$('#btn-menu').addEventListener('click', () => openMenu());
$('#shop-back').addEventListener('click', () => openMenu());
$('#btn-again').addEventListener('click', () => { if (learn()) { setMode('exam'); toShop(state.order); } else openMenu(); });
$('#btn-other').addEventListener('click', () => openMenu());
let pendingSave = null;
function openMenu() {
  pendingSave = snapshot() ?? null;
  toMenu();
  if (pendingSave) { try { localStorage.setItem(KEY, JSON.stringify(pendingSave)); } catch { /* хранилище недоступно */ } }
  $('#btn-resume').hidden = !pendingSave;
}
const soundBtn = $('#btn-sound');
function renderSound() { soundBtn.setAttribute('aria-label', isMuted() ? 'Включить звук' : 'Выключить звук'); $('#sound-waves').style.display = isMuted() ? 'none' : ''; }
soundBtn.addEventListener('click', () => { setMuted(!isMuted()); renderSound(); if (!isMuted()) sfx.pick(); });
renderSound();

// ---------- ввод в сцене ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), pointers = new Map();
let moved = 0, pinch = 0, hovered = null;
const toNdc = (e) => { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); return ndc; };
function hitMarker() {
  const h = ray.intersectObjects(markers, false);
  // среди перекрывающихся мест выбираем самое маленькое
  return h.map((x) => x.object).sort((a, b) => a.scale.x * a.scale.y * a.scale.z - b.scale.x * b.scale.y * b.scale.z)[0]?.userData.slot;
}
function hitPart() {
  if (!B) return null;
  const list = B.movable.filter((o) => o.parent === scene && o.visible && o !== held);
  for (let o = ray.intersectObjects(list, true)[0]?.object; o; o = o.parent) if (o.userData.task) return o;
  return null;
}
canvas.addEventListener('pointerdown', (e) => {
  if (state.screen !== 'build') return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  toNdc(e); moved = pointers.size > 1 ? 99 : 0;
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag.on = false; return; }
  if (held && !state.busy && cur?.step.type === 'place') {
    const it = held.userData.item, c = project(held.localToWorld(it.center.clone()), V()), r = canvas.getBoundingClientRect();
    if (Math.hypot(c.x - (e.clientX - r.left), c.y - (e.clientY - r.top)) < Math.max(70, canvas.clientHeight * 0.13)) { drag.on = true; drag.x = ndc.x; drag.y = ndc.y; canvas.style.cursor = 'grabbing'; }
  }
});
canvas.addEventListener('pointermove', (e) => {
  idle = 0;
  const p = pointers.get(e.pointerId);
  toNdc(e);
  if (!p) {
    if (e.pointerType !== 'mouse' || state.screen !== 'build' || state.busy) return;
    ray.setFromCamera(ndc, camera);
    const slot = markers.length && hitMarker();
    hovered = slot || state.lesson?.pick ? null : hitPart();
    if (hovered?.userData.task.done || (state.task && state.step > 0)) hovered = null;
    canvas.style.cursor = slot || hovered ? 'pointer' : 'grab';
    canvas.title = hovered ? hovered.userData.task.name : '';
    return;
  }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY; moved += Math.hypot(dx, dy);
  if (drag.on) { drag.x = ndc.x; drag.y = ndc.y; return; }
  if (pointers.size === 1) { if (moved > 6) { rig.g.az -= dx * 0.006; rig.g.pol -= dy * 0.005; canvas.style.cursor = 'grabbing'; } } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch > 0 && d > 0) rig.g.dist *= pinch / d; pinch = d;
  }
  limitRig();
});
function pointerEnd(e) {
  if (!pointers.delete(e.pointerId)) return;
  canvas.style.cursor = 'grab';
  toNdc(e); ray.setFromCamera(ndc, camera);
  if (drag.on) {
    drag.on = false;
    if (moved < 6 || e.type !== 'pointerup') return;
    // бросили рядом с местом — ставим
    const best = markers.map((m) => [screenDist(m.userData.slot.parent.localToWorld(m.userData.slot.center.clone())), m.userData.slot]).sort((a, b) => a[0] - b[0])[0];
    const direct = hitMarker();
    if (direct) tryPlace(direct); else if (best && best[0] < 90) tryPlace(best[1]);
    return;
  }
  if (e.type !== 'pointerup' || moved > 6 || pointers.size || state.busy || state.screen !== 'build') return;
  if (state.lesson?.pick) { state.lesson.pick(ray, e); return; }
  const slot = markers.length && hitMarker();
  if (slot) { tryPlace(slot); return; }
  const o = hitPart();
  if (o) select(o.userData.task);
}
canvas.addEventListener('pointerup', pointerEnd);
canvas.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('pointerleave', () => { hovered = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (state.screen !== 'build') return; rig.g.dist *= Math.exp(e.deltaY * 0.0012); limitRig(); idle = 0; }, { passive: false });
addEventListener('keydown', (e) => {
  if (state.screen !== 'build' || e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') cancel();
  if (e.code === 'KeyR') turnPart();
});

// ---------- кадр ----------
const clock = new THREE.Clock();
let idle = 0, slow = 0, lastSec = -1, now = 0;
function update(dt) {
  now += dt;
  for (const w of [...tweens]) { w.t += dt; const k = Math.min(1, w.t / w.dur); w.fn(w.ease(k)); if (k >= 1) { tweens.delete(w); w.res(); } }
  if ((state.screen === 'build' || state.screen === 'shop') && !document.hidden) state.elapsed += dt;
  const sec = Math.floor(state.elapsed);
  if (sec !== lastSec) { lastSec = sec; ui.time.textContent = fmt(sec); }
  const moving = updateRig(dt, now);
  camera.updateMatrixWorld();
  updateHeld(dt, now); updateStep(dt);
  const pulse = 0.5 + 0.5 * Math.sin(now * 4);
  for (const m of markers) {
    const u = m.userData, was = u.flash; u.flash = Math.max(0, u.flash - dt * 1.8);
    if (was > 0) { const c = u.flash > 0 ? COLOR.bad : u.color; m.material.color.setHex(c); m.children[0].material.color.setHex(c); }
    m.material.opacity = 0.1 + 0.14 * pulse + u.flash * 0.45;
  }
  let lifting = false;
  B?.movable.forEach((o) => {
    if (o.parent !== scene || o === held || tweens.size) return;
    const goal = hovered === o && !state.busy ? 0.12 : 0, y = o.userData.item.home.p.y + goal;
    if (Math.abs(o.position.y - y) > 0.002) { o.position.y = lerp(o.position.y, y, 1 - Math.exp(-dt * 14)); lifting = true; }
  });
  const pw = state.power;
  if (pw > 0 || key.intensity !== LIGHT.key) {
    // чем меньше в сборке подсветки, тем меньше приглушаем свет мастерской
    const lit = reg.leds.length > 0 ? 1 : 0, dim = pw * (B?.items.case.look.led ? 1 : lit ? 0.75 : 0.35);
    key.intensity = lerp(LIGHT.key, 0.75, dim); fill.intensity = lerp(LIGHT.fill, 0.2, dim); rim.intensity = lerp(LIGHT.rim, 0.45, dim);
    scene.environmentIntensity = lerp(LIGHT.env, 0.3, dim);
    const hue = (ph) => 0.62 + 0.13 * Math.sin(now * 0.7 + ph * 6.28), rgb = B?.items.case.look.led ? 1 : 0;
    if (B) B.pc.userData.ring.emissiveIntensity = pw * 2.5;
    if (!calm || pw < 1) for (const r of reg.rotors) r.obj.rotateZ(-r.speed * pw * dt);
    for (const l of reg.leds) { l.mat.emissive.setHSL(hue(l.phase), 0.9, 0.55); l.mat.emissiveIntensity = pw * 3.2 * l.gain; }
    glows.forEach((g, i) => { const on = i < 2 ? rgb : 0; g.visible = pw > 0 && !!on; g.material.color.setHSL(hue(g.userData.phase), 0.9, 0.6); g.material.opacity = pw * 0.32; });
    glowA.color.setHSL(hue(0), 0.9, 0.6); glowB.color.setHSL(hue(0.4), 0.9, 0.6);
    glowA.intensity = pw * (rgb ? 9 : lit ? 2.5 : 0); glowB.intensity = glowA.intensity * 0.8;
    screenLight.intensity = pw * 2.2;
  } else scene.environmentIntensity = LIGHT.env;
  if (tweens.size || held || lifting) shadowDirty = Math.max(shadowDirty, 1);
  return moving || lifting || tweens.size || held || cur || state.power > 0;
}
function draw() {
  if (shadowDirty > 0 && quality > 0) { renderer.shadowMap.needsUpdate = true; shadowDirty--; }
  if (composer) { bloom.enabled = state.power > 0.02; composer.render(); } else renderer.render(scene, camera);
  updateSpots();
}
// Если кадры идут медленно, качество снижается по одному уровню.
function adapt(raw) {
  if (forced != null || document.hidden) return;
  slow = raw > 0.036 ? slow + 1 : Math.max(0, slow - 1.5);
  if (slow < 45 || quality === 0) return;
  slow = 0; quality--;
  if (quality === 0) { key.castShadow = false; }
  resize();
}
function frame() {
  requestAnimationFrame(frame);
  const raw = clock.getDelta();
  if (state.screen === 'shop' || params.has('manual')) return;
  const active = update(Math.min(raw, 0.05));
  const covered = !$('#os').hidden;             // под экраном монитора сцену почти не видно
  idle = active && !covered ? 0 : idle + 1;
  if (idle < 20) { draw(); if (raw < 0.5) adapt(raw); }
}

// ---------- старт ----------
function boot(saved) {
  setMode('learn');
  resize();
  if (!(saved?.cart && resume(saved))) {
    const s = load();
    toMenu();
    if (s?.cart && s.done?.length && Object.values(s.cart).every((id) => itemById[id])) { pendingSave = s; $('#btn-resume').hidden = false; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* хранилище недоступно */ } }
  }
  frame(); notify('ready');
  document.body.dataset.ready = '1';
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => snapshot() ?? {});
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});

// Возврат из урока в меню: сохранённая свободная сборка не трогается.
function leaveLesson() {
  toMenu(); state.lesson = null;
  const s = load();
  pendingSave = s?.cart && s.done?.length && Object.values(s.cart).every((id) => itemById[id]) ? s : null;
  $('#btn-resume').hidden = !pendingSave;
}

// Небольшой API для страницы-хозяина и автотестов.
window.PCWorkshop = {
  state, rig, camera, scene, suggest, toMenu: openMenu, startBuild, setMode, select, finishTask, renderUI, look, focus, turnCase, toShop, leaveLesson, pickUp, putDown, tween, drawScreen, toast, monitor, viewMonitor,
  touch(n = 3) { shadowDirty = Math.max(shadowDirty, n); idle = 0; }, get held() { return held; }, get aspect() { return aspect; }, overview, project, draw,
  get build() { return B; }, get step() { return cur?.step; }, get quality() { return quality; }, get composer() { return composer; },
  async advance(sec, dt = 1 / 30, render = true) { for (let t = 0; t < sec; t += dt) { update(dt); await null; await null; await null; } if (render) draw(); else updateSpots(); },
};
