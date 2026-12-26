// STAGE7 R7: календарь уроков, журнал и итоги урока в новом виде. Календарь — неделя по дням,
// проведённый урок ведёт в итоги, идущий — в сам урок; ‹ › и «Сегодня», фильтр по классу, адрес
// недели; итоги — путь «Календарь уроков › Итоги урока», название урока, четыре числа сверху;
// журнал — другой класс одним нажатием, удаление столбца и комментарий — своими окнами. Телефон
// 390×844 без прокрутки вбок; ни одного confirm()/prompt() браузера.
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

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const native = [];
  const watch = (page, who) => {
    page.on(
      'console',
      (m) =>
        m.type() === 'error' &&
        !/status of 404/.test(m.text()) &&
        errors.push(`${who}: ${m.text()}`),
    );
    page.on('dialog', (d) => {
      native.push(`${who}: ${d.message()}`);
      void d.dismiss();
    });
  };
  const overflow = (page) =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const teacher = await ctx.newPage();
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

  // A second class, so the class filters have something to choose.
  const me = await json('GET', '/api/me');
  if (!me.classes.some((c) => c.name === '2Б')) {
    await json('POST', '/api/classes', { name: '2Б', grade: 2 });
  }

  // Two lessons of 1А today: one held and finished, one going on.
  const held = (await json('POST', '/api/sessions', { classId: 'class-1a', lessonId: 'g10' }))
    .session;
  await json('POST', `/api/sessions/${held.id}/end`);
  const live = (await json('POST', '/api/sessions', { classId: 'class-1a', lessonId: 'g11' }))
    .session;

  // ---------- from the main page to the calendar
  await teacher.goto(`${BASE}/teacher`);
  await teacher.waitForSelector('[data-dash-calendar]');
  check('на главной — ссылка «Календарь уроков»', true);
  check(
    'в меню появился раздел «Календарь»',
    (await teacher.locator('nav a[href="/teacher/calendar"]').count()) >= 1,
  );
  await teacher.locator('[data-dash-calendar]').click();
  await teacher.waitForSelector('[data-calendar]');
  check(
    'заголовок — «Календарь уроков»',
    (await teacher.locator('h1').innerText()).trim() === 'Календарь уроков',
  );
  const today = teacher.locator('.day.today');
  check('сегодняшний день отмечен', (await today.count()) === 1);
  const heldTile = today.locator(`[data-calendar-lesson="${held.id}"]`);
  const liveTile = today.locator(`[data-calendar-lesson="${live.id}"]`);
  check(
    'проведённый урок — в сегодняшнем дне, ведёт в итоги',
    (await heldTile.count()) === 1 &&
      (await heldTile.getAttribute('href')).endsWith(`/teacher/session/${held.id}/results`),
  );
  check(
    'идущий урок — «Идёт сейчас», ведёт в сам урок',
    (await liveTile.innerText()).includes('Идёт сейчас') &&
      (await liveTile.getAttribute('href')) === `/teacher/session/${live.id}`,
  );
  check(
    'на плашке — класс и урок',
    (await heldTile.innerText()).includes('1А') &&
      (await heldTile.innerText()).includes('Предыдущий — последующий'),
  );
  check(
    'под заголовком — «2 урока за неделю»',
    (await teacher.locator('.head').innerText()).includes('2 урока за неделю'),
  );
  // The school's day is Tashkent's (UTC+5), and Sunday is shown only when something happened on
  // it: run on a Tashkent Sunday, the lesson just held is on the seventh day.
  const onSunday = new Date(Date.now() + 5 * 3_600_000).getUTCDay() === 0;
  check(
    onSunday ? 'неделя Пн–Вс: урок прошёл в воскресенье, семь дней' : 'неделя Пн–Сб: шесть дней',
    (await teacher.locator('[data-calendar] > .day').count()) === (onSunday ? 7 : 6),
  );
  check('нет прокрутки вбок', (await overflow(teacher)) <= 0);
  await teacher.screenshot({ path: `${S}/r7-calendar.png` });

  // ‹ › and "Today"; the week lives in the address.
  check(
    '«Сегодня» не нажимается на этой неделе',
    await teacher.locator('[data-week=today]').isDisabled(),
  );
  await teacher.locator('[data-week=prev]').click();
  await teacher.waitForURL(/\/teacher\/calendar\?week=\d{4}-\d{2}-\d{2}$/);
  await teacher.waitForSelector('text=На этой неделе уроков нет');
  check('прошлая неделя — пусто, неделя в адресе', true);
  await teacher.screenshot({ path: `${S}/r7-calendar-empty.png` });
  await teacher.goBack();
  await teacher.waitForSelector(`[data-calendar-lesson="${held.id}"]`);
  check('«Назад» браузера возвращает неделю', true);
  await teacher.locator('[data-week=next]').click();
  await teacher.waitForSelector('text=На этой неделе уроков нет');
  await teacher.locator('[data-week=today]').click();
  await teacher.waitForSelector(`[data-calendar-lesson="${held.id}"]`);
  check('«Сегодня» возвращает к этой неделе', teacher.url().endsWith('/teacher/calendar'));

  // The class filter.
  const chips = teacher.locator('.head [role=group][aria-label="Класс"] button');
  await chips.filter({ hasText: '2Б' }).click();
  await teacher.waitForSelector('text=На этой неделе уроков нет');
  await chips.filter({ hasText: '1А' }).click();
  await teacher.waitForSelector(`[data-calendar-lesson="${held.id}"]`);
  check('фильтр по классу: 2Б — пусто, 1А — уроки', true);
  await chips.filter({ hasText: 'Все' }).click();

  // ---------- the results of the lesson held
  await heldTile.click();
  await teacher.waitForURL(`**/teacher/session/${held.id}/results`);
  await teacher.waitForSelector('[data-results-stats]');
  check(
    'итоги: заголовок — название урока',
    (await teacher.locator('h1').innerText()).trim() === 'Предыдущий — последующий',
  );
  check(
    'итоги: путь «Календарь уроков › Итоги урока»',
    (await teacher.locator('.head a[href="/teacher/calendar"]').count()) === 1,
  );
  const stats = await teacher.locator('[data-results-stats]').innerText();
  check(
    'итоги: сверху «пришли на урок» и звёзды',
    /пришли на урок/.test(stats) && /звёзд/.test(stats),
  );
  check('итоги: таблица учеников на месте', (await teacher.locator('tbody tr').count()) > 0);
  await teacher.screenshot({ path: `${S}/r7-results.png` });
  await teacher.locator('.head a[href="/teacher/calendar"]').click();
  await teacher.waitForSelector(`[data-calendar-lesson="${live.id}"]`);
  await teacher.locator(`[data-calendar-lesson="${live.id}"]`).click();
  await teacher.waitForURL(`**/teacher/session/${live.id}`);
  check('идущий урок открывается из календаря', true);
  await json('POST', `/api/sessions/${live.id}/end`);

  // ---------- the journal: another class in one press, our own windows
  await teacher.goto(`${BASE}/teacher/journal/class-1a`);
  await teacher.waitForSelector('[data-cell="0:0"]');
  const journalChips = teacher.locator(
    '.head [role=group][aria-label="Журнал другого класса"] button',
  );
  await journalChips.filter({ hasText: '2Б' }).click();
  await teacher.waitForFunction(() => document.querySelector('h1')?.textContent?.includes('2Б'));
  check('журнал: другой класс одним нажатием', !teacher.url().endsWith('class-1a'));
  await journalChips.filter({ hasText: '1А' }).click();
  await teacher.waitForSelector('[data-cell="0:0"]');
  check('журнал: обратно в 1А', teacher.url().endsWith('/teacher/journal/class-1a'));
  await teacher.locator('button:has-text("Столбец без урока")').click();
  await teacher.fill('input[data-field=column-title]', 'Устный опрос');
  await teacher.locator('button:has-text("Добавить столбец")').click();
  await teacher.waitForSelector('th.day.manual');
  await teacher.locator('th.day.manual button.x').click();
  await teacher.waitForSelector('dialog.dialog[open]');
  check(
    'журнал: удаление столбца спрашивает своё окно',
    (await teacher.locator('dialog.dialog[open]').innerText()).includes('Устный опрос'),
  );
  await teacher.locator('dialog.dialog[open] .actions button:has-text("Удалить столбец")').click();
  await teacher.waitForSelector('th.day.manual', { state: 'detached' });
  check('журнал: столбец удалён', true);
  await teacher.screenshot({ path: `${S}/r7-journal.png` });

  // ---------- a phone: the days one under another
  const phone = await (
    await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  watch(phone, 'телефон');
  await phone.goto(`${BASE}/teacher/login`);
  await phone.fill('input[type=email]', 'demo@sinf.local');
  await phone.fill('input[type=password]', 'demo1234');
  await phone.click('button[type=submit]');
  await phone.waitForURL('**/teacher');
  await phone.goto(`${BASE}/teacher/calendar`);
  await phone.waitForSelector('[data-calendar]');
  check('телефон: календарь без прокрутки вбок', (await overflow(phone)) <= 0);
  const xs = await phone
    .locator('[data-calendar] > .day')
    .evaluateAll((els) => els.slice(0, 2).map((e) => Math.round(e.getBoundingClientRect().x)));
  check('телефон: дни один под другим', xs[0] === xs[1], xs.join(' / '));
  await phone.screenshot({ path: `${S}/r7-phone-calendar.png`, fullPage: true });

  check('ни одного confirm()/prompt() браузера', native.length === 0, native.join('; '));
  check('без ошибок в консоли', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
