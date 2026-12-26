// STAGE7 R6: экраны ученика по макетам холста. Вход в браузере — три шага с метками, имена
// кружками с инициалами, свой код крупными кнопками; урок — в карточке, внизу тёмная полоса
// ученика (имя, этап, «N из M», таймер, «Мои работы», «Поднять руку»), над уроком ничего не
// плавает; «Внимание!», отдых, викторина, «Мои работы» с удалением через своё окно; телефон
// 390×844 без прокрутки вбок; «Мои работы» дома. На сервере класса (CLASSROOM_MODE=1) — ещё
// главная с тремя дверями и ПК класса: ожидание, полоса «ПК-05 · на связи», «Выход» шлёт
// приложению {type:'exit'}. Ни одного confirm()/prompt() браузера.
const { chromium } = require('playwright');
const { join } = require('node:path');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = join(__dirname, 'out');
require('node:fs').mkdirSync(S, { recursive: true });
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TAP = 56;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const native = [];
  const watch = (page, who) => {
    page.on(
      'console',
      // 401 and 404 are answers this test asks for: "Мои работы" before the login, a room question.
      (m) =>
        m.type() === 'error' &&
        !/status of (401|404)/.test(m.text()) &&
        errors.push(`${who}: ${m.text()}`),
    );
    page.on('dialog', (d) => {
      native.push(`${who}: ${d.message()}`);
      void d.dismiss();
    });
  };
  const box = (page, sel) => page.locator(sel).first().boundingBox();
  const overflow = (page) =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  const teacherCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const teacher = await teacherCtx.newPage();
  watch(teacher, 'учитель');
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]', { timeout: 15000 });
  const json = (m, u, b) =>
    teacher.evaluate(
      async ([m, u, b]) =>
        (
          await fetch(u, {
            method: m,
            headers: b ? { 'content-type': 'application/json' } : {},
            body: b ? JSON.stringify(b) : undefined,
          })
        ).json(),
      [m, u, b],
    );
  const details = await json('GET', '/api/classes/class-1a');
  const who = (last) => details.students.find((s) => s.lastName === last);
  const classroom = (await json('GET', '/api/site')).kind === 'classroom';

  // ---------- the teacher's computer (classroom only): three doors, then a classroom PC waiting
  let pc = null;
  if (classroom) {
    const home = await (
      await browser.newContext({ viewport: { width: 1366, height: 768 } })
    ).newPage();
    watch(home, 'главная');
    await home.goto(`${BASE}/`);
    await home.waitForSelector('.door');
    check(
      'главная ПК учителя: три двери, «Я ученик» ведёт ко входу',
      (await home.locator('.door').count()) === 3 &&
        (await home.locator('a.door.main').getAttribute('href')) === '/join',
    );
    await home.screenshot({ path: `${S}/r6-home.png` });

    pc = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    watch(pc, 'ПК-05');
    await pc.addInitScript(() => {
      window.sinfHost = { isDesktop: true, role: 'student', version: '0.1.0.0', pcName: 'ПК-05' };
      window.__said = [];
      window.chrome = window.chrome || {};
      window.chrome.webview = {
        postMessage: (m) => window.__said.push(m),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
    });
    await pc.goto(`${BASE}/join`);
    await pc.waitForSelector('.waiting');
    await pc.waitForSelector('.bar .link');
    check('ПК класса ждёт учителя', true);
    check('в полосе ПК — «ПК-05»', (await pc.locator('.bar .pc').innerText()).trim() === 'ПК-05');
    check(
      'в полосе ПК — связь с компьютером учителя',
      (await pc.locator('.bar .link').innerText()).includes('на связи'),
    );
    check('знак Sinf на ПК класса — не ссылка', (await pc.locator('.top a.home').count()) === 0);
    await pc.locator('.bar .exit').click();
    check(
      '«Выход (пароль учителя)» просит приложение спросить пароль',
      (await pc.evaluate(() => window.__said.some((m) => m.type === 'exit'))) === true,
    );
    const exitBox = await box(pc, '.bar .exit');
    check('кнопка «Выход» не меньше 44 px', exitBox.height >= 44, `${exitBox.height}px`);
    await pc.screenshot({ path: `${S}/r6-kiosk-waiting.png` });
  }

  // ---------- the lesson of 1А; a second teacher socket drives it
  const { session } = await json('POST', '/api/sessions', { classId: 'class-1a', lessonId: 'g10' });
  const code = session.joinCode;
  const driver = await teacherCtx.newPage();
  await driver.goto(`${BASE}/health`);
  await driver.evaluate((id) => {
    window.__ws = new WebSocket(`ws://${location.host}/ws?session=${id}&role=teacher`);
    return new Promise((r) => (window.__ws.onopen = r));
  }, session.id);
  const send = (m) => driver.evaluate((m) => window.__ws.send(JSON.stringify({ v: 1, ...m })), m);
  await teacher.goto(`${BASE}/teacher/session/${session.id}`);
  await teacher.waitForSelector('[data-class-panel]');

  // ---------- a browser, 1366×768: the three steps
  const kid = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  watch(kid, 'ученик');
  await kid.goto(`${BASE}/join`);
  await kid.waitForSelector('.codeform');
  check('вход: «Шаг 1 из 3»', (await kid.locator('.kicker').innerText()).trim() === 'Шаг 1 из 3');
  await kid.fill('input.code', code);
  await kid.locator('button[type=submit]').click();
  await kid.waitForSelector('.names button');
  check(
    'вход: «Шаг 2 из 3 · класс 1А»',
    (await kid.locator('.kicker').innerText()).trim() === 'Шаг 2 из 3 · класс 1А',
  );
  const names = await kid.locator('.names button').count();
  check('имена — весь класс', names === details.students.length, `${names}`);
  check(
    'у каждого имени кружок с инициалами',
    (await kid.locator('.names button .avatar').count()) === names,
  );
  check(
    '«Нет в списке? Скажи учителю» — подсказка, не кнопка',
    (await kid.locator('text=Нет в списке? Скажи учителю.').count()) === 1 &&
      (await kid.locator('.names button:has-text("Нет в списке")').count()) === 0,
  );
  const nameBox = await box(kid, '.names button');
  check('кнопка имени не меньше 56 px', nameBox.height >= TAP, `${nameBox.height}px`);
  await kid.screenshot({ path: `${S}/r6-names.png` });
  await kid.locator('.names button', { hasText: 'Алиев' }).click();
  await kid.waitForSelector('.pair');
  check('свой код: «Привет, Тимур!»', (await kid.locator('text=Привет, Тимур!').count()) === 1);
  check('вход: «Шаг 3 из 3»', (await kid.locator('.kicker').innerText()).startsWith('Шаг 3 из 3'));
  const keyBox = await box(kid, '.choice');
  check('кнопки кода не меньше 56 px', keyBox.height >= TAP, `${Math.round(keyBox.height)}px`);
  await kid.screenshot({ path: `${S}/r6-personal.png` });
  const lookup = await kid.evaluate(
    async (c) =>
      (
        await fetch('/api/join/lookup', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: c }),
        })
      ).json(),
    code,
  );
  for (const key of who('Алиев').code) {
    await kid.locator('.choice').nth(lookup.codePics.indexOf(key)).click();
    await wait(120);
  }
  await kid.waitForSelector('button:has-text("Начать")', { timeout: 10000 });
  const startBox = await box(kid, 'button:has-text("Начать")');
  check('«Начать» не меньше 56 px', startBox.height >= TAP);
  await kid.locator('button:has-text("Начать")').click();

  // ---------- the lesson: the card and the child's strip
  await kid.waitForSelector('[data-student-bar]');
  const card = await box(kid, '.lessoncard');
  const bar = await box(kid, '[data-student-bar]');
  check(
    'полоса ученика под уроком, не поверх',
    card.y + card.height <= bar.y + 1,
    `урок до ${Math.round(card.y + card.height)}, полоса с ${Math.round(bar.y)}`,
  );
  const barText = await kid.locator('[data-student-bar]').innerText();
  check('в полосе — имя ученика', barText.includes('Алиев Тимур'));
  check('в полосе — «1 из 28»', /1 из \d+/.test(barText));
  check('над уроком нет плавающих значков', (await kid.locator('.hud, .steps').count()) === 0);
  for (const sel of ['button.hand', 'button.filesbtn']) {
    const b = await box(kid, sel);
    check(`${sel} не меньше 56 px`, b.height >= TAP, `${b.height}px`);
  }
  await kid.screenshot({ path: `${S}/r6-lesson.png` });

  // The hand reaches the teacher.
  await kid.locator('button.hand').click();
  await teacher.waitForSelector('[data-class-panel] .hands', { timeout: 5000 });
  check('рука ученика видна учителю', true);
  // The child's own label comes with the server's echo, a few ms after the teacher's panel.
  await kid
    .waitForSelector('button.hand:has-text("Опустить руку")', { timeout: 5000 })
    .catch(() => {});
  check(
    'кнопка руки меняется на «Опустить руку»',
    (await kid.locator('button.hand').innerText()).includes('Опустить руку'),
  );
  await kid.locator('button.hand').click();
  await teacher.waitForSelector('[data-class-panel] .hands', { state: 'detached', timeout: 5000 });

  // The teacher's message: a strip over the lesson, not a window on it.
  await send({ type: 'teacher.message', targets: 'all', text: 'Откройте учебник' });
  await kid.waitForSelector('[data-message]');
  const msg = await box(kid, '[data-message]');
  const card2 = await box(kid, '.lessoncard');
  check('сообщение учителя — полосой над уроком', msg.y + msg.height <= card2.y + 1);
  await kid.locator('[data-message] button:has-text("Закрыть")').click();

  // "Внимание всем" from the teacher's panel: the whole screen.
  await teacher.locator('[data-class-panel] button:has-text("Внимание всем")').click();
  await kid.waitForSelector('.lock', { timeout: 3000 });
  const lock = await box(kid, '.lock');
  check(
    '«Внимание!» закрывает весь экран',
    lock.width === 1366 &&
      lock.height === 768 &&
      (await kid.locator('text=Смотрите на учителя').count()) === 1,
  );
  await kid.screenshot({ path: `${S}/r6-lock.png` });
  await teacher.locator('[data-class-panel] button:has-text("Снять у всех")').click();
  await kid.waitForSelector('.lock', { state: 'detached', timeout: 3000 });
  check('«Внимание!» снимается', true);

  // "Мои работы": upload, then delete through our own window.
  await kid.locator('button.filesbtn').click();
  await kid.waitForSelector('.filesover');
  await kid.locator('.filesover input[type=file]').setInputFiles({
    name: 'Рисунок.png',
    mimeType: 'image/png',
    buffer: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
  });
  await kid.waitForSelector('.filesover li:has-text("Рисунок.png")');
  const barOpen = await box(kid, '[data-student-bar]');
  check('«Мои работы» открыты, полоса ученика видна', barOpen && barOpen.height > 0);
  await kid.locator('.filesover li:has-text("Рисунок.png") button:has-text("Удалить")').click();
  await kid.waitForSelector('dialog.dialog[open]');
  await kid.locator('dialog.dialog[open] .actions button:has-text("Удалить")').click();
  await kid.waitForSelector('.filesover li:has-text("Рисунок.png")', { state: 'detached' });
  check('файл удаляется через своё окно, без confirm()', native.length === 0);
  await kid.locator('.filesover button:has-text("Закрыть")').click();

  // The rest of the practice (×60: nine minutes of work pass in nine seconds).
  await send({ type: 'teacher.stage.set', index: 3 });
  await kid.waitForFunction(() =>
    document.querySelector('[data-student-bar]')?.textContent?.includes('Практика'),
  );
  check('в полосе — этап «Практика»', true);
  await send({ type: 'teacher.demoSpeed.set', speed: 60 });
  await kid.waitForSelector('.rest', { timeout: 20000 });
  check('отдых закрывает урок', (await kid.locator('text=Отвернулись от экранов').count()) === 1);
  await send({ type: 'teacher.demoSpeed.set', speed: 1 });

  // ---------- the live quiz in the lesson card
  await send({ type: 'teacher.stage.set', index: 4 });
  await wait(500);
  await send({ type: 'teacher.quiz.start' });
  await kid.waitForSelector('.quiz .opt', { timeout: 15000 });
  const opts = await kid
    .locator('.quiz .opt')
    .evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).map((r) => ({ h: r.height, bottom: r.bottom })),
    );
  const quizBar = await box(kid, '[data-student-bar]');
  check(
    'ответы викторины крупные и не под полосой',
    opts.every((o) => o.h >= TAP && o.bottom <= quizBar.y + 1),
    opts.map((o) => Math.round(o.h)).join(', '),
  );
  check('во время викторины руки нет', (await kid.locator('button.hand').count()) === 0);
  await kid.locator('.quiz .opt').first().click();
  // The only child in the lesson has answered, so the answer is shown at once.
  await kid.waitForSelector('.said.ok, .said.no');
  check('после ответа — верно или нет, в карточке урока', true);
  await kid.screenshot({ path: `${S}/r6-quiz.png` });
  await send({ type: 'teacher.quiz.finish' });

  // ---------- a phone, 390×844: the names in two columns, the strip in two rows
  const phone = await (
    await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  watch(phone, 'телефон');
  await phone.goto(`${BASE}/join?code=${code}`);
  await phone.waitForSelector('.names button');
  const two = await phone
    .locator('.names button')
    .evaluateAll((els) => els.slice(0, 2).map((e) => Math.round(e.getBoundingClientRect().x)));
  check('телефон: имена в два столбца', two[0] !== two[1], two.join(' / '));
  check('телефон: на шаге имён нет прокрутки вбок', (await overflow(phone)) <= 0);
  await phone.screenshot({ path: `${S}/r6-phone-names.png` });
  await phone.locator('.names button', { hasText: 'Каримова' }).click();
  await phone.waitForSelector('.choice');
  check('телефон: на шаге кода нет прокрутки вбок', (await overflow(phone)) <= 0);
  for (const key of who('Каримова').code) {
    await phone.locator('.choice').nth(lookup.codePics.indexOf(key)).click();
    await wait(150);
  }
  await phone.waitForSelector('button:has-text("Начать")', { timeout: 10000 });
  await phone.locator('button:has-text("Начать")').click();
  await phone.waitForSelector('[data-student-bar] button.hand');
  check('телефон: на уроке нет прокрутки вбок', (await overflow(phone)) <= 0);
  const phoneHand = await box(phone, 'button.hand');
  check('телефон: рука не меньше 56 px', phoneHand.height >= TAP);
  await phone.screenshot({ path: `${S}/r6-phone-lesson.png` });

  // ---------- the classroom PC joins: the class and the lesson over the card, no "Мои работы"
  if (pc) {
    await pc.waitForSelector('.names button', { timeout: 10000 });
    check('ПК класса: урок начался — список класса', true);
    await pc.locator('.names button', { hasText: 'Иванов' }).click();
    await pc.waitForSelector('.pair');
    check(
      'ПК класса: сверху «Класс 1А · урок»',
      (await pc.locator('.top .where').innerText()).startsWith('Класс 1А'),
    );
    await pc.screenshot({ path: `${S}/r6-kiosk-personal.png` });
    for (const key of who('Иванов').code) {
      await pc.locator('.choice').nth(lookup.codePics.indexOf(key)).click();
      await wait(150);
    }
    await pc.waitForSelector('[data-student-bar]', { timeout: 10000 });
    check('ПК класса: в уроке полоса ученика', true);
    check(
      'ПК класса: «Мои работы» только в браузере (H12)',
      (await pc.locator('button.filesbtn').count()) === 0,
    );
  }

  await send({ type: 'teacher.session.end' });
  await kid.waitForSelector('text=Урок закончился', { timeout: 8000 });
  check('конец урока — карточка «Урок закончился»', true);

  // ---------- the practice in a real program: the task beside the lesson, not on it
  const { session: s2 } = await json('POST', '/api/sessions', {
    classId: 'class-1a',
    lessonId: 'proba-dokument',
  });
  const joined = await json('POST', '/api/join', {
    sessionId: s2.id,
    studentId: who('Алиев').id,
    code: who('Алиев').code,
  });
  const doer = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  watch(doer, 'практика');
  await doer.goto(`${BASE}/health`);
  await doer.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [s2.id, joined.token],
  );
  await doer.goto(`${BASE}/s/${s2.id}`);
  await doer.locator('button:has-text("Начать")').click();
  await doer.waitForSelector('[data-student-bar]');
  await driver.evaluate((id) => {
    window.__ws2 = new WebSocket(`ws://${location.host}/ws?session=${id}&role=teacher`);
    return new Promise((r) => (window.__ws2.onopen = r));
  }, s2.id);
  await driver.evaluate(() =>
    window.__ws2.send(JSON.stringify({ v: 1, type: 'teacher.stage.set', index: 2 })),
  );
  await doer.waitForSelector('section.practice', { timeout: 8000 });
  await wait(500);
  const lessonBox = await box(doer, '.lessoncard');
  const taskBox = await box(doer, 'section.practice');
  check(
    'практика: карточка задания рядом с уроком, не на нём',
    taskBox.x >= lessonBox.x + lessonBox.width - 1,
    `урок до ${Math.round(lessonBox.x + lessonBox.width)}, задание с ${Math.round(taskBox.x)}`,
  );
  const slideTop = await doer.evaluate(() => {
    const slide = document.querySelector('.lessoncard .slide');
    const first = slide?.firstElementChild?.getBoundingClientRect();
    return first ? Math.round(first.top - slide.getBoundingClientRect().top) : null;
  });
  check('практика: верх длинного слайда виден', slideTop !== null && slideTop >= 0, `${slideTop}`);
  await doer.screenshot({ path: `${S}/r6-practice.png` });

  // ---------- "Мои работы" at home, on a phone
  const me = await json('GET', '/api/me');
  let cls = me.classes.find((c) => c.name === '5Д');
  if (!cls) cls = (await json('POST', '/api/classes', { name: '5Д', grade: 5 })).class;
  await json('POST', `/api/classes/${cls.id}/students`, {
    students: [{ lastName: 'Юсупов', firstName: 'Сардор' }],
  });
  const d5 = await json('GET', `/api/classes/${cls.id}`);
  const yus = d5.students.find((s) => s.lastName === 'Юсупов');
  const my = await (
    await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  watch(my, 'дома');
  await my.goto(`${BASE}/my`);
  await my.waitForSelector('input[aria-label="Код класса"]');
  check('дома: «Шаг 1 из 3»', (await my.locator('.kicker').innerText()).trim() === 'Шаг 1 из 3');
  await my.fill('input[aria-label="Код класса"]', d5.class.homeCode);
  await my.locator('button[type=submit]').click();
  await my.waitForSelector('.names button');
  check(
    'дома: «Шаг 2 из 3 · класс 5Д»',
    (await my.locator('.kicker').innerText()).trim() === 'Шаг 2 из 3 · класс 5Д',
  );
  await my.locator('.names button', { hasText: 'Юсупов' }).click();
  await my.waitForSelector('.digit');
  const digit = await box(my, '.digit');
  check('дома: цифры не меньше 56 px', digit.height >= TAP, `${Math.round(digit.height)}px`);
  for (const d of yus.code) await my.locator('.digit', { hasText: new RegExp(`^${d}$`) }).click();
  await my.waitForSelector('text=Юсупов Сардор · 5Д');
  check('дома: своя папка открылась', true);
  check('дома: нет прокрутки вбок', (await overflow(my)) <= 0);
  await my.screenshot({ path: `${S}/r6-my.png` });

  check('ни одного confirm()/prompt() браузера', native.length === 0, native.join('; '));
  check('без ошибок в консоли', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
