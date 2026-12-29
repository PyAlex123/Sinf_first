// Уроки поверх «Мастерской ПК»: выбор класса, ход занятия, звёзды. Содержание — в data/*.js.
import { makeScenes, NAMES, CART, BENCH_TASKS, CASE_TASKS } from './scenes.js';
import { addDevices, deskView, buildDevice } from './devices.js';
import { setSay, QUIZ, esc } from './quiz.js';
import { CLASSES } from './data/index.js';
import { ORDERS, ITEMS, itemById, money, total } from '../js/catalog.js';
import { VIEW, renderThumbs, thumb, releaseThumbs } from '../js/thumbs.js';
import { sfx, isMuted } from '../js/audio.js';
import { V } from '../js/kit.js';

const $ = (s) => document.querySelector(s), html = document.documentElement;
const q = new URLSearchParams(location.search);
const LOCK = CLASSES.some((c) => c.id === +q.get('klass')) ? +q.get('klass') : null;      // платформа открывает один класс
const TEACHER = q.get('teacher') != null ? q.get('teacher') === '1' : !LOCK;
const KEY = 'pcw-lessons-1';
let W, S, store = {}, run = 0, sess = null, raf = 0, pins = [];
try { store = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* хранилище недоступно */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* хранилище недоступно */ } };
const send = (event, detail = {}) => { if (window.parent !== window) window.parent.postMessage({ source: 'pc-workshop', event, ...detail }, '*'); };
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.500l2.900 6 6.600.900-4.800 4.600 1.200 6.500L12 17.400l-5.900 3.100 1.200-6.500L2.500 9.400l6.600-.900z"/></svg>';
const stars = (n) => `<span class="l-stars" role="img" aria-label="Звёзд: ${n} из 3">${[1, 2, 3].map((i) => STAR.replace('<svg', `<svg class="${i <= n ? 'on' : ''}"`)).join('')}</span>`;
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? b : c);
const say = (en, ru) => (sess?.klass.id === 4 ? en : ru);                             // «ты» в 4 классе, «вы» дальше
setSay(say);

const el = { hub: $('#hub'), card: $('#l-card'), sheet: $('#l-sheet'), head: $('#l-head'), pins: $('#l-pins'), msg: $('#l-msg') };
function mode(name) { html.dataset.lesson = name; html.classList.toggle('l-on', name !== 'free'); el.hub.hidden = name !== 'hub'; el.head.hidden = !(name === 'lesson'); if (name !== 'lesson') { el.card.hidden = el.sheet.hidden = true; clearPins(); } $('#l-home').hidden = name !== 'free' || !!LOCK; }

let msgTimer = 0;
function message(text, tone = '') { if (!text) return; el.msg.textContent = text; el.msg.className = `toast show ${tone}`; clearTimeout(msgTimer); msgTimer = setTimeout(() => el.msg.classList.remove('show'), 1800 + text.length * 38); }

// ---------- картинки деталей ----------
const PIC = { cpu: 'cpu-v5', ram: 'ram-4-32', ssd: 'ssd-1000', gpu: 'gpu-70', psu: 'psu-650', mobo: 'mobo-v-base', cooler: 'cooler-tower', case: 'case-mesh', paste: 'paste-std', flash: 'os-altair' };
for (const id of ['printer', 'headphones', 'speaker', 'mic', 'webcam', 'router', 'printer3d', 'keyboard', 'mouse', 'monitor']) VIEW[`dev-${id}`] = () => [buildDevice(id), id === 'monitor' ? [0.05, 0.35, 0] : id === 'keyboard' || id === 'mouse' ? [0.95, 0.35, 0] : [0.4, 0.5, 0]];
const picItem = (id) => (PIC[id] ? itemById[PIC[id]] : { id: `dev-${id}`, cat: `dev-${id}` });
const pic = (id) => { const i = picItem(id), t = thumb(i.id); return `<b class="l-pic" data-pic="${i.id}"${t ? ` style="background-image:url(${t})"` : ''}></b>`; };
async function loadPics(root) {
  const ids = [...new Set([...root.querySelectorAll('[data-pic]')].map((x) => x.dataset.pic))].filter((id) => !thumb(id));
  if (!ids.length) return;
  await renderThumbs(ids.map((id) => itemById[id] ?? { id, cat: id }), (i) => document.querySelectorAll(`[data-pic="${i.id}"]`).forEach((x) => { x.style.backgroundImage = `url(${thumb(i.id)})`; }));
  releaseThumbs();
}

