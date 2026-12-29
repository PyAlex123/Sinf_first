// Stage 13 (STAGE13.md): the author's lessons of nine grades. The grade and the quarter on «Уроки»;
// a lesson of the second engine with a child and the projector — the same step everywhere, «Внимание!»,
// a task solved inside the frame, its star at the teacher's and in the results; the HTML editor of
// grade 9 keeps the work between screens; the files of a lesson in «Мои работы» and at the teacher's;
// the training mail and the training internet of grade 6.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
require('node:fs').mkdirSync(S, { recursive: true });
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
/** The physical key of a Russian letter: the author's engine reads the key, not the character. */
const physicalKey = (letter) => {
  const at = 'йцукенгшщзхъфывапролджэячсмитьбю'.indexOf(letter.trim().toLowerCase());
  if (at < 0) return 'Space';
  const code = "qwertyuiop[]asdfghjkl;'zxcvbnm,."[at];
  const named = {
    '[': 'BracketLeft',
    ']': 'BracketRight',
    ';': 'Semicolon',
    "'": 'Quote',
    ',': 'Comma',
    '.': 'Period',
  };
  return named[code] ?? `Key${code.toUpperCase()}`;
};
/** The author's page inside the lesson: the frame with the engine, the mail, the internet. */
const inside = (page, part) => page.frames().find((f) => f.url().includes(part));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (page, who) => {
    page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()}`));
    page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  };
  const screen = { viewport: { width: 1366, height: 768 } };
  const teacher = await (await browser.newContext(screen)).newPage();
  watch(teacher, 'учитель');
  await teacher.goto(`${BASE}/teacher/login`);
  await require('./lib/prep.cjs').startAnyway(teacher);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');
  const api = (path) => teacher.evaluate(async (p) => (await fetch(p)).json(), path);
  const roster = (await api(`/api/classes/${(await api('/api/me')).classes[0].id}`)).students;

  // ---------- «Уроки»: класс и четверть
  await teacher.goto(`${BASE}/teacher/lessons`);
  await teacher.waitForSelector('.lcard');
  const chips = (label) => teacher.locator(`.pickers [aria-label="${label}"] button`);
  check(
    '«Уроки»: девять классов, открыт класс учителя',
    (await chips('Класс').allInnerTexts()).slice(0, 9).join() ===
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => `${g} класс`).join() &&
      (await chips('Класс').and(teacher.locator('[aria-pressed=true]')).innerText()) === '1 класс',
  );
  await chips('Класс').filter({ hasText: '8 класс' }).click();
  await chips('Четверть').filter({ hasText: 'III четверть' }).click();
  check(
    'урок 24 восьмого класса — в двух вариантах, оба с пометкой «проба»',
    (await teacher.locator('.lcard b').allInnerTexts()).filter((x) => x.includes('проба'))
      .length === 2,
    (await teacher.locator('.lcard b').allInnerTexts()).join(' | '),
  );
  await teacher.screenshot({ path: `${S}/u13-lessons.png` });
  await teacher.locator('.lcard a:has-text("Открыть")').first().click();
  await teacher.waitForSelector('.lesson-root');
  await teacher.locator('a:has-text("Назад")').first().click();
  await teacher.waitForSelector('.lcard');
  check(
    '«Назад» из урока — в ту же четверть',
    teacher.url().endsWith('course=8-klass-3-chetvert') &&
      (await teacher.locator('.lcard').count()) === 2,
    teacher.url(),
  );

  /** Starts a lesson and lets one child in; returns the child's page. */
  async function begin(course, lessonId) {
    await teacher.goto(`${BASE}/teacher/lessons?course=${course}`);
    await teacher
      .locator('.lcard', { has: teacher.locator(`[data-prep-mark="${lessonId}"]`) })
      .locator('button:has-text("Начать урок")')
      .click();
    await teacher.waitForURL('**/teacher/session/**');
    await teacher.waitForSelector('[data-view=lesson]');
    const code = (await teacher.locator('text=/Код урока: ?\\d{4}/').first().innerText()).match(
      /\d{4}/,
    )[0];
    const child = await (await browser.newContext(screen)).newPage();
    watch(child, `ученик ${lessonId}`);
    await child.goto(`${BASE}/join?code=${code}`);
    await child.waitForSelector('.names button');
    const lookup = await child.evaluate(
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
    await child.locator('.names button', { hasText: roster[0].lastName }).first().click();
    await child.waitForSelector('.choice');
    for (const key of roster[0].code) {
      await child.locator('.choice').nth(lookup.codePics.indexOf(key)).click();
      await child.waitForTimeout(120);
    }
    await child.locator('text=Начать').first().click();
    await child.waitForSelector('.lesson-root');
    return child;
  }
  const sessionId = () => new URL(teacher.url()).pathname.split('/')[3];
  async function toPractice() {
    for (let i = 0; i < 6; i++) {
      if (await teacher.locator('[data-view=tasks]').count()) return;
      await teacher.locator('[data-stage-skip]').click();
      await teacher.waitForTimeout(400);
    }
  }
  async function end() {
    const id = sessionId();
    await teacher.evaluate(
      (s) => fetch(`/api/sessions/${s}/end`, { method: 'POST' }).then((r) => r.status),
      id,
    );
    return id;
  }

  // ---------- 1 класс, урок 1: движок автора в рамке
  let child = await begin('1-klass-1-chetvert', '1-g1');
  const projector = await (await browser.newContext(screen)).newPage();
  watch(projector, 'проектор');
  await projector.context().addCookies(await teacher.context().cookies());
  await projector.goto(`${BASE}/present/${sessionId()}`);
  await child.waitForSelector('iframe[data-frame="0"]');
  await projector.waitForSelector('iframe[data-frame="0"]');
  await teacher.click('[data-view=lesson]');
  await teacher.click('[data-slide=next]');
  await child.waitForSelector('iframe[data-frame="1"]');
  await projector.waitForSelector('iframe[data-frame="1"]');
  check('учитель листает — та же «рамка» у ребёнка и на проекторе', true);

  await teacher.locator('button:has-text("Внимание")').first().click();
  await child.waitForSelector('.lock');
  check(
    '«Внимание!» закрывает рамку',
    await child.locator('iframe[data-frame]').evaluate((f) => f.inert),
  );
  await teacher.locator('button:has-text("Снять"), button:has-text("Продолжить")').first().click();
  await child.waitForSelector('.lock', { state: 'detached' });

  await toPractice();
  await child.waitForFunction(() => {
    const n = Number(document.querySelector('iframe[data-frame]')?.dataset.frame);
    return n >= 6;
  });
  // The board counts the tasks of the frame, and the child works on their own.
  check(
    'на практике — доска заданий автора',
    (await teacher.locator('[data-view=tasks]').getAttribute('aria-selected')) === 'true',
  );
  await teacher.screenshot({ path: `${S}/u13-board.png` });
  await teacher.locator('button:has-text("Пустить всех")').first().click();
  for (let i = 0; i < 12; i++) {
    const step = await child.locator('iframe[data-frame]').getAttribute('data-frame');
    if (step === '10') break;
    await child.locator('.nb.go2').click();
    await child.waitForTimeout(350);
  }
  await child.waitForSelector('iframe[data-frame="10"]');
  const typed = inside(child, '/frames/');
  // Between two words no key is lit for a moment.
  for (let idle = 0; idle < 12;) {
    const hot = typed.locator('.kb .hot');
    if (await hot.count()) {
      await child.keyboard.press(physicalKey(await hot.innerText()));
      idle = 0;
    } else idle++;
    await child.waitForTimeout(200);
  }
  await teacher.waitForTimeout(800);
  const star = await api(`/api/sessions/${sessionId()}/results`);
  const row = star.rows.find((r) => r.studentId === roster[0].id);
  check(
    '«Напечатай слово» внутри рамки решено — звёзды у учителя в итогах',
    (row?.trainerStars ?? 0) > 0,
    `звёзд: ${row?.trainerStars}`,
  );
  await child.screenshot({ path: `${S}/u13-child-frame.png` });
  await end();
  await projector.close();
  await child.context().close();

  // ---------- 9 класс, урок 64: редактор HTML не теряет работу
  child = await begin('9-klass-4-chetvert', '9-g64');
  await toPractice();
  await teacher.locator('button:has-text("Пустить всех")').first().click();
  for (let i = 0; i < 12; i++) {
    const editor = inside(child, '/frames/');
    if (await editor?.locator('.ide textarea').count()) break;
    await child.locator('.nb.go2').click();
    await child.waitForTimeout(400);
  }
  const editor = inside(child, '/frames/');
  const area = editor.locator('.ide textarea').first();
  const before = await area.inputValue();
  await area.click();
  await child.keyboard.press('Control+End');
  await child.keyboard.type('<!-- moya rabota -->');
  await child.waitForTimeout(500);
  await child.locator('.nb.go2').click();
  await child.waitForTimeout(500);
  await child.locator('.nb').first().click();
  await child.waitForTimeout(700);
  check(
    'редактор HTML: написанное не пропало после соседнего экрана',
    (await area.inputValue()).includes('moya rabota') && !before.includes('moya rabota'),
  );
  await child.reload();
  await child.locator('text=Начать').first().click();
  await child.waitForSelector('iframe[data-frame]');
  await child.waitForTimeout(1200);
  check(
    'и после обновления страницы',
    (await inside(child, '/frames/').locator('.ide textarea').first().inputValue()).includes(
      'moya rabota',
    ),
  );
  await child.screenshot({ path: `${S}/u13-editor.png` });
  await end();
  await child.context().close();

  // ---------- 5 класс, урок 8: файлы урока
  child = await begin('5-klass-1-chetvert', '5-g8');
  await child.locator('button:has-text("Мои работы")').click();
  await child.waitForSelector('.files');
  await child.waitForTimeout(500);
  const folder = await child.locator('.filesover').innerText();
  check(
    'файлы урока сами лежат в «Мои работы»',
    folder.includes('Bees.docx') && folder.includes('Proofread_Me.docx'),
  );
  await child.screenshot({ path: `${S}/u13-files-child.png` });
  await teacher.click('[data-view=lesson]');
  await teacher.locator('[data-files-toggle]').click();
  const [saved] = await Promise.all([
    teacher.waitForEvent('download'),
    teacher.locator('[data-lesson-files] a:has-text("Bees.docx")').click(),
  ]);
  check('учитель скачивает файл из урока', saved.suggestedFilename() === 'Bees.docx');
  await end();
  await child.context().close();

  // ---------- 6 класс, урок 31: учебная почта и интернет
  child = await begin('6-klass-4-chetvert', '6-g31');
  check('до практики учебных сайтов нет', (await child.locator('[data-site]').count()) === 0);
  await toPractice();
  await child.locator('[data-site*="pochta"]').click();
  await child.waitForSelector('[data-lesson-page*="pochta"]');
  await child.waitForTimeout(700);
  const mail = inside(child, 'uchebnaya-pochta');
  check(
    'учебная почта открыта на своём уроке',
    (await mail.locator('#les').inputValue()) === '31' &&
      (await mail.locator('main').innerText()) !== '',
  );
  await child.screenshot({ path: `${S}/u13-mail.png` });
  await child.locator('[data-site*="internet"]').click();
  await child.waitForSelector('[data-lesson-page*="internet"]');
  await child.waitForTimeout(500);
  const net = () => inside(child, 'uchebnyy-internet');
  await net().locator('input').first().fill('киты');
  await child.keyboard.press('Enter');
  await child.waitForTimeout(600);
  const link = net().locator('a[href*="kity"]').first();
  check('учебный интернет: поиск находит страницы', (await link.count()) === 1);
  await link.click();
  await child.waitForTimeout(700);
  check(
    'страница открылась внутри урока, картинка на месте',
    /kity/.test(net().url()) &&
      (await net().evaluate(
        () =>
          document.images.length > 0 &&
          [...document.images].every((i) => i.complete && i.naturalWidth),
      )),
    net().url(),
  );
  await child.screenshot({ path: `${S}/u13-internet.png` });
  await child.locator('[data-lesson-page] button:has-text("Закрыть")').click();
  check('сайт закрыт — урок на месте', await child.locator('.lesson-root').isVisible());
  await end();

  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 5).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
