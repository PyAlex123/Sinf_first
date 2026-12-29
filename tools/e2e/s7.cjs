// S7 (STAGE10.md): "Мои программы" at the student's computer, in the simulator — the lesson's Paint
// is listed grey in the waiting room and in the theory, what the teacher gives is alive at once, a
// program the computer has not is said so, in the practice Paint is alive and opens; in a browser
// the same list opens nothing.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return true;
    await wait(200);
  }
  return false;
};

(async () => {
  require('node:fs').mkdirSync(S, { recursive: true });
  const browser = await chromium.launch();
  const errors = [];
  const page = await (
    await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  ).newPage();
  page.on(
    'console',
    (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location().url ?? ''}`),
  );
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/teacher/login`);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-dashboard]');
  await page.goto(`${BASE}/teacher/simulator`);
  const byId = (id) => () => page.frames().find((f) => f.name().includes(`"id":"${id}"`));
  const studentFrame = byId('student');
  const teacherFrame = byId('teacher');
  await until(async () => !!studentFrame()?.url().endsWith('/join'));
  await until(async () => !!(await teacherFrame()?.$('[data-dashboard]')));

  // The club lesson with Paint in its practice.
  const tf = teacherFrame();
  await tf.goto(`${BASE}/teacher/lessons?course=1-klass-2-chetvert`);
  await tf
    .locator('.lcard', { hasText: 'Радуга' })
    .locator('button:has-text("Начать урок")')
    .click();
  await tf.locator('dialog[open] [data-choice="start"]').click();
  await tf.waitForURL('**/teacher/session/**');
  await tf.waitForSelector('[data-lobby]');
  const sessionId = new URL(tf.url()).pathname.split('/')[3];
  await until(async () => (await page.locator('[data-sim-pick] option').count()) > 0);
  await page.locator('[data-sim-pick]').selectOption({ label: 'Алиев Тимур' });
  await page.click('[data-sim-join]');
  await until(async () => !!(await studentFrame()?.$('[data-lobby-wait]')));
  const sf = studentFrame();
  const tile = (scope, app) => scope.locator(`[data-my-programs] [data-program="${app}"]`);
  const state = (scope, app) => tile(scope, app).getAttribute('data-state');

  // ---------- the waiting room: the lesson's program is seen, grey
  await sf.waitForSelector('[data-lobby-programs]');
  check(
    'в зале ожидания — «Мои программы»: Paint серый, «Откроется на практике»',
    (await state(sf, 'paint')) === 'practice' &&
      (await tile(sf, 'paint').isDisabled()) &&
      (await tile(sf, 'paint').innerText()).includes('Откроется на практике'),
  );
  check(
    'в списке только программы этого урока',
    (await sf.locator('[data-my-programs] [data-program]').count()) === 1,
  );
  await page.screenshot({ path: `${S}/s7-lobby.png` });

  // ---------- the theory: the button is in the bar, the tile still grey
  await tf.locator('[data-lobby-start]').click();
  await sf.waitForSelector('[data-my-programs-open]');
  check(
    'на теории большой кнопки «Открыть Paint» нет',
    (await sf.locator('button.paint[data-app]').count()) === 0,
  );
  await sf.locator('[data-my-programs-open]').click();
  await sf.waitForSelector('[data-programs-panel]');
  check(
    '«Мои программы» открываются на любом этапе: Paint серый, нажать нельзя',
    (await state(sf, 'paint')) === 'practice' && (await tile(sf, 'paint').isDisabled()),
  );
  // A press on a grey tile opens nothing, even forced.
  await tile(sf, 'paint').click({ force: true });
  await wait(400);
  check(
    'серая плитка программу не открывает',
    (await page.locator('[data-sim-program]').count()) === 0,
  );

  // ---------- the teacher gives Notepad and Excel: one is alive, the other is not on this computer
  await tf.click('[data-tool=apps]');
  await tf.waitForSelector('.appsbox');
  for (const app of ['Блокнот', 'Excel'])
    await tf.locator(`.appsbox label:has-text("${app}") input`).check();
  await tf.locator('.appsbox button:has-text("Всем")').click();
  check(
    'учитель выдал Блокнот — плитка сразу живая',
    await until(async () => (await state(sf, 'notepad')) === 'open'),
  );
  check(
    'Excel выдан, но на этом ПК его нет — так и написано',
    (await state(sf, 'excel')) === 'absent' &&
      (await tile(sf, 'excel').innerText()).includes('Нет на этом компьютере'),
  );
  check('Paint по-прежнему ждёт практики', (await state(sf, 'paint')) === 'practice');
  await page.screenshot({ path: `${S}/s7-given.png` });
  await tile(sf, 'notepad').click();
  check(
    'живая плитка открывает программу и закрывает список',
    (await until(async () => (await page.locator('[data-sim-program=notepad]').count()) === 1)) &&
      (await sf.locator('[data-programs-panel]').count()) === 0,
  );
  await page.click('[data-sim-back]');

  // "Как в уроке": only the lesson's own are left.
  await tf.locator('.appsbox button:has-text("Как в уроке")').click();
  await sf.locator('[data-my-programs-open]').click();
  check(
    '«Как в уроке» — в списке снова только Paint',
    await until(
      async () =>
        (await sf.locator('[data-my-programs] [data-program]').count()) === 1 &&
        (await state(sf, 'paint')) === 'practice',
    ),
  );

  // ---------- the practice: Paint is alive
  for (let i = 0; i < 3; i++) {
    await tf.locator('[data-stage-skip]').click();
    await wait(250);
  }
  check(
    'на практике плитка Paint живая',
    await until(async () => (await state(sf, 'paint')) === 'open'),
  );
  // The computer loses Paint: the tile says so and cannot be pressed.
  const paintBox = page.locator('label.check:has-text("Paint") input');
  await paintBox.uncheck();
  check(
    'Paint убрали с ПК — плитка серая: «Нет на этом компьютере»',
    await until(async () => (await state(sf, 'paint')) === 'absent'),
  );
  await paintBox.check();
  await until(async () => (await state(sf, 'paint')) === 'open');
  await tile(sf, 'paint').click();
  check(
    'плитка открывает Paint с полосой «Вернуться к уроку»',
    await until(
      async () =>
        (await page.locator('[data-sim-program=paint]').count()) === 1 &&
        (await page.locator('[data-sim-strip]').count()) === 1,
    ),
  );
  await page.screenshot({ path: `${S}/s7-practice.png` });
  await page.click('[data-sim-back]');

  // ---------- a browser: the same list, nothing opens
  const token = await tf.evaluate(async (id) => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const details = await json('GET', '/api/classes/class-1a');
    const s = details.students.find((x) => x.lastName === 'Каримова');
    return (await json('POST', '/api/join', { sessionId: id, studentId: s.id, code: s.code }))
      .token;
  }, sessionId);
  const home = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  home.on('console', (m) => m.type() === 'error' && errors.push(`браузер: ${m.text()}`));
  await home.goto(`${BASE}/`);
  await home.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, token],
  );
  await home.goto(`${BASE}/s/${sessionId}`);
  await home.locator('button:has-text("Начать")').first().click();
  await home.locator('[data-my-programs-open]').click();
  await home.waitForSelector('[data-programs-panel]');
  check(
    'в браузере — только список: Paint серый, «Открывается на компьютере в классе»',
    (await state(home, 'paint')) === 'browser' &&
      (await tile(home, 'paint').isDisabled()) &&
      (await home.locator('[data-programs-panel]').innerText()).includes(
        'В браузере программы не открываются',
      ),
  );
  await home.screenshot({ path: `${S}/s7-browser.png` });

  // The simulated computer asks the server for its classroom's lesson; a server that is not a
  // classroom one answers 404, and the page then waits for the simulator's own join — as in sim.cjs.
  const real = errors.filter((e) => !/api\/join\/room/.test(e));
  check('в консоли нет ошибок', real.length === 0, real.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
