// STAGE7 R8: «Уроки», «Программы», КТП и конструктор в новом виде. «Уроки» — четыре вкладки
// (Госпрограмма · Мои уроки · Библиотека · Практика), «Мои уроки» — своя страница, удаление своим
// окном; «Программы» — программа класса по четвертям, четверть со следующим уроком открыта, кнопки
// только у следующего урока, смена программы в окне; «Все программы» — создать и удалить своим окном;
// КТП — полоса прогресса и удаление своим окном; конструктор и просмотр урока — в новом каркасе.
// Телефон 390×844 без прокрутки вбок; ни одного confirm()/prompt() браузера.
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

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const native = [];
  const watch = (page, who) => {
    page.on(
      'console',
      (m) =>
        m.type() === 'error' &&
        !/status of 404/.test(m.text()) &&
        errors.push(`${who}: ${m.text()}`),
    );
    page.on('dialog', (d) => {
      native.push(`${who}: ${d.message()}`);
      void d.dismiss();
    });
  };
  const overflow = (page) =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const ownDialog = async (page, button) => {
    await page.waitForSelector('dialog.dialog[open]');
    await page.locator(`dialog.dialog[open] .actions button:has-text("${button}")`).click();
    await page.waitForSelector('dialog.dialog[open]', { state: 'detached' });
  };

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  watch(page, 'учитель');
  await page.goto(`${BASE}/teacher/login`);
  await require('./lib/prep.cjs').startAnyway(page);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-dashboard]', { timeout: 15000 });
  const json = (m, u, b) =>
    page.evaluate(
      async ([m, u, b]) => {
        const res = await fetch(u, {
          method: m,
          headers: b ? { 'content-type': 'application/json' } : {},
          body: b ? JSON.stringify(b) : undefined,
        });
        return res.json();
      },
      [m, u, b],
    );

  // ---------- «Уроки»: four tabs
  await page.goto(`${BASE}/teacher/lessons?course=1-klass-2-chetvert`);
  await page.waitForSelector('.lcard');
  const tabs = await page.locator('main nav.tabs a').allInnerTexts();
  check(
    '«Уроки»: вкладки Госпрограмма · Мои уроки · Библиотека · Практика',
    tabs.map((s) => s.trim()).join(' · ') === 'Госпрограмма · Мои уроки · Библиотека · Практика',
    tabs.join(' · '),
  );
  check(
    'на вкладке «Госпрограмма» нет своих уроков, у урока есть «Подготовиться»',
    (await page.locator('section.own').count()) === 0 &&
      /\/teacher\/lesson\/[a-z0-9-]+\/prep\?class=/.test(
        (await page.locator('.lcard a:has-text("Подготовиться")').first().getAttribute('href')) ??
          '',
      ),
  );
  await page.locator('main nav.tabs a:has-text("Мои уроки")').click();
  await page.waitForURL('**/teacher/lessons/mine');
  await page.waitForSelector('section.own');
  check(
    '«Мои уроки» — своя страница, в меню выделен раздел «Уроки»',
    (await page.locator('nav a[aria-current=page][href="/teacher/lessons"]').count()) >= 1,
  );

  // A lesson of my own: made here, opened in the constructor, deleted in our own window.
  await page.locator('section.own button:has-text("Новый урок")').click();
  await page.fill('section.own input[data-field=title]', 'Урок R8');
  await page.locator('section.own button:has-text("Создать и открыть")').click();
  await page.waitForURL(/\/teacher\/lessons\/u-[0-9a-f]{32}\/edit$/);
  const ownId = page.url().split('/').at(-2);
  await page.waitForSelector('.status[data-status]');
  check(
    'конструктор — в каркасе с меню, путь «Уроки › Мои уроки»',
    (await page.locator('nav a[href="/teacher/programs"]').count()) >= 1 &&
      (await page.locator('main a[href="/teacher/lessons/mine"]').count()) >= 1 &&
      (await page.locator('h1').count()) === 1,
  );
  await page.waitForSelector('.status[data-status=saved]', { timeout: 10000 }).catch(() => {});
  await page.goto(`${BASE}/teacher/lesson/${ownId}`);
  await page.waitForSelector('[data-prep-link]');
  check(
    'просмотр урока: светлая полоса с «Подготовиться» и «Начать урок в 1А»',
    (await page.locator('header.bar a:has-text("Назад")').getAttribute('href')) ===
      '/teacher/lessons/mine' &&
      (await page.locator('header.bar button:has-text("Начать урок в 1А")').count()) === 1,
  );
  await page.goto(`${BASE}/teacher/lessons/mine`);
  await page.waitForSelector(`li[data-lesson="${ownId}"]`);
  await page.locator(`li[data-lesson="${ownId}"] button:has-text("Удалить")`).click();
  await ownDialog(page, 'Удалить');
  await page.waitForSelector(`li[data-lesson="${ownId}"]`, { state: 'detached' });
  check('свой урок удалён через своё окно', true);

  // ---------- «Программы»: a class with no programme, then one by quarters
  await page.goto(`${BASE}/teacher/programs`);
  await page.waitForSelector('h1:has-text("Программа 1А")');
  check(
    '«Программы»: «Программа 1А», у класса без программы — «Выбрать программу»',
    (await page.locator('text=У класса 1А нет программы').count()) === 1,
  );
  const made = await json('POST', '/api/programs', { title: 'Информатика 1 класс R8', grade: 1 });
  const items = [
    ...['g10', 'g11', 'g12'].map((lessonId) => ({ lessonId, quarter: 1 })),
    ...['g13', 'g14', 'g15'].map((lessonId) => ({ lessonId, quarter: 2 })),
    { lessonId: 'g16', quarter: 3 },
  ];
  await json('PUT', `/api/programs/${made.id}`, {
    title: made.title,
    grade: 1,
    visibility: 'private',
    items,
    version: made.version,
  });
  await page.locator('[data-program-change]').first().click();
  await page.locator(`dialog[open] [data-choose="${made.id}"]`).click();
  await page.waitForSelector('[data-program-quarters]');
  check(
    'программа выбрана в окне: четыре четверти',
    (await page.locator('[data-program-quarter]').count()) === 4,
  );
  // The first three lessons held: the first quarter is done, the second goes on.
  for (const lessonId of ['g10', 'g11', 'g12']) {
    const { session } = await json('POST', '/api/sessions', { classId: 'class-1a', lessonId });
    await json('POST', `/api/sessions/${session.id}/end`);
  }
  await page.reload();
  await page.waitForSelector('[data-next="g13"]');
  const open = await page.evaluate(() =>
    [...document.querySelectorAll('[data-program-quarter]')].map((q) =>
      q.querySelector('details').open ? q.getAttribute('data-program-quarter') : null,
    ),
  );
  check(
    'открыта только II четверть — в ней следующий урок',
    open.filter(Boolean).join(',') === '2',
    open.join(','),
  );
  check(
    'I четверть — «Все уроки проведены», III — «Ещё не начата»',
    (await page.locator('[data-program-quarter="1"] summary').innerText()).includes(
      'Все уроки проведены',
    ) &&
      (await page.locator('[data-program-quarter="3"] summary').innerText()).includes(
        'Ещё не начата',
      ),
  );
  check(
    'кнопки только у следующего урока',
    (await page.locator('[data-program-lesson] button:has-text("Начать урок")').count()) === 1 &&
      (await page.locator('[data-next="g13"] a:has-text("Подготовиться")').count()) === 1,
  );
  check(
    'подзаголовок: «… · проведено 3 из 7»',
    (await page.locator('main header p, main .head p').allInnerTexts())
      .join(' ')
      .includes('проведено 3 из 7'),
  );
  await page.screenshot({ path: `${S}/r8-programs.png` });
  const prepHref = await page
    .locator('[data-next="g13"] a:has-text("Подготовиться")')
    .getAttribute('href');
  check(
    '«Подготовиться» ведёт в подготовку урока',
    prepHref === '/teacher/lesson/g13/prep?class=class-1a',
    prepHref ?? '',
  );
  await page.locator('[data-next="g13"] button:has-text("Начать урок")').click();
  await page.waitForURL(/\/teacher\/session\//);
  check('«Начать урок» открывает урок', true);
  const live = page.url().split('/').at(-1);
  await json('POST', `/api/sessions/${live}/end`);

  // The class page shows the same quarters.
  await page.goto(`${BASE}/teacher/class/class-1a/program`);
  await page.waitForSelector('[data-program-quarters]');
  check(
    'вкладка «Программа» класса — те же четверти, следующий — g14',
    (await page.locator('[data-next="g14"]').count()) === 1 &&
      (await page.locator('text=Пройдено уроков: 4 из 7').count()) === 1,
  );

  // ---------- «Все программы»: a new one, deleted in our own window
  await page.goto(`${BASE}/teacher/programs`);
  await page.locator('[data-programs-all]').click();
  await page.waitForURL('**/teacher/programs/all');
  await page.fill('input[data-field=program-title]', 'Черновик R8');
  await page.locator('button:has-text("Создать программу")').click();
  await page.waitForURL(/\/teacher\/programs\/p-[0-9a-f]{32}$/);
  const draft = page.url().split('/').at(-1);
  await page.waitForSelector('[data-quarter="2"] h2');
  check(
    'редактор программы — в каркасе, путь «Программы › Все программы»',
    (await page.locator('main a[href="/teacher/programs/all"]').count()) >= 1 &&
      (await page.locator('[data-quarter="2"] h2').innerText()).includes('II'),
  );
  await page.goto(`${BASE}/teacher/programs/all`);
  await page.waitForSelector(`li[data-program="${draft}"]`);
  await page.locator(`li[data-program="${draft}"] button:has-text("Удалить")`).click();
  await ownDialog(page, 'Удалить');
  await page.waitForSelector(`li[data-program="${draft}"]`, { state: 'detached' });
  check('программа удалена через своё окно', true);

  // ---------- КТП
  const plan = await json('POST', '/api/ktp', {
    classId: 'class-1a',
    title: 'Информатика R8',
    sourceFile: '',
    rows: [{ topic: 'Компьютер' }, { topic: 'Мышь' }, { topic: 'Клавиатура' }],
  });
  await page.goto(`${BASE}/teacher/ktp`);
  await page.waitForSelector(`li[data-ktp="${plan.id}"] [role=progressbar]`);
  check('КТП: строка плана с полосой прогресса', true);
  await page.locator(`li[data-ktp="${plan.id}"] button:has-text("Удалить")`).click();
  await ownDialog(page, 'Удалить');
  await page.waitForSelector(`li[data-ktp="${plan.id}"]`, { state: 'detached' });
  check('КТП удалён через своё окно', true);

  // ---------- phone
  const phone = await (
    await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
  ).newPage();
  watch(phone, 'телефон');
  await phone.context().addCookies(await ctx.cookies());
  for (const path of [
    '/teacher/lessons',
    '/teacher/lessons/mine',
    '/teacher/programs',
    '/teacher/ktp',
  ]) {
    await phone.goto(`${BASE}${path}`);
    await phone.waitForSelector('h1');
    await phone.waitForTimeout(400);
    const over = await overflow(phone);
    check(`телефон ${path}: без прокрутки вбок`, over <= 0, `${over}px`);
  }
  await phone.goto(`${BASE}/teacher/programs`);
  await phone.waitForSelector('[data-next]');
  await phone.screenshot({ path: `${S}/r8-phone-programs.png` });

  check('ни одного окна браузера (confirm/prompt)', native.length === 0, native.join(' | '));
  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(out.join('\n'));
})().catch((e) => {
  console.error(e);
  console.log(out.join('\n'));
  process.exit(1);
});
