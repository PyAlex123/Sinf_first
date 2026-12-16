// L3 (STAGE9.md): the teacher's notes to the slides. A note written in the preparation is at hand in
// the lesson beside the same screen, changes with the screen, is saved by itself, and reaches
// neither the projector nor a child nor another teacher.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const NOTE = 'Спросить, кто сегодня дежурный';
const SECOND = 'Показать пример на доске';

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 } })
  ).newPage();
  teacher.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await require('./lib/prep.cjs').startAnyway(teacher);
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');

  // ---------- Written in the preparation
  await teacher.goto(`${BASE}/teacher/lesson/g10/prep?step=screens&class=class-1a`);
  const note = teacher.locator('[data-screen-note] textarea');
  await note.waitFor();
  await teacher.waitForFunction(
    () => !document.querySelector('[data-screen-note] textarea')?.disabled,
  );
  check(
    'подготовка, шаг «Экраны»: под экраном — «Заметки к слайду · экран 1 · видите только вы»',
    /Заметки к слайду/.test(await teacher.locator('[data-screen-note="0"]').innerText()) &&
      /видите только вы/.test(await teacher.locator('[data-screen-note="0"]').innerText()),
  );
  await note.fill(NOTE);
  await teacher.waitForSelector('[data-note-state="saved"]');
  check('заметка сохраняется сама: «Сохранено»', true);
  await teacher.screenshot({ path: `${S}/l3-prep.png` });
  await teacher.reload();
  await teacher.waitForFunction(
    (text) => document.querySelector('[data-screen-note] textarea')?.value === text,
    NOTE,
  );
  check('после перезагрузки страницы заметка на месте', true);

  // ---------- At hand in the lesson
  const sessionId = await teacher.evaluate(async () => {
    const r = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ classId: 'class-1a', lessonId: 'g10' }),
    });
    return (await r.json()).session.id;
  });
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-slidebar]');
  await teacher.waitForFunction(
    (text) => document.querySelector('[data-screen-note="0"] textarea')?.value === text,
    NOTE,
  );
  check('в уроке под первым слайдом — та же заметка', true);
  await teacher.locator('[data-slide=next]').click();
  await teacher.waitForSelector('[data-screen-note="1"]');
  check(
    'следующий экран — своя, пустая заметка',
    (await teacher.locator('[data-screen-note="1"] textarea').inputValue()) === '',
  );
  // Typing in the note does not turn the class's slide.
  await teacher.locator('[data-screen-note="1"] textarea').click();
  await teacher.keyboard.type(SECOND);
  await teacher.keyboard.press('ArrowLeft');
  await teacher.keyboard.press('ArrowRight');
  await teacher.waitForSelector('[data-note-state="saved"]');
  check(
    'стрелки в заметке двигают курсор, а не слайды',
    (await teacher.locator('[data-slidebar]').innerText()).includes('Экран 2 из'),
    (await teacher.locator('[data-slidebar]').innerText()).split('\n')[1],
  );
  await teacher.screenshot({ path: `${S}/l3-lesson.png` });
  await teacher.locator('[data-slide=prev]').click();
  await teacher.waitForFunction(
    (text) => document.querySelector('[data-screen-note="0"] textarea')?.value === text,
    NOTE,
  );
  check('назад — снова заметка первого экрана', true);

  // ---------- Nobody else gets it
  const seen = [];
  const watch = (page) =>
    page.on('response', async (r) => {
      if (!/\/(api|ws|content)\//.test(r.url())) return;
      const body = await r.text().catch(() => '');
      if (body.includes(NOTE) || body.includes(SECOND)) seen.push(r.url());
    });
  const projector = await (await browser.newContext()).newPage();
  watch(projector);
  await projector.goto(`${BASE}/present/${sessionId}`);
  await projector.waitForLoadState('networkidle');
  const child = await (await browser.newContext()).newPage();
  watch(child);
  const kid = await teacher.evaluate(async (id) => {
    const d = await (await fetch('/api/classes/class-1a')).json();
    const s = d.students[0];
    const j = await (
      await fetch('/api/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: id, studentId: s.id, code: s.code }),
      })
    ).json();
    return j.token;
  }, sessionId);
  await child.goto(`${BASE}/join`);
  await child.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, kid],
  );
  await child.goto(`${BASE}/s/${sessionId}`);
  await child
    .locator('button:has-text("Начать")')
    .click()
    .catch(() => {});
  await child.waitForLoadState('networkidle');
  const texts = `${await projector.locator('body').innerText()}\n${await child.locator('body').innerText()}`;
  check(
    'ни проектор, ни ученик заметок не видят и не получают',
    !texts.includes(NOTE) &&
      seen.length === 0 &&
      (await projector.locator('[data-screen-note]').count()) === 0 &&
      (await child.locator('[data-screen-note]').count()) === 0,
    seen.join(', '),
  );
  const noCookie = await child.evaluate(() =>
    fetch('/api/lessons/g10/notes').then((r) => r.status),
  );
  check('без входа учителя заметки не отдаются (401)', noCookie === 401, String(noCookie));

  // Another teacher sees none of it.
  const other = await (await browser.newContext()).newPage();
  const mail = `l3-${Date.now()}@example.com`;
  const theirs = await other.goto(`${BASE}/teacher/login`).then(() =>
    other.evaluate(async (email) => {
      await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: 'secret-password-1', fullName: 'Другой Учитель' }),
      });
      const r = await fetch('/api/lessons/g10/notes');
      return { status: r.status, body: await r.json() };
    }, mail),
  );
  check(
    'другой учитель видит только свои (пустые) заметки к этому уроку',
    theirs.status === 200 && Object.keys(theirs.body.notes ?? {}).length === 0,
    JSON.stringify(theirs),
  );

  // Emptied: the note is gone.
  await teacher.locator('[data-screen-note="0"] textarea').fill('');
  await teacher.waitForSelector('[data-note-state="saved"]');
  const left = await teacher.evaluate(() => fetch('/api/lessons/g10/notes').then((r) => r.json()));
  check(
    'стёртая заметка удаляется, вторая остаётся',
    JSON.stringify(left.notes) === JSON.stringify({ 1: SECOND }),
    JSON.stringify(left.notes),
  );

  await teacher.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), sessionId);
  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
