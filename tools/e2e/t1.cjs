// T1–T3 (STAGE11.md): a lesson from a template — the template is downloaded for Excel and Word and
// uploaded back as it is; a teacher's own Word table with mistakes gives notes by row; the lesson
// is made and opens in the constructor.
const { chromium } = require('playwright');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = join(__dirname, 'out');
mkdirSync(S, { recursive: true });
const FIXTURES = join(__dirname, '../../apps/server/test/fixtures/lesson-template');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const page = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })
  ).newPage();
  // The junk file below is refused with 422 on purpose; the browser logs that by itself.
  page.on(
    'console',
    (m) => m.type() === 'error' && !m.text().includes('422') && errors.push(m.text()),
  );
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/teacher/login`);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-dashboard]');

  await page.goto(`${BASE}/teacher/lessons/mine`);
  await page.locator('[data-from-template]').click();
  await page.waitForSelector('[data-template-page]');
  check('«Мои уроки» → «Из шаблона Word / Excel» открывает страницу', true);

  // ---------- the template, downloaded and uploaded back as it is
  for (const format of ['xlsx', 'docx']) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator(`[data-template=${format}]`).click(),
    ]);
    const path = join(S, `t1-template.${format}`);
    await download.saveAs(path);
    check(
      `шаблон для ${format === 'xlsx' ? 'Excel' : 'Word'} скачивается`,
      download.suggestedFilename() === `Shablon-uroka.${format}`,
      download.suggestedFilename(),
    );
    await page.setInputFiles('[data-field=template-file]', path);
    await page.waitForSelector('[data-summary]');
    const summary = await page.locator('[data-summary]').innerText();
    check(
      `${format}: из шаблона — 5 этапов, 12 блоков, 45 минут, все готовы`,
      summary.includes('Этапов: 5, блоков: 12, минут: 45') && summary.includes('Все блоки готовы'),
      summary.replace(/\n/g, ' '),
    );
    check(
      `${format}: замечаний нет`,
      (await page.locator('[data-notes] .ok').count()) === 1 &&
        (await page.locator('[data-note]').count()) === 0,
    );
  }
  check(
    'в списке — блоки по этапам, с названием вида',
    (await page.locator('[data-stages] > li').count()) === 5 &&
      (await page.locator('[data-block-kind=task]').count()) === 5 &&
      (await page.locator('[data-block-kind=poll]').count()) === 3,
  );
  await page.screenshot({ path: `${S}/t1-template.png`, fullPage: true });

  // ---------- a teacher's own Word table: a cover table first, other columns, three mistakes
  await page.setInputFiles('[data-field=template-file]', join(FIXTURES, 'urok.docx'));
  await page.waitForSelector('[data-note]');
  check(
    'из двух таблиц файла взята таблица урока',
    (await page.locator('[data-field=table]').inputValue()) === '1',
  );
  const notes = await page.locator('[data-note]').allInnerTexts();
  check(
    'замечания называют строку и причину',
    notes.length === 4 &&
      notes[0].startsWith('Строка 3.') &&
      notes[0].includes('Актуализация знаний') &&
      notes[1].startsWith('Строка 5.') &&
      notes[1].includes('две пары') &&
      notes[2].startsWith('Строка 6.') &&
      notes[2].includes('Ребус') &&
      notes[3].includes('нет цели'),
    notes.map((n) => n.slice(0, 40)).join(' | '),
  );
  const summary = await page.locator('[data-summary]').innerText();
  check(
    'урок всё равно собран: 7 блоков, готовы 6',
    summary.includes('блоков: 7') && summary.includes('Готовы 6 из 7'),
  );
  check('название — из имени файла', (await page.inputValue('[data-field=title]')) === 'urok');
  await page.screenshot({ path: `${S}/t1-notes.png`, fullPage: true });

  // ---------- a file that is not one
  const junk = join(S, 't1-junk.docx');
  writeFileSync(junk, 'это не документ Word');
  await page.setInputFiles('[data-field=template-file]', junk);
  await page.waitForSelector('.notice, [role=alert]');
  check(
    'не тот файл — понятные слова, урока нет',
    (await page.locator('[data-template-page]').innerText()).includes('Файл не читается') &&
      (await page.locator('[data-summary]').count()) === 0,
  );

  // ---------- the lesson is made and opens in the constructor
  await page.setInputFiles('[data-field=template-file]', join(FIXTURES, 'urok.xlsx'));
  await page.waitForSelector('[data-summary]');
  await page.fill('[data-field=title]', 'Мышь: щелчок и перетаскивание');
  await page.locator('[data-create]').click();
  await page.waitForURL(/\/teacher\/lessons\/u-[0-9a-f]{32}\/edit$/);
  await page.waitForSelector('ol.blocks li');
  const stages = await page.locator('.stages button, [data-stage]').allInnerTexts();
  check(
    'урок открылся в конструкторе со своим названием',
    (await page.inputValue('[data-field=title]')) === 'Мышь: щелчок и перетаскивание',
    stages.slice(0, 6).join(' · ').replace(/\n/g, ' '),
  );
  check(
    'у готового урока нет подсказки «чего не хватает»',
    (await page.locator('[data-gaps]').count()) === 0,
  );
  await page.screenshot({ path: `${S}/t1-editor.png` });

  await browser.close();
  check('в консоли нет ошибок', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
