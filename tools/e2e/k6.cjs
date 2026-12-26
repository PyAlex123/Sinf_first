// K6 (STAGE8.md): the lesson panel in the classroom. In the teacher's app the class block shows how
// many of the room's computers are on the line, and the lesson code (only phones and browsers need
// it) folds away; in a browser the code stays in sight. Nothing selected means everybody: the
// buttons "for the chosen ones" only show up, or come alive, once somebody is chosen.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};

/** A page with the teacher's app bridge (or none, for a browser) — as in k1.cjs. */
async function page(browser, host) {
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  if (host) {
    await p.addInitScript((h) => {
      window.sinfHost = h;
      window.__toHost = [];
      const listeners = [];
      window.chrome = window.chrome || {};
      window.chrome.webview = {
        postMessage: (m) => window.__toHost.push(m),
        addEventListener: (_t, l) => listeners.push(l),
        removeEventListener: (_t, l) => listeners.splice(listeners.indexOf(l), 1),
      };
      window.__fromHost = (data) => listeners.forEach((l) => l({ data }));
    }, host);
  }
  return p;
}
const tell = (p, data) => p.evaluate((d) => window.__fromHost(d), data);

async function signIn(p) {
  await p.goto(`${BASE}/teacher/login`);
  await p.fill('input[type=email]', 'demo@sinf.local');
  await p.fill('input[type=password]', 'demo1234');
  await p.click('button[type=submit]');
  await p.waitForSelector('[data-dashboard]');
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const app = {
    isDesktop: true,
    role: 'teacher',
    version: '0.1.0.0',
    lanUrl: BASE,
    window: 'main',
  };
  const teacher = await page(browser, app);
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`приложение: ${m.text()}`));
  await signIn(teacher);
  const { sessionId, joinCode } = await teacher.evaluate(async () => {
    const res = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ classId: 'class-1a', lessonId: 'k10' }),
    });
    const { session } = await res.json();
    return { sessionId: session.id, joinCode: session.joinCode };
  });
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-class-panel]');

  // ---------- In the app
  check(
    'пока приложение не сказало о ПК — строки «ПК кабинета» нет',
    (await teacher.locator('[data-room-pcs]').count()) === 0,
  );
  await tell(teacher, { type: 'computers', online: 2, known: 3 });
  const pcs = teacher.locator('[data-room-pcs]');
  await pcs.waitFor({ timeout: 3000 }).catch(() => {});
  check(
    'приложение сказало «2 из 3» — в панели «ПК кабинета на связи: 2 из 3»',
    (await pcs.count()) === 1 && (await pcs.innerText()).includes('ПК кабинета на связи: 2 из 3'),
    (await pcs.count()) ? await pcs.innerText() : 'нет строки',
  );
  await tell(teacher, { type: 'computers', online: 3, known: 3 });
  await teacher.waitForTimeout(200);
  check('счёт обновляется: «3 из 3»', (await pcs.innerText()).includes('3 из 3'));

  // Finding 2026-12-15: the code is no longer folded away in the room.
  const code = teacher.locator('[data-join-code] b');
  check(
    'код урока виден сразу — в блоке класса и в шапке урока',
    (await code.isVisible()) &&
      (await code.innerText()) === joinCode &&
      (await teacher.locator('[data-topbar]').innerText()).includes(`Код урока ${joinCode}`),
  );
  const other = teacher.locator('[data-join-other]');
  check(
    'под кодом — откуда войти с телефона: адрес кабинета',
    (await other.count()) === 1 &&
      (await other.innerText()).includes(BASE.replace(/^https?:\/\//, '')),
    (await other.count()) ? await other.innerText() : 'нет строки',
  );

  // Nothing selected = everybody.
  check(
    'ничего не выделено — кнопок «выбранным» у «Внимание» нет',
    (await teacher.locator('[data-selection]').count()) === 0,
  );
  await teacher.click('[data-tool="message"]');
  await teacher.fill('[data-field="message"]', 'Откройте тетради');
  const all = teacher.getByRole('button', { name: 'Всем', exact: true });
  const chosen = teacher.getByRole('button', { name: 'Выбранным', exact: true });
  check(
    'сообщение: «Всем» можно, «Выбранным» — нет, пока никто не выделен',
    (await all.isEnabled()) && !(await chosen.isEnabled()),
  );
  await all.click();
  await teacher.waitForSelector('text=Отправлено.', { timeout: 3000 }).catch(() => {});
  check('сообщение ушло всем', (await teacher.locator('text=Отправлено.').count()) === 1);

  // ---------- In a browser
  const web = await page(browser, null);
  web.on('console', (m) => m.type() === 'error' && errors.push(`браузер: ${m.text()}`));
  await signIn(web);
  await web.goto(`${BASE}/teacher/session/${sessionId}`);
  await web.waitForSelector('[data-class-panel]');
  const webCode = web.locator('[data-class-panel] .code b');
  check(
    'в браузере код урока виден сразу, без «ПК кабинета» и без свёртки',
    (await webCode.isVisible()) &&
      (await webCode.innerText()) === joinCode &&
      (await web.locator('[data-room-pcs]').count()) === 0 &&
      (await web.locator('[data-join-other]').count()) === 0,
  );

  check('без ошибок в консоли', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(out.join('\n'));
  console.log(`\n${out.filter((l) => l.startsWith('✅')).length}/${out.length}`);
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exitCode = 1;
});
