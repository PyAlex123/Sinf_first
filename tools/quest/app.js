// The hand-check map: draws the missions, keeps nothing itself — every mark, note and screenshot is
// sent to serve.mjs at once and lives in tools/quest/results. Text is only ever set as text.
import { AREAS, WHERE } from './missions.js';

const LEVELS = [
  ['blocker', 'Мешает работать'],
  ['awkward', 'Неудобно'],
  ['small', 'Мелочь'],
  ['idea', 'Идея'],
];
const RANKS = [
  [0, 'Новичок'],
  [80, 'Следопыт'],
  [200, 'Проводник'],
  [350, 'Знаток'],
  [550, 'Мастер карты'],
];
const MISSIONS = AREAS.flatMap((area) => area.missions.map((m) => ({ ...m, area })));
const byId = new Map(MISSIONS.map((m) => [m.id, m]));
const $ = (id) => document.getElementById(id);

let state = { missions: {}, notes: [], commit: null, site: null };
/** What is open in the sheet: a mission, "own" (a find outside the missions) or "all" (the notes). */
let opened = null;
let filter = 'open';

// ---------- small helpers

/** An element: attributes, `on…` handlers, and children; a string child is text, never markup. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'value' || name === 'checked') el[name] = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const remember = {
  get: (key) => {
    try {
      return localStorage.getItem(`quest.${key}`);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      if (value === null || value === '') localStorage.removeItem(`quest.${key}`);
      else localStorage.setItem(`quest.${key}`, value);
    } catch {
      // Only conveniences are kept here: a draft, the filters, the site's address.
    }
  },
};

let toastTimer = 0;
function toast(text, bad = false) {
  const el = $('toast');
  el.textContent = text;
  el.className = bad ? 'bad' : '';
  // Shown anew each time, so it lies over a dialog opened since.
  el.hidePopover();
  el.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.hidePopover(), bad ? 7000 : 2600);
}

async function call(method, path, body) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: { 'x-quest': '1' },
      body: body instanceof Blob ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Карта остановлена: запустите pnpm quest. Текст не потерян.');
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.message ?? 'Не получилось.');
  return answer;
}

/** Changes something and shows the new state; true — it worked. */
async function change(method, path, body, said) {
  try {
    const answer = await call(method, path, body);
    state = { ...state, missions: answer.missions, notes: answer.notes };
    draw();
    if (said) toast(said);
    return answer;
  } catch (error) {
    toast(error.message, true);
    return null;
  }
}

function plural(n, one, few, many) {
  const [ten, hundred] = [n % 10, n % 100];
  if (ten === 1 && hundred !== 11) return one;
  return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? few : many;
}

// ---------- what a mission stands at

const notesOf = (id) => state.notes.filter((n) => n.mission === id);
/** recheck — fixed, to be looked at again; note — something is open; ok, skip — marked so. */
function standing(id) {
  const notes = notesOf(id);
  if (notes.some((n) => n.status === 'fixed')) return 'recheck';
  if (notes.some((n) => n.status === 'open')) return 'note';
  if (state.missions[id]) return state.missions[id].state;
  return notes.length > 0 ? 'ok' : 'new';
}
const passed = (id) => ['ok', 'note', 'recheck'].includes(standing(id));
const points = () =>
  MISSIONS.filter((m) => passed(m.id)).length * 10 + Math.min(state.notes.length, 40) * 5;

const shown = (m) =>
  (!$('fast').checked || m.fast) && (!$('web').checked || ['browser', 'sim'].includes(m.where));
const nextMission = () => {
  const list = MISSIONS.filter(shown);
  return (
    list.find((m) => standing(m.id) === 'recheck') ?? list.find((m) => standing(m.id) === 'new')
  );
};

// ---------- the map

const SIGNS = { ok: '✓', note: '!', recheck: '↻', skip: '–' };
const SAID = {
  new: 'не проверено',
  ok: 'всё работает',
  note: 'есть замечание',
  recheck: 'исправлено, проверьте ещё раз',
  skip: 'пропущено',
};

/**
 * The road: every area begins a row, and the rows go there and back like a path up a hill. The
 * places are worked out here, the line is drawn under them.
 */
