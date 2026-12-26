// P1–P3 (STAGE11.md): a lesson from a presentation — the slides of a .pptx get their stages with
// reasons; the teacher changes a stage, leaves a slide out, makes a question and steps of slides,
// adds what is missing; the same presentation as PDF gives the slides their look; the lesson is
// made and opens in the constructor.
const { chromium } = require('playwright');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = join(__dirname, 'out');
mkdirSync(S, { recursive: true });
const FIXTURES = join(__dirname, '../../apps/server/test/fixtures/presentation');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const page = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/teacher/login`);
  await page.fill('input[type=email]', 'demo@sinf.local');
  await page.fill('input[type=password]', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-dashboard]');

  await page.goto(`${BASE}/teacher/lessons/mine`);
  await page.locator('[data-from-presentation]').click();
  await page.waitForSelector('[data-presentation-page]');
  check('«Мои уроки» → «Из презентации» открывает страницу', true);

  // ---------- the slides, their stages and why
  await page.setInputFiles('[data-field=pptx]', join(FIXTURES, 'urok.pptx'));
  await page.waitForSelector('[data-slide="10"]', { timeout: 20000 });
  const slide = (n) => page.locator(`[data-slide="${n}"]`);
  const stages = await page
    .locator('[data-slide]')
    .evaluateAll((els) => els.map((el) => el.dataset.stage));
  check(
    'десять слайдов разложены по этапам',
    stages.join(' ') ===
      'greeting goal theory theory theory practice practice reflection summary summary',
    stages.join(' '),
  );
  const why = (n) => slide(n).locator('[data-why]').innerText();
  check(
    'первый слайд — приветствие, причина названа',
    (await why(1)) === 'первый слайд презентации',
  );
  check('цель — по слову на слайде', (await why(2)) === 'на слайде слово «цель»', await why(2));
  check(
    'теория после практики продолжает практику',
    (await why(7)) === 'продолжает этап «Практика»',
    await why(7),
  );
  check(
    'предложения — только у похожих слайдов',
    (await slide(3).locator('[data-as]').count()) === 0 &&
      (await slide(4).locator('[data-as=question]').count()) === 1 &&
      (await slide(5).locator('[data-as=match]').count()) === 1 &&
      (await slide(6).locator('[data-as=order]').count()) === 1 &&
      (await slide(8).locator('[data-as=sentence]').count()) === 1,
  );
  check(
    'слайд-вопрос по умолчанию остаётся слайдом',
    (await slide(4).locator('[data-as=slide]').getAttribute('aria-pressed')) === 'true',
  );
  const summary = () => page.locator('[data-summary]').innerText();
  check(
    'из одних слайдов: нет закрепления, рефлексию предложено добавить',
    (await page.locator('[data-gap=practice]').count()) === 1 &&
      (await page.locator('[data-add=reflection]').isChecked()) &&
      (await page.locator('[data-add=goal]').count()) === 0,
  );
  await page.screenshot({ path: `${S}/p1-slides.png`, fullPage: true });

  // ---------- the teacher decides
  await slide(4).locator('[data-as=question]').click();
  await slide(4).locator('[data-right]').waitFor();
  check(
    'у вопроса — варианты со слайда и просьба отметить верный',
    (await slide(4).locator('[data-right] label').allInnerTexts()).join('|') ===
      'Пробел|Enter|Shift' && (await slide(4).locator('[data-right] .warn').count()) === 1,
  );
  await slide(4).locator('[data-right-option="1"]').check();
  check(
    'верный отмечен — предупреждение ушло',
    (await slide(4).locator('[data-right] .warn').count()) === 0,
  );
  await page.waitForSelector('[data-gap=practice]', { state: 'detached' });
  check('с вопросом закрепление в уроке есть', true);
  await slide(6).locator('[data-as=order]').click();
  await slide(8).locator('[data-as=sentence]').click();
  await page.waitForSelector('[data-add=reflection]', { state: 'detached' });
  check('слайд рефлексии стал «Закончи предложение» — добавлять светофор не нужно', true);
  check(
    'в уроке есть всё: цель, закрепление, рефлексия',
    (await page.locator('[data-missing] .ok').count()) === 1,
  );

  await slide(7).locator('[data-stage-select]').selectOption('theory');
  check('этап сменён вручную — причина «выбран вами»', (await why(7)) === 'этап выбран вами');
  await slide(10).locator('[data-take]').uncheck();
  check('слайд убран из урока: блоков 9', (await summary()).includes('блоков: 9'), await summary());
  await page.screenshot({ path: `${S}/p1-choices.png`, fullPage: true });

  // ---------- the look: the same presentation as PDF, and a PDF that is not it
  const wrong = join(S, 'p1-other.pdf');
  writeFileSync(
    wrong,
    '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
  );
  await page.setInputFiles('[data-field=pdf]', wrong);
  await page.waitForSelector('[data-pdf=mismatch]', { timeout: 20000 });
  check(
    'PDF с другим числом страниц не используется, и об этом сказано',
    (await page.locator('[data-pdf=mismatch]').innerText()).includes('страниц: 1'),
  );
  await page.setInputFiles('[data-field=pdf]', join(FIXTURES, 'urok.pdf'));
  await page.waitForSelector('[data-pdf=ok]', { timeout: 30000 });
  check('тот же файл в PDF подошёл', true);

  // ---------- the lesson
  await page.fill('[data-field=title]', 'Клавиатура из презентации');
  await page.locator('[data-create]').click();
  await page.waitForURL(/\/teacher\/lessons\/u-[0-9a-f]{32}\/edit$/, { timeout: 30000 });
  await page.waitForSelector('ol.blocks li');
  const lessonId = page.url().split('/').at(-2);
  const lesson = await page.evaluate(
    async (id) => (await fetch(`/api/authored-lessons/${id}`)).json(),
    lessonId,
  );
  const shape = lesson.doc.stages.map(
    (s) =>
      `${s.key}:${s.blocks.map((b) => (b.kind === 'task' ? b.task.type : b.kind === 'poll' ? b.mode : b.kind)).join(',')}`,
  );
  check(
    'урок создан: этапы и блоки — как решил учитель',
    shape.join(' ') ===
      'greeting:slide goal:slide theory:slide,question,slide,slide practice:order reflection:sentence summary:slide',
    shape.join(' '),
  );
  const blocks = lesson.doc.stages.flatMap((s) => s.blocks);
  const question = blocks.find((b) => b.kind === 'question');
  check(
    'у вопроса отмечен верный ответ',
    question.options.map((o) => `${o.text}${o.correct ? '*' : ''}`).join('|') ===
      'Пробел|Enter*|Shift',
  );
  const slides = blocks.filter((b) => b.kind === 'slide');
  check(
    'слайды — картинки страниц PDF, без текста',
    slides.length === 6 &&
      slides.every((b) => b.image && !b.title && !b.text && b.bullets.length === 0),
    `${slides.filter((b) => b.image).length} из ${slides.length}`,
  );
  check(
    'подсказки «чего не хватает» в конструкторе нет',
    (await page.locator('[data-gaps]').count()) === 0,
  );
  await page.locator('button:has-text("Просмотр")').first().click();
  await page.waitForSelector('.previewer');
  await page.screenshot({ path: `${S}/p1-preview.png` });
  check('в просмотре урок открывается', true);

  await browser.close();
  check('в консоли нет ошибок', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
