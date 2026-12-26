// S2–S3 (STAGE10.md): the simulator «Как это выглядит на Windows». Two monitors on one page: a
// student's computer and the teacher's, each a frame of the site that believes it is in the Windows
// app. The student computer looks for its teacher, the teacher starts a real lesson, a student is let
// in by the simulator's button, «Внимание» locks the student's monitor, a program opens with its
// strip, the projector gets a window of its own, the exit asks for the password.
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
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/teacher/login`);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-dashboard]');

  // ---------- The way in: «Помощь» → the simulator
  await page.goto(`${BASE}/teacher/help`);
  await page.click('a[href="/teacher/simulator"]');
  await page.waitForSelector('[data-testid=sim-student]');
  await page.waitForSelector('[data-testid=sim-teacher]');
  check('тренажёр открывается из «Помощи»: два монитора', true);
  check(
    'на самой странице тренажёра поддельного приложения нет',
    await page.evaluate(() => window.sinfHost === undefined && !window.chrome?.webview),
  );
  check(
    'компьютер ученика сначала ищет учителя',
    (await page.locator('[data-sim-search=searching]').count()) === 1,
  );
  await page.screenshot({ path: `${S}/sim-search.png` });

  // ---------- The student computer finds the teacher: the join page, as in the kiosk
  const byId = (id) => () => page.frames().find((f) => f.name().includes(`"id":"${id}"`));
  const studentFrame = byId('student');
  check(
    'через пару секунд учитель найден, у ученика страница входа',
    await until(async () => !!studentFrame()?.url().endsWith('/join')),
  );
  const host = await studentFrame().evaluate(() => ({
    role: window.sinfHost?.role,
    version: window.sinfHost?.version,
    pc: window.sinfHost?.pcName,
    hasChannel: !!window.chrome?.webview,
  }));
  check(
    'в рамке ученика страница видит приложение Windows: роль ученика, ПК-05',
    host.role === 'student' && host.version === 'sim' && host.pc === 'ПК-05' && host.hasChannel,
    JSON.stringify(host),
  );
  check(
    'у ученика внизу номер ПК и «Выход», как в киоске',
    (await studentFrame().locator('footer.bar .pc').innerText()) === 'ПК-05',
  );

  // ---------- The teacher's computer: the bar of the window, the real panel inside
  const teacherFrame = byId('teacher');
  await until(async () => !!(await teacherFrame()?.$('[data-dashboard]')));
  check(
    'в рамке учителя — кабинет и роль учителя',
    await teacherFrame().evaluate(() => window.sinfHost?.role === 'teacher'),
  );
  check(
    'полоса окна учителя: «Sinf · Кабинет 204» и «ПК на связи: 1 из 1»',
    await until(async () =>
      /Sinf · Кабинет 204.*ПК на связи: 1 из 1/s.test(
        await page.locator('[data-sim-teacher-bar]').innerText(),
      ),
    ),
  );
  await page.click('[data-sim-room-button]');
  await page.click('[data-menu=computers]');
  check(
    'меню ⚙ Кабинет → «Компьютеры кабинета»: ПК-05 на связи',
    /ПК-05\s*на связи/.test(await page.locator('[data-testid=sim-dialog]').innerText()),
  );
  await page.screenshot({ path: `${S}/sim-room-dialog.png` });
  await page.locator('[data-testid=sim-dialog] button:has-text("Закрыть")').last().click();

  // ---------- A real lesson: the teacher starts it, a student is let in
  const tf = teacherFrame();
  await tf.locator('button:has-text("Начать урок")').first().click();
  await tf.locator('dialog[open] [data-choice="start"]').click();
  await tf.waitForURL('**/teacher/session/**');
  await tf.waitForSelector('[data-lobby]');
  const sessionId = new URL(tf.url()).pathname.split('/')[3];
  check(
    'когда урок идёт, тренажёр предлагает войти учеником',
    await until(async () => (await page.locator('[data-sim-pick] option').count()) > 0),
  );
  await page.locator('[data-sim-pick]').selectOption({ label: 'Алиев Тимур' });
  await page.click('[data-sim-join]');
  check(
    'ученик «Алиев Тимур» вошёл с ПК-05 и ждёт в зале',
    await until(async () => !!(await studentFrame()?.$('[data-lobby-wait]'))),
  );
  const seen = await tf.evaluate(
    (id) =>
      fetch(`/api/sessions/${id}`)
        .then((r) => r.json())
        .then((j) => Object.values(j.state.participants).map((p) => `${p.name}|${p.pc ?? ''}`)),
    sessionId,
  );
  check(
    'учитель видит ученика в уроке с ПК-05',
    seen.some((s) => s.includes('Алиев') && s.includes('ПК-05')),
    seen.join(', '),
  );
  await tf.locator('[data-lobby-start]').click();
  await page.screenshot({ path: `${S}/sim-lesson.png` });

  // ---------- «Внимание всем»: the student's monitor locks
  await tf.locator('.card.lock button').first().click();
  check(
    '«Внимание всем» блокирует клавиатуру и мышь на мониторе ученика',
    await until(async () => (await page.locator('[data-sim-locked]').count()) === 1),
  );
  await page.screenshot({ path: `${S}/sim-locked.png` });
  await tf.locator('.card.lock button').first().click();
  check(
    'снятие блокировки освобождает монитор ученика',
    await until(async () => (await page.locator('[data-sim-locked]').count()) === 0),
  );

  // ---------- A program from a tile: the teacher gives Paint and Excel, the student opens Paint
  await tf.click('[data-tool=apps]');
  await tf.waitForSelector('.appsbox');
  for (const app of ['Paint', 'Excel'])
    await tf.locator(`.appsbox label:has-text("${app}") input`).check();
  await tf.locator('.appsbox button:has-text("Всем")').click();
  const sf = studentFrame();
  await sf.waitForSelector('button.paint[data-app="paint"]');
  check(
    'плитки ученика — только то, что стоит на его ПК: Paint есть, Excel нет',
    (await sf.locator('button.paint[data-app="excel"]').count()) === 0,
  );
  await sf.locator('button.paint[data-app="paint"]').click();
  check(
    'плитка Paint открывает окно «Paint» и полосу «Вернуться к уроку»',
    await until(
      async () =>
        (await page.locator('[data-sim-program=paint]').count()) === 1 &&
        (await page.locator('[data-sim-strip]').count()) === 1,
    ),
  );
  const box = await page.locator('[data-sim-program=paint] canvas').boundingBox();
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.screenshot({ path: `${S}/sim-paint.png` });
  await page.click('[data-sim-back]');
  check(
    '«Вернуться к уроку» убирает программу назад',
    (await page.locator('[data-sim-program]').count()) === 0,
  );

  // ---------- The projector: a window of its own
  await tf.locator('[data-projector]').click();
  check(
    '«Проектор» открывает окно проектора на втором экране',
    await until(async () => !!byId('projector')()?.url().includes(`/present/${sessionId}`)),
  );
  const pf = byId('projector')();
  check(
    'страница проектора знает, что она в окне проектора',
    await pf.evaluate(() => window.sinfHost?.window === 'projector'),
  );
  await page.screenshot({ path: `${S}/sim-projector.png`, fullPage: true });
  await pf.evaluate(() => window.chrome.webview.postMessage({ type: 'key', key: 'close' }));
  check(
    'клавиша «закрыть» в окне проектора закрывает его',
    await until(async () => (await page.locator('[data-testid=sim-projector]').count()) === 0),
  );

  // ---------- The log of the bridge
  await page.click('button:has-text("Журнал моста")');
  const log = await page.locator('[data-sim-log]').innerText();
  check(
    'журнал моста показывает команды страницы и ответы',
    log.includes('"type":"lock"') && log.includes('"type":"installed"'),
  );

  // ---------- The way out: the teacher ends the lesson, the student computer asks the password
  await tf.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), sessionId);
  await studentFrame().evaluate(() => window.chrome.webview.postMessage({ type: 'exit' }));
  await page.waitForSelector('[data-sim-password]');
  await page.screenshot({ path: `${S}/sim-password.png` });
  await page.fill('[data-sim-password]', 'any');
  await page.locator('button:has-text("Выйти из Sinf")').click();
  check(
    'пароль закрывает Sinf: на мониторе рабочий стол Windows',
    (await page.locator('[data-sim-desktop]').count()) === 1,
  );
  await page.locator('[data-sim-desktop] button').click();
  check(
    'Sinf, запущенный снова, опять ищет учителя',
    (await page.locator('[data-sim-search]').count()) === 1,
  );

  // ---------- Outside the simulator nothing pretends
  const plain = await (await browser.newContext()).newPage();
  await plain.goto(`${BASE}/join`);
  check(
    'обычная вкладка — просто браузер',
    await plain.evaluate(() => window.sinfHost === undefined),
  );

  const real = errors.filter((e) => !/Failed to load resource/.test(e));
  check('без ошибок в консоли', real.length === 0, real.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