function drawMap() {
  const map = $('map');
  const width = map.clientWidth;
  const perRow = width < 520 ? 3 : width < 900 ? 4 : 5;
  const ROW = 148;
  const nodes = [];
  const parts = [];
  const next = nextMission();
  let y = 0;
  let toRight = true;

  for (const [i, area] of AREAS.entries()) {
    const list = MISSIONS.filter((m) => m.area === area && shown(m));
    if (list.length === 0) continue;
    const done = area.missions.filter((m) => passed(m.id)).length;
    const full = done === area.missions.length;
    const rows = Math.ceil(list.length / perRow);
    const top = y;
    const HEAD = width < 520 ? 104 : 84;
    parts.push(
      h(
        'section',
        {
          class: `area${i % 2 ? ' odd' : ''}`,
          style: `top:${top}px;height:${HEAD + rows * ROW}px`,
          'data-area': area.id,
        },
        h(
          'header',
          {},
          h(
            'span',
            { class: `badge${full ? ' full' : ''}`, title: `Значок «${area.badge}»` },
            full ? '★' : `${i + 1}`,
          ),
          h(
            'div',
            {},
            h('h2', {}, area.title),
            h('p', {}, full ? `Область пройдена. Ваш значок: ${area.badge}` : area.text),
          ),
          h('b', { class: 'done' }, `${done} из ${area.missions.length}`),
        ),
      ),
    );
    for (let row = 0; row < rows; row += 1) {
      const line = list.slice(row * perRow, (row + 1) * perRow);
      for (const [k, mission] of line.entries()) {
        const step = width / line.length;
        const x = step * (toRight ? k + 0.5 : line.length - k - 0.5);
        // The label is laid on its area's colour, so the road goes behind the words.
        // A gentle wave, so it reads as a road and not as a table.
        nodes.push({
          mission,
          odd: i % 2 === 1,
          x,
          y: top + HEAD + row * ROW + 42 + (k % 2 ? 14 : 0),
        });
      }
      toRight = !toRight;
    }
    y += HEAD + rows * ROW;
  }

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(y));
  svg.setAttribute('aria-hidden', 'true');
  for (const [i, b] of nodes.entries()) {
    const a = nodes[i - 1];
    if (!a) continue;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const sameRow = Math.abs(a.y - b.y) < 40;
    const middle = (a.x + b.x) / 2;
    line.setAttribute(
      'd',
      sameRow
        ? `M${a.x} ${a.y} C${middle} ${a.y} ${middle} ${b.y} ${b.x} ${b.y}`
        : `M${a.x} ${a.y} C${a.x} ${a.y + 90} ${b.x} ${b.y - 90} ${b.x} ${b.y}`,
    );
    line.setAttribute(
      'class',
      passed(a.mission.id) && passed(b.mission.id) ? 'road walked' : 'road',
    );
    svg.append(line);
  }

  for (const { mission: m, odd, x, y: at } of nodes) {
    const now = standing(m.id);
    const count = notesOf(m.id).length;
    parts.push(
      h(
        'button',
        {
          type: 'button',
          class: `node ${now}${m === next ? ' here' : ''}${m.fast ? ' fast' : ''}${odd ? ' odd' : ''}`,
          style: `left:${x}px;top:${at}px;--w:${Math.min(178, width / perRow - 10)}px`,
          'data-mission': m.id,
          'data-state': now,
          'aria-label': `${m.title}: ${SAID[now]}`,
          onclick: () => open(m.id),
        },
        h(
          'span',
          { class: 'dot' },
          SIGNS[now] ?? `${m.area.missions.findIndex((x) => x.id === m.id) + 1}`,
        ),
        h('span', { class: 'name' }, m.title),
        h(
          'span',
          { class: 'meta' },
          `${WHERE[m.where]} · ${m.min} мин${count ? ` · ${count} зам.` : ''}`,
        ),
      ),
    );
  }
  if (nodes.length === 0) parts.push(h('p', { class: 'empty' }, 'С такими фильтрами заданий нет.'));
  map.style.height = `${Math.max(y, 120)}px`;
  map.replaceChildren(...parts, svg);
}

