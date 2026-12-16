// R4 (STAGE7.md): "Подготовка к уроку". The page opens from the home page, the class's programme and
// the lesson itself; it has no menu, five steps and "Начать урок" at the top. The ticks of "Перед
// уроком" survive a reload; "на экран" in the scenario opens that screen of the lesson; the quiz shows
// one correct answer per question; grading and typical mistakes come from the author's scenario. A
// lesson without a scenario stands on its own stages. Nothing overflows on a phone; no browser dialogs.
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
const STEPS = ['overview', 'scenario', 'screens', 'quiz', 'grading'];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let native = 0;
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => {
    native += 1;
    void d.accept();
  });
  await page.goto(`${BASE}/teacher/login`);
  await require('./lib/prep.cjs').startAnyway(page);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/teacher`);

  // Class 1А follows a programme with g10 next, unless an earlier scenario already gave it one.
  await page.evaluate(async () => {
    const json = async (method, url, body) =>
      (
        await fetch(url, {
          method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).json();
    const now = await (await fetch('/api/classes/class-1a/program')).json();
    if (now.next) return;
    const p = await json('POST', '/api/programs', { title: 'R4 · 1 класс', grade: 1 });
    await json('PUT', `/api/programs/${p.id}`, {
      title: p.title,
      grade: 1,
      visibility: 'private',
      items: [
        { lessonId: 'g10', quarter: 2 },
        { lessonId: 'g11', quarter: 2 },
      ],
      version: p.version,
    });
    await json('PUT', '/api/classes/class-1a/program', { programId: p.id });
  });
  await page.reload();

  // The home page: "Подготовиться к уроку" leads to the prep page of the next lesson, for its class.
  await page.waitForSelector('[data-dashboard] [data-next]');
  const dashLink = page.locator('a:has-text("Подготовиться к уроку")').first();
  const dashHref = (await dashLink.count()) ? await dashLink.getAttribute('href') : '';
  check(
    'главная: «Подготовиться к уроку» ведёт на подготовку следующего урока класса',
    /^\/teacher\/lesson\/[a-z0-9-]+\/prep\?class=/.test(dashHref ?? ''),
    dashHref ?? '',
  );

  // The class's programme: the same link beside "Начать урок".
  await page.goto(`${BASE}/teacher/class/class-1a/program`);
  await page.waitForSelector('[data-next]');
  const progHref = await page
    .locator('[data-next] a:has-text("Подготовиться")')
    .getAttribute('href');
  check(
    'программа класса: «Подготовиться к уроку» рядом с «Начать урок»',
    /\/prep\?class=class-1a$/.test(progHref ?? ''),
    progHref ?? '',
  );

  // The lesson itself: the old "scenario ↗" link is now the prep page.
  await page.goto(`${BASE}/teacher/lesson/g10`);
  await page.waitForSelector('[data-prep-link]');
  check(
    'урок: ссылка «Подготовиться к уроку» вместо сценария в новой вкладке',
    (await page.locator('[data-prep-link]').getAttribute('href')).startsWith(
      '/teacher/lesson/g10/prep',
    ) && (await page.locator('a[target=_blank][href*="scenarios"]').count()) === 0,
  );

  // The prep page.
  await page.goto(`${BASE}/teacher/lesson/g10/prep?class=class-1a`);
  await page.waitForSelector('[data-prep] .facts');
  check('без меню кабинета', (await page.locator('aside.side').count()) === 0);
  check('один h1 — урок', (await page.locator('h1').count()) === 1);
  const h1 = await page.locator('h1').innerText();
  check('заголовок — номер и название урока', /^Урок \d+\. /.test(h1), h1);
  const sub = await page.locator('header.bar .sub').innerText();
  check(
    'счётчики: минуты, этапы, экраны, вопросы викторины',
    /мин/.test(sub) && /этап/.test(sub) && /экран/.test(sub) && /вопрос/.test(sub),
    sub.replace(/\s+/g, ' '),
  );
  const steps = await page.locator('nav.steps button').allInnerTexts();
  check(
    'пять шагов слева',
    steps.length === 5 &&
      steps.map((s) => s.replace(/^\d+\s*/, '')).join(' · ') ===
        'Обзор · Сценарий по этапам · Экраны урока · Викторина · Оценивание и ошибки',
    steps.join(' · ').replace(/\s+/g, ' '),
  );
  check(
    'открыт «Обзор»',
    (await page.locator('nav.steps button[aria-current=step]').getAttribute('data-step')) ===
      'overview',
  );
  check('факты урока', (await page.locator('.facts > div').count()) >= 3);
  check('слова урока', (await page.locator('.words span').count()) >= 1);
  check('полоса этапов', (await page.locator('.stagebar span').count()) >= 4);
  const ticks = page.locator('[data-before] input[type=checkbox]');
  check('«Перед уроком» — галочки', (await ticks.count()) >= 1);
  await ticks.first().check();
  await page.reload();
  await page.waitForSelector('[data-before] input[type=checkbox]');
  check(
    'галочка «Перед уроком» пережила перезагрузку',
    await page.locator('[data-before] input[type=checkbox]').first().isChecked(),
  );
  await page.locator('[data-before] input[type=checkbox]').first().uncheck();
  await page.screenshot({ path: join(S, 'r4-overview.png') });

  // Step 2: the scenario stage by stage, with the author's lines.
  await page.click('.pager button:has-text("Далее")');
  await page.waitForSelector('[data-stage]');
  const stages = await page.locator('[data-stage]').count();
  check('сценарий: этапы урока', stages >= 4, String(stages));
  check('реплики учителя', (await page.locator('.scn .say').count()) >= 3);
  check('счётчик внизу «2 из 5»', (await page.locator('.pager .count').innerText()) === '2 из 5');
  await page.screenshot({ path: join(S, 'r4-scenario.png') });
  const openButton = page.locator('.scn [data-open]').first();
  const target = Number(await openButton.getAttribute('data-open'));
  await openButton.click();
  await page.waitForSelector('.player');
  const counter = await page.locator('.player .count').innerText();
  check(
    '«на экран» открывает этот экран урока',
    (await page.locator('nav.steps button[aria-current=step]').getAttribute('data-step')) ===
      'screens' && counter.startsWith(`${target + 1} /`),
    `${target} → ${counter}`,
  );
  await page.screenshot({ path: join(S, 'r4-screens.png') });

  // Step 4: the quiz with its answers.
  await page.click('nav.steps button[data-step=quiz]');
  await page.waitForSelector('[data-question]');
  const questions = await page.locator('[data-question]').count();
  const correct = await page.locator('[data-question] .opt.correct').count();
  check(
    'викторина: у каждого вопроса один верный ответ',
    questions > 0 && correct === questions,
    `${correct}/${questions}`,
  );
  await page.screenshot({ path: join(S, 'r4-quiz.png') });

  // Step 5: grading and typical mistakes; the last step offers "Начать урок".
  await page.click('.pager button:has-text("Далее")');
  await page.waitForSelector('[data-mistakes]');
  check('типичные ошибки — таблицей', (await page.locator('[data-mistakes] table').count()) === 1);
  check(
    'на последнем шаге внизу «Начать урок»',
    (await page.locator('.pager button:has-text("Начать урок")').count()) === 1 &&
      (await page.locator('.pager .count').innerText()) === '5 из 5',
  );

  // A lesson without the author's scenario stands on its own stages.
  await page.goto(`${BASE}/teacher/lesson/proba-dokument/prep?class=class-1a`);
  await page.waitForSelector('[data-prep] .stagebar');
  check(
    'урок без сценария: предупреждение и этапы из урока',
    (await page.locator('.body').innerText()).includes('нет сценария'),
  );
  await page.click('nav.steps button[data-step=scenario]');
  check('урок без сценария: этапы есть', (await page.locator('[data-stage]').count()) >= 1);
  await page.click('nav.steps button[data-step=quiz]');
  check(
    'урок без викторины: пустое состояние',
    (await page.locator('.body').innerText()).includes('нет викторины'),
  );

  // "Начать урок" starts the lesson for the class from the query.
  await page.goto(`${BASE}/teacher/lesson/g10/prep?class=class-1a`);
  await page.waitForSelector('[data-prep] .facts');
  await page.click('header.bar button:has-text("Начать урок")');
  await page.waitForURL(/\/teacher\/session\//);
  const sessionId = page.url().split('/').pop();
  check('«Начать урок» запускает урок класса', Boolean(sessionId));
  await page.evaluate(async (id) => {
    await fetch(`/api/sessions/${id}/end`, { method: 'POST' });
  }, sessionId);

  // A phone: no step overflows sideways.
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    storageState: await context.storageState(),
  });
  const p2 = await phone.newPage();
  p2.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const overflows = [];
  for (const step of STEPS) {
    await p2.goto(`${BASE}/teacher/lesson/g10/prep?class=class-1a&step=${step}`);
    await p2.waitForSelector('[data-prep] .body h2');
    await p2.waitForTimeout(200);
    const wide = await p2.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) overflows.push(`${step} +${wide}`);
    if (step === 'overview' || step === 'scenario')
      await p2.screenshot({ path: join(S, `r4-phone-${step}.png`) });
  }
  check('телефон: ни один шаг не вылезает вбок', overflows.length === 0, overflows.join(', '));

  check('нет окон браузера (confirm/prompt)', native === 0, String(native));
  check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(out.join('\n'));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
