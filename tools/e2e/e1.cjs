// E1–E5 (STAGE11.md): consolidation tasks and reflections of a teacher's lesson — a child does the
// tasks (cards by dragging and by pressing, a wrong try, the star), answers the reflections; the
// teacher sees the answers, hides a word, shows the class; the projector and the neighbour see
// only what was shown.
const { chromium } = require('playwright');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = join(__dirname, 'out');
mkdirSync(S, { recursive: true });
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};

const DOC = {
  stages: [
    {
      key: 'practice',
      title: 'Закрепление',
      minutes: 20,
      place: 'computer',
      blocks: [
        {
          id: 'match',
          kind: 'task',
          prompt: '',
          task: {
            type: 'match',
            pairs: [
              { left: 'Мышь', right: 'указывает' },
              { left: 'Клавиатура', right: 'печатает' },
              { left: 'Монитор', right: 'показывает' },
            ],
          },
        },
        {
          id: 'sort',
          kind: 'task',
          prompt: 'Что вводит, а что выводит?',
          task: {
            type: 'sort',
            groups: [
              { name: 'Ввод', items: ['мышь', 'клавиатура'] },
              { name: 'Вывод', items: ['монитор', 'принтер'] },
            ],
          },
        },
        {
          id: 'gap',
          kind: 'task',
          prompt: '',
          task: { type: 'gap', text: 'Чтобы сохранить, нажми [Ctrl] и [S].', extra: ['Alt'] },
        },
        {
          id: 'order',
          kind: 'task',
          prompt: '',
          task: { type: 'order', steps: ['Включи компьютер', 'Открой Paint', 'Нарисуй дом'] },
        },
        {
          id: 'spot',
          kind: 'task',
          prompt: '',
          task: {
            type: 'spot',
            lines: [
              { text: 'Мышью указывают', wrong: false },
              { text: 'Монитор печатает на бумаге', wrong: true },
              { text: 'На клавиатуре набирают текст', wrong: false },
            ],
          },
        },
      ],
    },
    {
      key: 'reflection',
      title: 'Рефлексия',
      minutes: 10,
      place: 'projector',
      blocks: [
        { id: 'light', kind: 'poll', mode: 'light', text: '' },
        { id: 'mood', kind: 'poll', mode: 'mood', text: '' },
        { id: 'sentence', kind: 'poll', mode: 'sentence', text: 'Сегодня я узнал…' },
        { id: 'cloud', kind: 'poll', mode: 'cloud', text: '' },
      ],
    },
  ],
};

/** Drags one element onto another with the mouse, in steps, as a hand does. */
async function drag(page, from, to) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 12, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

/** Presses a card in the tray and then its place: the way without dragging. */
async function place(page, label, slot) {
  await page.locator(`[data-tray] .card-chip:text-is("${label}")`).click();
  await page.locator(`.task-screen [data-slot="${slot}"]`).click();
}