function drawTop() {
  const xp = points();
  const done = MISSIONS.filter((m) => passed(m.id)).length;
  const at = RANKS.findLastIndex(([from]) => xp >= from);
  const [from, rank] = RANKS[at];
  const to = RANKS[at + 1]?.[0];
  $('rank').textContent =
    `${rank} · ${xp} ${plural(xp, 'очко', 'очка', 'очков')} · пройдено ${done} из ${MISSIONS.length}`;
  $('xp').firstElementChild.style.width = `${to ? ((xp - from) / (to - from)) * 100 : 100}%`;
  $('xp').setAttribute('aria-label', to ? `До звания «${RANKS[at + 1][1]}» — ${to - xp}` : rank);
  $('xp').title = $('xp').getAttribute('aria-label');
  const again = state.notes.filter((n) => n.status === 'fixed').length;
  $('count').textContent = again ? `${state.notes.length} · ↻ ${again}` : `${state.notes.length}`;
  const next = nextMission();
  $('next').disabled = !next;
  $('next').textContent = next ? 'К следующему заданию' : 'Здесь всё пройдено';
}

function draw() {
  drawTop();
  drawMap();
  if (opened) drawSheet();
}

// ---------- the site

const site = () => $('site').value.trim().replace(/\/+$/, '');
function drawSite() {
  const chosen = remember.get('site');
  $('site').value = chosen ?? state.site ?? 'http://localhost:5173';
  $('sitestate').textContent = chosen ? '' : state.site ? 'работает' : 'не запущен: pnpm dev';
  $('sitestate').className = !chosen && !state.site ? 'off' : '';
}

// ---------- the form of a note

/** Screenshots waiting for "Сохранить", for the form that is on the page. */
let waiting = [];
let takePicture = null;

function takeFiles(files) {
  if (!takePicture) return false;
  const pictures = [...files].filter((f) => f.type.startsWith('image/'));
  for (const file of pictures) takePicture(file);
  if (pictures.length === 0 && files.length > 0) toast('Нужна картинка: PNG, JPEG или WebP.', true);
  return pictures.length > 0;
}

