// L7 (STAGE9.md): the waiting room. A lesson started by its button opens in a waiting room: the
// clock stands, the children who come in see «Ты в уроке! Ждём начала» and not the lesson, the
// projector keeps the code and names who is in; the teacher sees who came and presses «Начать
// урок» — the lesson starts from zero for everybody, latecomers walk straight in.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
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

  // ---------- The lesson opens in its waiting room
  await teacher.locator('button:has-text("Начать урок")').first().click();
  await teacher.locator('dialog[open] [data-choice="start"]').click();
  await teacher.waitForURL('**/teacher/session/**');
  const sessionId = new URL(teacher.url()).pathname.split('/')[3];
  const lobby = teacher.locator('[data-lobby]');
  await lobby.waitFor();
  check(
    'урок открывается в зале ожидания: «Вошли 0 из 20» и кнопка «Начать урок»',
    /Вошли 0 из 20/.test(await lobby.locator('[data-lobby-count]').innerText()) &&
      (await lobby.locator('[data-lobby-start]').innerText()).includes('Начать урок') &&
      (await lobby.locator('[data-lobby-out]').count()) === 20,
    flat(await lobby.locator('[data-lobby-count]').innerText()),
  );

  // ---------- A forgotten code is found in the lesson (author, 2026-12-18)
  check(
    'в зале у каждого имени — кружок с инициалами',
    (await lobby.locator('[data-lobby-out] .avatar').count()) === 20,
  );
  await lobby.locator('[data-lobby-out] button', { hasText: 'Каримова' }).click();
  const codeBox = teacher.locator('dialog[open] [data-student-code]');
  await codeBox.waitFor();
  check(
    'имя в зале открывает код ученика: «МК», полное имя и картинки кода',
    /МК/.test(await codeBox.innerText()) &&
      /Каримова Мадина/.test(await codeBox.innerText()) &&
      (await codeBox.locator('svg').count()) >= 2,
    flat(await codeBox.innerText()),
  );
  await teacher.screenshot({ path: `${S}/l7-code.png` });
  await teacher.keyboard.press('Escape');
  await teacher.locator('dialog[open] [data-student-code]').waitFor({ state: 'detached' });
  await teacher.locator('[data-class-panel] button[data-absent]', { hasText: 'Алиев' }).click();
  await codeBox.waitFor();
  check(
    'пунктир «ещё не вошёл» справа тоже открывает код',
    /Алиев Тимур/.test(await codeBox.innerText()),
  );
  await teacher.keyboard.press('Escape');
  await teacher.locator('dialog[open] [data-student-code]').waitFor({ state: 'detached' });

  const state = () =>
    teacher.evaluate(
      (id) =>
        fetch(`/api/sessions/${id}`)
          .then((r) => r.json())
          .then((j) => j.state),
      sessionId,
    );
  const before = await state();
  check('таймер стоит на нуле', before.lobby === true && before.stage.pausedAt !== null);

  // ---------- The projector keeps the code
  const projector = await (
    await browser.newContext({ viewport: { width: 1280, height: 720 } })
  ).newPage();
  projector.on('console', (m) => m.type() === 'error' && errors.push(`проектор: ${m.text()}`));
  await projector.goto(`${BASE}/present/${sessionId}`);
  await projector.waitForSelector('.bigcode');

  // ---------- Two children come in
  const kids = await teacher.evaluate(async (id) => {
    const d = await (await fetch('/api/classes/class-1a')).json();
    const list = [];
    for (const last of ['Алиев', 'Каримова', 'Иванов']) {
      const s = d.students.find((x) => x.lastName === last);
      list.push({ id: s.id, code: s.code });
    }
    return list;
  }, sessionId);
  const enter = async (kid) => {
    const p = await (
      await browser.newContext({ viewport: { width: 1366, height: 768 } })
    ).newPage();
    p.on('console', (m) => m.type() === 'error' && errors.push(`ученик: ${m.text()}`));
    await p.goto(`${BASE}/join`);
    const token = await p.evaluate(
      async ([id, k]) => {
        const r = await fetch('/api/join', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id, studentId: k.id, code: k.code }),
        });
        const j = await r.json();
        sessionStorage.setItem(`sinf.participant.${id}`, j.token);
        return j.token;
      },
      [sessionId, kid],
    );
    await p.goto(`${BASE}/s/${sessionId}`);
    await p.locator('button:has-text("Начать")').click();
    return { page: p, token };
  };
  const aliev = await enter(kids[0]);
  const karimova = await enter(kids[1]);
  await aliev.page.waitForSelector('[data-lobby-wait]');
  const waitText = flat(await aliev.page.locator('[data-lobby-wait]').innerText());
  check(
    'ученик в зале: «Ты в уроке!», «Алиев Тимур, ждём начала урока»; урока не видно',
    /Ты в уроке!/.test(waitText) &&
      /Алиев Тимур, ждём начала урока/.test(waitText) &&
      (await aliev.page.locator('.lessoncard').count()) === 0,
    waitText,
  );
  await aliev.page.waitForFunction(() =>
    /Уже вошли: 2/.test(document.querySelector('[data-lobby-here]')?.textContent ?? ''),
  );
  check('и видит, сколько одноклассников уже вошло: «Уже вошли: 2»', true);
  await aliev.page.screenshot({ path: `${S}/l7-student.png` });

  await teacher.waitForFunction(() =>
    /Вошли 2 из 20/.test(document.querySelector('[data-lobby-count]')?.textContent ?? ''),
  );
  check(
    'у учителя «Вошли 2 из 20»: вошедшие отмечены, остальные — пунктиром',
    (await lobby.locator('[data-lobby-in]').count()) === 2 &&
      (await lobby.locator('[data-lobby-out]').count()) === 18 &&
      /Алиев/.test(await lobby.locator('[data-lobby-in]').first().innerText()),
  );
  await teacher.screenshot({ path: `${S}/l7-teacher.png` });
  await projector.waitForSelector('[data-present-here]');
  const shown = flat(await projector.locator('[data-present-here]').innerText());
  check(
    'проектор держит код урока и называет вошедших',
    (await projector.locator('.bigcode').count()) === 1 &&
      /Уже вошли: 2/.test(shown) &&
      /Алиев Тимур/.test(shown),
    shown,
  );
  await projector.screenshot({ path: `${S}/l7-projector.png` });
  // The arrows do not turn slides nobody sees.
  await teacher.keyboard.press('ArrowRight');
  await wait(200);
  check('в зале стрелки не листают слайды', (await state()).screenIndex === 0);
  // A child cannot start the lesson.
  await aliev.page.evaluate(
    async ([id, token]) => {
      const ws = new WebSocket(
        `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=student&participant=${token}`,
      );
      await new Promise((r) => (ws.onopen = r));
      ws.send(JSON.stringify({ v: 1, type: 'teacher.lobby.start' }));
      await new Promise((r) => setTimeout(r, 300));
      ws.close();
    },
    [sessionId, aliev.token],
  );
  check('ученик начать урок не может', (await state()).lobby === true);

  // ---------- «Начать урок»
  await wait(1200);
  await lobby.locator('[data-lobby-start]').click();
  await teacher.waitForSelector('[data-slidebar]');
  await aliev.page.waitForSelector('.lessoncard');
  await karimova.page.waitForSelector('.lessoncard');
  const after = await state();
  check(
    '«Начать урок» — у учителя слайд, у учеников урок',
    after.lobby === false && (await teacher.locator('[data-lobby]').count()) === 0,
  );
  check(
    'таймер пошёл с нуля: минута в зале не съела урок',
    after.stage.pausedAt === null && after.stage.startedAt > before.stage.startedAt + 1000,
    `${after.stage.startedAt - before.stage.startedAt} мс`,
  );
  await projector.waitForFunction(() => !document.querySelector('.bigcode'));
  check('проектор показывает урок', true);

  // ---------- A latecomer walks straight in
  const ivanov = await enter(kids[2]);
  await ivanov.page.waitForSelector('.lessoncard');
  check(
    'опоздавший входит сразу в идущий урок, без зала',
    (await ivanov.page.locator('[data-lobby-wait]').count()) === 0,
  );

  // ---------- A lesson started by the API has no waiting room (the old way stays)
  await teacher.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), sessionId);
  const plain = await teacher.evaluate(async () => {
    const r = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ classId: 'class-1a', lessonId: 'g11' }),
    });
    const { session } = await r.json();
    const s = await (await fetch(`/api/sessions/${session.id}`)).json();
    await fetch(`/api/sessions/${session.id}/end`, { method: 'POST' });
    return s.state;
  });
  check(
    'урок, начатый без зала, идёт сразу, как раньше',
    plain.lobby === false && plain.stage.pausedAt === null,
  );

  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