async function newPage(browser, errors, who) {
  const page = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  return page;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await newPage(browser, errors, 'учитель');
  teacher.on('dialog', (d) => void d.accept());
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');

  // ---------- the constructor: hints, the gallery, the editors
  const draftId = await teacher.evaluate(async () => {
    const made = await fetch('/api/authored-lessons', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Клавиатура', grade: 3 }),
    }).then((r) => r.json());
    return made.id;
  });
  await teacher.goto(`${BASE}/teacher/lessons/${draftId}/edit`);
  await teacher.waitForSelector('[data-gaps]');
  check(
    'урок из заготовки: нет цели, закрепления и рефлексии',
    (await teacher.locator('[data-gap-fix]').count()) === 3,
  );
  await teacher.locator('[data-gap-fix=goal]').click();
  await teacher.waitForSelector('[data-field=slide-title]');
  check(
    '«Добавить цель» — этап «Цель» и слайд с готовыми началами',
    (await teacher.inputValue('[data-field=slide-title]')) === 'Цель урока' &&
      (await teacher.inputValue('[data-field=slide-bullets]')).includes('Научимся'),
  );
  await teacher.locator('[data-gap-fix=reflection]').click();
  await teacher.waitForSelector('[data-field=poll-text]');
  check(
    '«Добавить светофор» — блок рефлексии',
    await teacher.locator('.mode.on:has-text("Светофор")').isVisible(),
  );
  await teacher.locator('.mode:has-text("Закончи предложение")').click();
  await teacher.waitForSelector('[data-problem=poll]');
  check('предложению нужно начало', true);
  await teacher.locator('.preset:has-text("Мне понравилось")').click();
  await teacher.waitForSelector('[data-problem=poll]', { state: 'detached' });
  check(
    'готовое начало подставляется одним нажатием',
    (await teacher.inputValue('[data-field=poll-text]')) === 'Мне понравилось…',
  );

  await teacher.locator('[data-gap-fix=practice]').click();
  await teacher.waitForSelector('[data-gallery]');
  const firstGroup = await teacher.locator('[data-gallery] section h3').first().innerText();
  check(
    'на этапе практики галерея начинается с «Закрепления»',
    firstGroup === 'Закрепление',
    firstGroup,
  );
  check('в галерее 12 блоков', (await teacher.locator('[data-gallery] [data-add]').count()) === 12);
  await teacher.screenshot({ path: `${S}/e1-gallery.png` });
  await teacher.locator('[data-add=match]').click();
  await teacher.waitForSelector('[data-problem=pairs]');
  check('новые «Пары» просят две пары', true);
  await teacher.fill('[data-pair-left="0"]', 'Enter');
  await teacher.fill('[data-pair-right="0"]', 'новая строка');
  await teacher.fill('[data-pair-left="1"]', 'Пробел');
  await teacher.fill('[data-pair-right="1"]', 'пропуск между словами');
  await teacher.waitForSelector('[data-problem]', { state: 'detached' });
  check('две пары — задание готово', true);

  await teacher.locator('[data-gallery-open]').click();
  await teacher.locator('[data-add=gap]').click();
  await teacher.fill('[data-field=gap-text]', 'Большую букву пишут с клавишей Shift.');
  await teacher.waitForSelector('[data-problem=gaps]');
  await teacher.locator('[data-field=gap-text]').evaluate((el) => {
    const at = el.value.indexOf('Shift');
    el.focus();
    el.setSelectionRange(at, at + 'Shift'.length);
  });
  await teacher.locator('[data-gap-make]').click();
  check(
    'выделенное слово стало пропуском',
    (await teacher.inputValue('[data-field=gap-text]')) ===
      'Большую букву пишут с клавишей [Shift].',
  );
  await teacher.waitForSelector('[data-problem]', { state: 'detached' });
  check(
    'в подсказке — текст, как его увидят дети',
    (await teacher.locator('.seen').innerText()).includes('____'),
  );
  await teacher.screenshot({ path: `${S}/e1-editor.png` });
  check('подсказка «чего не хватает» ушла', (await teacher.locator('[data-gaps]').count()) === 0);
  await teacher.waitForSelector('.status[data-status=saved]', { timeout: 10000 });

  // The lesson as the class will see it: the task works in the preview.
  await teacher.locator('button:has-text("Просмотр")').first().click();
  await teacher.waitForSelector('.previewer');
  // The preview opens on the block being edited: the text with a gap.
  await teacher.waitForSelector('.previewer .task-screen[data-task=gap]');
  await teacher.locator('.previewer [data-tray] .card-chip').click();
  await teacher.locator('.previewer .task-screen [data-slot="0"]').click();
  await teacher.locator('.previewer [data-check]').click();
  await teacher.waitForSelector('.previewer .win');
  check('в просмотре задание работает: слово встало в пропуск, «Молодец»', true);
  await teacher.locator('.previewer .win .go').click();
  await teacher.keyboard.press('Escape');
  await teacher.reload();
  await teacher.waitForSelector('ol.blocks li');
  check(
    'после перезагрузки подсказки нет: всё сохранено',
    (await teacher.locator('[data-gaps]').count()) === 0,
  );

  const { lessonId, sessionId, tokens } = await teacher.evaluate(async (doc) => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const made = await json('POST', '/api/authored-lessons', {
      title: 'Устройства компьютера',
      grade: 3,
      template: 'empty',
    });
    await json('PUT', `/api/authored-lessons/${made.id}`, {
      title: made.title,
      grade: 3,
      topic: '',
      visibility: 'private',
      doc,
      version: 1,
    });
    const details = await json('GET', '/api/classes/class-1a');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: made.id,
    });
    const tokens = [];
    for (const s of details.students.slice(0, 2)) {
      const joined = await json('POST', '/api/join', {
        sessionId: session.id,
        studentId: s.id,
        code: s.code,
      });
      tokens.push(joined.token);
    }
    return { lessonId: made.id, sessionId: session.id, tokens };
  }, DOC);

  async function child(token, who) {
    const page = await newPage(browser, errors, who);
    await page.goto(`${BASE}/`);
    await page.evaluate(
      ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
      [sessionId, token],
    );
    await page.goto(`${BASE}/s/${sessionId}`);
    await page.waitForSelector('button:has-text("Начать")', { timeout: 8000 });
    await page.locator('button:has-text("Начать")').first().click();
    return page;
  }
  const kid = await child(tokens[0], 'ученик');

  // ---------- pairs: by pressing, with one mistake first
  await kid.waitForSelector('.task-screen[data-task=match]');
  check(
    'у задания без слов учителя — своя строка',
    (await kid.locator('.task-screen h2').innerText()).includes('Соедини пары'),
  );
  check(
    '«Проверить» ждёт, пока не все карточки на местах',
    await kid.locator('[data-check]').isDisabled(),
  );
  await place(kid, 'печатает', 0);
  await place(kid, 'указывает', 1);
  await place(kid, 'показывает', 2);
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.task-screen .said.no');
  check(
    'ошибка: два места красные, верное — нет',
    (await kid.locator('.task-screen .place.bad').count()) === 2,
  );
  await kid.screenshot({ path: `${S}/e1-match-wrong.png` });
  // A press on a placed card sends it back to the tray.
  await kid.locator('.task-screen [data-slot="0"] .card-chip').click();
  await kid.locator('.task-screen [data-slot="1"] .card-chip').click();
  check(
    'карточка по нажатию вернулась в лоток',
    (await kid.locator('[data-tray] .card-chip').count()) === 2,
  );
  await place(kid, 'указывает', 0);
  await place(kid, 'печатает', 1);
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.win');
  check(
    'верно со второй попытки — «Молодец» со звездой',
    (await kid.locator('.win .st').innerText()).includes('★'),
  );
  await kid.locator('.win .go').click();

  // ---------- groups: by dragging
  await kid.waitForSelector('.task-screen[data-task=sort]');
  check(
    'слова учителя — заголовок задания',
    (await kid.locator('.task-screen h2').innerText()) === 'Что вводит, а что выводит?',
  );
  const card = (label) => kid.locator(`[data-tray] .card-chip:text-is("${label}")`);
  const group = (g) => kid.locator(`.task-screen .group[data-slot="${g}"]`);
  await drag(kid, card('мышь'), group(0));
  await drag(kid, card('клавиатура'), group(0));
  await drag(kid, card('монитор'), group(1));
  await drag(kid, card('принтер'), group(1));
  check(
    'перетаскивание кладёт карточки в группы',
    (await group(0).locator('.card-chip').count()) === 2,
  );
  await kid.screenshot({ path: `${S}/e1-sort.png` });
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.win');
  await kid.locator('.win .go').click();

  // ---------- gaps
  await kid.waitForSelector('.task-screen[data-task=gap]');
  check('в лотке слова и одно лишнее', (await kid.locator('[data-tray] .card-chip').count()) === 3);
  await place(kid, 'Ctrl', 0);
  await place(kid, 'S', 1);
  await kid.screenshot({ path: `${S}/e1-gap.png` });
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.win');
  await kid.locator('.win .go').click();

  // ---------- an order: three wrong tries open the way on, the task then gives no star
  await kid.waitForSelector('.task-screen[data-task=order]');
  const steps = ['Включи компьютер', 'Открой Paint', 'Нарисуй дом'];
  const shown = await kid.locator('[data-tray] .card-chip').allInnerTexts();
  check('шаги перемешаны', shown.join('|') !== steps.join('|'), shown.join(' · '));
  const next = kid.locator('.nav button').last();
  check('«Дальше» ждёт задания', await next.isDisabled());
  for (let i = 0; i < 3; i++) {
    await place(kid, steps[1], 0);
    await place(kid, steps[0], 1);
    await place(kid, steps[2], 2);
    await kid.locator('[data-check]').click();
    await kid.waitForSelector('.task-screen .place.bad');
    for (const slot of [0, 1, 2]) {
      await kid.locator(`.task-screen [data-slot="${slot}"] .card-chip`).click();
    }
  }
  await kid.waitForFunction(() => !document.querySelector('.nav button:last-child')?.disabled);
  check('после трёх ошибок «Дальше» открыто', true);
  for (const [slot, label] of steps.entries()) await place(kid, label, slot);
  await kid.screenshot({ path: `${S}/e1-order.png` });
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.win');
  check(
    'с четвёртой попытки — сделано, но без звезды',
    (await kid.locator('.win .st').innerText()).trim() === '',
  );
  await kid.locator('.win .go').click();

  // ---------- find the mistake
  await kid.waitForSelector('.task-screen[data-task=spot]');
  await kid.locator('.task-screen .line:has-text("Мышью указывают")').click();
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.task-screen .said.no');
  check(
    '«Найди ошибку» не говорит, какая строка',
    (await kid.locator('.task-screen .bad').count()) === 0,
  );
  await kid.locator('.task-screen .line:has-text("Мышью указывают")').click();
  await kid.locator('.task-screen .line:has-text("Монитор печатает")').click();
  await kid.screenshot({ path: `${S}/e1-spot.png` });
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.win');
  await kid.locator('.win .go').click();

  // After a reload a done task is shown solved, and cannot be done again.
  await kid.reload();
  await kid.waitForSelector('button:has-text("Начать")');
  await kid.locator('button:has-text("Начать")').first().click();
  await kid.waitForSelector('.task-screen[data-solved]', { timeout: 8000 });
  check('после перезагрузки сделанное задание показано решённым', true);

  const stars = await teacher.evaluate(
    async (id) => (await (await fetch(`/api/sessions/${id}`)).json()).state,
    sessionId,
  );
  const me = Object.values(stars.participants).find((p) => p.doneScreens.length === 5);
  check('у ученика 5 заданий и 4 звезды', me?.stars === 4, `★ ${me?.stars}`);

  // ---------- reflections: the teacher leads, the children answer on their computers
  const neighbour = await child(tokens[1], 'сосед');
  const projector = await newPage(browser, errors, 'проектор');
  await projector.goto(`${BASE}/present/${sessionId}`);
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-view=lesson]');
  await teacher.screenshot({ path: `${S}/e1-teacher-0.png` });
  await teacher.click('[data-view=lesson]');
  await teacher.waitForSelector('[data-slidebar]');
  // The teacher's own screen goes on to the reflection; the stage changes with it.
  for (let i = 0; i < 6 && !(await teacher.locator('[data-poll-answers]').count()); i++) {
    await teacher.locator('[data-slide=next]').click();
    await teacher.waitForTimeout(300);
  }
  await teacher.waitForSelector('[data-poll-answers=light]');
  check('у учителя под светофором — «Ответы класса»', true);

  await kid.waitForSelector('.poll[data-poll=light]', { timeout: 8000 });
  await kid.screenshot({ path: `${S}/e1-light.png` });
  await kid.locator('.poll .lamp').nth(2).click();
  await kid.waitForSelector('.poll .thanks');
  check('ученик выбрал цвет — «Спасибо»', true);
  await neighbour.waitForSelector('.poll[data-poll=light]');
  await neighbour.locator('.poll .lamp').nth(0).click();
  await teacher.waitForFunction(() =>
    document.querySelector('[data-poll-answered]')?.textContent?.includes('2 из 2'),
  );
  const chosen = await teacher.locator('[data-poll-answers] .chosen').innerText();
  check(
    'учитель видит, кто что выбрал',
    /Было трудно: \S+/.test(chosen),
    chosen.replace(/\n/g, ' · '),
  );
  check(
    'проектор до показа: «отвечайте на компьютерах» и счёт',
    (await projector.locator('.poll .wait').count()) === 1 &&
      (await projector.locator('[data-poll-count]').innerText()).includes('2 из 2'),
  );
  check(
    'сосед до показа итогов не видит',
    (await neighbour.locator('[data-poll-result]').count()) === 0,
  );
  await teacher.locator('[data-poll-show]').click();
  await projector.waitForSelector('[data-poll-result=light]');
  await neighbour.waitForSelector('[data-poll-result=light]');
  check('после «Показать классу» итог на проекторе и у детей', true);
  await projector.screenshot({ path: `${S}/e1-light-projector.png` });
  await teacher.screenshot({ path: `${S}/e1-light-teacher.png` });

  // A mood: five faces.
  await teacher.locator('[data-slide=next]').click();
  await kid.waitForSelector('.poll[data-poll=mood]');
  check('у настроения пять лиц', (await kid.locator('.poll .mood').count()) === 5);
  check(
    'итог светофора на другом экране не показан',
    (await kid.locator('[data-poll-result]').count()) === 0,
  );
  await kid.screenshot({ path: `${S}/e1-mood.png` });
  await kid.locator('.poll .mood').nth(1).click();
  await kid.waitForSelector('.poll .thanks');

  // A sentence: the words go to the teacher only, until shown; a hidden one never goes.
  await teacher.locator('[data-slide=next]').click();
  await kid.waitForSelector('.poll[data-poll=sentence]');
  check(
    'начало предложения — заголовок',
    (await kid.locator('.poll h2').innerText()) === 'Сегодня я узнал…',
  );
  await kid.fill('.poll input.typed', 'как сохранять файл');
  await kid.locator('.poll button.go').click();
  await neighbour.waitForSelector('.poll[data-poll=sentence]');
  await neighbour.fill('.poll input.typed', 'ерунда всякая');
  await neighbour.locator('.poll button.go').click();
  await teacher.waitForFunction(() => document.querySelectorAll('[data-answer]').length === 2);
  check(
    'учитель видит оба предложения с именами',
    (await teacher.locator('[data-poll-answers] .list').innerText()).includes('как сохранять файл'),
  );
  await teacher.waitForTimeout(400);
  check(
    'до показа слов нет ни у соседа, ни на проекторе',
    !(await neighbour.locator('body').innerText()).includes('сохранять') &&
      !(await projector.locator('body').innerText()).includes('сохранять'),
  );
  await teacher.locator('[data-answer]:has-text("ерунда") [data-answer-hide]').click();
  await teacher.waitForSelector('[data-answer].off');
  await teacher.locator('[data-poll-show]').click();
  await projector.waitForSelector('[data-poll-result=sentence]');
  const onWall = await projector.locator('[data-poll-result]').innerText();
  check(
    'на проекторе показанное есть, скрытого нет, имён нет',
    onWall.includes('как сохранять файл') &&
      !onWall.includes('ерунда') &&
      !/Алиев|Тимур/.test(onWall),
    onWall.replace(/\n/g, ' · '),
  );
  await teacher.screenshot({ path: `${S}/e1-sentence-teacher.png` });
  await projector.screenshot({ path: `${S}/e1-sentence-projector.png` });
  await teacher.locator('[data-poll-off]').click();
  await projector.waitForSelector('[data-poll-result]', { state: 'detached' });
  check('«Убрать с экранов» убирает итог', true);

  // A cloud: equal words grow.
  await teacher.locator('[data-slide=next]').click();
  await kid.waitForSelector('.poll[data-poll=cloud]');
  await kid.locator('.poll .words input').nth(0).fill('Интересно');
  await kid.locator('.poll .words input').nth(1).fill('весело');
  await kid.locator('.poll button.go').click();
  await neighbour.waitForSelector('.poll[data-poll=cloud]');
  await neighbour.locator('.poll .words input').nth(0).fill('интересно');
  await neighbour.locator('.poll button.go').click();
  await teacher.waitForFunction(() => document.querySelectorAll('[data-answer]').length === 2);
  await teacher.locator('[data-poll-show]').click();
  await projector.waitForSelector('[data-poll-result=cloud]');
  const sizes = await projector
    .locator('[data-poll-result] .w')
    .evaluateAll((els) =>
      els.map((el) => [el.textContent, parseFloat(getComputedStyle(el).fontSize)]),
    );
  check(
    'облако: «интересно» сказали двое — оно крупнее',
    sizes.length === 2 && sizes[0][0] === 'интересно' && sizes[0][1] > sizes[1][1],
    JSON.stringify(sizes),
  );
  await projector.screenshot({ path: `${S}/e1-cloud-projector.png` });

  // After a reload the child is not asked again.
  await kid.reload();
  await kid.waitForSelector('button:has-text("Начать")');
  await kid.locator('button:has-text("Начать")').first().click();
  await kid.waitForSelector('.poll[data-answered]', { timeout: 8000 });
  check('после перезагрузки ответ остаётся принятым', true);

  // ---------- after the lesson: the reflections are on its results page, with names
  await teacher.evaluate(
    (id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }).then((r) => r.status),
    sessionId,
  );
  await teacher.goto(`${BASE}/teacher/session/${sessionId}/results`);
  await teacher.waitForSelector('[data-poll-report]', { timeout: 10000 });
  const report = await teacher.locator('[data-poll-report]').innerText();
  check(
    'в итогах урока — «Рефлексия»: четыре экрана, фразы с именами, скрытое помечено',
    (await teacher.locator('[data-poll-screen]').count()) === 4 &&
      /Алиев Т\.\s+как сохранять файл/.test(report) &&
      report.includes('скрыто от класса'),
  );
  await teacher.locator('[data-poll-report]').scrollIntoViewIfNeeded();
  await teacher.screenshot({ path: `${S}/e1-results.png` });

  await browser.close();
  check('в консоли нет ошибок', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