function leave() { S.reset(); W.scene.fog.near = 24; W.scene.fog.far = 60; W.leaveLesson(); sess = null; }

// ---------- главный экран ----------
function hub(klass = LOCK) {
  run++; stopLoop();
  if (sess) leave();
  mode('hub'); document.title = 'Мастерская ПК';
  const c = CLASSES.find((x) => x.id === klass);
  if (!c) {
    el.hub.innerHTML = `<div class="sheet"><h1>Мастерская ПК</h1><p class="lead">Занятия о том, как устроен компьютер. Выберите класс.</p>
      <div class="l-classes">${CLASSES.map((x) => `<button type="button" data-class="${x.id}"><b>${x.id}</b><span>класс</span><small>${x.lessons.length} ${plural(x.lessons.length, 'занятие', 'занятия', 'занятий')}</small></button>`).join('')}</div>
      <button type="button" class="l-free" data-free><b>Свободный режим</b><small>Заказы на разные бюджеты, своя сборка, обучение и экзамен</small></button></div>`;
  } else {
    const got = store[c.id] ?? {};
    el.hub.innerHTML = `<div class="sheet wide">${LOCK ? '' : '<button type="button" class="icon-btn" data-back><svg viewBox="0 0 24 24"><path d="M14.500 5.500L8 12l6.500 6.500"/></svg><span>Все классы</span></button>'}
      <h1>${c.id} класс</h1><p class="lead">${esc(c.about)}</p>
      <ol class="l-list">${c.lessons.map((l, i) => `<li><button type="button" data-lesson="${i}"><i>${i + 1}</i><span><b>${esc(l.title)}</b><small>${esc(l.goal)}</small></span>${got[i + 1] ? stars(got[i + 1].stars) : ''}</button>${TEACHER ? `<button type="button" class="l-teach" data-teach="${i}">Учителю</button>` : ''}</li>`).join('')}</ol></div>`;
  }
  el.hub.scrollTop = 0;
  el.hub.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; sfx.pick();
    if (b.dataset.class) hub(+b.dataset.class); else if (b.dataset.free != null) free(); else if (b.dataset.back != null) hub(null);
    else if (b.dataset.lesson) lesson(c, +b.dataset.lesson); else if (b.dataset.teach) teacher(c, +b.dataset.teach);
  };
}
function free() { run++; stopLoop(); if (sess) leave(); mode('free'); }

