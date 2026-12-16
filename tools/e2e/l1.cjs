// L1 (STAGE9.md): «Продолжить позже». The teacher puts a lesson aside in the middle: the child on a
// classroom computer (a fake app) and the child in a browser both leave, the home page lists the
// lesson under «Отложенные уроки», «Продолжить» opens it on the same screen with the clock paused,
// and the child's step is still marked. The server must run with CLASSROOM_MODE=1.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function studentPage(browser, pcName) {
  const page = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  if (pcName) {
    await page.addInitScript((name) => {
      window.sinfHost = { isDesktop: true, role: 'student', version: '0.1.0.0', pcName: name };
      window.__toHost = [];
      const listeners = [];
      window.chrome = window.chrome || {};
      window.chrome.webview = {
        postMessage: (m) => {
          window.__toHost.push(m);
          if (m.type === 'hello')
            setTimeout(
              () => listeners.forEach((l) => l({ data: { type: 'installed', apps: ['paint'] } })),
              20,
            );
        },
        addEventListener: (_t, l) => listeners.push(l),
        removeEventListener: () => undefined,
      };
    }, pcName);
  }
  return page;
}
const asked = (page, type) =>
  page.evaluate((t) => window.__toHost.filter((m) => m.type === t), type);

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
    // k10 «Радуга»: the Paint practice with steps; its first step is screen 13.
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'k10',
    });
    const kids = [];
    for (const [last, pc] of [
      ['Алиев', 'ПК-05'],
      ['Каримова', undefined],
    ]) {
      const s = details.students.find((x) => x.lastName === last);
      const j = await json('POST', '/api/join', {
        sessionId: session.id,
        studentId: s.id,
        code: s.code,
        ...(pc ? { pc } : {}),
      });
      kids.push({ id: s.id, token: j.token });
    }
    return { sessionId: session.id, kids };
  });
  const pages = [];
  for (const [i, kid] of kids.entries()) {
    const p = await studentPage(browser, i === 0 ? 'ПК-05' : null);
    p.on('console', (m) => m.type() === 'error' && errors.push(`ученик ${i + 1}: ${m.text()}`));
    await p.goto(`${BASE}/join`);
    await p.evaluate(
      ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
      [sessionId, kid.token],
    );
    await p.goto(`${BASE}/s/${sessionId}`);
    pages.push(p);
  }
  const [pc, web] = pages;
  await web
    .locator('button:has-text("Начать")')
    .click()
    .catch(() => {});

  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-topbar]');
  // To the first step of the practice, and the child marks it done.
  await teacher.evaluate(async (id) => {
    const ws = new WebSocket(
      `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=teacher`,
    );
    await new Promise((r) => (ws.onopen = r));
    ws.send(JSON.stringify({ v: 1, type: 'teacher.screen.set', index: 12 }));
    await new Promise((r) => setTimeout(r, 300));
    ws.close();
  }, sessionId);
  await pc.waitForSelector('button.did', { timeout: 5000 });
  await pc.locator('button.did').click();
  await wait(300);
  const stateOf = () =>
    teacher.evaluate(
      (id) =>
        fetch(`/api/sessions/${id}`)
          .then((r) => r.json())
          .then((j) => j.state),
      sessionId,
    );
  const before = await stateOf();
  await teacher
    .locator('[data-topbar] button:has-text("Внимание"), button:has-text("Внимание всем")')
    .first()
    .click();
  await wait(300);

  // ---------- «Продолжить позже»
  await teacher.locator('[data-topbar] button:has-text("Завершить урок")').click();
  const dialog = teacher.locator('dialog[open]');
  check(
    '«Завершить урок» спрашивает: завершить или продолжить позже',
    (await dialog.locator('[data-choice="later"]').innerText()).includes('Продолжить позже') &&
      (await dialog.locator('[data-choice="end"]').count()) === 1 &&
      (await dialog.innerText()).includes('с этого же экрана'),
  );
  await teacher.screenshot({ path: `${S}/l1-choice.png` });
  await dialog.locator('[data-choice="later"]').click();
  await teacher.waitForSelector('[data-postponed-list]');
  const row = teacher.locator(`[data-postponed="${sessionId}"]`);
  check(
    'учитель на главной, урок — в «Отложенных уроках» с этапом и экраном',
    new URL(teacher.url()).pathname === '/teacher' &&
      /Радуга/.test(await row.innerText()) &&
      /экран 13 из/.test(await row.innerText()),
    await row.innerText(),
  );
  await teacher.screenshot({ path: `${S}/l1-dashboard.png` });

  await web.waitForSelector('[data-ended="postponed"]');
  check(
    'ученик в браузере видит «Урок продолжится позже»',
    (await web.locator('[data-ended="postponed"]').innerText()).includes('продолжится позже'),
  );
  await web.screenshot({ path: `${S}/l1-student.png` });
  await pc.waitForSelector('[data-ended="postponed"]');
  check(
    'ПК кабинета: рабочую папку закрывают, блокировку снимают',
    (await asked(pc, 'folder')).at(-1)?.on === false &&
      (await asked(pc, 'lock')).at(-1)?.on === false,
    JSON.stringify([(await asked(pc, 'folder')).at(-1), (await asked(pc, 'lock')).at(-1)]),
  );
  await pc.waitForURL('**/join', { timeout: 8000 });
  check('ПК кабинета сам возвращается на ожидание урока', true);

  // The lesson's own address says it is postponed.
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-postponed]');
  check(
    'страница урока: «Урок отложен» и «Продолжить урок»',
    (await teacher.locator('[data-resume]').count()) === 1,
  );
  await teacher.goto(`${BASE}/teacher/calendar`);
  await teacher.waitForSelector(`[data-calendar-lesson="${sessionId}"]`);
  check(
    'в календаре урок помечен «отложен»',
    (await teacher.locator(`[data-calendar-lesson="${sessionId}"]`).innerText()).includes(
      'отложен',
    ),
  );

  // ---------- «Продолжить»
  await teacher.goto(`${BASE}/teacher`);
  await teacher.locator(`[data-postponed="${sessionId}"] [data-resume]`).click();
  await teacher.waitForSelector('[data-topbar]');
  const after = await stateOf();
  check(
    'урок открылся на том же экране и этапе',
    after.screenIndex === 12 &&
      after.screenIndex === before.screenIndex &&
      after.stage.index === before.stage.index,
    `экран ${before.screenIndex + 1} → ${after.screenIndex + 1}`,
  );
  check(
    'таймер на паузе, «Внимание» снято',
    after.stage.pausedAt !== null &&
      after.lock.all === null &&
      after.lobby === true &&
      (await teacher.locator('button:has-text("Снять у всех")').count()) === 0,
  );
  // Taken up again, the lesson waits in its waiting room (L7) for the children to come back.
  check(
    'продолженный урок ждёт в зале ожидания: «Продолжить урок»',
    (await teacher.locator('[data-lobby-start]').innerText()).includes('Продолжить урок'),
  );
  // The child comes in again and waits; the teacher goes on: the step is still marked.
  await pc.goto(`${BASE}/s/${sessionId}`);
  await pc.waitForSelector('[data-lobby-wait]');
  await teacher.locator('[data-lobby-start]').click();
  await pc.waitForSelector('button.did');
  check(
    'ученик вошёл снова — он на своём экране, его шаг отмечен',
    await pc.locator('button.did').evaluate((b) => b.classList.contains('on')),
  );

  // ---------- Put aside again and ended from the list
  await teacher.locator('[data-topbar] button:has-text("Завершить урок")').click();
  await teacher.locator('dialog[open] [data-choice="later"]').click();
  await teacher.waitForSelector(`[data-postponed="${sessionId}"]`);
  await teacher.locator(`[data-postponed="${sessionId}"] [data-end-postponed]`).click();
  await teacher.locator('dialog[open] button:has-text("Завершить урок")').click();
  await teacher.waitForFunction(
    (id) => !document.querySelector(`[data-postponed="${id}"]`),
    sessionId,
  );
  check('«Завершить» в списке убирает урок из отложенных', true);
  await teacher.goto(`${BASE}/teacher/session/${sessionId}/results`);
  await teacher.waitForLoadState('networkidle');
  check(
    'у завершённого урока есть итоги',
    (await teacher.locator('main').innerText()).includes('Радуга'),
  );

  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
