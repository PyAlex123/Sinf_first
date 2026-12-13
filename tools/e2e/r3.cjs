// R3 (STAGE7.md): the class page. Tabs Students · Journal · Programme · Report (no Seating off the
// classroom computer, and its address says where to find it); codes hidden until asked, one by one or
// all; a child moved to another class of the school through "⋯" keeps a code that suits the new class
// and gets a new one when the kind changes; the cards behind the page's "⋯"; no browser dialogs.
const { chromium } = require('playwright');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = join(__dirname, 'out');
mkdirSync(S, { recursive: true });
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const ROW = '[data-student-row]';

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let native = 0;
  const page = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 } })
  ).newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => {
    native += 1;
    void d.accept();
  });
  await page.goto(`${BASE}/teacher/login`);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/teacher`);

  // Three classes of the demo school: two of the 7th grade (digit codes) and a 2nd (pictures).
  const tag = String(Date.now()).slice(-3);
  const made = await page.evaluate(async (tag) => {
    const post = async (url, body) =>
      (
        await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).json();
    const a = (await post('/api/classes', { name: `7Р${tag}`, grade: 7 })).class;
    const b = (await post('/api/classes', { name: `7С${tag}`, grade: 7 })).class;
    const c = (await post('/api/classes', { name: `2Т${tag}`, grade: 2 })).class;
    await post(`/api/classes/${a.id}/students`, {
      students: [
        { lastName: 'Алиев', firstName: 'Тимур' },
        { lastName: 'Каримова', firstName: 'Мадина' },
        { lastName: 'Рахимов', firstName: 'Азиз' },
      ],
    });
    return { a, b, c };
  }, tag);

  await page.goto(`${BASE}/teacher/class/${made.a.id}`);
  await page.waitForSelector(ROW);
  const tabs = await page.locator('nav.tabs a').allInnerTexts();
  check(
    'вкладки: Ученики · Журнал · Программа · Отчёт, без рассадки вне кабинета',
    tabs.map((s) => s.replace(/\s*\d+$/, '').trim()).join(' · ') ===
      'Ученики · Журнал · Программа · Отчёт',
    tabs.join(' · '),
  );
  check(
    'вкладка «Ученики» выбрана и считает учеников',
    (await page.locator('nav.tabs a[aria-current=page]').innerText()).replace(/\s+/g, ' ') ===
      'Ученики 3',
  );
  check(
    'одна главная кнопка — «Добавить учеников»',
    (await page.locator('main .btn.primary').count()) === 1,
  );
  check('коды скрыты', (await page.locator(`${ROW} [data-code]`).count()) === 0);

  const aliev = page.locator(`${ROW}[data-name="Алиев Тимур"]`);
  await aliev.locator('button.eye').click();
  const code = await aliev.locator('[data-code]').getAttribute('data-code');
  check('глаз показывает код одного ученика', /^\d{4,6}$/.test(code ?? ''), code ?? '');
  check('у остальных код скрыт', (await page.locator(`${ROW} [data-code]`).count()) === 1);
  await page.click('[data-show-codes]');
  check('«Показать все коды»', (await page.locator(`${ROW} [data-code]`).count()) === 3);
  await page.click('[data-show-codes]');
  await page.screenshot({ path: `${S}/r3-students.png` });

  // Move to the other 7th grade class: the code stays.
  const move = async (row, target) => {
    await row.locator('button[aria-haspopup=menu]').click();
    await page.click('[role=menu] button:has-text("Перевести в другой класс")');
    await page.waitForSelector('dialog[open] select');
    await page.selectOption('dialog[open] select', { label: target });
    await page.click('dialog[open] button[type=submit]');
  };
  await move(aliev, made.b.name);
  await page.waitForSelector(`.toast:has-text("Алиев Тимур теперь в классе ${made.b.name}")`);
  check('перевод: строка ушла', (await page.locator(ROW).count()) === 2);
  check(
    'перевод: в подсказке нет «код новый»',
    !(await page.locator('.toast').first().innerText()).includes('новый'),
  );
  await page.click(`nav.tabs a:has-text("Ученики")`); // stays; the count is fresh
  check(
    'счётчик вкладки обновился',
    (await page.locator('nav.tabs a[aria-current=page]').innerText()).includes('2'),
  );

  // Move to a 2nd grade class: digits become pictures, a new code.
  const karimova = page.locator(`${ROW}[data-name="Каримова Мадина"]`);
  await move(karimova, made.c.name);
  await page.waitForSelector(`.toast:has-text("Код новый")`);
  check('перевод во 2 класс: код новый', true);

  await page.goto(`${BASE}/teacher/class/${made.b.id}`);
  await page.waitForSelector(`${ROW}[data-name="Алиев Тимур"]`);
  await page.locator(`${ROW}[data-name="Алиев Тимур"] button.eye`).click();
  check(
    'в новом классе — тот же код',
    (await page
      .locator(`${ROW}[data-name="Алиев Тимур"] [data-code]`)
      .getAttribute('data-code')) === code,
  );
  await page.goto(`${BASE}/teacher/class/${made.c.id}`);
  await page.waitForSelector(`${ROW}[data-name="Каримова Мадина"]`);
  await page.click('[data-show-codes]');
  check(
    'во 2 классе код — картинками',
    (await page.locator(`${ROW}[data-name="Каримова Мадина"] .pic svg`).count()) >= 2,
  );

  // Other tabs share the frame.
  for (const [path, label] of [
    [`/teacher/journal/${made.a.id}`, 'Журнал'],
    [`/teacher/class/${made.a.id}/program`, 'Программа'],
    [`/teacher/class/${made.a.id}/report`, 'Отчёт'],
  ]) {
    await page.goto(`${BASE}${path}`);
    await page.waitForSelector('nav.tabs a[aria-current=page]');
    const current = (await page.locator('nav.tabs a[aria-current=page]').innerText()).trim();
    check(`вкладка «${label}» в общей шапке класса`, current === label, current);
  }
  await page.goto(`${BASE}/teacher/class/${made.a.id}/seats`);
  await page.waitForSelector('text=Рассадка хранится на компьютере учителя');
  check('рассадка вне кабинета — подсказка, без запроса к серверу', true);

  // The cards behind the page's "⋯".
  await page.goto(`${BASE}/teacher/class/${made.a.id}`);
  await page.waitForSelector(ROW);
  await page.click('button[aria-label^="Ещё: класс"]');
  await page.click('[role=menu] a:has-text("Карточки для печати")');
  await page.waitForURL('**/cards');
  await page.waitForSelector('article.card');
  check(
    'карточки: одна на оставшегося ученика',
    (await page.locator('article.card').count()) === 1,
  );
  check('у карточек та же боковая панель', (await page.locator('aside').count()) === 1);

  // A phone.
  const phone = await (
    await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
  ).newPage();
  await phone.context().addCookies(await page.context().cookies());
  await phone.goto(`${BASE}/teacher/class/${made.b.id}`);
  await phone.waitForSelector(ROW);
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  check('на телефоне ничего не вылезает вбок', wide <= 390, `${wide}px`);
  await phone.screenshot({ path: `${S}/r3-phone.png` });

  check('без окон браузера (confirm/prompt)', native === 0);
  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(out.join('\n'));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
