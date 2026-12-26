// STAGE10 S5: the practice in order. On the practice of lesson 10 a child stands at the first task
// with «Дальше» waiting and «Сначала выполни задание» beside it; three wrong tries open the way on;
// the next task holds again; the teacher's «Пустить дальше» in the child's window frees them for
// the rest of the practice; the board has «Пустить всех дальше».
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const { sessionId, kid } = await teacher.evaluate(async () => {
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
    const s = details.students.find((x) => x.lastName === 'Алиев');
    const j = await json('POST', '/api/join', {
      sessionId: session.id,
      studentId: s.id,
      code: s.code,
    });
    return { sessionId: session.id, kid: { token: j.token, participantId: j.participantId } };
  });

  const child = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  child.on('console', (m) => m.type() === 'error' && errors.push(`ученик: ${m.text()}`));
  await child.goto(`${BASE}/join`);
  await child.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, kid.token],
  );
  await child.goto(`${BASE}/s/${sessionId}`);
  await child.locator('button:has-text("Начать")').click();

  /** The child's screen as the server keeps it. */
  const where = () =>
    teacher.evaluate(
      (id) =>
        fetch(`/api/sessions/${id}`)
          .then((r) => r.json())
          .then((j) => Object.values(j.state.participants)[0].screenIndex),
      sessionId,
    );
  /** A child's own socket: sends what the page would send. */
  const act = (messages) =>
    child.evaluate(
      async ([id, tk, list]) => {
        const ws = new WebSocket(
          `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=student&participant=${tk}`,
        );
        await new Promise((r) => (ws.onopen = r));
        for (const m of list) ws.send(JSON.stringify({ v: 1, ...m }));
        await new Promise((r) => setTimeout(r, 400));
        ws.close();
      },
      [sessionId, kid.token, messages],
    );

  // To the practice: «Дальше» from the last theory slide starts it in free mode (screen 10).
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-topbar]');
  await teacher.evaluate(async (id) => {
    const ws = new WebSocket(
      `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=teacher`,
    );
    await new Promise((r) => (ws.onopen = r));
    ws.send(JSON.stringify({ v: 1, type: 'teacher.screen.set', index: 10 }));
    await new Promise((r) => setTimeout(r, 300));
    ws.close();
  }, sessionId);

  const next = child.locator('footer.nav .go2');
  const hold = child.locator('[data-hold]');
  await hold.waitFor({ timeout: 8000 });
  check(
    'на первом задании практики «Дальше» ждёт, рядом «Сначала выполни задание»',
    (await next.isDisabled()) && /Сначала выполни задание/.test(await hold.innerText()),
  );
  await child.keyboard.press('ArrowRight');
  await wait(400);
  check('стрелка вправо тоже не уводит дальше', (await where()) === 10, String(await where()));

  // Three wrong tries on «Напечатай слово».
  await act([
    { type: 'student.screen.miss', index: 10 },
    { type: 'student.screen.miss', index: 10 },
  ]);
  await wait(300);
  check('после двух ошибок всё ещё ждём', await next.isDisabled());
  await act([{ type: 'student.screen.miss', index: 10 }]);
  await child.waitForFunction(() => !document.querySelector('[data-hold]'), null, {
    timeout: 5000,
  });
  check('после трёх ошибок «Дальше» открылось', !(await next.isDisabled()));
  await next.click();
  await wait(500);
  check('ребёнок перешёл к следующему заданию', (await where()) === 11, String(await where()));
  await hold.waitFor({ timeout: 5000 });
  check('следующее обязательное задание снова держит', await next.isDisabled());

  // The teacher lets the child go: the child's window, «Пустить дальше».
  await teacher.locator('[data-view=tasks]').click();
  await teacher.waitForSelector('[data-practice-board]');
  check(
    'на доске «Задания» есть «Пустить всех дальше» и объяснение порядка',
    (await teacher.locator('[data-release-all]').count()) === 1 &&
      /по порядку/.test(await teacher.locator('[data-practice-board]').innerText()),
  );
  await teacher.locator('[data-practice-board] [data-board-child]').first().click();
  await teacher.locator(`dialog[open] [data-release]`).click();
  await teacher.locator('dialog[open] [data-released]').waitFor({ timeout: 5000 });
  check('в окне ученика — «Можно дальше»', true);
  await teacher.screenshot({ path: `${S}/s5-teacher.png` });
  await teacher.keyboard.press('Escape');
  await child.waitForFunction(() => !document.querySelector('[data-hold]'), null, {
    timeout: 5000,
  });
  await next.click();
  await wait(400);
  await next.click();
  await wait(500);
  check(
    'отпущенный ребёнок идёт по практике свободно',
    (await where()) === 13,
    String(await where()),
  );
  await child.screenshot({ path: `${S}/s5-child.png` });

  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})();
