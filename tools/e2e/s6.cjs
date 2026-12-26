// S6 (STAGE10.md): the teacher's panel in the practice — no "Назад / Дальше", the board of tasks in
// front; "Показать, как выполнять": the teacher does a task, the projector repeats every move, and
// with "У всех" so does every child's screen, whose own work stays as it was; "Закончить практику".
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

const slide = (id, title) => ({ id, kind: 'slide', title, text: '', bullets: [], image: null });
const DOC = {
  stages: [
    {
      key: 'theory',
      title: 'Теория',
      minutes: 10,
      place: 'projector',
      blocks: [slide('t1', 'Устройства'), slide('t2', 'Что делает мышь')],
    },
    {
      key: 'practice',
      title: 'Практика',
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
          id: 'order',
          kind: 'task',
          prompt: '',
          task: { type: 'order', steps: ['Включи компьютер', 'Открой Paint', 'Нарисуй дом'] },
        },
      ],
    },
    {
      key: 'summary',
      title: 'Итоги',
      minutes: 5,
      place: 'projector',
      blocks: [slide('s1', 'Молодцы')],
    },
  ],
};

/** Presses a card in the tray and then its place. */
async function place(scope, label, slot) {
  await scope.locator(`[data-tray] .card-chip:text-is("${label}")`).click();
  await scope.locator(`.task-screen [data-slot="${slot}"]`).click();
}
const inSlot = (scope, slot) => scope.locator(`.task-screen [data-slot="${slot}"]`).innerText();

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
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');

  const { sessionId, token } = await teacher.evaluate(async (doc) => {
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
    const s = details.students[0];
    const joined = await json('POST', '/api/join', {
      sessionId: session.id,
      studentId: s.id,
      code: s.code,
    });
    return { sessionId: session.id, token: joined.token };
  }, DOC);

  const kid = await newPage(browser, errors, 'ученик');
  await kid.goto(`${BASE}/`);
  await kid.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, token],
  );
  await kid.goto(`${BASE}/s/${sessionId}`);
  await kid.waitForSelector('button:has-text("Начать")', { timeout: 8000 });
  await kid.locator('button:has-text("Начать")').first().click();

  const projector = await newPage(browser, errors, 'проектор');
  await projector.goto(`${BASE}/present/${sessionId}`);
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);

  // ---------- theory: the slides are paged as before
  await teacher.waitForSelector('[data-slidebar] [data-slide=next]');
  check(
    'на теории листание на месте',
    (await teacher.locator('[data-slidebar] [data-slide=prev]').count()) === 1 &&
      (await teacher.locator('[data-end-practice]').count()) === 0,
  );
  await teacher.locator('[data-slide=next]').click();
  await teacher.locator('[data-slide=next][data-next-stage=practice]').click();

  // ---------- the practice: the board in front, nothing to page
  await teacher.waitForSelector('[data-practice-board]');
  check(
    'на практике открыта доска «Задания»',
    (await teacher.locator('[data-view=tasks]').getAttribute('aria-selected')) === 'true',
  );
  check(
    'у каждого задания доски — «Показать, как выполнять»',
    (await teacher.locator('[data-board-show]').count()) === 2,
  );
  await teacher.screenshot({ path: `${S}/s6-board.png` });
  await teacher.locator('[data-view=lesson]').click();
  await teacher.waitForSelector('[data-slidebar][data-practising]');
  check(
    'во вкладке «Урок» на практике нет «Назад / Дальше»',
    (await teacher.locator('[data-slide]').count()) === 0,
  );
  check(
    'вместо них — «К заданиям» и «Закончить практику»',
    (await teacher.locator('[data-slidebar] [data-to-board]').isVisible()) &&
      (await teacher.locator('[data-slidebar] [data-end-practice]').isVisible()),
  );
  await teacher.locator('[data-to-board]').click();
  await teacher.waitForSelector('[data-practice-board]');

  // The child starts the first task: one card is put, nothing checked yet.
  await kid.waitForSelector('.task-screen[data-task=match]');
  await place(kid, 'указывает', 0);
  check('ребёнок поставил свою карточку', (await inSlot(kid, 0)).includes('указывает'));

  // ---------- "Показать, как выполнять": the projector repeats the teacher's moves
  await teacher.locator('[data-board-show]').first().click();
  const win = teacher.locator('dialog.taskshow');
  await win.locator('.task-screen[data-task=match]').waitFor();
  check(
    'окно показа: задание, «На проекторе» выбрано',
    (await win.locator('[data-show-to=projector]').getAttribute('aria-pressed')) === 'true',
  );
  const shown = projector.locator('[data-task-shown]');
  await shown.locator('.task-screen[data-task=match]').waitFor();
  check('на проекторе открылось это задание', true);
  check(
    'у ребёнка показа нет: он только на проекторе',
    (await kid.locator('[data-task-shown]').count()) === 0,
  );

  await place(win, 'печатает', 1);
  await projector.waitForFunction(() =>
    document
      .querySelector('[data-task-shown] .task-screen [data-slot="1"]')
      ?.textContent?.includes('печатает'),
  );
  check('ход учителя виден на проекторе', (await inSlot(shown, 1)).includes('печатает'));
  const trays = async (scope) =>
    (await scope.locator('[data-tray] .card-chip').allInnerTexts()).join('|');
  check(
    'карточки на проекторе лежат в том же порядке, что у учителя',
    (await trays(win)) === (await trays(shown)) && (await trays(win)).length > 0,
    `${await trays(win)} / ${await trays(shown)}`,
  );
  check(
    'проектор только показывает: его задание не нажать',
    (await projector.locator('main.stage').getAttribute('inert')) !== null,
  );
  await projector.screenshot({ path: `${S}/s6-projector.png` });

  // ---------- "У всех": over the child's screen, whose own work stays
  await win.locator('[data-show-to=all]').click();
  const over = kid.locator('[data-task-shown]');
  await over.locator('.task-screen[data-task=match]').waitFor();
  check(
    '«У всех»: у ребёнка полоса «Учитель показывает задание»',
    (await over.locator('.showhead').innerText()).includes('Учитель показывает задание'),
  );
  check('ребёнок видит ход учителя', (await inSlot(over, 1)).includes('печатает'));
  check(
    'карточка учителя, а не ребёнка: первое место в показе пусто',
    !(await inSlot(over, 0)).includes('указывает'),
  );
  await kid.screenshot({ path: `${S}/s6-child.png` });
  await teacher.screenshot({ path: `${S}/s6-teacher.png` });

  // The teacher finishes the task: everybody sees it done; nobody gets a star for it.
  await place(win, 'указывает', 0);
  await place(win, 'показывает', 2);
  await win.locator('[data-check]').click();
  await over.locator('.task-screen[data-solved]').waitFor();
  await shown.locator('.task-screen[data-solved]').waitFor();
  check('учитель решил — у всех задание показано решённым', true);
  await win.locator('button.go:has-text("Дальше")').click();

  // "Сначала": the task from the beginning, on every screen.
  await win.locator('[data-show-again]').click();
  await projector.waitForFunction(
    () =>
      !document.querySelector('[data-task-shown] .task-screen[data-solved]') &&
      document.querySelectorAll('[data-task-shown] [data-tray] .card-chip').length === 3,
  );
  check('«Сначала»: задание у всех снова не начато', (await inSlot(over, 1)).trim() === '');

  // ---------- the showing ends: the child's own task is as it was
  await win.locator('[data-show-close]').click();
  await over.waitFor({ state: 'detached' });
  await shown.waitFor({ state: 'detached' });
  check('показ закрыт у ребёнка и на проекторе', true);
  check(
    'работа ребёнка цела: его карточка на месте',
    (await inSlot(kid, 0)).includes('указывает') &&
      (await kid.locator('[data-tray] .card-chip').count()) === 2,
  );
  const stars = (await kid.locator('.stars').first().innerText()).trim();
  check('показ не дал ребёнку звёзд', stars === '★ 0', stars);
  // The child goes on with the task as before.
  await place(kid, 'печатает', 1);
  await place(kid, 'показывает', 2);
  await kid.locator('[data-check]').click();
  await kid.waitForSelector('.task-screen[data-solved]');
  check('после показа ребёнок доделал своё задание', true);
  await kid.locator('button.go:has-text("Дальше")').click();

  // ---------- "Закончить практику"
  await teacher.locator('[data-practice-board] [data-end-practice]').click();
  const ask = teacher.locator('dialog[open]:has-text("Закончить практику?")');
  await ask.waitFor();
  check(
    '«Закончить практику» спрашивает и называет следующий этап',
    (await ask.innerText()).includes('Итоги'),
  );
  await ask.locator('button:has-text("Отмена")').click();
  await teacher.waitForTimeout(300);
  check('«Отмена» — практика идёт', (await teacher.locator('[data-practice-board]').count()) === 1);
  await teacher.locator('[data-practice-board] [data-end-practice]').click();
  await ask.locator('button[type=submit]').click();
  await teacher.waitForSelector('[data-slidebar]:not([data-practising])');
  check(
    'после практики — этап «Итоги», листание вернулось',
    (await teacher.locator('[data-slide=prev]').count()) === 1 &&
      (await teacher.locator('[data-practice-board]').count()) === 0,
  );
  await kid.waitForSelector('.slide:has-text("Молодцы")');
  check('ребёнок перешёл на итоги вместе с классом', true);

  // ---------- the author's trainers are shown the same way: a word typed, a card put, a picture chosen
  const second = await teacher.evaluate(async (first) => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    await json('POST', `/api/sessions/${first}/end`);
    const lesson = await json('GET', '/api/lessons/g10');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'g10',
    });
    // The teacher's own socket: straight to the practice.
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(
        `${location.origin.replace('http', 'ws')}/ws?session=${session.id}&role=teacher`,
      );
      ws.onerror = reject;
      ws.onopen = () => {
        const practice = lesson.stages.findIndex((stage) => stage.key === 'practice');
        ws.send(JSON.stringify({ v: 1, type: 'teacher.stage.set', index: practice }));
        setTimeout(() => (ws.close(), resolve()), 300);
      };
    });
    const at = (kind, type) =>
      lesson.screens.findIndex((x) => x.kind === kind && (!type || x.level?.type === type));
    return {
      id: session.id,
      type: at('type'),
      word: lesson.screens[at('type')].word,
      story: at('game', 'story'),
      pick: at('game', 'pick'),
      ok: lesson.screens[at('game', 'pick')].level.ok,
    };
  }, sessionId);
  await projector.goto(`${BASE}/present/${second.id}`);
  await teacher.goto(`${BASE}/teacher/session/${second.id}`);
  await teacher.waitForSelector('[data-practice-board]');
  const led = teacher.locator('dialog.taskshow');
  const seen = projector.locator('[data-task-shown]');

  // "Напечатай слово": the letters appear on the projector as the teacher types them.
  await teacher.locator(`[data-board-show="${second.type}"]`).click();
  await led.locator('.tboxes').waitFor();
  await seen.locator('.tboxes').waitFor();
  const letters = [...second.word];
  for (const ch of letters.slice(0, 2)) {
    await teacher.evaluate(
      (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
      ch,
    );
  }
  await projector.waitForFunction(
    (want) =>
      [...document.querySelectorAll('[data-task-shown] .tbox')]
        .map((box) => box.textContent.trim())
        .join('') === want,
    letters.slice(0, 2).join(''),
  );
  check('«Напечатай слово»: буквы учителя появляются на проекторе', true);
  await led.locator('[data-show-close]').click();
  await seen.waitFor({ state: 'detached' });

  // Cards in order: the tiles are mixed by chance, and the projector has the teacher's mix.
  await teacher.locator(`[data-board-show="${second.story}"]`).click();
  await led.locator('[data-tile]').first().waitFor();
  // What each tile shows, in order: the pictures themselves, not their numbers.
  const look = (list) =>
    list
      .map((el) => [...el.innerHTML].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 1e9, 7))
      .join(',');
  const tiles = (scope) => scope.locator('[data-tile]').evaluateAll(look);
  const mine = await tiles(led);
  await projector.waitForFunction(
    ([want, fn]) =>
      new Function(`return (${fn})`)()([
        ...document.querySelectorAll('[data-task-shown] [data-tile]'),
      ]) === want,
    [mine, look.toString()],
  );
  check('тренажёр с карточками: на проекторе тот же расклад, что у учителя', true, mine);
  // The teacher tries the cards on the first place until one fits.
  const count = await led.locator('[data-tile]').count();
  for (let i = 0; i < count; i++) {
    if ((await led.locator('[data-slot=s0]').getAttribute('data-full')) === 'true') break;
    await led.locator('[data-tile]').nth(i).press('Enter');
    await led.locator('[data-slot=s0]').press('Enter');
    await teacher.waitForTimeout(150);
  }
  check(
    'учитель поставил карточку на первое место',
    (await led.locator('[data-slot=s0]').getAttribute('data-full')) === 'true',
  );
  await projector.waitForSelector('[data-task-shown] [data-slot=s0][data-full=true]');
  check(
    'карточка встала и на проекторе; в лотке на одну меньше',
    (await seen.locator('[data-tile]').count()) === count - 1 &&
      (await tiles(seen)) === (await tiles(led)),
  );
  await projector.screenshot({ path: `${S}/s6-projector-game.png` });
  await led.locator('[data-show-close]').click();
  await seen.waitFor({ state: 'detached' });

  // "Выбери картинку": the teacher's choice is ringed on the projector.
  await teacher.locator(`[data-board-show="${second.pick}"]`).click();
  await led.locator('.opt').first().waitFor();
  await seen.locator('.opt').first().waitFor();
  await led.locator('.opt').nth(second.ok).click();
  await projector.waitForFunction(
    (ok) =>
      document
        .querySelectorAll('[data-task-shown] .opt')
        [ok]?.getAttribute('style')
        ?.includes('box-shadow'),
    second.ok,
  );
  check('выбор учителя обведён на проекторе', true);
  await led.locator('button.go').click();
  // The stage changes: the showing ends by itself.
  await teacher.evaluate(
    (id) =>
      new Promise((resolve) => {
        const ws = new WebSocket(
          `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=teacher`,
        );
        ws.onopen = () => {
          ws.send(JSON.stringify({ v: 1, type: 'teacher.stage.skip' }));
          setTimeout(() => (ws.close(), resolve()), 300);
        };
      }),
    second.id,
  );
  await seen.waitFor({ state: 'detached' });
  await led.waitFor({ state: 'detached' });
  check('этап сменился — показ закрылся сам у учителя и на проекторе', true);

  check('в консоли нет ошибок', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
