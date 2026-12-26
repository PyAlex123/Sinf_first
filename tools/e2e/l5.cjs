// L5 (STAGE9.md): what was thought of a lesson. When it ends, each child has three big buttons —
// «Понравилось», «Нормально», «Было трудно»; the teacher's results page shows how the class answered
// and takes the teacher's own word: a mark, ticks, a few lines. The platform sees everything said
// about a lesson; another teacher does not. Run with SA=root@sinf.local SAP=superparol123.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const flat = (text) => text.replace(/\s+/g, ' ').trim();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 } })
  ).newPage();
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`учитель: ${m.text()}`));
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');
  const { sessionId, kids } = await teacher.evaluate(async () => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const details = await json('GET', '/api/classes/class-1a');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'g10',
    });
    const kids = [];
    for (const last of ['Алиев', 'Каримова', 'Иванов']) {
      const s = details.students.find((x) => x.lastName === last);
      const j = await json('POST', '/api/join', {
        sessionId: session.id,
        studentId: s.id,
        code: s.code,
      });
      kids.push({ id: s.id, token: j.token });
    }
    return { sessionId: session.id, kids };
  });
  const pages = [];
  for (const [i, kid] of kids.entries()) {
    const p = await (
      await browser.newContext({ viewport: { width: 1366, height: 768 } })
    ).newPage();
    p.on('console', (m) => m.type() === 'error' && errors.push(`ученик ${i + 1}: ${m.text()}`));
    await p.goto(`${BASE}/join`);
    await p.evaluate(
      ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
      [sessionId, kid.token],
    );
    await p.goto(`${BASE}/s/${sessionId}`);
    await p.locator('button:has-text("Начать")').click();
    await p.waitForSelector('.lessoncard');
    pages.push(p);
  }
  const [aliev, karimova, ivanov] = pages;
  check(
    'пока урок идёт, ученика ни о чём не спрашивают',
    (await aliev.locator('[data-mood-ask]').count()) === 0,
  );

  // ---------- The lesson ends: the children answer
  await teacher.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), sessionId);
  await aliev.waitForSelector('[data-mood-ask]');
  check(
    'урок окончен — «Как тебе урок?» и три кнопки: «Понравилось», «Нормально», «Было трудно»',
    /Как тебе урок\?/.test(await aliev.locator('[data-mood-ask]').innerText()) &&
      (await aliev.locator('[data-mood]').count()) === 3 &&
      /Понравилось.*Нормально.*Было трудно/.test(
        flat(await aliev.locator('[data-mood-ask] .row').innerText()),
      ),
  );
  await aliev.screenshot({ path: `${S}/l5-student.png` });
  await aliev.locator('[data-mood="liked"]').click();
  check(
    'одно нажатие — «Спасибо!», кнопка отмечена',
    /Спасибо/.test(await aliev.locator('[data-mood-ask]').innerText()) &&
      (await aliev.locator('[data-mood="liked"]').getAttribute('aria-pressed')) === 'true',
  );
  await karimova.waitForSelector('[data-mood-ask]');
  await karimova.locator('[data-mood="ok"]').click();
  // Changed her mind: the last press counts.
  await karimova.locator('[data-mood="hard"]').click();
  await ivanov.waitForSelector('[data-mood-ask]');

  // ---------- The teacher's results page
  await teacher.goto(`${BASE}/teacher/session/${sessionId}/results`);
  const card = teacher.locator('[data-feedback-card]');
  await card.waitFor();
  await teacher.waitForFunction(() =>
    /Было трудно\s*1/.test(document.querySelector('[data-feedback-moods]')?.textContent ?? ''),
  );
  const moods = flat(await card.locator('[data-feedback-moods]').innerText());
  check(
    'итоги: «Понравилось 1 · Нормально 0 · Было трудно 1», «не ответили: 1»',
    /Понравилось 1/.test(moods) &&
      /Нормально 0/.test(moods) &&
      /Было трудно 1/.test(moods) &&
      /не ответили: 1/.test(moods),
    moods,
  );
  check(
    'и кому было трудно — по имени',
    /Каримова/.test(await teacher.locator('[data-feedback-hard]').innerText()),
    flat(await teacher.locator('[data-feedback-hard]').innerText()),
  );
  // The teacher's own word is asked in a window, once, by itself (fix_bug F1).
  const form = teacher.locator('dialog[open] [data-feedback-form]');
  await form.waitFor();
  check('окно «Как прошёл урок?» открылось само', true);
  await teacher.screenshot({ path: `${S}/l5-window.png` });
  check(
    'без оценки «Сохранить отзыв» не нажать',
    await form.locator('button:has-text("Сохранить отзыв")').isDisabled(),
  );
  await form.locator('[data-rating="4"]').click();
  await form.locator('[data-tag="time"]').click();
  await form.locator('textarea').fill('Не успели итог: практика заняла 25 минут');
  await form.locator('button:has-text("Сохранить отзыв")').click();
  await form.waitFor({ state: 'detached' });
  check(
    'после «Сохранить отзыв» окно закрывается, на странице — «Ваша оценка» 4 из 5',
    (await card.locator('[data-feedback-mine="4"]').count()) === 1 &&
      /Спасибо, отзыв сохранён/.test(await teacher.locator('body').innerText()),
  );
  await teacher.screenshot({ path: `${S}/l5-results.png`, fullPage: true });
  await teacher.reload();
  await card.waitFor();
  await teacher.waitForTimeout(1000);
  check(
    'после перезагрузки окно само не открывается, оценка на месте',
    (await teacher.locator('dialog[open] [data-feedback-form]').count()) === 0 &&
      (await card.locator('[data-feedback-mine="4"]').count()) === 1,
  );
  await card.locator('[data-feedback-open]').click();
  await form.waitFor();
  check(
    '«изменить» открывает окно с сохранённым отзывом',
    (await form.locator('[data-rating].on').count()) === 4 &&
      (await form.locator('[data-tag="time"]').getAttribute('aria-pressed')) === 'true' &&
      (await form.locator('textarea').inputValue()).includes('Не успели итог'),
  );
  await form.locator('button:has-text("Позже")').click();
  await form.waitFor({ state: 'detached' });
  // The late child answers: the card catches up by itself.
  await ivanov.locator('[data-mood="liked"]').click();
  await teacher.waitForFunction(
    () =>
      /Понравилось\s*2/.test(document.querySelector('[data-feedback-moods]')?.textContent ?? ''),
    null,
    { timeout: 20000 },
  );
  check('опоздавший ответ ученика появляется в итогах сам', true);

  // ---------- Who sees everything said about the lesson
  await teacher.goto(`${BASE}/teacher/lesson/g10`);
  await teacher.waitForLoadState('networkidle');
  check(
    'учитель — не автор урока платформы: ссылки «Отзывы» у него нет',
    (await teacher.locator('[data-feedback-link]').count()) === 0,
  );
  // Asked straight: 404, and nothing of the feedback in the answer.
  const direct = await teacher.evaluate(() =>
    fetch('/api/lessons/g10/feedback').then(async (r) => ({
      status: r.status,
      body: await r.text(),
    })),
  );
  check(
    'и сами отзывы сервер ему не отдаёт (404)',
    direct.status === 404 && !direct.body.includes('Не успели итог'),
    String(direct.status),
  );

  if (process.env.SA) {
    const root = await (
      await browser.newContext({ viewport: { width: 1366, height: 900 } })
    ).newPage();
    root.on('console', (m) => m.type() === 'error' && errors.push(`суперадмин: ${m.text()}`));
    await root.goto(`${BASE}/teacher/login`);
    await root.fill('input[type=email]', process.env.SA);
    await root.fill('input[type=password]', process.env.SAP);
    await root.click('button[type=submit]');
    await root.waitForLoadState('networkidle');
    await root.goto(`${BASE}/teacher/lesson/g10`);
    const link = root.locator('[data-feedback-link]');
    await link.waitFor();
    check(
      'суперадмин: у урока ссылка «Отзывы: 4,0 · 1»',
      /Отзывы: 4,0 · 1/.test(await link.innerText()),
      await link.innerText(),
    );
    await link.click();
    await root.waitForSelector('[data-feedback-summary]');
    const page = flat(await root.locator('main').innerText());
    check(
      'страница отзывов: средняя 4,0, ответы детей, метка и комментарий — без имени учителя',
      /4,0/.test(page) &&
        /😀 2/.test(page) &&
        /😕 1/.test(page) &&
        /не хватило времени/.test(page) &&
        /Не успели итог/.test(page) &&
        !/Демо Учитель|demo@sinf/.test(await root.locator('[data-feedback-comment]').innerText()),
      page.slice(0, 200),
    );
    await root.screenshot({ path: `${S}/l5-lesson.png` });
  } else {
    check('суперадмин не задан (SA, SAP) — страница отзывов не проверена', false);
  }

  // The one refusal above is this scenario's own doing.
  const unexpected = errors.filter((e) => !/404/.test(e));
  check(
    'ошибок в консоли нет (кроме одного намеренного отказа)',
    unexpected.length === 0 && errors.length <= 1,
    errors.slice(0, 3).join(' | '),
  );
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
