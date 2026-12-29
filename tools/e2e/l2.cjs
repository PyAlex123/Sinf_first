// L2 (STAGE9.md): is the teacher ready? A teacher's first start of a lesson without its preparation
// asks «Вы ещё не подготовились к уроку»: «Подготовиться» opens the preparation, which remembers the
// steps opened; with all of them read — and for a lesson held before — the lesson starts at once.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 } })
  ).newPage();
  teacher.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');

  // ---------- The home page: the next lesson is not prepared
  const mark = teacher.locator('[data-prep-mark]').first();
  await mark.waitFor();
  check(
    'главная: у следующего урока — «подготовка не просмотрена»',
    (await mark.getAttribute('data-prep-mark')) === 'not' &&
      (await mark.innerText()).includes('не просмотрена'),
    await mark.innerText(),
  );
  await teacher.locator('button:has-text("Начать урок")').first().click();
  const dialog = teacher.locator('dialog[open]');
  await dialog.waitFor();
  check(
    'первый запуск без подготовки — окно «Вы ещё не подготовились к уроку»',
    (await dialog.innerText()).includes('Вы ещё не подготовились к уроку') &&
      (await dialog.locator('[data-choice="prep"]').innerText()).includes('Подготовиться') &&
      (await dialog.locator('[data-choice="start"]').innerText()).includes('Всё равно начать'),
  );
  await teacher.screenshot({ path: `${S}/l2-ask.png` });
  await teacher.keyboard.press('Escape');
  await teacher.waitForTimeout(200);
  check(
    'Esc — урок не начат, главная на месте',
    new URL(teacher.url()).pathname === '/teacher' &&
      (await teacher.locator('button:has-text("Начать урок")').first().isEnabled()),
  );

  // ---------- «Подготовиться»
  await teacher.locator('button:has-text("Начать урок")').first().click();
  await dialog.locator('[data-choice="prep"]').click();
  await teacher.waitForURL('**/prep?class=**');
  await teacher.waitForSelector('[data-prep-seen]');
  const lessonId = new URL(teacher.url()).pathname.split('/')[3];
  check(
    '«Подготовиться» открывает подготовку этого урока для этого класса',
    /class=class-1a/.test(teacher.url()) && !!lessonId,
    teacher.url(),
  );
  await teacher.waitForFunction(() =>
    document.querySelector('[data-prep-seen]')?.textContent?.includes('Просмотрено 1 из 5'),
  );
  check('подготовка считает открытые шаги: «Просмотрено 1 из 5»', true);
  await teacher.locator('[data-step="scenario"]').click();
  await teacher.locator('[data-step="screens"]').click();
  await teacher.waitForFunction(() =>
    document.querySelector('[data-prep-seen]')?.textContent?.includes('Просмотрено 3 из 5'),
  );

  // Half read: starting from the preparation itself asks too, with "Досмотреть".
  await teacher.locator('[data-step="grading"]').click();
  await teacher.waitForFunction(() =>
    document.querySelector('[data-prep-seen]')?.textContent?.includes('Просмотрено 4 из 5'),
  );
  await teacher.locator('footer.pager button:has-text("Начать урок")').click();
  await dialog.waitFor();
  check(
    'не все шаги — окно говорит «4 из 5» и предлагает «Досмотреть»',
    (await dialog.innerText()).includes('4 из 5') &&
      (await dialog.locator('[data-choice="prep"]').innerText()).includes('Досмотреть'),
    await dialog.innerText(),
  );
  await dialog.locator('[data-choice="prep"]').click();
  check('«Досмотреть» оставляет на подготовке', teacher.url().includes('/prep'));
  await teacher.locator('[data-step="quiz"]').click();
  await teacher.waitForFunction(() =>
    document.querySelector('[data-prep-seen]')?.textContent?.includes('Подготовка просмотрена'),
  );
  check('все пять шагов — «Подготовка просмотрена»', true);
  await teacher.screenshot({ path: `${S}/l2-prep.png` });

  // After a reload the steps are still ticked: the server keeps them.
  await teacher.reload();
  await teacher.waitForFunction(
    () => document.querySelectorAll('nav.steps [data-seen="true"]').length === 5,
  );
  check('после перезагрузки страницы шаги отмечены — их хранит сервер', true);

  // ---------- Prepared: the lesson starts at once
  await teacher.goto(`${BASE}/teacher`);
  await teacher.waitForSelector('[data-prep-mark="done"]');
  check('главная: «подготовка просмотрена»', true);
  await teacher.locator('button:has-text("Начать урок")').first().click();
  await teacher.waitForURL('**/teacher/session/**');
  check('подготовленный урок начинается сразу, без окна', true);
  const sessionId = new URL(teacher.url()).pathname.split('/')[3];
  await teacher.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), sessionId);

  // ---------- «Всё равно начать», and the lesson remembers it
  await teacher.goto(`${BASE}/teacher/lessons?course=1-klass-2-chetvert`);
  await teacher.waitForSelector('[data-prep-mark]');
  const row = teacher.locator('.lcard', { has: teacher.locator('[data-prep-mark="k10"]') });
  check(
    'список уроков: у непрочитанного урока — «подготовка не просмотрена»',
    (await row.locator('[data-prep-mark]').innerText()).includes('не просмотрена'),
  );
  await row.locator('button:has-text("Начать урок")').click();
  await dialog.locator('[data-choice="start"]').click();
  await teacher.waitForURL('**/teacher/session/**');
  const second = new URL(teacher.url()).pathname.split('/')[3];
  await teacher.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), second);
  await teacher.goto(`${BASE}/teacher/session/${second}/results`);
  await teacher.waitForLoadState('networkidle');
  check(
    '«Всё равно начать» — в итогах урока «начат без подготовки»',
    (await teacher.locator('main').innerText()).includes('начат без подготовки'),
  );
  await teacher.goto(`${BASE}/teacher/session/${sessionId}/results`);
  await teacher.waitForLoadState('networkidle');
  check(
    'у подготовленного урока такой пометки нет',
    !(await teacher.locator('main').innerText()).includes('начат без подготовки'),
  );
  await teacher.goto(`${BASE}/teacher/calendar`);
  await teacher.waitForSelector(`[data-calendar-lesson="${second}"]`);
  check(
    'календарь: пометка только у урока без подготовки',
    (await teacher.locator(`[data-calendar-lesson="${second}"] [data-unprepared]`).count()) === 1 &&
      (await teacher.locator(`[data-calendar-lesson="${sessionId}"] [data-unprepared]`).count()) ===
        0,
  );

  // Held once: the same lesson starts without a question now.
  await teacher.goto(`${BASE}/teacher/lessons?course=1-klass-2-chetvert`);
  await teacher.waitForSelector('[data-prep-mark="k10"]');
  await teacher
    .locator('.lcard', { has: teacher.locator('[data-prep-mark="k10"]') })
    .locator('button:has-text("Начать урок")')
    .click();
  await teacher.waitForURL('**/teacher/session/**');
  check('урок, который уже проводили, второй раз не спрашивает', true);
  await teacher.evaluate(
    (id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }),
    new URL(teacher.url()).pathname.split('/')[3],
  );

  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