// ---------- страница учителя: план и ответы собираются из данных занятия ----------
const answer = (b) => {
  if (b.type === 'choice') { const o = b.options[b.right ?? 0]; return o.text ?? o; }
  if (b.type === 'multi') return b.right.join('; ');
  if (b.type === 'text') return (b.fields ?? [b]).map((f) => `${f.label ? `${f.label}: ` : ''}${f.num != null ? String(f.num).replace('.', ',') : [].concat(f.answer)[0]}${f.unit ? ` ${f.unit}` : ''}`).join('; ');
  if (b.type === 'order') return b.items.map((t, i) => `${i + 1}) ${t}`).join('; ');
  if (b.type === 'match') return b.pairs.map((p) => `${p[0]} → ${p[1]}`).join('; ');
  if (b.type === 'sort') return b.groups.map((g) => `${g.name}: ${g.items.map((t) => t.text ?? t).join(', ')}`).join('. ');
  if (b.type === 'drivers') return `${b.model}: ${b.drivers[0]}`;
  if (b.type === 'fault') return `${b.symptom} Причина: ${b.causes[0].toLowerCase()}.`;
  return null;
};
const NAME = { explore: 'Рассматриваем в 3D', find: 'Найди деталь', build: 'Сборка', shop: 'Подбор деталей', fault: 'Ремонт', drivers: 'Драйверы', rest: 'Отдых для глаз' };
function teacher(c, i) {
  const l = c.lessons[i], t = l.teacher;
  const steps = l.blocks.filter((b) => b.type !== 'rest').map((b) => ({ n: b.title ?? b.ask ?? NAME[b.type], a: b.type === 'explore' ? b.items.map((x) => x.title).join(', ') : b.type === 'find' ? b.items.map((x) => `${x.ask.replace(/[?]$/, '')}: ${NAMES[x.t]}`).join('; ') : answer(b) }));
  el.sheet.innerHTML = `<div class="l-box l-teacher"><h2>${c.id} класс, занятие ${i + 1}. ${esc(l.title)}</h2><p>${esc(l.goal)}</p>
    <h3>Ход занятия, 45 минут</h3><ol class="l-plan">${t.plan.map(([m, x]) => `<li><b>${m} мин</b><span>${esc(x)}</span></li>`).join('')}</ol>
    ${t.real ? `<h3>На настоящей технике</h3><p>${esc(t.real)}</p>` : ''}${t.trouble ? `<h3>Где ошибаются</h3><p>${esc(t.trouble)}</p>` : ''}
    <h3>Задания и ответы</h3><ol class="l-answers">${steps.map((s) => `<li><b>${esc(s.n)}</b>${s.a ? `<span>${esc(s.a)}</span>` : ''}</li>`).join('')}</ol>
    <h3>Звёзды</h3><p>Три звезды, если верно с первой попытки не меньше 90 % заданий; две, если не меньше 65 %; одна за пройденное занятие.</p>
    <div class="l-foot"><button type="button" class="btn primary" data-close>Закрыть</button></div></div>`;
  el.sheet.hidden = false; el.sheet.scrollTop = 0;
  el.sheet.onclick = (e) => { if (e.target.closest('[data-close]') || e.target === el.sheet) { el.sheet.hidden = true; el.sheet.innerHTML = ''; el.sheet.onclick = null; } };
  el.sheet.querySelector('[data-close]').focus({ preventScroll: true });
}

