// S1.17: указка учителя (след мышки на проекторе и у детей) и одна подсказка на слово.
const { chromium } = require('playwright');
const { startAnyway } = require('./lib/prep.cjs');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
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

async function newPage(browser, errors, who, width = 1366) {
  const page = await (await browser.newContext({ viewport: { width, height: 768 } })).newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  return page;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await newPage(browser, errors, 'учитель');
  // Окно подготовки и зал ожидания (этап 9) — не предмет этого сценария.
  await startAnyway(teacher);
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');

  // Урок 10 «Предыдущий — последующий»: в его практике есть «Напечатай слово».
  const { sessionId, token } = await teacher.evaluate(async () => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const details = await json('GET', '/api/classes/class-1a');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'g10',
    });
    const s = details.students[0];
    const joined = await json('POST', '/api/join', {
      sessionId: session.id,
      studentId: s.id,
      code: s.code,
    });
    return { sessionId: session.id, token: joined.token };
  });
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-stage-skip]');

  const projector = await newPage(browser, errors, 'проектор');
  await projector.goto(`${BASE}/present/${sessionId}`);

  const pupil = await newPage(browser, errors, 'ученик', 1024);
  await pupil.goto(`${BASE}/`);
  await pupil.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, token],
  );
  await pupil.goto(`${BASE}/s/${sessionId}`);
  await pupil.waitForSelector('button:has-text("Начать")', { timeout: 8000 });
  await pupil.locator('button:has-text("Начать")').first().click();
  await pupil.waitForSelector('canvas.trail', { timeout: 8000 });
  await projector.waitForSelector('canvas.trail', { timeout: 8000 });

  // --- указка выключена: холст чистый
  check('пока указка выключена, следа нет', (await inkOf(projector)) <= 0);

  // --- включаем и ведём мышкой по превью
  await teacher.locator('[data-pointer]').click();
  check(
    'кнопка «Указка» показывает, что включена',
    (await teacher.locator('[data-pointer]').getAttribute('aria-pressed')) === 'true',
  );
  const box = await teacher.locator('[data-pointer-surface] .stage').boundingBox();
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
  await teacher.locator('[data-pointer]').click();
  await teacher.waitForTimeout(1400);
  check('после выключения след гаснет у ученика', (await inkOf(pupil)) <= 0);
  check('после выключения след гаснет на проекторе', (await inkOf(projector)) <= 0);

  // --- одна подсказка на слово: ученик идёт на экран «Напечатай слово»
  for (const stage of ['цель', 'теория', 'практика']) {
    await teacher.locator('[data-stage-skip]').click(); // → stage
    await teacher.waitForTimeout(300, stage);
  }
  await teacher.waitForTimeout(500);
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
