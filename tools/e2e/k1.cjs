// K1 (test-results 2026-12-15): the projector in a window of its own. The teacher's app is imitated
// by a fake WebView2 channel: it records what the pages ask of the app and can tell them what the
// app saw (the projector opened or closed, a clicker key pressed in the projector window).
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A page with the teacher's app bridge (or none, for a browser). */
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
      // What the app says to the page (PostWebMessageAsJson).
      window.__fromHost = (data) => listeners.forEach((l) => l({ data }));
    }, host);
  }
  return p;
}
const asked = (p, type) => p.evaluate((t) => window.__toHost.filter((m) => m.type === t), type);
const tell = (p, data) => p.evaluate((d) => window.__fromHost(d), data);
const screenText = (p) => p.locator('[data-slidebar] .pos b').innerText();
const lockedAll = (p) => p.locator('text=Снять у всех').count();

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
  const panelHost = { isDesktop: true, role: 'teacher', version: '0.1.0.0', lanUrl: BASE };
  // The panel's window and the projector's own window (finding 2026-12-15: each says which it is).
  const app = { ...panelHost, window: 'projector' };
  const teacher = await page(browser, { ...panelHost, window: 'main' });
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`учитель: ${m.text()}`));
  await signIn(teacher);
  const sessionId = await teacher.evaluate(async () => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const details = await json('GET', '/api/classes/class-1a');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'k10',
    });
    // One child in, so the projector shows the lesson, not the big code.
    const kid = details.students[0];
    await json('POST', '/api/join', { sessionId: session.id, studentId: kid.id, code: kid.code });
    return session.id;
  });
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-projector]');

  // ---------- The teacher's panel in the app
  const button = teacher.locator('[data-projector]');
  check(
    'в приложении — кнопка «Показать на проекторе», а не ссылка на новую вкладку',
    (await button.innerText()).includes('Показать на проекторе') &&
      (await teacher.locator(`a[href="/present/${sessionId}"]`).count()) === 0,
  );
  await button.click();
  check(
    'кнопка просит приложение открыть окно проектора этого урока',
    (await asked(teacher, 'projector')).some((m) => m.on === true && m.sessionId === sessionId),
  );
  check(
    'пока приложение не сказало «открыто», кнопка прежняя',
    (await button.innerText()).includes('Показать на проекторе'),
  );
  await tell(teacher, { type: 'projector', open: true });
  await teacher.waitForSelector('[data-projector]:has-text("Закрыть проектор")');
  check('приложение открыло проектор — кнопка стала «Закрыть проектор»', true);
  await button.click();
  check(
    'вторым нажатием панель просит закрыть проектор',
    (await asked(teacher, 'projector')).at(-1)?.on === false,
  );
  await tell(teacher, { type: 'projector', open: false });
  await teacher.waitForSelector('[data-projector]:has-text("Показать на проекторе")');
  check('проектор закрыт (Esc или ✕ в окне) — кнопка снова «Показать на проекторе»', true);

  // Clicker keys pressed while the projector window had the focus.
  const first = await screenText(teacher);
  await tell(teacher, { type: 'key', key: 'next' });
  await teacher.waitForFunction(
    (was) => document.querySelector('[data-slidebar] .pos b')?.textContent !== was,
    first,
  );
  const second = await screenText(teacher);
  check('«Дальше» из окна проектора листает урок', /2/.test(second), `${first} → ${second}`);
  await tell(teacher, { type: 'key', key: 'prev' });
  await teacher.waitForFunction(
    (was) => document.querySelector('[data-slidebar] .pos b')?.textContent === was,
    first,
  );
  check('«Назад» из окна проектора возвращает экран', true);
  await tell(teacher, { type: 'key', key: 'attention' });
  await teacher.waitForSelector('text=Снять у всех');
  check('B («чёрный экран» кликера) из окна проектора — «Внимание всем»', true);

  // The same keys on the panel itself.
  await teacher.locator('body').click({ position: { x: 5, y: 300 } });
  await teacher.keyboard.press('KeyB');
  await teacher.waitForFunction(() => !document.body.innerText.includes('Снять у всех'));
  check('B на панели снимает «Внимание всем»', (await lockedAll(teacher)) === 0);
  await teacher.keyboard.press('Period');
  await teacher.waitForSelector('text=Снять у всех');
  check('«.» на панели — снова «Внимание всем»', true);
  await teacher.keyboard.press('KeyB');
  await teacher.waitForFunction(() => !document.body.innerText.includes('Снять у всех'));
  await teacher.keyboard.press('PageDown');
  await teacher.waitForFunction(
    (was) => document.querySelector('[data-slidebar] .pos b')?.textContent !== was,
    first,
  );
  check('PageDown на панели листает, как раньше', true);
  await teacher.keyboard.press('PageUp');
  await wait(300);

  // Typing is not a clicker.
  const field = teacher.locator('input[type=text], textarea').first();
  if ((await field.count()) > 0 && (await field.isVisible())) {
    await field.click();
    await teacher.keyboard.type('b.');
    await wait(400);
    check('буквы в поле ввода не включают «Внимание»', (await lockedAll(teacher)) === 0);
  } else {
    // A field to type in is on the page only for some lessons; the rule is in keys.test.ts.
    check('буквы в поле ввода не включают «Внимание» (поля нет — правило в keys.test.ts)', true);
  }

  // ---------- K5: the app's small panel over programs
  check(
    'панель сообщает приложению, включено ли «Внимание» (для мини-панели)',
    (await asked(teacher, 'attention')).at(-1)?.on === false,
  );
  await tell(teacher, { type: 'key', key: 'attention' });
  await teacher.waitForSelector('text=Снять у всех');
  await teacher.waitForFunction(
    () => window.__toHost.filter((m) => m.type === 'attention').at(-1)?.on === true,
  );
  check('«Внимание» включено — приложение знает об этом', true);
  await tell(teacher, { type: 'key', key: 'attention' });
  await teacher.waitForFunction(
    () => window.__toHost.filter((m) => m.type === 'attention').at(-1)?.on === false,
  );
  await teacher.click('[data-sees=mine]');
  await teacher.waitForSelector('text=Ученики видят ваш экран');
  await tell(teacher, { type: 'stopShare' });
  await teacher.waitForFunction(() => !document.body.innerText.includes('Ученики видят ваш экран'));
  check(
    '«Стоп показ» на мини-панели заканчивает «Мой экран»',
    (await asked(teacher, 'share')).at(-1)?.on === false,
  );

  // The projector goes with the lesson page.
  await button.click();
  await tell(teacher, { type: 'projector', open: true });
  await teacher.waitForSelector('[data-projector]:has-text("Закрыть проектор")');
  const before = (await asked(teacher, 'projector')).length;
  await teacher.evaluate(() => {
    history.pushState({}, '', '/teacher');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await teacher.waitForSelector('[data-dashboard]');
  const after = await asked(teacher, 'projector');
  check(
    'ушли со страницы урока — панель закрывает проектор',
    after.length > before && after.at(-1)?.on === false && after.at(-1)?.sessionId === sessionId,
  );

  // ---------- The projector window, one screen (?solo=1)
  const solo = await page(browser, app);
  solo.on('console', (m) => m.type() === 'error' && errors.push(`проектор: ${m.text()}`));
  await solo.goto(`${BASE}/present/${sessionId}?solo=1`);
  await solo.waitForSelector('[data-solo-panel]');
  await solo.waitForSelector('.hud');
  check(
    'один экран — у показа своя панель, кнопки «Полный экран» нет',
    (await solo.locator('[aria-label="Полный экран"]').count()) === 0,
  );
  await solo.click('[data-solo=next]');
  await solo.click('[aria-label="Назад"]');
  await solo.click('[data-solo=attention]');
  await solo.click('[data-solo=close]');
  check(
    'кнопки панели: дальше, назад, внимание, закрыть — уходят в приложение',
    JSON.stringify((await asked(solo, 'key')).map((m) => m.key)) ===
      JSON.stringify(['next', 'prev', 'attention', 'close']),
    JSON.stringify(await asked(solo, 'key')),
  );
  // A clicked button keeps the focus, and Space would press it again: a clicker sends PageDown.
  await solo.evaluate(() => document.activeElement?.blur());
  for (const k of ['PageDown', 'ArrowLeft', 'KeyB', 'Period', 'Space', 'Escape']) {
    await solo.keyboard.press(k);
  }
  check(
    'клавиши в окне проектора: PageDown, ←, B, «.», Esc (пробел ничего не делает)',
    JSON.stringify((await asked(solo, 'key')).slice(4).map((m) => m.key)) ===
      JSON.stringify(['next', 'prev', 'attention', 'attention', 'close']),
    JSON.stringify((await asked(solo, 'key')).slice(4)),
  );
  // The lesson is locked from the panel: the show's button says so.
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-projector]');
  await tell(teacher, { type: 'key', key: 'attention' });
  await solo.waitForSelector('[data-solo=attention]:has-text("Снять у всех")');
  check('учитель включил «Внимание» — кнопка показа «Снять у всех»', true);
  await tell(teacher, { type: 'key', key: 'attention' });
  await solo.waitForSelector('[data-solo=attention]:has-text("Внимание всем")');

  // ---------- The projector window on a screen of its own
  const second2 = await page(browser, app);
  await second2.goto(`${BASE}/present/${sessionId}`);
  await second2.waitForSelector('.hud');
  check(
    'второй экран — панели показа нет',
    (await second2.locator('[data-solo-panel]').count()) === 0,
  );
  await second2.keyboard.press('PageDown');
  check(
    'кликер в окне проектора на втором экране тоже листает',
    (await asked(second2, 'key')).at(-1)?.key === 'next',
  );

  // ---------- Finding 2026-12-15: «Проектор» on the home page opened the show in the panel's window
  await teacher.goto(`${BASE}/teacher`);
  await teacher.waitForSelector(`[data-live="${sessionId}"]`);
  const projectorsBefore = (await asked(teacher, 'projector')).length;
  await teacher.locator(`[data-live="${sessionId}"] [data-dash-projector]`).click();
  await teacher.waitForTimeout(200);
  check(
    'главная в приложении: «Проектор» у идущего урока открывает окно проектора, главная остаётся',
    (await asked(teacher, 'projector')).at(-1)?.on === true &&
      (await asked(teacher, 'projector')).length === projectorsBefore + 1 &&
      new URL(teacher.url()).pathname === '/teacher',
  );
  await teacher.goto(`${BASE}/present/${sessionId}`);
  await teacher.waitForURL(`**/teacher/session/${sessionId}`);
  check(
    'страница проектора в главном окне не остаётся: окно проектора открыто, панель — снова урок',
    (await asked(teacher, 'projector')).at(-1)?.on === true &&
      (await asked(teacher, 'projector')).at(-1)?.sessionId === sessionId,
  );

  // ---------- A browser: as before
  const web = await page(browser, null);
  await signIn(web);
  await web.goto(`${BASE}/teacher/session/${sessionId}`);
  await web.waitForSelector('[data-slidebar]');
  check(
    'в браузере — прежняя ссылка «На проектор» в новой вкладке',
    (await web.locator('[data-projector]').count()) === 0 &&
      (await web.locator(`a[href="/present/${sessionId}"][target=_blank]`).count()) === 1,
  );
  const webShow = await page(browser, null);
  await webShow.goto(`${BASE}/present/${sessionId}?solo=1`);
  await webShow.waitForSelector('.hud');
  check(
    'в браузере у показа нет панели приложения, есть «Полный экран»',
    (await webShow.locator('[data-solo-panel]').count()) === 0 &&
      (await webShow.locator('[aria-label="Полный экран"]').count()) === 1,
  );

  // The big code and QR (nobody in yet): the room's address, not 127.0.0.1 (finding 2026-12-15).
  const fresh = await web.evaluate(async () => {
    const r = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ classId: 'class-1a', lessonId: 'k10' }),
    });
    return (await r.json()).session.id;
  });
  const room = await page(browser, { ...app, lanUrl: 'http://192.168.50.7:3000' });
  room.on('console', (m) => m.type() === 'error' && errors.push(`проектор: ${m.text()}`));
  await room.goto(`${BASE}/present/${fresh}`);
  await room.waitForSelector('.url');
  const shown = await room.locator('.url').innerText();
  check(
    'код и QR на проекторе ведут на адрес кабинета, а не на 127.0.0.1',
    shown.startsWith('192.168.50.7:3000/join?code='),
    shown,
  );

  check('нет ошибок в консоли', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(out.join('\n'));
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