// ---------- ход занятия ----------
async function lesson(c, i) {
  const my = ++run, l = c.lessons[i];
  sess = { klass: c, i, l, points: 0, lost: 0, parts: [], t0: Date.now(), errors: 0 };
  W.state.lesson = { on: null, pick: null, view: null, onCart: null };
  html.dataset.klass = c.id; mode('lesson');
  $('#l-title').textContent = `Занятие ${i + 1}. ${l.title}`; document.title = `${l.title}, ${c.id} класс`;
  send('lesson-start', { klass: c.id, lesson: i + 1, title: l.title });
  startLoop();
  for (let k = 0; k < l.blocks.length; k++) {
    const b = l.blocks[k];
    $('#l-dots').innerHTML = l.blocks.map((_, n) => `<i class="${n < k ? 'done' : n === k ? 'now' : ''}"></i>`).join(''); $('#l-dots').setAttribute('aria-label', `Шаг ${k + 1} из ${l.blocks.length}`);
    const ctx = { points: 0, errors: 0, alive: () => my === run };
    idle();
    await (BLOCKS[b.type] ?? quizBlock)(b, ctx);
    if (my !== run) return;
    if (b.type !== 'rest' && b.type !== 'explore') { sess.points += ctx.points; sess.lost += Math.min(ctx.points, ctx.errors); sess.errors += ctx.errors; sess.parts.push([b.title ?? b.ask ?? NAME[b.type], ctx.errors]); }
    send('lesson-step', { klass: c.id, lesson: i + 1, step: k + 1, steps: l.blocks.length, errors: ctx.errors });
  }
  finish();
}
function idle() { W.state.lesson.on = W.state.lesson.pick = W.state.lesson.onCart = null; el.card.hidden = el.sheet.hidden = true; el.card.onclick = el.sheet.onclick = null; el.sheet.innerHTML = el.card.innerHTML = ''; html.classList.remove('l-build', 'l-shop'); clearPins(); $('#l-count').textContent = ''; }
function finish() {
  const { klass: c, i, points, lost, parts, errors, l } = sess, share = points ? 1 - lost / points : 1, n = share >= 0.9 ? 3 : share >= 0.65 ? 2 : 1, sec = Math.round((Date.now() - sess.t0) / 1000);
  idle(); $('#l-dots').innerHTML = l.blocks.map(() => '<i class="done"></i>').join('');
  store[c.id] ??= {}; const best = store[c.id][i + 1]; if (!best || best.stars <= n) store[c.id][i + 1] = { stars: n, errors, seconds: sec }; save();
  send('lesson-complete', { klass: c.id, lesson: i + 1, stars: n, errors, seconds: sec });
  sfx.win();
  const hard = parts.filter((p) => p[1]).sort((a, b) => b[1] - a[1]).slice(0, 3), next = c.lessons[i + 1];
  sheet(`<div class="l-done">${stars(n)}<h2>Занятие пройдено</h2><p>${errors ? `Ошибок: ${errors}. ` : 'Без единой ошибки. '}${esc(l.outcome)}</p>${hard.length ? `<h3>${say('Повтори', 'Стоит повторить')}</h3><ul>${hard.map((p) => `<li>${esc(p[0])}</li>`).join('')}</ul>` : ''}</div>
    <div class="l-foot">${next ? '<button type="button" class="btn primary" data-go="next">Следующее занятие</button>' : ''}<button type="button" class="btn${next ? '' : ' primary'}" data-go="list">К списку занятий</button><button type="button" class="btn" data-go="again">Пройти ещё раз</button></div>`);
  el.sheet.onclick = (e) => { const g = e.target.closest('[data-go]')?.dataset.go; if (g === 'list') hub(c.id); else if (g) lesson(c, g === 'next' ? i + 1 : i); };
}

// ---------- карточки ----------
function sheet(inner) { el.sheet.innerHTML = `<div class="l-box">${inner}</div>`; el.sheet.hidden = false; el.sheet.scrollTop = 0; return el.sheet.firstElementChild; }
function card(inner) { el.card.innerHTML = inner; el.card.hidden = false; return el.card; }
const press = (root, sel = '[data-ok]') => new Promise((res) => { const b = root.querySelector(sel); b.addEventListener('click', () => { sfx.key(); res(); }, { once: true }); b.focus({ preventScroll: true }); });

async function quizBlock(b, ctx) {
  ctx.points = (b.type === 'match' ? b.pairs.length : b.type === 'sort' ? b.groups.reduce((s, g) => s + g.items.length, 0) : b.type === 'order' ? b.items.length : b.type === 'text' ? (b.fields?.length ?? 1) : b.type === 'multi' ? 2 : b.type === 'drivers' ? 2 : 1);
  if (b.scene) S.open(b.scene, { devices: b.devices });
  const box = sheet(''), root = document.createElement('div'); root.className = 'l-quiz'; box.append(root);
  const api = {
    root, pic,
    miss(text) { ctx.errors++; sfx.error(); message(text, 'bad'); },
    async good(why) {
      if (why === null) { sfx.latch(); return; }
      sfx.usb(); el.msg.classList.remove('show');
      const f = document.createElement('div'); f.className = 'l-why'; f.innerHTML = `<p><b>Верно.</b> ${esc(why ?? '')}</p><button type="button" class="btn primary" data-ok>Дальше</button>`;
      root.querySelector('.l-foot')?.remove(); box.append(f); f.scrollIntoView({ block: 'nearest' }); await press(f);
    },
  };
  const p = QUIZ[b.type](b, api); loadPics(root); await p;
}

