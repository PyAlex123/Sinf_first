// K8 (STAGE8.md): the classroom's own programs. The teacher's window saved Кумир, GIMP and a
// forbidden cmd.exe in its settings (fixtures/k8-config.json); the lesson server takes the first two.
// A fake classroom app has Кумир but no GIMP. The server must run with CLASSROOM_MODE=1 and
// PLATFORM_CONFIG_FILE=tools/e2e/fixtures/k8-config.json.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function classroomPc(browser) {
  const page = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  await page.addInitScript(() => {
    window.sinfHost = { isDesktop: true, role: 'student', version: '0.1.0.0', pcName: 'ПК-05' };
    window.__toHost = [];
    const listeners = [];
    const emit = (data) => listeners.forEach((l) => l({ data }));
    window.chrome = window.chrome || {};
    window.chrome.webview = {
      postMessage: (m) => {
        window.__toHost.push(m);
        // This computer has Paint and Кумир under Program Files, not GIMP.
        if (m.type === 'hello') {
          const room = (m.room ?? []).filter((r) => r.exe === 'kumir2.exe').map((r) => r.id);
          setTimeout(() => emit({ type: 'installed', apps: ['paint', ...room] }), 20);
        }
      },
      addEventListener: (_t, l) => listeners.push(l),
      removeEventListener: () => undefined,
    };
  });
  return page;
}
const asked = (page, type) =>
  page.evaluate((t) => window.__toHost.filter((m) => m.type === t), type);
const tiles = (page) =>
  page.locator('button.paint').evaluateAll((bs) => bs.map((b) => b.dataset.app));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 } })
  ).newPage();
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`учитель: ${m.text()}`));
  teacher.on('dialog', (d) => void d.accept());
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
      pc: 'ПК-05',
    });
    return { sessionId: session.id, kid: { id: s.id, token: j.token } };
  });
  const pc = await classroomPc(browser);
  pc.on('console', (m) => m.type() === 'error' && errors.push(`ученик: ${m.text()}`));
  await pc.goto(`${BASE}/join`);
  await pc.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, kid.token],
  );
  await pc.goto(`${BASE}/s/${sessionId}`);
  await wait(800);
  const hello = (await asked(pc, 'hello')).at(-1);
  check(
    'приложение ученика спрашивают о программах кабинета: Кумир и GIMP, без cmd.exe',
    JSON.stringify(hello?.room) ===
      JSON.stringify([
        { id: 'room-1', exe: 'kumir2.exe' },
        { id: 'room-2', exe: 'gimp-2.10.exe' },
      ]),
    JSON.stringify(hello),
  );
  check('пока учитель не дал — плиток нет', (await tiles(pc)).length === 0);

  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.click('[data-tool=apps]');
  await teacher.waitForSelector('.appsbox');
  const box = await teacher.locator('.appsbox').innerText();
  check(
    'у учителя в «Программы у учеников» — Кумир и GIMP после восьми, «Командной строки» нет',
    box.includes('Кумир') && box.includes('GIMP') && !box.includes('Командная строка'),
  );
  check(
    'подсказки «где добавить» нет, раз программы кабинета есть',
    (await teacher.locator('[data-room-apps-hint]').count()) === 0,
  );
  for (const app of ['Кумир', 'GIMP', 'Paint'])
    await teacher.locator(`.appsbox label:has-text("${app}") input`).check();
  await teacher.locator('.appsbox button:has-text("Всем")').click();
  await pc.waitForSelector('button.paint[data-app="room-1"]');
  check(
    'у ученика — Paint и Кумир; GIMP на этом ПК нет — его плитки нет',
    JSON.stringify((await tiles(pc)).sort()) === '["paint","room-1"]',
    JSON.stringify(await tiles(pc)),
  );
  const label = await pc.locator('button.paint[data-app="room-1"]').innerText();
  check('плитка подписана, как написал учитель', label.includes('Кумир'), label);
  await pc.locator('button.paint[data-app="room-1"]').click();
  await wait(200);
  check(
    'плитка открывает программу по её номеру в списке кабинета, без пути',
    JSON.stringify((await asked(pc, 'launch')).at(-1)) === '{"type":"launch","app":"room-1"}',
  );
  check(
    'у учителя «сейчас»: названия программ кабинета',
    (await teacher.locator('.appsbox').innerText()).includes('Кумир'),
  );
  await pc.screenshot({ path: `${S}/k8-room-tile.png` });

  // A program of another room, sent by hand, is dropped by the server.
  const forged = await teacher.evaluate(async (id) => {
    const ws = new WebSocket(
      `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=teacher`,
    );
    await new Promise((r) => (ws.onopen = r));
    return new Promise((resolve) => {
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === 'apps.changed') {
          ws.close();
          resolve(m.apps.all);
        }
      };
      ws.send(
        JSON.stringify({
          v: 1,
          type: 'teacher.apps.set',
          targets: 'all',
          apps: ['room-9', 'room-1'],
        }),
      );
    });
  }, sessionId);
  check(
    'чужой программы кабинета (room-9) сервер не даёт',
    JSON.stringify(forged) === '["room-1"]',
    JSON.stringify(forged),
  );

  await teacher.locator('[data-topbar] button:has-text("Завершить урок")').click();
  await teacher.locator('dialog[open] button:has-text("Завершить урок")').click();
  await wait(500);
  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
