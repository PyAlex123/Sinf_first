// Задания поверх сцены. Каждое возвращает обещание, которое завершается, когда задание решено.
// api: root — куда рисовать, miss(text) — ошибка, good(text) — верно, pic(id) — картинка детали.
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е').replace(/[«»"'.,!?;:()]/g, ' ').replace(/[\s\-–]+/g, ' ').trim();
const num = (s) => parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
export const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } if (b.length > 2 && b.every((x, i) => x === a[i])) b.push(b.shift()); return b; };
export const fits = (f, v) => (f.num != null ? Math.abs(num(v) - f.num) <= (f.tol ?? 0) : [].concat(f.answer).some((a) => norm(a) === norm(v)));
const shake = (el) => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
const table = (rows) => (rows ? `<dl class="l-spec">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '');
const head = (b) => `<h2>${esc(b.ask)}</h2>${b.note ? `<p class="l-note">${esc(b.note)}</p>` : ''}${b.panel ? `<section class="l-window"><header>${esc(b.panel.title)}</header>${table(b.panel.rows)}</section>` : ''}`;

let say = (ty, vy) => vy;                       // обращение: «ты» в 4 классе, «вы» дальше
export const setSay = (f) => { say = f; };

export const QUIZ = {
  // один верный ответ
  choice(b, { root, miss, good, pic }) {
    return new Promise((done) => {
      const list = shuffle(b.options.map((o, i) => ({ ...(typeof o === 'string' ? { text: o } : o), ok: i === (b.right ?? 0) })));
      root.innerHTML = `${head(b)}<div class="l-options${list[0].pic ? ' pics' : ''}">${list.map((o, i) => `<button type="button" class="l-opt" data-i="${i}">${o.pic ? pic(o.pic) : ''}<span>${esc(o.text)}</span></button>`).join('')}</div>`;
      root.onclick = async (e) => {
        const el = e.target.closest('.l-opt'); if (!el || el.disabled) return;
        const o = list[el.dataset.i];
        if (!o.ok) { el.disabled = true; el.classList.add('no'); shake(el); miss(o.why ?? b.hint ?? say('Не подходит. Попробуй ещё раз.', 'Не подходит. Попробуйте ещё раз.')); return; }
        el.classList.add('yes'); root.onclick = null; await good(b.why); done();
      };
    });
  },
  // несколько верных
  multi(b, { root, miss, good }) {
    return new Promise((done) => {
      const list = shuffle([...b.right.map((t) => ({ t, ok: true })), ...b.wrong.map((t) => ({ t, ok: false }))]);
      root.innerHTML = `${head(b)}<div class="l-options">${list.map((o, i) => `<button type="button" class="l-opt check" aria-pressed="false" data-i="${i}"><span>${esc(o.t)}</span></button>`).join('')}</div><div class="l-foot"><button type="button" class="btn primary" data-check>Проверить</button></div>`;
      root.onclick = async (e) => {
        const el = e.target.closest('.l-opt');
        if (el) { el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true')); el.classList.remove('no'); return; }
        if (!e.target.closest('[data-check]')) return;
        const els = [...root.querySelectorAll('.l-opt')], on = els.map((x) => x.getAttribute('aria-pressed') === 'true');
        if (list.every((o, i) => o.ok === on[i])) { root.onclick = null; els.forEach((x, i) => on[i] && x.classList.add('yes')); await good(b.why); done(); return; }
        const extra = els.filter((x, i) => on[i] && !list[i].ok); extra.forEach((x) => { x.classList.add('no'); x.setAttribute('aria-pressed', 'false'); });
        miss(extra.length ? 'Отмеченное красным лишнее.' : `Верно, но не всё. Правильных ответов: ${b.right.length}.`);
      };
    });
  },
  // ответ словами или числом, одно или несколько полей на экране
  text(b, { root, miss, good }) {
    return new Promise((done) => {
      const fields = b.fields ?? [{ label: '', answer: b.answer, num: b.num, tol: b.tol, unit: b.unit, hint: b.hint }];
      root.innerHTML = `${head(b)}<form class="l-form">${fields.map((f, i) => `<label><span>${esc(f.label)}</span><input data-i="${i}" autocomplete="off" ${f.num != null ? 'inputmode="decimal"' : ''} aria-label="${esc(f.label || b.ask)}">${f.unit ? `<em>${esc(f.unit)}</em>` : ''}<small></small></label>`).join('')}<div class="l-foot"><button class="btn primary">Проверить</button></div></form>`;
      const form = root.querySelector('form'), ins = [...form.querySelectorAll('input')], tries = fields.map(() => 0);
      ins[0].focus({ preventScroll: true });
      form.onsubmit = async (e) => {
        e.preventDefault();
        const empty = ins.find((x) => !x.value.trim()); if (empty) { empty.focus(); shake(empty.parentElement); return; }
        let bad = null;
        ins.forEach((x, i) => {
          if (x.readOnly) return;
          const f = fields[i], small = x.parentElement.querySelector('small');
          if (fits(f, x.value)) { x.readOnly = true; x.className = 'yes'; small.textContent = ''; return; }
          tries[i]++; x.className = 'no'; bad ??= x;
          small.textContent = tries[i] >= 3 ? `Ответ: ${f.num != null ? String(f.num).replace('.', ',') : [].concat(f.answer)[0]}. Впишите его.` : tries[i] === 2 || f.num != null ? f.hint ?? '' : 'Проверьте ещё раз.';
        });
        if (bad) { shake(bad.parentElement); bad.focus(); bad.select(); miss(''); return; }
        form.onsubmit = (ev) => ev.preventDefault(); await good(b.why); done();
      };
    });
  },
  // расставить по порядку: нажимаем строки с первой до последней
  order(b, { root, miss, good }) {
    return new Promise((done) => {
      const list = shuffle(b.items); let n = 0;
      root.innerHTML = `${head(b)}<p class="l-note">${say('Нажимай', 'Нажимайте')} по порядку: сначала первое действие, потом второе.</p><div class="l-options">${list.map((t) => `<button type="button" class="l-opt num" data-n="${b.items.indexOf(t)}"><i></i><span>${esc(t)}</span></button>`).join('')}</div>`;
      root.onclick = async (e) => {
        const el = e.target.closest('.l-opt'); if (!el || el.classList.contains('yes')) return;
        if (+el.dataset.n !== n) { shake(el); miss(n ? `После «${b.items[n - 1]}» идёт другое действие.` : 'Начинаем не с этого.'); return; }
        el.classList.add('yes'); el.querySelector('i').textContent = ++n;
        if (n === b.items.length) { root.onclick = null; await good(b.why); done(); } else good(null);
      };
    });
  },
  // соединить пары стрелками
  match(b, { root, miss, good, pic }) {
    return new Promise((done) => {
      const L = shuffle(b.pairs), R = shuffle(b.pairs); let left = null, n = 0;
      root.innerHTML = `${head(b)}<div class="l-match"><svg aria-hidden="true"></svg><div>${L.map((p) => `<button type="button" class="l-opt" data-l="${b.pairs.indexOf(p)}">${p[2] ? pic(p[2]) : ''}<span>${esc(p[0])}</span></button>`).join('')}</div><div>${R.map((p) => `<button type="button" class="l-opt" data-r="${b.pairs.indexOf(p)}"><span>${esc(p[1])}</span></button>`).join('')}</div></div><p class="l-note">${say('Нажми', 'Нажмите')} слева, потом справа.</p>`;
      const box = root.querySelector('.l-match'), svg = box.querySelector('svg'), joined = [];
      const draw = () => {
        const o = box.getBoundingClientRect(); svg.setAttribute('viewBox', `0 0 ${o.width} ${o.height}`);
        svg.innerHTML = `<defs><marker id="l-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1l6 3-6 3" /></marker></defs>` + joined.map(([a, c]) => { const p = a.getBoundingClientRect(), q = c.getBoundingClientRect(); const x1 = p.right - o.left, y1 = p.top + p.height / 2 - o.top, x2 = q.left - o.left - 2, y2 = q.top + q.height / 2 - o.top, m = (x1 + x2) / 2; return `<path d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}" marker-end="url(#l-arr)"/>`; }).join('');
      };
      const ro = new ResizeObserver(() => { if (!box.isConnected) ro.disconnect(); else draw(); }); ro.observe(box);
      root.onclick = async (e) => {
        const el = e.target.closest('.l-opt'); if (!el || el.classList.contains('yes')) return;
        if (el.dataset.l != null) { left?.classList.remove('on'); left = el; el.classList.add('on'); return; }
        if (!left) { shake(box.children[1]); return; }
        if (left.dataset.l !== el.dataset.r) { shake(el); miss('Эта пара не сходится.'); return; }
        left.classList.remove('on'); left.classList.add('yes'); el.classList.add('yes'); joined.push([left, el]); left = null; draw(); n++;
        if (n === b.pairs.length) { root.onclick = null; await good(b.why); done(); } else good(null);
      };
    });
  },
  // разложить по группам: перетащить или нажать карточку, затем группу
  sort(b, { root, miss, good, pic }) {
    return new Promise((done) => {
      const list = shuffle(b.groups.flatMap((g, i) => g.items.map((t) => ({ ...(typeof t === 'string' ? { text: t } : t), g: i })))); let sel = null, n = 0;
      root.innerHTML = `${head(b)}<div class="l-tray">${list.map((o, i) => `<button type="button" class="l-opt tag" data-i="${i}">${o.pic ? pic(o.pic) : ''}<span>${esc(o.text)}</span></button>`).join('')}</div><div class="l-groups">${b.groups.map((g, i) => `<button type="button" class="l-group" data-g="${i}"><b>${esc(g.name)}</b><span class="l-in"></span></button>`).join('')}</div><p class="l-note">${say('Перетащи', 'Перетащите')} карточку в группу. Можно и нажать: сначала карточку, потом группу.</p>`;
      const put = async (el, g) => {
        const o = list[el.dataset.i];
        if (o.g !== +g.dataset.g) { shake(el); miss(o.why ?? `«${o.text}» сюда не подходит.`); return; }
        el.classList.remove('on'); el.classList.add('yes'); el.style.transform = ''; const s = document.createElement('i'); s.textContent = o.text; el.replaceWith(); g.querySelector('.l-in').append(s); sel = null; n++;
        if (n === list.length) { root.onclick = root.onpointerdown = null; await good(b.why); done(); } else good(null);
      };
      let d = null, skip = false;
      root.onpointerdown = (e) => { const el = e.target.closest('.tag'); if (!el || e.button) return; d = { el, x: e.clientX, y: e.clientY, moved: false }; el.setPointerCapture(e.pointerId); };
      root.onpointermove = (e) => { if (!d) return; const x = e.clientX - d.x, y = e.clientY - d.y; if (Math.hypot(x, y) > 6) d.moved = true; if (d.moved) { d.el.style.transform = `translate(${x}px,${y}px)`; d.el.classList.add('drag'); } };
      root.onpointercancel = () => { if (d) { d.el.style.transform = ''; d.el.classList.remove('drag'); d = null; } };
      root.onpointerup = (e) => {
        if (!d) return; const { el, moved } = d; d = null; el.classList.remove('drag');
        if (!moved) return; skip = true; setTimeout(() => { skip = false; });
        el.style.visibility = 'hidden'; const g = document.elementFromPoint(e.clientX, e.clientY)?.closest('.l-group'); el.style.visibility = ''; el.style.transform = '';
        if (g) put(el, g);
      };
      root.onclick = (e) => {
        if (skip) return; const t = e.target.closest('.tag'), g = e.target.closest('.l-group');
        if (t) { sel?.classList.remove('on'); sel = t; t.classList.add('on'); } else if (g && sel) put(sel, g);
      };
    });
  },
  // диспетчер устройств: найти устройство без драйвера и поставить подходящий
  async drivers(b, { root, miss, good }) {
    const row = (d, bad) => `<li><button type="button" class="l-dev${bad ? ' bad' : ''}" data-d="${esc(d)}">${esc(d)}</button></li>`;
    const win = (list) => `<section class="l-window"><header>Диспетчер устройств</header><ul class="l-devs">${list}</ul></section>`;
    await new Promise((ok) => {
      root.innerHTML = `<h2>${esc(b.ask)}</h2><p class="l-note">Найдите в списке устройство, которое система не узнала.</p>${win(shuffle([...b.devices, 'Неизвестное устройство']).map((d) => row(d, d === 'Неизвестное устройство')).join(''))}`;
      root.onclick = (e) => { const el = e.target.closest('.l-dev'); if (!el) return; if (el.classList.contains('bad')) { good(null); ok(); } else { shake(el); miss('Это устройство работает. Ищите значок с восклицательным знаком.'); } };
    });
    await new Promise((ok) => {
      const list = shuffle(b.drivers.map((t, i) => ({ t, ok: i === 0 })));
      root.innerHTML = `<h2>Какой драйвер установить?</h2><p class="l-note">${esc(b.clue)}</p><div class="l-options">${list.map((o, i) => `<button type="button" class="l-opt" data-i="${i}"><span>${esc(o.t)}</span></button>`).join('')}</div>`;
      root.onclick = (e) => { const el = e.target.closest('.l-opt'); if (!el || el.disabled) return; if (list[el.dataset.i].ok) { el.classList.add('yes'); root.onclick = null; good(null); setTimeout(ok, 600); } else { el.disabled = true; el.classList.add('no'); shake(el); miss('Драйвер должен точно совпадать с моделью и системой.'); } };
    });
    root.innerHTML = `<h2>Драйвер установлен</h2>${win(row(b.model) + b.devices.map((d) => row(d)).join(''))}`;
    await good(b.why);
  },
};