function noteForm({ mission = null, note = null, done }) {
  const key = `draft.${note?.id ?? mission ?? 'own'}`;
  waiting = [];
  const text = h('textarea', {
    rows: 4,
    maxlength: 5000,
    placeholder: 'Что сделали, что ожидали и что получилось',
    'aria-label': 'Замечание',
    oninput: () => remember.set(key, text.value),
  });
  text.value = remember.get(key) ?? note?.text ?? '';
  const level = h(
    'div',
    { class: 'levels', role: 'radiogroup', 'aria-label': 'Насколько это важно' },
    LEVELS.map(([id, title]) =>
      h(
        'label',
        { class: `level ${id}` },
        h('input', {
          type: 'radio',
          name: 'level',
          value: id,
          checked: id === (note?.level ?? 'awkward'),
        }),
        ` ${title}`,
      ),
    ),
  );
  const area =
    mission || note?.mission
      ? null
      : h(
          'select',
          { 'aria-label': 'О чём это' },
          h('option', { value: '' }, 'О чём это — не выбрано'),
          AREAS.map((a) => h('option', { value: a.id }, a.title)),
        );
  if (area) area.value = note?.area ?? '';
  const tray = h('div', { class: 'tray' });
  const drawTray = () => {
    for (const img of tray.querySelectorAll('img')) URL.revokeObjectURL(img.src);
    tray.replaceChildren(
      ...waiting.map((file, i) =>
        h(
          'figure',
          {},
          h('img', { src: URL.createObjectURL(file), alt: `Скриншот ${i + 1}` }),
          h(
            'button',
            {
              type: 'button',
              class: 'x',
              'aria-label': `Убрать скриншот ${i + 1}`,
              onclick: () => (waiting.splice(i, 1), drawTray()),
            },
            '×',
          ),
        ),
      ),
    );
  };
  takePicture = (file) => {
    if (file.size > 8 * 1024 * 1024) return toast('Скриншот больше 8 МБ.', true);
    if (waiting.length + (note?.shots.length ?? 0) >= 10)
      return toast('До 10 скриншотов на замечание.', true);
    waiting.push(file);
    drawTray();
  };
  const pick = h('input', {
    type: 'file',
    accept: 'image/png,image/jpeg,image/webp',
    multiple: true,
    hidden: true,
  });
  pick.addEventListener('change', () => (takeFiles(pick.files), (pick.value = '')));
  const save = h(
    'button',
    { type: 'submit', class: 'btn main' },
    note ? 'Сохранить' : 'Записать замечание',
  );

  const form = h(
    'form',
    {
      class: 'noteform',
      onsubmit: async (event) => {
        event.preventDefault();
        if (!text.value.trim()) {
          toast('Напишите пару слов: что не так.', true);
          return text.focus();
        }
        save.disabled = true;
        const fields = {
          mission: note?.mission ?? mission,
          area: area?.value || note?.area || null,
          level: form.elements.level.value,
          text: text.value,
        };
        const pictures = waiting;
        try {
          const answer = note
            ? await call('PUT', `notes/${note.id}`, fields)
            : await call('POST', 'notes', fields);
          const id = note?.id ?? answer.id;
          // The words are on disk: a screenshot that fails must not bring them a second time.
          remember.set(key, null);
          let last = answer;
          const lost = [];
          for (const file of pictures) {
            try {
              last = await call('POST', `notes/${id}/shots`, file);
            } catch (error) {
              lost.push(error.message);
            }
          }
          state = { ...state, missions: last.missions, notes: last.notes };
          waiting = [];
          takePicture = null;
          if (lost.length) toast(`Замечание записано, но без скриншота: ${lost[0]}`, true);
          else toast('Записано в папку проекта.');
          done();
        } catch (error) {
          toast(error.message, true);
          save.disabled = false;
        }
      },
    },
    text,
    area,
    level,
    tray,
    h(
      'div',
      { class: 'row' },
      save,
      h('button', { type: 'button', class: 'btn', onclick: () => pick.click() }, 'Скриншот…'),
      pick,
      h(
        'button',
        { type: 'button', class: 'btn quiet', onclick: () => ((takePicture = null), done()) },
        'Отмена',
      ),
    ),
    h(
      'p',
      { class: 'hint' },
      'Скриншот можно вставить: Ctrl+V. Или перетащить сюда. Без настоящих имён детей.',
    ),
  );
  setTimeout(() => text.focus(), 0);
  return form;
}

// ---------- a note as it stands

/** The note being edited, and whether the form of a new one is open. */
let editing = null;
let writing = false;

