// R9 (STAGE7.md): the way in, the school, the superadmin's area, the landing page. The teacher's
// sign-in pages share one frame — the dark-green half with what Sinf is and the form on the right;
// on a phone only the form with the Sinf mark. The school's tabs and the admin's four tabs keep
// their place in the address; removing a computer, revoking a licence and an update use our own
// dialog, never the browser's. The server runs on the platform (no CLASSROOM_MODE) with
// SUPERADMIN_EMAIL=root@sinf.uz and SUPERADMIN_PASSWORD=root-pass-1234.
const { chromium } = require('playwright');

const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const out = [];
const check = (name, ok, extra = '') =>
  out.push(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const native = [];
  const watch = (page, who) => {
    page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()}`));
    page.on('dialog', (d) => {
      native.push(`${who}: ${d.message()}`);
      void d.dismiss();
    });
  };

  // ---------- the way in, signed out
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  watch(page, 'учитель');
  await page.goto(`${BASE}/teacher/login`);
  await page.waitForSelector('input[type=password]');
  const side = page.locator('.auth .side');
  check(
    'вход: слева тёмно-зелёная половина «Платформа для уроков информатики» и три строки',
    (await side.isVisible()) &&
      (await side.innerText()).includes('Платформа для уроков информатики') &&
      (await side.locator('li').count()) === 3,
  );
  check(
    'вход: справа карточка формы, один заголовок, язык и «Назад»',
    (await page.locator('.auth .card form').count()) === 1 &&
      (await page.locator('h1').count()) === 1 &&
      (await page.locator('h1').innerText()) === 'Вход для учителя' &&
      (await page.locator('.auth .main [aria-label="Язык"], .auth .main .lang').count()) >= 1 &&
      (await page.locator('.auth a.back').getAttribute('href')) === '/',
  );
  await page.fill('input[type=password]', 'not-the-password');
  await page.click('button[type=submit]');
  await page.waitForSelector('.auth .card .notice');
  check(
    'неверный пароль — понятная строка в карточке',
    (await page.locator('.auth .card .notice').innerText()).length > 0,
    (await page.locator('.auth .card .notice').innerText()).replace(/\s+/g, ' '),
  );
  // The refused sign-in answers 401 on purpose; the browser logs that.
  errors.length = 0;
  await page.click('a:has-text("Зарегистрироваться")');
  await page.waitForURL('**/teacher/register**');
  await page.waitForSelector('input[autocomplete=name]');
  check(
    'регистрация — в той же рамке, ссылка «Войти»',
    (await page.locator('.auth .side').isVisible()) &&
      (await page.locator('.auth .card a:has-text("Войти")').count()) === 1,
  );
  await page.goto(`${BASE}/teacher/forgot`);
  await page.waitForSelector('input[type=email]');
  check(
    '«Забыли пароль?» — в той же рамке, «Назад» ведёт ко входу',
    (await page.locator('.auth .side').isVisible()) &&
      (await page.locator('.auth a.back').getAttribute('href')) === '/teacher/login',
  );
  await page.fill('input[type=email]', 'nobody@sinf.local');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-sent]');
  check('«Забыли пароль?» — письмо отправлено', true);

  const phone = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  watch(phone, 'телефон');
  await phone.goto(`${BASE}/teacher/login`);
  await phone.waitForSelector('input[type=password]');
  check(
    'телефон: только карточка со знаком Sinf сверху, без прокрутки вбок',
    !(await phone.locator('.auth .side').isVisible()) &&
      (await phone.locator('.auth .phone-brand').isVisible()) &&
      (await overflow(phone)) <= 0,
    `${await overflow(phone)}px`,
  );
  await phone.goto(`${BASE}/`);
  await phone.waitForSelector('h1');
  check('лендинг на телефоне без прокрутки вбок', (await overflow(phone)) <= 0);

  // ---------- the school, as its administrator
  await page.goto(`${BASE}/teacher/login`);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-dashboard]');
  const me = await page.evaluate(async () => (await fetch('/api/me')).json());
  const schoolId = me.schools[0].id;
  await page.evaluate(
    async (id) =>
      fetch(`/api/schools/${id}/devices`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'ПК-09', role: 'teacher', room: 'Кабинет 204' }),
      }),
    schoolId,
  );
  await page.goto(`${BASE}/school/${schoolId}`);
  await page.waitForSelector('[role=tablist] [data-tab=overview][aria-selected=true]');
  check(
    'школа: вкладки — общий список вкладок, обзор открыт',
    // Seven since stage 11: «Календарь» (the school year, ADR-033) joined the six.
    (await page.locator('[role=tablist] [role=tab]').count()) === 7 &&
      (await page.locator('[data-overview]').count()) === 1,
  );
  await page.locator('[data-tab=overview]').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForSelector('[data-tab=teachers][aria-selected=true]');
  check('школа: стрелка → следующая вкладка, адрес #teachers', page.url().endsWith('#teachers'));
  await page.locator('[data-tab=computers]').click();
  await page.waitForSelector('[data-device="ПК-09"]');
  await page.reload();
  await page.waitForSelector('[data-tab=computers][aria-selected=true]');
  check('школа: после перезагрузки открыты «Компьютеры»', true);
  await page.locator('[data-device="ПК-09"] button:has-text("Удалить")').click();
  await page.waitForSelector('dialog.dialog[open]');
  await page.locator('dialog.dialog[open] button:has-text("Удалить")').click();
  await page.waitForSelector('[data-device="ПК-09"]', { state: 'detached' });
  check('школа: компьютер удалён через своё окно', true);

  await page.goto(`${BASE}/teacher/class/class-1a/cards`);
  await page.waitForSelector('.card');
  const cardColours = await page.evaluate(() => {
    const card = document.querySelector('.card');
    const s = getComputedStyle(card);
    return `${s.backgroundColor} ${s.color}`;
  });
  check(
    'карточки: белая бумага и тёмные чернила (токены печати)',
    cardColours === 'rgb(255, 255, 255) rgb(16, 38, 31)',
    cardColours,
  );

  // ---------- the superadmin
  const root = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  watch(root, 'суперадмин');
  await root.goto(`${BASE}/teacher/login`);
  await root.fill('input[type=email]', 'root@sinf.uz');
  await root.fill('input[type=password]', 'root-pass-1234');
  await root.click('button[type=submit]');
  await root.waitForURL(`${BASE}/teacher`);
  await root.goto(`${BASE}/admin`);
  await root.waitForSelector('[data-tab=schools][aria-selected=true]');
  const tabs = await root.locator('[role=tablist] [role=tab]').allInnerTexts();
  check(
    'админка: вкладки «Школы · Заявки · Обновления · Жалобы»',
    tabs.map((t) => t.trim()).join(' · ') === 'Школы · Заявки · Обновления · Жалобы',
    tabs.join(' · '),
  );
  await root.locator('[data-tab=updates]').click();
  await root.waitForSelector('h2:has-text("Обновления Windows-приложения")');
  check(
    'админка: «Обновления» — своя вкладка, адрес #updates',
    root.url().endsWith('#updates') &&
      (await root.locator('h2:has-text("Создать школу")').count()) === 0,
  );
  await root.goto(`${BASE}/admin#pilots`);
  await root.waitForSelector('[data-tab=pilots][aria-selected=true]');
  check('админка: ссылка #pilots открывает «Заявки»', true);
  await root.goto(`${BASE}/admin`);
  const license = root.locator('[data-license="Demo School"]');
  await license.waitFor();
  await license.locator('button:has-text("Лицензия…")').click();
  await root.locator('button:has-text("Отозвать")').first().click();
  await root.waitForSelector('dialog.dialog[open]');
  await root.locator('dialog.dialog[open] button:has-text("Отмена")').click();
  await root.waitForSelector('dialog.dialog[open]', { state: 'detached' });
  check(
    'админка: «Отозвать» спрашивает своим окном, «Отмена» ничего не меняет',
    (await license.innerText()).includes('действует'),
  );

  check('ни одного окна браузера (confirm/prompt)', native.length === 0, native.join(' | '));
  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
  process.exit(out.some((l) => l.startsWith('❌')) ? 1 : 0);
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
