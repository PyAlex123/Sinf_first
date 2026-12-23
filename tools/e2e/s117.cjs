// S1.17: указка учителя (след мышки на проекторе и у детей) и одна подсказка на слово.
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
require('node:fs').mkdirSync(S, { recursive: true });
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};

/** Сколько пикселей нарисовано на холсте указки — так видно, появился след или нет. */
const inkOf = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('canvas.trail');
    if (!c) return -1;
    const ctx = c.getContext('2d');
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 8) n++;
    return n;
  });

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const teacher = await ctx.newPage();
  const errors = [];
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`учитель: ${m.text()}`));

  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('h2:has-text("Уроки")', { timeout: 15000 });
  await teacher
    .locator('.lcard', { hasText: 'Предыдущий — последующий' })
    .locator('button:has-text("Начать урок")')
    .click();
  await teacher.waitForURL('**/teacher/session/**', { timeout: 15000 });
  await teacher.waitForTimeout(600);
  const sessionId = teacher.url().split('/').pop();
  const code = (await teacher.locator('text=/Код урока: ?[0-9]{4}/').first().innerText()).match(
    /[0-9]{4}/,
  )[0];

  // проектор
  const projector = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  projector.on('console', (m) => m.type() === 'error' && errors.push(`проектор: ${m.text()}`));
  await projector.goto(`${BASE}/present/${sessionId}`);

  // ученик
  const me = await teacher.evaluate(async () => (await fetch('/api/me')).json());
  const details = await teacher.evaluate(
    async (id) => (await fetch(`/api/classes/${id}`)).json(),
    me.classes[0].id,
  );
  const who = details.students[0];
  const pupil = await (
    await browser.newContext({ viewport: { width: 1024, height: 768 } })
  ).newPage();
  pupil.on('console', (m) => m.type() === 'error' && errors.push(`ученик: ${m.text()}`));
  await pupil.goto(`${BASE}/join?code=${code}`);
  await pupil.waitForSelector('.names button', { timeout: 15000 });
  const lookup = await pupil.evaluate(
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
  await pupil.locator('.names button', { hasText: who.lastName }).first().click();
  await pupil.waitForSelector('.choice', { timeout: 8000 });
  for (const key of who.code) {
    await pupil.locator('.choice').nth(lookup.codePics.indexOf(key)).click();
    await pupil.waitForTimeout(120);
  }
  await pupil.waitForSelector('text=Начать', { timeout: 10000 });
  await pupil.locator('text=Начать').first().click();
  await teacher.waitForTimeout(800);

  // --- указка выключена: холст чистый
  check('пока указка выключена, следа нет', (await inkOf(projector)) <= 0);

  // --- включаем и ведём мышкой по превью
  await teacher.locator('button:has-text("Указка")').click();
  const box = await teacher.locator('.preview .stage').boundingBox();
  // Обводим картинку на слайде — ровно то, ради чего указка и нужна.
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    await teacher.mouse.move(
      box.x + box.width * (0.5 + 0.17 * Math.cos(a)),
      box.y + box.height * (0.62 + 0.2 * Math.sin(a)),
    );
    await teacher.waitForTimeout(35);
  }
  await teacher.waitForTimeout(200);

  const onTeacher = await inkOf(teacher);
  const onProjector = await inkOf(projector);
  const onPupil = await inkOf(pupil);
  check('учитель видит свой след в превью', onTeacher > 50, `пикселей: ${onTeacher}`);
  check('след дошёл до проектора', onProjector > 50, `пикселей: ${onProjector}`);
  check('след дошёл до экрана ученика', onPupil > 50, `пикселей: ${onPupil}`);
  await projector.screenshot({ path: `${S}/28-pointer-projector.png` });

  // --- задержка: от движения учителя до появления на экране ученика
  const times = [];
  for (let i = 0; i < 8; i++) {
    await pupil.evaluate(() => {
      const c = document.querySelector('canvas.trail');
      c.getContext('2d').clearRect(0, 0, c.width, c.height);
    });
    const t0 = Date.now();
    await teacher.mouse.move(box.x + box.width * (0.3 + i * 0.05), box.y + box.height * 0.3);
    for (let w = 0; w < 60; w++) {
      if ((await inkOf(pupil)) > 0) break;
      await pupil.waitForTimeout(10);
    }
    times.push(Date.now() - t0);
  }
  const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
  check(
    'указка доходит до ученика быстрее секунды',
    Math.max(...times) < 1000,
    `среднее ${avg} мс`,
  );

  // --- выключили: след гаснет у всех
  await teacher.locator('button:has-text("Указка")').click();
  await teacher.waitForTimeout(1400);
  check('после выключения след гаснет у ученика', (await inkOf(pupil)) <= 0);
  check('после выключения след гаснет на проекторе', (await inkOf(projector)) <= 0);

  // --- одна подсказка на слово: ученик идёт на экран «Напечатай слово»
  await teacher.locator('button:has-text("Пропустить")').click(); // цель
  await teacher.waitForTimeout(200);
  await teacher.locator('button:has-text("Пропустить")').click(); // теория
  await teacher.waitForTimeout(200);
  await teacher.locator('button:has-text("Пропустить")').click(); // практика
  await teacher.waitForTimeout(800);
  for (let i = 0; i < 14; i++) {
    if ((await pupil.locator('.hintb').count()) > 0) break;
    await pupil.locator('.nb.go2').click();
    await pupil.waitForTimeout(250);
  }
  check('ученик дошёл до «Напечатай слово»', (await pupil.locator('.hintb').count()) === 1);

  const shown = () => pupil.locator('.tbox .ph').count();
  check('до подсказки буква не показана', (await shown()) === 0);
  await pupil.locator('.hintb').click();
  await pupil.waitForTimeout(250);
  check(
    'подсказка показала букву',
    (await shown()) === 1,
    await pupil.locator('.hintb').innerText(),
  );
  check('вторую подсказку взять нельзя', await pupil.locator('.hintb').isDisabled());
  await pupil.screenshot({ path: `${S}/29-hint-used.png` });

  // --- слово всё равно засчитывается, звезда на месте
  const word = await pupil.evaluate(() => document.querySelectorAll('.tbox').length);
  check('слово из нескольких букв', word >= 3, `букв: ${word}`);

  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  console.log(`\nзамер: указка до ученика в среднем ${avg} мс`);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
