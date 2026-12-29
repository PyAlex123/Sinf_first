// STAGE7 R5: урок у учителя по макетам холста. Тёмная полоса с этапами и таймером; слева «Урок»
// (слайд, «Экран N из M», сценарий этапа, викторина) или «Экраны класса» (плитки); справа
// «Внимание всем», «Что видят ученики», класс в два столбца — кто не вошёл, пунктиром; окно ученика;
// «Завершить урок» через своё окно, без confirm() браузера. Проектор: код, полоса урока снизу.
// Ничего не вылезает вбок на 1366×768 и 1024×768.
const { chromium } = require('playwright');
const { join } = require('node:path');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = join(__dirname, 'out');
require('node:fs').mkdirSync(S, { recursive: true });
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LESSON = 'Предыдущий — последующий';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const teacher = await ctx.newPage();
  const errors = [];
  const nativeDialogs = [];
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`учитель: ${m.text()}`));
  teacher.on('dialog', (d) => {
    nativeDialogs.push(d.message());
    void d.dismiss();
  });
  /** A rare action of the lesson lives behind "⋯" in the dark band. */
  const menu = async (text) => {
    await teacher.click('[data-topbar] .more .trigger');
    await teacher.locator(`[role=menu] [role=menuitem]:has-text("${text}")`).click();
  };
  const overflow = () =>
    teacher.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await teacher.goto(`${BASE}/teacher/login`);
  await require('./lib/prep.cjs').startAnyway(teacher);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]', { timeout: 15000 });
  await teacher.goto(`${BASE}/teacher/lessons?course=1-klass-2-chetvert`);
  await teacher.waitForSelector('.lcard');
  await teacher
    .locator('.lcard', { hasText: LESSON })
    .locator('button:has-text("Начать урок")')
    .click();
  await teacher.waitForURL('**/teacher/session/**', { timeout: 15000 });
  const sessionId = teacher.url().split('/').pop();
  await teacher.waitForSelector('[data-topbar]');

  // ---------- the dark band
  check(
    'в полосе — название урока',
    (await teacher.locator('[data-topbar] h1').innerText()) === LESSON,
  );
  const chips = await teacher.locator('[data-stage-chip]').count();
  check('этапы урока в полосе', chips >= 3, `этапов: ${chips}`);
  check(
    'текущий этап — первый, с таймером',
    (await teacher.locator('[data-stage-chip="0"][aria-current=step] .clock').count()) === 1,
  );
  check(
    'кнопка следующего этапа называет его',
    /Следующий этап/.test(await teacher.locator('[data-stage-skip]').innerText()),
  );

  // ---------- the projector before anybody joined: the code, big
  const projector = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  projector.on('console', (m) => m.type() === 'error' && errors.push(`проектор: ${m.text()}`));
  await projector.goto(`${BASE}/present/${sessionId}`);
  await projector.waitForSelector('.codescreen .bigcode');
  const code = (await projector.locator('.bigcode').innerText()).trim();
  check('проектор: код урока крупно', /^\d{4}$/.test(code), code);
  check(
    'проектор: тёмная полоса с названием урока',
    (await projector.locator('.codescreen .band .lesson').innerText()).includes(LESSON),
  );
  await projector.screenshot({ path: `${S}/r5-projector-code.png` });

  // ---------- "Урок": the slide, the screen count, the code
  check(
    'по умолчанию — вид «Урок»',
    (await teacher.locator('[data-view=lesson][aria-selected=true]').count()) === 1,
  );
  check(
    '«Экран 1 из N» под слайдом',
    /Экран 1 из \d+/.test(await teacher.locator('[data-slidebar]').innerText()),
  );
  check(
    'код урока на панели класса',
    (await teacher.locator('[data-class-panel] .code b').innerText()).trim() === code,
  );
  const total = Number(
    ((await teacher.locator('[data-class-panel] .class .title').innerText()).match(/из (\d+)/) ??
      [])[1],
  );
  check('«В уроке 0 из N» — весь класс по списку', total >= 10, `в классе ${total}`);
  check(
    'кто не вошёл — пунктиром',
    (await teacher.locator('[data-class-panel] [data-absent]').count()) === total,
  );
  await teacher.locator('[data-slide=next]').click();
  await teacher.waitForSelector('text=/Экран 2 из \\d+/');
  check('«Дальше» листает слайд класса', true);
  await teacher.keyboard.press('ArrowLeft');
  await teacher.waitForSelector('text=/Экран 1 из \\d+/');
  check('клавиша ← листает назад', true);

  // ---------- the stage's scenario (R4): the author's lines at hand, "на экран" opens a screen
  const toggle = teacher.locator('[data-scenario-toggle]');
  check('у урока автора есть «Сценарий этапа»', (await toggle.count()) === 1);
  await toggle.click();
  await teacher.waitForSelector('.scenario .scn');
  const openButtons = teacher.locator('.scenario .scn [data-open]');
  if ((await openButtons.count()) > 0) {
    const target = Number(await openButtons.first().getAttribute('data-open'));
    await openButtons.first().click();
    await teacher.waitForSelector(`text=/Экран ${target + 1} из \\d+/`);
    check('«на экран» в сценарии открывает экран класса', true, `экран ${target + 1}`);
  }
  await teacher.screenshot({ path: `${S}/r5-lesson.png` });
  await toggle.click();

  // ---------- two children of the class come in from a browser: off the dashed list
  const details = await teacher.evaluate(async () => (await fetch('/api/classes/class-1a')).json());
  const kids = [];
  for (const who of details.students.slice(0, 2)) {
    const page = await (
      await browser.newContext({ viewport: { width: 1024, height: 768 } })
    ).newPage();
    page.on('console', (m) => m.type() === 'error' && errors.push(`ученик: ${m.text()}`));
    await page.goto(`${BASE}/join?code=${code}`);
    await page.waitForSelector('.names button', { timeout: 15000 });
    const lookup = await page.evaluate(
      async (c) =>
        (
          await fetch('/api/join/lookup', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code: c }),
          })
        ).json(),
      code,
    );
    await page.locator('.names button', { hasText: who.lastName }).first().click();
    await page.waitForSelector('.choice', { timeout: 8000 });
    for (const key of who.code) {
      await page.locator('.choice').nth(lookup.codePics.indexOf(key)).click();
      await page.waitForTimeout(120);
    }
    await page.waitForSelector('text=Начать', { timeout: 10000 });
    await page.locator('text=Начать').first().click();
    kids.push(page);
  }
  await teacher.waitForFunction(
    () => document.querySelectorAll('[data-class-panel] [data-who]').length === 2,
    null,
    { timeout: 10000 },
  );
  check(
    'вошедшие ушли из пунктира',
    (await teacher.locator('[data-class-panel] [data-absent]').count()) === total - 2,
  );
  check(
    '«В уроке 2 из N»',
    new RegExp(`В уроке 2 из ${total}`).test(
      await teacher.locator('[data-class-panel] .class .title').innerText(),
    ),
  );
  const firstName = `${details.students[0].lastName} ${details.students[0].firstName[0]}.`;
  check(
    'имя в списке — коротко, «Фамилия И.»',
    (await teacher.locator('[data-class-panel] [data-who] .nm').first().innerText()) === firstName,
    firstName,
  );

  // ---------- virtual children (the demo class): from "⋯"
  await menu('Виртуальные ученики');
  await teacher.waitForURL('**/teacher/demo');
  await teacher.fill('input[type=number]', '12');
  await teacher.locator('button:has-text("Добавить в урок")').click();
  await teacher.waitForSelector('text=Добавлено');
  await teacher.locator('a:has-text("К панели урока")').click();
  await teacher.waitForSelector('[data-topbar]');
  await teacher.waitForFunction(
    () => document.querySelectorAll('[data-class-panel] [data-who]:not(.off)').length === 14,
    null,
    { timeout: 40000 },
  );
  check('виртуальные ученики — в списке класса после всех', true);
  await teacher.screenshot({ path: `${S}/r5-theory.png` });

  // ---------- "Внимание всем" and back; the words on the screens through our own window
  await teacher.locator('[data-class-panel] button:has-text("Внимание всем")').click();
  await teacher.waitForSelector('[data-class-panel] button:has-text("Снять у всех")');
  check('«Внимание всем» → «Снять у всех»', true);
  check(
    'в списке класса все с замком',
    (await teacher.locator('[data-class-panel] [data-who].locked').count()) === 14,
  );
  await teacher.locator('[data-class-panel] button:has-text("Снять у всех")').click();
  await teacher.waitForSelector('[data-class-panel] button:has-text("Внимание всем")');
  await teacher.click('[data-lock-text]');
  await teacher.waitForSelector('dialog.dialog[open] input');
  await teacher.fill('dialog.dialog[open] input', 'Руки на колени');
  await teacher.locator('dialog.dialog[open] .actions button').last().click();
  await teacher.waitForSelector('[data-lock-text]:has-text("Руки на колени")');
  check('текст «Внимания» — в своём окне, без prompt()', nativeDialogs.length === 0);

  // ---------- a child, large: from the class list
  await teacher.locator('[data-class-panel] [data-who]').first().click();
  await teacher.waitForSelector('dialog.zoom[open]');
  check(
    'окно ученика: «Внимание» этому ученику',
    (await teacher
      .locator('dialog.zoom[open] button:has-text("«Внимание» этому ученику")')
      .count()) === 1,
  );
  await teacher.screenshot({ path: `${S}/r5-student.png` });
  await teacher.keyboard.press('Escape');
  await teacher.waitForSelector('dialog.zoom[open]', { state: 'detached' }).catch(() => undefined);
  check('Esc закрывает окно ученика', (await teacher.locator('dialog.zoom[open]').count()) === 0);

  // ---------- "Экраны класса": the tiles; free mode brings them forward by itself
  await teacher.click('[data-view=screens]');
  await teacher.waitForSelector('.tiles .tile');
  check('«Экраны класса» — плитка на каждого', (await teacher.locator('.tile').count()) === 14);
  await teacher.click('[data-view=lesson]');
  await teacher.click('[data-sees=free]');
  await teacher.waitForSelector('[data-view=screens][aria-selected=true]');
  check('«Свободно» — сам открылся вид «Экраны класса»', true);
  await teacher.click('[data-sees=slides]');
  await teacher.waitForSelector('[data-view=lesson][aria-selected=true]');
  check('«Слайды» — снова вид «Урок»', true);

  // ---------- the next stage from the band
  await teacher.locator('[data-stage-skip]').click();
  await teacher.waitForSelector('[data-stage-chip="1"][aria-current=step]');
  check('«Следующий этап» переключает этап', true);
  check(
    'пройденный этап — с галочкой',
    (await teacher.locator('[data-stage-chip="0"].done svg').count()) === 1,
  );
  await menu('Вернуться к прошлому этапу');
  await teacher.waitForSelector('[data-stage-chip="0"][aria-current=step]');
  check('«⋯ → Вернуться к прошлому этапу»', true);

  // ---------- the live quiz in place of the slide
  if ((await teacher.locator('button:has-text("Начать викторину")').count()) === 1) {
    await teacher.locator('button:has-text("Начать викторину")').click();
    await teacher.waitForSelector('[data-quiz-panel]');
    check(
      'викторина — вместо слайда, с вопросом',
      /Вопрос 1 из \d+/.test(await teacher.locator('[data-quiz-panel] .qnum').innerText()),
    );
    check(
      'при викторине одна кнопка «Дальше»',
      (await teacher.locator('button:has-text("Дальше")').count()) === 1,
    );
    await teacher.screenshot({ path: `${S}/r5-quiz.png` });
    await projector.waitForSelector('.quiz .qtext');
    await projector.screenshot({ path: `${S}/r5-projector-quiz.png` });
    await teacher.locator('button:has-text("Завершить викторину")').click();
    await teacher.waitForSelector('[data-slidebar]');
  }
  await projector.waitForSelector('.hud');
  check(
    'проектор: полоса урока',
    (await projector.locator('.hud .code b').innerText()).trim() === code,
  );
  await projector.screenshot({ path: `${S}/r5-projector-slide.png` });

  // ---------- nothing overflows sideways
  check('1366×768: без прокрутки вбок', (await overflow()) <= 0, `${await overflow()} px`);
  await teacher.setViewportSize({ width: 1024, height: 768 });
  await wait(300);
  check('1024×768: без прокрутки вбок', (await overflow()) <= 0, `${await overflow()} px`);
  await teacher.click('[data-view=screens]');
  await teacher.screenshot({ path: `${S}/r5-1024-screens.png` });
  await teacher.setViewportSize({ width: 1366, height: 768 });

  // ---------- the end, through our own window
  await teacher.locator('[data-topbar] button:has-text("Завершить урок")').click();
  await teacher.waitForSelector('dialog.dialog[open]');
  await teacher.screenshot({ path: `${S}/r5-end.png` });
  await teacher.locator('dialog.dialog[open] button:has-text("Завершить урок")').click();
  await teacher.waitForURL(`**/teacher/session/${sessionId}/results`, { timeout: 15000 });
  check('«Завершить урок» — через своё окно, затем итоги', true);
  check(
    'ни одного окна браузера (confirm/prompt)',
    nativeDialogs.length === 0,
    nativeDialogs.join(' | '),
  );
  await projector.waitForSelector('text=Урок завершён', { timeout: 10000 });
  check('проектор: «Урок завершён»', true);

  check('без ошибок в консоли', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