function noteCard(note, withPlace) {
  if (editing === note.id) {
    return noteForm({ note, done: () => ((editing = null), draw()) });
  }
  const mission = byId.get(note.mission);
  const area = AREAS.find((a) => a.id === note.area);
  const status =
    { open: 'открыто', fixed: 'исправлено', confirmed: 'подтверждено' }[note.status] ?? note.status;
  return h(
    'article',
    { class: `note ${note.status}`, 'data-note': note.id, 'data-status': note.status },
    withPlace &&
      h(
        'button',
        {
          type: 'button',
          class: 'place',
          disabled: !mission,
          onclick: () => mission && open(mission.id),
        },
        mission
          ? `${area?.title} → ${mission.title}`
          : `Своя находка${area ? ` · ${area.title}` : ''}`,
      ),
    h('p', { class: 'text' }, note.text),
    note.shots.length > 0 &&
      h(
        'div',
        { class: 'tray' },
        note.shots.map((name, i) =>
          h(
            'figure',
            {},
            h(
              'button',
              {
                type: 'button',
                class: 'shot',
                'aria-label': `Открыть скриншот ${i + 1}`,
                onclick: () => photo(name),
              },
              h('img', { src: `/shots/${name}`, alt: `Скриншот ${i + 1}`, loading: 'lazy' }),
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'x',
                'aria-label': `Удалить скриншот ${i + 1}`,
                onclick: () =>
                  sure('Удалить скриншот?') && change('DELETE', `notes/${note.id}/shots/${name}`),
              },
              '×',
            ),
          ),
        ),
      ),
    note.answer && h('p', { class: 'answer' }, h('b', {}, 'Ответ: '), note.answer),
    h(
      'div',
      { class: 'row' },
      h(
        'span',
        { class: `level ${note.level}` },
        LEVELS.find(([id]) => id === note.level)?.[1] ?? note.level,
      ),
      h('span', { class: 'when' }, `${status} · ${new Date(note.at).toLocaleDateString('ru')}`),
      note.status === 'fixed' && [
        h(
          'button',
          {
            type: 'button',
            class: 'btn main sm',
            'data-confirm': true,
            onclick: () =>
              change('PUT', `notes/${note.id}`, { status: 'confirmed' }, 'Подтверждено.'),
          },
          'Теперь хорошо',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            'data-reopen': true,
            onclick: async () => {
              if (await change('PUT', `notes/${note.id}`, { status: 'open' })) {
                editing = note.id;
                draw();
              }
            },
          },
          'Всё ещё не так',
        ),
      ],
      note.status === 'confirmed' &&
        h(
          'button',
          {
            type: 'button',
            class: 'btn quiet sm',
            onclick: () => change('PUT', `notes/${note.id}`, { status: 'open' }),
          },
          'Открыть снова',
        ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn quiet sm',
          onclick: () => ((editing = note.id), (writing = false), draw()),
        },
        'Изменить',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn quiet sm',
          onclick: () =>
            sure('Удалить замечание и его скриншоты?') &&
            change('DELETE', `notes/${note.id}`, undefined, 'Удалено.'),
        },
        'Удалить',
      ),
    ),
  );
}

const sure = (question) => window.confirm(question);

function photo(name) {
  const dialog = $('photo');
  dialog.firstElementChild.src = `/shots/${name}`;
  dialog.showModal();
}

// ---------- the sheet: a mission, a find of one's own, or all the notes

function open(what) {
  if (opened !== what) {
    editing = null;
    writing = what === 'own';
    takePicture = null;
    waiting = [];
  }
  opened = what;
  drawSheet();
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
}

function sheetHead(over, title) {
  return h(
    'header',
    {},
    h('div', {}, h('p', { class: 'over' }, over), h('h2', { id: 'sheet-title' }, title)),
    h(
      'button',
      {
        type: 'button',
        class: 'close',
        'aria-label': 'Закрыть',
        onclick: () => $('sheet').close(),
      },
      '×',
    ),
  );
}

function drawSheet() {
  const sheet = $('sheet');
  // The form on the page keeps what is typed in it: only its surroundings change.
  if (
    sheet.querySelector('.noteform') &&
    takePicture &&
    (writing || editing) &&
    sheet.dataset.for === `${opened}${editing}${writing}`
  )
    return;
  sheet.dataset.for = `${opened}${editing}${writing}`;
  if (opened === 'all') sheet.replaceChildren(...allNotes());
  else if (opened === 'own') sheet.replaceChildren(...ownFind());
  else sheet.replaceChildren(...missionCard(byId.get(opened)));
}

/** On to the next mission after this one; back to the map when there is none. */
function further(m) {
  const list = MISSIONS.filter(shown);
  const waits = (x) => x.id !== m.id && ['new', 'recheck'].includes(standing(x.id));
  const next = list.slice(list.findIndex((x) => x.id === m.id) + 1).find(waits) ?? list.find(waits);
  if (next) open(next.id);
  else $('sheet').close();
}

