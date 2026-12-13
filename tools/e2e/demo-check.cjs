const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
require('node:fs').mkdirSync(S, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(`${BASE}/teacher/login`);
  await p.fill('input[type=email]', 'demo@sinf.local');
  await p.fill('input[type=password]', 'demo1234');
  await p.click('button[type=submit]');
  await p.waitForURL('**/teacher');
  await p.waitForSelector('[data-class-row]:has-text("1А")', { timeout: 10000 });
  console.log('✅ демо-учитель видит класс 1А');
  await p.click('[data-class-row]:has-text("1А")');
  await p.waitForSelector('h1:has-text("1А")');
  await p.waitForSelector('tbody tr');
  const rows = await p.locator('tbody tr').count();
  const pics = await p.locator('tbody tr .pic svg').count();
  console.log(`✅ в демо-классе ${rows} учеников, картинок кода ${pics}`);
  await p.screenshot({ path: `${S}/s22-class.png`, fullPage: false });
  await p.goto(`${BASE}/teacher/lessons`);
  await p.click('.lcard button:has-text("Начать урок") >> nth=0');
  await p.waitForURL('**/teacher/session/**');
  console.log('✅ урок демо-класса запускается');
  console.log(
    errors.filter((e) => !e.includes('status of 404')).length === 0
      ? '✅ ошибок в консоли нет'
      : `❌ ошибки: ${errors.slice(0, 2).join(' | ')}`,
  );
  await b.close();
})();