// --- метки на деталях ---
function clearPins() { pins = []; el.pins.innerHTML = ''; }
function addPins(ids, titles, onClick) {
  clearPins();
  ids.forEach((id, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'l-pin'; b.textContent = i + 1; b.setAttribute('aria-label', titles[i]); b.onclick = () => onClick(id); el.pins.append(b); pins.push({ id, b }); });
}
function loop() {
  raf = requestAnimationFrame(loop);
  for (const p of pins) { const c = S.center(p.id); if (!c) continue; const s = W.project(c, V()); p.b.style.transform = `translate(${s.x}px,${s.y}px)`; p.b.style.visibility = s.behind ? 'hidden' : ''; }
}
function startLoop() { cancelAnimationFrame(raf); loop(); }
function stopLoop() { cancelAnimationFrame(raf); clearPins(); }

const BLOCKS = {
  // рассмотреть детали: нажать каждую метку и прочитать
  async explore(b, ctx) {
    const T = S.open(b.scene, { devices: b.devices, power: b.power }), seen = new Set(), ids = b.items.map((x) => x.t);
    let at = null;
    const render = () => {
      const it = b.items.find((x) => x.t === at), all = seen.size === ids.length;
      card(`<p class="kind">${esc(b.title)}</p>${it ? `<h2>${esc(it.title)}</h2><p class="l-text">${esc(it.text)}</p>${it.facts ? `<dl class="l-spec">${it.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}` : `<h2>${esc(b.lead)}</h2><p class="l-text">${say('Нажимай на метки. Сцену можно крутить.', 'Нажимайте на метки. Сцену можно вращать и приближать.')}</p>`}
        <div class="l-foot"><span class="l-left">Изучено ${seen.size} из ${ids.length}</span><button type="button" class="btn primary" data-ok ${all ? '' : 'hidden'}>Дальше</button><button type="button" class="btn" data-more ${all ? 'hidden' : ''}>${at ? 'Следующая' : 'Начать'}</button></div>`);
    };
    const openOne = (id) => {
      if (!T[id]) return;
      at = id; seen.add(id); sfx.pick(); S.show(id);
      const t = T[id];
      if (t.lift) { S.show(null); if (W.held !== t.lift) W.pickUp(t.lift); } else { if (W.held) W.putDown(W.held); if (t.view) W.focus(t.view); else W.overview(); }
      pins.forEach((p) => { p.b.classList.toggle('seen', seen.has(p.id)); p.b.classList.toggle('on', p.id === id); });
      render();
    };
    addPins(ids, b.items.map((x) => x.title), openOne); render();
    W.state.lesson.pick = (ray, e) => { const id = S.pick(ray, ids, e); if (id) openOne(id); };
    el.card.onclick = (e) => { if (e.target.closest('[data-more]')) openOne(ids.find((x) => !seen.has(x))); };
    await new Promise((res) => { el.card.addEventListener('click', function h(e) { if (e.target.closest('[data-ok]')) { el.card.removeEventListener('click', h); sfx.key(); res(); } }); });
    if (ctx.alive() && W.held) W.putDown(W.held);
  },
  // показать деталь по вопросу, метки скрыты
  async find(b, ctx) {
    const names = NAMES, T = S.open(b.scene, { devices: b.devices }), all = Object.keys(T);
    ctx.points = b.items.length;
    for (let i = 0; i < b.items.length; i++) {
      const it = b.items[i]; let tries = 0;
      S.show(null); W.overview();
      card(`<p class="kind">${esc(b.title)}: ${i + 1} из ${b.items.length}</p><h2>${esc(it.ask)}</h2><p class="l-text">${say('Нажми на нужную деталь.', 'Нажмите на нужную деталь.')}</p><div class="l-foot"><button type="button" class="btn" data-hint>Подсказка</button></div>`);
      let hinted = false; const hint = () => { S.show(it.t); hinted = true; };
      el.card.onclick = (e) => { if (e.target.closest('[data-hint]') && !hinted) { ctx.errors++; hint(); } };
      await new Promise((res) => {
        W.state.lesson.pick = async (ray, e) => {
          const id = S.pick(ray, all, e); if (!id) return;
          const near = it.also?.includes(id);
          if (id === it.t || near) {
            W.state.lesson.pick = null; el.card.onclick = null; S.show(id, 'good'); sfx.usb();
            card(`<p class="kind">${esc(b.title)}: ${i + 1} из ${b.items.length}</p><h2>Верно, это ${esc(names[it.t])}</h2>${it.why ? `<p class="l-text">${esc(it.why)}</p>` : ''}<div class="l-foot"><button type="button" class="btn primary" data-ok>Дальше</button></div>`);
            await press(el.card); res();
          } else { S.show(id, 'bad'); ctx.errors++; tries++; sfx.error(); message(`Это ${names[id]}. ${tries >= 3 ? say('Смотри подсказку.', 'Смотрите подсказку.') : say('Ищи дальше.', 'Ищите дальше.')}`, 'bad'); setTimeout(() => { if (ctx.alive() && W.state.lesson.pick) { if (tries >= 3) hint(); else S.show(hinted ? it.t : null); } }, 900); }
        };
      });
      if (!ctx.alive()) return;
    }
  },
  // настоящая сборка в игре: выбранные шаги, обучение или экзамен
  async build(b, ctx) {
    const cart = b.cart === 'last' ? sess.cart ?? CART : { ...CART, ...(b.cart ?? {}) }, only = b.only ?? [], exam = b.mode === 'exam';
    const done = b.done ?? (b.devices ? [...BENCH_TASKS, ...CASE_TASKS, 'panel'] : []);
    S.reset(); ctx.points = Math.max(3, only.length);
    W.setMode(b.mode ?? 'learn');
    W.state.lesson.view = b.devices ? () => deskView(W) : null;
    S.start(cart, done, { only: b.devices ? [...b.devices] : only.filter((id) => id !== 'cpcie' || itemById[cart.gpu]?.power), extend: b.devices ? (B) => addDevices(B, W.scene, b.devices, { easy: b.easy }) : null });
    if (b.devices) ctx.points = b.devices.length;
    if (b.devices || done.includes('panel')) W.overview();
    const n = W.build.tasks.length;
    const box = sheet(`<h2>${esc(b.title)}</h2><p>${esc(b.lead)}</p><p class="l-note">${exam ? 'Без подсказок: порядок и места выбираете сами. Ошибки считаются.' : say('Жёлтая рамка подскажет, куда ставить.', 'Подсказки ведут по шагам.')} Шагов: ${n}.</p><div class="l-foot"><button type="button" class="btn primary" data-ok>Начать</button></div>`);
    await press(box); if (!ctx.alive()) return; el.sheet.hidden = true;
    html.classList.add('l-build');
    const count = () => { $('#l-count').textContent = `${W.build.tasks.filter((t) => t.done).length} из ${n}`; };
    count(); W.renderUI();
    await new Promise((res) => {
      W.state.lesson.on = (event, d) => {
        if (event === 'progress') {
          setTimeout(() => ctx.alive() && W.build && count());
          W.build.tasks.forEach((t) => { if (!t.done) t.ready?.(); });
          if (d.part === 'power') return;
          if (d.installed === d.total) res();
        } else if (event === 'complete') res();
      };
    });
    ctx.errors = W.state.mistakes; W.state.lesson.on = null;
    if (!ctx.alive()) return;
    if (only.includes('power') || b.devices?.includes('on') || b.start) await powerUp(ctx, only.includes('power'), b.devices);
    else await wait(1.1);
    if (!ctx.alive()) return;
    html.classList.remove('l-build');
    const m = ctx.errors;
    const end = card(`<p class="kind">${esc(b.title)}</p><h2>${esc(b.result ?? (m ? `Готово. Ошибок: ${m}` : 'Готово, без ошибок'))}</h2><p class="l-text">${esc(b.after ?? '')}</p><div class="l-foot"><button type="button" class="btn primary" data-ok>Дальше</button></div>`);
    await press(end); if (ctx.alive()) { sfx.stop(); W.state.power = 0; W.drawScreen('off'); }
  },
  // подобрать детали под заказ в магазине игры
  async shop(b, ctx) {
    S.reset(); ctx.points = 4;
    const id = `lesson-${sess.klass.id}-${sess.i}-${sess.l.blocks.indexOf(b)}`;
    if (!ORDERS.some((o) => o.id === id)) ORDERS.push({ id, name: b.order.name, text: b.order.text, budget: b.order.budget, req: b.order.req });
    const box = sheet(`<h2>${esc(b.title)}</h2><p>${esc(b.lead)}</p><p class="l-note">${b.mode === 'exam' ? 'Подсказок нет: несовместимость покажет только проверка заказа.' : 'Магазин сам предупредит, если детали не подходят друг к другу.'}</p><div class="l-foot"><button type="button" class="btn primary" data-ok>Открыть магазин</button></div>`);
    await press(box); if (!ctx.alive()) return; el.sheet.hidden = true;
    html.classList.add('l-shop'); W.setMode(b.mode ?? 'learn'); W.toShop(id);
    const cart = await new Promise((res) => { W.state.lesson.onCart = res; });
    if (!ctx.alive()) return;
    ctx.errors = W.state.mistakes; sess.cart = cart; html.classList.remove('l-shop');
    const inside = [...BENCH_TASKS, ...CASE_TASKS]; S.start(cart, inside, { only: [] }); W.overview();
    const box2 = card(`<p class="kind">${esc(b.order.name)}</p><h2>Заказ собран за ${money(total(cart))}</h2><dl class="l-spec">${['cpu', 'mobo', 'ram', 'ssd', 'gpu', 'psu'].map((k) => `<div><dt>${{ cpu: 'Процессор', mobo: 'Плата', ram: 'Память', ssd: 'SSD', gpu: 'Видеокарта', psu: 'Питание' }[k]}</dt><dd>${esc(itemById[cart[k]].name)}</dd></div>`).join('')}</dl><p class="l-text">${esc(b.after ?? '')}</p><div class="l-foot"><button type="button" class="btn primary" data-ok>Дальше</button></div>`);
    await press(box2);
  },
  // неисправность: симптом → причина → ремонт в 3D → проверка
  async fault(b, ctx) {
    const all = [...BENCH_TASKS, ...CASE_TASKS, 'panel', 'hdmi', 'mains'], miss = b.miss;
    const done = all.filter((id) => id !== miss && (['hdmi', 'mains'].includes(miss) || id !== 'panel'));
    S.reset(); W.setMode('exam'); W.state.lesson.view = null; ctx.points = 3;
    S.start(CART, done, { only: [miss] }); W.overview();
    if (b.spins) W.tween(1.2, (k) => { W.state.power = k; });
    if (b.screen) W.drawScreen('post', { lines: b.screen });
    const root = card(''); let bad = 0;
    await new Promise((res) => {
      const list = b.causes.map((t, i) => ({ t, i })).sort(() => Math.random() - 0.5);
      root.innerHTML = `<p class="kind">${esc(b.title)}</p><h2>${esc(b.symptom)}</h2><p class="l-text">${esc(b.look)}</p><div class="l-options">${list.map((o) => `<button type="button" class="l-opt" data-c="${o.i}"><span>${esc(o.t)}</span></button>`).join('')}</div>`;
      root.onclick = (e) => { const o = e.target.closest('[data-c]'); if (!o || o.disabled) return; if (o.dataset.c === '0') { root.onclick = null; sfx.usb(); res(); } else { bad++; o.disabled = true; o.classList.add('no'); sfx.error(); message(b.not?.[o.dataset.c - 1] ?? 'Симптомы не совпадают. Проверьте другую версию.', 'bad'); } };
    });
    if (!ctx.alive()) return;
    sfx.stop(); W.state.power = 0;
    root.innerHTML = `<p class="kind">Причина найдена</p><h2>${esc(b.causes[0])}</h2><p class="l-text">${esc(b.why)} Перед ремонтом компьютер отключают от сети.</p><div class="l-foot"><button type="button" class="btn primary" data-ok>Починить</button></div>`;
    await press(root); if (!ctx.alive()) return; el.card.hidden = true;
    html.classList.add('l-build');
    await new Promise((res) => { W.state.lesson.on = (event, d) => { if (event === 'progress' && d.installed === d.total) res(); }; W.renderUI(); });
    ctx.errors = bad + W.state.mistakes; W.state.lesson.on = null;
    await powerUp(ctx); if (!ctx.alive()) return;
    html.classList.remove('l-build');
    await press(card(`<p class="kind">${esc(b.title)}</p><h2>Компьютер работает</h2><p class="l-text">${esc(b.after ?? 'Неисправность устранена.')}</p><div class="l-foot"><button type="button" class="btn primary" data-ok>Дальше</button></div>`));
    if (ctx.alive()) { sfx.stop(); W.state.power = 0; W.drawScreen('off'); }
  },
  async rest() {
    S.show(null);
    const steps = say(['Посмотри в окно, на самый далёкий предмет.', 'Крепко зажмурься и открой глаза. Пять раз.', 'Поводи глазами: влево, вправо, вверх, вниз.', 'Встань, потянись и расправь плечи.'], ['Посмотрите в окно, на самый далёкий предмет.', 'Крепко зажмурьтесь и откройте глаза. Пять раз.', 'Поводите глазами: влево, вправо, вверх, вниз.', 'Встаньте, потянитесь и расправьте плечи.']);
    const box = sheet(`<div class="l-rest"><h2>Отдых для глаз</h2><p id="l-rest-text"></p><strong id="l-rest-t">60</strong></div><div class="l-foot"><button type="button" class="btn" data-ok>Продолжить занятие</button></div>`);
    let t = 60; const tick = () => { $('#l-rest-t').textContent = t; $('#l-rest-text').textContent = steps[Math.min(3, Math.floor((60 - t) / 15))]; };
    tick();
    await new Promise((res) => { const h = setInterval(() => { if (!box.isConnected) { clearInterval(h); return; } t--; if (t <= 0) { clearInterval(h); sfx.win(); res(); } else tick(); }, 1000); press(box).then(() => { clearInterval(h); res(); }); });
  },
};
async function powerUp(ctx, isOS, devices) {
  if (!isOS) {
    await wait(0.4); if (!ctx.alive()) return;
    sfx.power(); W.state.powered = true; W.tween(1.4, (k) => { W.state.power = k; });
    await wait(1); if (!ctx.alive()) return;
    W.drawScreen('desktop', { lines: [['Процессор', '12 ядер'], ['Память', '32 ГБ'], ['Накопитель', '1 ТБ'], ['Графика', '16 ГБ']] });
  }
  if (devices) deskView(W); else W.look(V(2.4, 2.1, -0.4), 15.5 * Math.min(2, Math.max(1, 1.55 / W.aspect)), 0.2, 1.25);
  await wait(1);
}

// ---------- запуск ----------
function boot() {
  W = window.PCWorkshop; S = makeScenes(W);
  $('#l-exit').onclick = () => { sfx.key(); hub(sess?.klass.id ?? LOCK); };
  $('#l-home').onclick = () => { sfx.key(); hub(null); };
  $('#l-sound').onclick = () => { $('#btn-sound').click(); $('#l-sound').classList.toggle('off', isMuted()); };
  $('#l-sound').classList.toggle('off', isMuted());
  window.PCLessons = { CLASSES, lesson: (k, n) => lesson(CLASSES.find((c) => c.id === k), n - 1), hub, free, get session() { return sess; } };
  const c = CLASSES.find((x) => x.id === LOCK), n = +q.get('urok');
  if (q.get('mode') === 'free') free(); else if (c?.lessons[n - 1]) lesson(c, n - 1); else hub();
  html.classList.remove('l-boot'); document.body.dataset.lessons = '1';
}
if (document.body.dataset.ready) boot(); else { const o = new MutationObserver(() => { if (document.body.dataset.ready) { o.disconnect(); boot(); } }); o.observe(document.body, { attributes: true }); }