function missionCard(m) {
  const now = standing(m.id);
  const notes = notesOf(m.id);
  const ticked = new Set((remember.get(`steps.${m.id}`) ?? '').split(',').filter(Boolean));
  const mark = async (value, said) => {
    if ((await change('PUT', `missions/${m.id}`, { state: value }, said)) && value) further(m);
  };
  return [
    sheetHead(`${m.area.title} · ${WHERE[m.where]} · ${m.min} мин · ${SAID[now]}`, m.title),
    h(
      'div',
      { class: 'body' },
      now === 'recheck' &&
        h(
          'p',
          { class: 'again' },
          'Здесь кое-что исправлено. Пройдите ещё раз и отметьте в замечании ниже.',
        ),
      m.need && h('p', { class: 'need' }, h('b', {}, 'Понадобится: '), m.need),
      h(
        'div',
        { class: 'row' },
        m.open &&
          h(
            'a',
            {
              class: 'btn main',
              href: `${site()}${m.open}`,
              target: '_blank',
              rel: 'noopener',
              'data-open': m.open,
            },
            'Открыть страницу ↗',
          ),
        (m.files ?? []).map((name) =>
          h(
            'a',
            { class: 'btn', href: `/samples/${name}`, download: name },
            `Пробный файл: ${name}`,
          ),
        ),
      ),
      h('h3', {}, 'Что сделать'),
      h(
        'ol',
        { class: 'steps' },
        m.steps.map((step, i) =>
          h(
            'li',
            {},
            h(
              'label',
              {},
              h('input', {
                type: 'checkbox',
                checked: ticked.has(String(i)),
                onchange: (event) => {
                  if (event.target.checked) ticked.add(String(i));
                  else ticked.delete(String(i));
                  remember.set(`steps.${m.id}`, [...ticked].join(','));
                },
              }),
              h('span', {}, step),
            ),
          ),
        ),
      ),
      h('h3', {}, 'Должно быть'),
      h(
        'ul',
        { class: 'expect' },
        m.expect.map((e) => h('li', {}, e)),
      ),
      m.ask && h('p', { class: 'ask' }, h('b', {}, 'Скажите: '), m.ask),
      h('p', { class: 'docs' }, `Подробно: ${m.docs}`),
      notes.length > 0 && h('h3', {}, 'Ваши замечания'),
      notes.map((n) => noteCard(n, false)),
      writing && noteForm({ mission: m.id, done: () => ((writing = false), draw()) }),
    ),
    !writing &&
      h(
        'footer',
        {},
        now === 'new' || now === 'skip'
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn main',
                'data-ok': true,
                onclick: () => mark('ok', 'Отлично, +10 очков.'),
              },
              'Всё работает',
            )
          : h(
              'button',
              {
                type: 'button',
                class: 'btn main',
                'data-further': true,
                onclick: () => further(m),
              },
              'Дальше',
            ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sun',
            'data-write': true,
            onclick: () => ((writing = true), (editing = null), drawSheet(), sheetToForm()),
          },
          notes.length ? 'Ещё замечание' : 'Есть замечание',
        ),
        state.missions[m.id]
          ? h(
              'button',
              { type: 'button', class: 'btn quiet', onclick: () => mark(null, 'Отметка снята.') },
              'Снять отметку',
            )
          : h(
              'button',
              {
                type: 'button',
                class: 'btn quiet',
                'data-skip': true,
                onclick: () => mark('skip', 'Пропущено, можно вернуться.'),
              },
              'Пропустить',
            ),
      ),
  ].filter(Boolean);
}

const sheetToForm = () =>
  $('sheet').querySelector('.noteform')?.scrollIntoView({ block: 'nearest' });

function ownFind() {
  return [
    sheetHead('Вне заданий', 'Своя находка'),
    h(
      'div',
      { class: 'body' },
      h('p', {}, 'Всё, что заметили сами: не так, неудобно, не нравится, хочется иначе.'),
      noteForm({ done: () => ((writing = false), open('all'), draw()) }),
    ),
  ];
}

