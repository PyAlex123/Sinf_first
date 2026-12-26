// Y1–Y4 (STAGE11.md): the plan of the year. The teacher sets the weekdays and the lessons of the
// year, opens the board, puts ready lessons into quarters by "+" and by dragging, types a topic in
// words, counts it as their own — the share that is not the state programme grows; moves a lesson
// across quarters; a second tab is told the plan changed. The table of the KTP, the home page and
// the calendar of lessons show the same plan; a day off saved in the school's calendar moves a date.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const flat = (text) => text.replace(/\s+/g, ' ').trim();

(async () => {
  require('node:fs').mkdirSync(S, { recursive: true });
  const browser = await chromium.launch();
  const errors = [];
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/teacher/login`);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-dashboard]');

  // The school year of today: the plan and the calendar are of it.
  const now = new Date();
  const start = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const year = `${start}-${start + 1}`;

  // ---------- The wizard: weekdays, lessons of the year
  await page.goto(`${BASE}/teacher/ktp`);
  await page.click('[data-build]');
  await page.waitForSelector('[data-year-plan-new]');
  await page.selectOption('[data-weekday="2"]', '1');
  const hours = () =>
    page
      .locator('[data-field=quarter-hours]')
      .evaluateAll((els) => els.map((e) => Number(e.value)));
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[data-field=quarter-hours]')].some((e) => Number(e.value) > 0),
  );
  const byCalendar = await hours();
  check(
    'выбран вторник — уроки по четвертям встали как дни в календаре',
    byCalendar.every((h) => h >= 4 && h <= 12) &&
      (await page.locator('[data-days]').innerText()).includes(byCalendar.join(' / ')),
    byCalendar.join(' / '),
  );
  await page.fill('[data-field=year-total]', '34');
  await page.locator('[data-field=year-total]').blur();
  const split = await hours();
  check(
    '«в год 34» раскладывается по четвертям, сумма 34',
    split.reduce((a, b) => a + b, 0) === 34 && split.every((h, i) => h >= byCalendar[i]),
    split.join(' / '),
  );
  await page.screenshot({ path: `${S}/y1-new.png` });
  await page.click('[data-create]');
  await page.waitForURL('**/build');
  await page.waitForSelector('[data-year-board]');
  const planId = new URL(page.url()).pathname.split('/')[3];

  // ---------- The board: "+", dragging, a topic in words
  await page.waitForSelector('[data-palette] [data-tile]');
  const tiles = await page.locator('[data-palette] [data-tile]').count();
  check('слева плитки готовых уроков госпрограммы этого класса', tiles === 7, String(tiles));
  await page.locator('[data-add=g10]').click();
  check(
    '«+» ставит урок в четверть его курса — вторую',
    (await page.locator('[data-quarter="2"] .placed[data-lesson=g10]').count()) === 1,
  );
  const drag = async (from, to) => {
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    await page.mouse.move(a.x + 20, a.y + 10);
    await page.mouse.down();
    await page.mouse.move(b.x + 40, b.y + 20, { steps: 10 });
    await page.mouse.up();
  };
  await drag(page.locator('[data-tile=g11]'), page.locator('[data-quarter="3"] .slots'));
  check(
    'плитка перетаскивается в третью четверть и получает дату',
    (await page.locator('[data-quarter="3"] .placed[data-lesson=g11]').count()) === 1 &&
      /\d/.test(await page.locator('[data-quarter="3"] .placed [data-date]').first().innerText()),
    await page.locator('[data-quarter="3"] .placed [data-date]').first().innerText(),
  );
  check(
    'урок, который уже в плане, в палитре помечен и второй раз не ставится',
    (await page.locator('[data-tile=g11]').innerText()).includes('уже в плане') &&
      (await page.locator('[data-add=g11]').isDisabled()),
  );
  await page.locator('[data-quarter="3"] [data-field=topic]').fill('Мой проект');
  await page.locator('[data-quarter="3"] [data-field=topic]').press('Enter');
  const project = page.locator('[data-quarter="3"] .placed', { hasText: 'Мой проект' });
  check(
    'тема словами становится плиткой «тема без урока»',
    (await project.innerText()).includes('тема без урока'),
  );
  check(
    'пока всё по госпрограмме — доля 0 %',
    (await page.locator('[data-share]').getAttribute('data-share')) === '0',
  );
  await project.locator('[data-group]').selectOption('own');
  await page.waitForSelector('[data-status=saved]');
  check(
    '«считать как своё» — доля не из госпрограммы: 1 из 34, 3 %',
    flat(await page.locator('[data-share]').innerText()).includes('1 из 34 · 3 %'),
    flat(await page.locator('[data-share]').innerText()),
  );
  await page.screenshot({ path: `${S}/y1-board.png`, fullPage: true });

  // ---------- Moving: down past the edge of a quarter goes into the next
  await project.locator('[data-down]').click();
  check(
    '↓ у последнего урока четверти переносит его в следующую',
    (await page.locator('[data-quarter="4"] .placed', { hasText: 'Мой проект' }).count()) === 1,
  );
  await page.locator('[data-quarter="4"] .placed [data-up]').click();
  await page.waitForSelector('[data-status=saved]');
  check(
    '↑ возвращает обратно, в конец третьей',
    (await page.locator('[data-quarter="3"] .placed').last().innerText()).includes('Мой проект'),
  );

  // ---------- Saved by itself: a reload brings the same board
  await page.reload();
  await page.waitForSelector('[data-year-board]');
  await page.waitForSelector('[data-quarter="3"] .placed');
  const after = await page
    .locator('.placed')
    .evaluateAll((els) =>
      els.map(
        (e) => `${e.closest('[data-quarter]').dataset.quarter}:${e.dataset.lesson || 'тема'}`,
      ),
    );
  check(
    'после перезагрузки доска та же',
    JSON.stringify(after) === '["2:g10","3:g11","3:тема"]',
    after.join(' '),
  );

  // ---------- Two tabs: the second is told the plan changed
  const second = await context.newPage();
  await second.goto(`${BASE}/teacher/ktp/${planId}/build`);
  await second.waitForSelector('[data-quarter="3"] .placed');
  await page.locator('[data-quarter="1"] [data-field=topic]').fill('Правила кабинета');
  await page.locator('[data-quarter="1"] [data-field=topic]').press('Enter');
  await page.waitForSelector('[data-status=saved]');
  await second.locator('[data-quarter="4"] [data-field=topic]').fill('Из второй вкладки');
  await second.locator('[data-quarter="4"] [data-field=topic]').press('Enter');
  await second.waitForSelector('[data-status=conflict]');
  check(
    'вторая вкладка не затирает первую: «План изменили в другой вкладке»',
    (await second.locator('.notice.warn').innerText()).includes('в другой вкладке'),
  );
  await second.close();

  // ---------- The table of the KTP shows the same plan with its dates
  await page.goto(`${BASE}/teacher/ktp/${planId}`);
  await page.waitForSelector('[data-changes]');
  const table = flat(await page.locator('table').innerText());
  check(
    'в таблице КТП те же уроки с датами',
    table.includes('Правила кабинета') &&
      table.includes('Мой проект') &&
      /\d{2}\.\d{2}\.\d{4}/.test(table),
  );
  check(
    'и доля «не из госпрограммы» вместо «изменено тем файла»',
    (await page.locator('[data-changes]').innerText()).includes('Не из госпрограммы 1 из 34'),
    flat(await page.locator('[data-changes]').innerText()),
  );
  check('из таблицы есть дорога на доску', (await page.locator('[data-board]').count()) === 1);

  // ---------- The home page takes the next lesson from the plan
  await page.goto(`${BASE}/teacher`);
  await page.waitForSelector('[data-dashboard]');
  const home = flat(await page.locator('[data-dashboard]').innerText());
  check(
    'главная предлагает следующий урок из плана года',
    home.includes('Информатика · 1А') && home.includes('Предыдущий — последующий'),
  );

  // ---------- The calendar of lessons shows what is ahead
  const planned = await page.evaluate(async (id) => {
    const plan = await (await fetch(`/api/ktp/${id}`)).json();
    return plan.items.map((i) => ({ topic: i.topic, date: i.date }));
  }, planId);
  const g11 = planned.find((p) => p.topic === 'До — после');
  await page.goto(`${BASE}/teacher/calendar?week=${g11.date}`);
  await page.waitForSelector('[data-calendar]');
  check(
    'в календаре уроков на дне урока — «по плану» с его номером и темой',
    flat(await page.locator(`[data-day="${g11.date}"]`).innerText()).includes('по плану') &&
      (await page.locator(`[data-day="${g11.date}"] [data-calendar-planned]`).innerText()).includes(
        'До — после',
      ),
    g11.date,
  );
  await page.screenshot({ path: `${S}/y1-calendar.png` });

  // ---------- A day off in the school's calendar moves the date
  const moved = await page.evaluate(
    async ([id, yr, day]) => {
      const cal = (await (await fetch(`/api/classes/class-1a/calendar/${yr}`)).json()).calendar;
      cal.daysOff = [...cal.daysOff, { from: day, to: day, name: 'Карантин' }];
      const saved = await fetch(`/api/schools/school-demo/calendar/${yr}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cal),
      });
      const plan = await (await fetch(`/api/ktp/${id}`)).json();
      return { status: saved.status, date: plan.items.find((i) => i.topic === 'До — после').date };
    },
    [planId, year, g11.date],
  );
  check(
    'день без уроков в календаре школы сдвигает урок на неделю',
    moved.status === 200 && moved.date > g11.date,
    `${g11.date} → ${moved.date}`,
  );
  await page.goto(`${BASE}/school/school-demo#calendar`);
  await page.waitForSelector('[data-school-calendar]');
  check(
    'на вкладке «Календарь» школы этот день виден',
    (
      await page.locator('[data-day-off] .name').evaluateAll((els) => els.map((e) => e.value))
    ).includes('Карантин'),
  );
  await page.screenshot({ path: `${S}/y1-school-calendar.png`, fullPage: true });

  const real = errors.filter((e) => !/Failed to load resource/.test(e));
  check('без ошибок в консоли', real.length === 0, real.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