function allNotes() {
  const kinds = [
    ['open', 'Открытые'],
    ['fixed', 'Проверить ещё раз'],
    ['confirmed', 'Подтверждённые'],
    ['all', 'Все'],
  ];
  const of = (kind) => state.notes.filter((n) => kind === 'all' || n.status === kind);
  const order = LEVELS.map(([id]) => id);
  const list = of(filter).toSorted(
    (a, b) => order.indexOf(a.level) - order.indexOf(b.level) || b.id.localeCompare(a.id),
  );
  return [
    sheetHead('tools/quest/results', 'Мои замечания'),
    h(
      'div',
      { class: 'body' },
      h(
        'div',
        { class: 'row', role: 'group', 'aria-label': 'Какие показать' },
        kinds.map(([id, title]) =>
          h(
            'button',
            {
              type: 'button',
              class: 'chip',
              'aria-pressed': String(filter === id),
              'data-filter': id,
              onclick: () => ((filter = id), drawSheet()),
            },
            `${title} ${of(id).length}`,
          ),
        ),
      ),
      list.length === 0
        ? h(
            'p',
            { class: 'empty' },
            filter === 'open' ? 'Открытых замечаний нет.' : 'Здесь пока пусто.',
          )
        : list.map((n) => noteCard(n, true)),
      h(
        'p',
        { class: 'hint' },
        'Чтобы Claude их прочитал: отправьте папку tools/quest/results в GitHub и напишите «посмотри замечания». Или скопируйте отчёт в чат (скриншоты приложите отдельно).',
      ),
    ),
    h(
      'footer',
      {},
      h(
        'button',
        { type: 'button', class: 'btn main', 'data-copy': true, onclick: copyReport },
        'Скопировать отчёт',
      ),
      h('button', { type: 'button', class: 'btn sun', onclick: () => open('own') }, 'Своя находка'),
    ),
  ];
}

async function copyReport() {
  try {
    const { text } = await call('GET', 'report');
    await navigator.clipboard.writeText(text);
    toast('Отчёт скопирован.');
  } catch (error) {
    toast(
      error.name === 'NotAllowedError'
        ? 'Браузер не дал скопировать. Отчёт — в tools/quest/results/report.md.'
        : error.message,
      true,
    );
  }
}

// ---------- everything on the page

$('own').addEventListener('click', () => open('own'));
$('all').addEventListener('click', () => {
  if (state.notes.some((n) => n.status === 'fixed')) filter = 'fixed';
  open('all');
});
$('next').addEventListener('click', () => {
  const next = nextMission();
  if (!next) return;
  document.querySelector(`[data-mission="${next.id}"]`)?.scrollIntoView({ block: 'center' });
  open(next.id);
});
for (const id of ['fast', 'web']) {
  $(id).checked = remember.get(id) === '1';
  $(id).addEventListener('change', () => {
    remember.set(id, $(id).checked ? '1' : null);
    draw();
  });
}
$('site').addEventListener('change', () => {
  const value = site();
  if (value && !/^https?:\/\/[^/\s]+$/.test(value)) {
    toast('Адрес вида http://localhost:5173 или https://ваш-сайт.', true);
  } else {
    remember.set('site', value && value !== state.site ? value : null);
  }
  drawSite();
});
$('sheet').addEventListener('close', () => {
  const was = opened;
  opened = null;
  editing = null;
  writing = false;
  takePicture = null;
  draw();
  // The map was drawn anew: give the keyboard its place back.
  document.querySelector(`[data-mission="${was}"]`)?.focus({ preventScroll: true });
});
for (const id of ['sheet', 'photo']) {
  $(id).addEventListener('click', (event) => {
    // A press outside closes; not while something is being written.
    if (event.target === $(id) && !(id === 'sheet' && takePicture)) $(id).close();
  });
}
document.addEventListener('paste', (event) => {
  const files = [...(event.clipboardData?.files ?? [])];
  if (files.length > 0 && takeFiles(files)) event.preventDefault();
});
for (const type of ['dragover', 'drop']) {
  document.addEventListener(type, (event) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    // Otherwise the browser would leave the map and show the picture.
    event.preventDefault();
    if (type === 'drop' && !takeFiles(event.dataTransfer.files) && !takePicture)
      toast('Сначала откройте «Есть замечание» или «Своя находка».', true);
  });
}
let resized = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(resized);
  resized = requestAnimationFrame(() => $('map').clientWidth !== drawnWidth && drawMapNow());
}).observe($('map'));
let drawnWidth = 0;
function drawMapNow() {
  drawnWidth = $('map').clientWidth;
  drawMap();
}

async function load() {
  try {
    state = await call('GET', 'state');
    drawSite();
    draw();
  } catch (error) {
    toast(error.message, true);
  }
}
// Answers may have come with `git pull` while the page was open.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !takePicture) void load();
});
await load();
