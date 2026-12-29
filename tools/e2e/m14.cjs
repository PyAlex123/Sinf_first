// Stage 14 (STAGE14.md): the author's simulators. The workshop's tab on «Уроки»; a hardware lesson
// with a child and the projector — slides, 3D, every task solved, the stars in the results,
// «Внимание!» over the frame; the shop's parts come into the next build; the free workshop and the
// way back; a computer without WebGL; the training Windows as a lesson and as a button on practice.
const { chromium } = require('playwright');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = join(__dirname, 'out');
require('node:fs').mkdirSync(S, { recursive: true });
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
/** `CHROME=…` runs a full browser: its headless mode draws 3D with the real video card. */
const launch = (args = []) =>
  chromium.launch(
    process.env.CHROME
      ? { executablePath: process.env.CHROME, args: ['--headless=new', ...args] }
      : { args },
  );
/**
 * A click at a place of the frame's own page. The player draws the frame smaller than it is, and the
 * hit test of Playwright does not reckon with that; the real mouse does.
 */
async function press(page, target) {
  const locator = target.first();
  await locator.waitFor();
  await locator.scrollIntoViewIfNeeded();
  const spot = await locator.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: innerWidth };
  });
  await clickAt(page, spot);
}
async function clickAt(page, { x, y, width }, options) {
  const box = await page.locator('iframe').last().boundingBox();
  const scale = box.width / width;
  await page.mouse.click(box.x + x * scale, box.y + y * scale, options);
}
const inside = (page, part) => page.frames().find((f) => f.url().includes(part));
const exact = (frame, selector, text) =>
  frame.locator(selector).filter({ has: frame.getByText(text, { exact: true }) });

(async () => {
  const { CLASSES } = await import(
    pathToFileURL(join(__dirname, '../../content-src/masterskaya-pk/lessons/data/index.js')).href
  );
  /** The author's tasks of a lesson, in the order of the frame's steps. */
  const tasksOf = (grade, number) =>
    CLASSES.find((c) => c.id === grade).lessons[number - 1].blocks.filter((b) => b.type !== 'rest');

  const browser = await launch();
  const weak = await launch(['--disable-3d-apis']);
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

  // ---------- «Уроки»: вкладка мастерской после четвертей
  await teacher.goto(`${BASE}/teacher/lessons`);
  await teacher.waitForSelector('.lcard');
  const chips = (label) => teacher.locator(`.pickers [aria-label="${label}"] button`);
  await chips('Класс').filter({ hasText: '9 класс' }).click();
  const quarters = await chips('Четверть').allInnerTexts();
  const pressed = () => chips('Четверть').and(teacher.locator('[aria-pressed=true]')).innerText();
  check(
    '«Мастерская ПК» — после четвертей и сама не открывается',
    quarters.at(-1).trim() === 'Мастерская ПК' && !(await pressed()).includes('Мастерская'),
    quarters.join(' | '),
  );
  await chips('Четверть').filter({ hasText: 'Мастерская ПК' }).click();
  await teacher.waitForTimeout(300);
  check('в 9 классе — девять занятий', (await teacher.locator('.lcard').count()) === 9);
  await teacher.screenshot({ path: `${S}/m14-lessons.png` });

  /** Starts a lesson and lets one child in; returns the child's page. */
  async function begin(course, lessonId, childBrowser = browser) {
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
    const child = await (await childBrowser.newContext(screen)).newPage();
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
  const letGo = () => teacher.locator('button:has-text("Пустить всех")').first().click();
  async function end(child) {
    await teacher.evaluate(
      (s) => fetch(`/api/sessions/${s}/end`, { method: 'POST' }).then((r) => r.status),
      sessionId(),
    );
    await child.context().close();
  }
  const starsOf = async () => {
    const { rows } = await api(`/api/sessions/${sessionId()}/results`);
    return rows.find((r) => r.studentId === roster[0].id)?.trainerStars ?? 0;
  };
  const at = (page, step) =>
    page.waitForSelector(`iframe[data-frame="${step}"]`, { timeout: 60000 });
  /** On to the next screen: the frame asks for it itself, and may be late. */
  async function onward(page, step) {
    const moved = () =>
      page.waitForSelector(`iframe[data-frame="${step + 1}"]`, { timeout: 3000 }).then(
        () => true,
        () => false,
      );
    if (await moved()) return;
    await page.locator('.nb.go2').click();
    await at(page, step + 1);
  }
  /** Moves the workshop's time on: an animation is nothing to wait for. */
  const later = (frame, seconds) =>
    frame.evaluate((s) => window.PCWorkshop.advance(s, 1 / 30, false), seconds);

  /** Does one task of the workshop as a child would, with the mouse. */
  async function solve(page, block) {
    const frame = inside(page, '/frames/pk.html');
    const ok = () =>
      press(
        page,
        frame.locator(
          '#l-sheet:not([hidden]) [data-ok], #l-card:not([hidden]) [data-ok]:not([hidden])',
        ),
      );
    if (block.type === 'explore') {
      for (const _ of block.items) {
        await press(page, frame.locator('[data-more]'));
        await later(frame, 0.4);
      }
    } else if (block.type === 'find') {
      for (const item of block.items) {
        await later(frame, 1.2);
        const spot = await frame.evaluate((id) => {
          const all = [];
          window.PCWorkshop.scene.traverse((o) => o.userData.target === id && all.push(o));
          const point = all[0].position.clone();
          all[0].updateWorldMatrix(true, false);
          return window.PCWorkshop.project(all[0].getWorldPosition(point));
        }, item.t);
        const width = await frame.evaluate(() => innerWidth);
        for (const [dx, dy] of [
          [0, 0],
          [0, 14],
          [0, -14],
          [25, 8],
          [-25, -8],
          [0, 30],
          [0, -30],
        ]) {
          await clickAt(page, { x: spot.x + dx, y: spot.y + dy, width });
          await page.waitForTimeout(80);
          if (/^Верно/.test(await frame.locator('#l-card h2').innerText())) break;
          await page.waitForTimeout(950);
        }
        await ok();
      }
      return;
    } else if (block.type === 'sort') {
      for (const [g, group] of block.groups.entries()) {
        for (const item of group.items) {
          await press(page, exact(frame, '.tag', item.text ?? item));
          await press(page, frame.locator(`.l-group[data-g="${g}"]`));
        }
      }
    } else if (block.type === 'match') {
      for (const i of block.pairs.keys()) {
        await press(page, frame.locator(`[data-l="${i}"]`));
        await press(page, frame.locator(`[data-r="${i}"]`));
      }
    } else if (block.type === 'choice') {
      const right = block.options[block.right ?? 0];
      await press(page, exact(frame, '.l-opt', right.text ?? right));
    } else throw new Error(`no solution for ${block.type}`);
    await ok();
  }

  // ---------- 4 класс, занятие 1: урок целиком
  let child = await begin('4-klass-pk', '4-pk1');
  const projector = await (await browser.newContext(screen)).newPage();
  watch(projector, 'проектор');
  await projector.context().addCookies(await teacher.context().cookies());
  await projector.goto(`${BASE}/present/${sessionId()}`);
  await child.waitForTimeout(700);
  await child.screenshot({ path: `${S}/m14-slide-1.png` });
  await teacher.click('[data-view=lesson]');
  for (const n of [2, 3]) {
    await teacher.click('[data-slide=next]');
    await child.waitForTimeout(500);
    await child.screenshot({ path: `${S}/m14-slide-${n}.png` });
  }
  await toPractice();
  await at(child, 0);
  await at(projector, 0);
  check('практика — та же мастерская у ребёнка и на проекторе', true);
  await child.waitForTimeout(1500);
  await child.screenshot({ path: `${S}/m14-explore.png` });
  await projector.screenshot({ path: `${S}/m14-projector.png` });

  await teacher.locator('button:has-text("Внимание")').first().click();
  await child.waitForSelector('.lock');
  check(
    '«Внимание!» закрывает мастерскую',
    await child.locator('iframe[data-frame]').evaluate((f) => f.inert),
  );
  await teacher.locator('button:has-text("Снять"), button:has-text("Продолжить")').first().click();
  await child.waitForSelector('.lock', { state: 'detached' });

  const first = tasksOf(4, 1);
  for (const [step, block] of first.entries()) {
    await at(child, step);
    await child.waitForTimeout(500);
    await solve(child, block);
    await child.screenshot({ path: `${S}/m14-task-${step}.png` });
    if (step === 1) await teacher.screenshot({ path: `${S}/m14-board.png` });
    await onward(child, step);
  }
  await at(child, first.length);
  await child.waitForTimeout(800);
  const stars = await starsOf();
  check('все задания занятия решены — звёзды у учителя в итогах', stars >= 10, `звёзд: ${stars}`);

  const shop = () => inside(child, '/frames/pk.html');
  check('после заданий — свободная мастерская', await shop().locator('#menu').isVisible());
  await child.screenshot({ path: `${S}/m14-free.png` });
  await child.locator('.nb').first().click();
  await at(child, first.length - 1);
  await child.waitForTimeout(500);
  check(
    'из мастерской — назад к последнему заданию',
    (await shop().locator('.l-opt').count()) === first.at(-1).options.length,
  );
  await end(child);
  await projector.close();

  // ---------- 6 класс, занятие 4: детали из магазина — в сборке
  child = await begin('6-klass-pk', '6-pk4');
  await toPractice();
  await letGo();
  const [ask, order] = tasksOf(6, 4);
  await at(child, 0);
  await child.waitForTimeout(500);
  await solve(child, ask);
  await onward(child, 0);
  await press(child, shop().locator('#l-sheet [data-ok]'));
  await child.waitForTimeout(800);
  await child.screenshot({ path: `${S}/m14-shop.png` });
  const cart = await shop().evaluate((o) => window.PCWorkshop.suggest(o), order.order);
  // Another case than the shop advises: the parts of the build must be the child's own.
  await press(child, shop().locator('[data-cat="case"]'));
  const cases = await shop()
    .locator('[data-item]')
    .evaluateAll((all) => all.map((e) => e.dataset.item));
  cart.case = cases[cases.indexOf(cart.case) + 1] ?? cases[1];
  for (const [cat, id] of Object.entries(cart)) {
    await press(child, shop().locator(`[data-cat="${cat}"]`));
    await press(child, shop().locator(`[data-item="${id}"]`));
    await child.waitForTimeout(450);
  }
  await press(child, shop().locator('#shop-go'));
  await press(child, shop().locator('#l-card [data-ok]'));
  await onward(child, 1);
  // Loaded anew: the parts must come from what the platform keeps, not from the page's memory.
  await child.reload();
  await child.locator('text=Начать').first().click();
  await at(child, 2);
  await child.waitForTimeout(1500);
  await press(
    child,
    shop().locator('#l-sheet:not([hidden]) [data-ok], #l-card:not([hidden]) [data-ok]'),
  );
  await child.waitForTimeout(500);
  const built = await shop().evaluate(() => window.PCWorkshop.state.cart);
  check(
    'купленные детали лежат в сборке и после обновления страницы',
    JSON.stringify(Object.entries(built).sort()) === JSON.stringify(Object.entries(cart).sort()),
  );
  await child.screenshot({ path: `${S}/m14-build.png` });
  await end(child);

  // ---------- Компьютер без WebGL
  child = await begin('5-klass-pk', '5-pk1', weak);
  await toPractice();
  await at(child, 0);
  await child.waitForTimeout(800);
  check(
    'без WebGL — понятное сообщение вместо чёрного экрана',
    (await shop().locator('body').innerText()).includes('мастерская не запустилась'),
  );
  await child.screenshot({ path: `${S}/m14-no-webgl.png` });
  await letGo();
  await child.waitForTimeout(500);
  for (let i = 0; i < 2; i++) {
    await child.locator('.nb.go2').click();
    await child.waitForTimeout(400);
  }
  check('учитель пустил дальше — урок идёт', await child.locator('iframe[data-frame="2"]').count());
  await end(child);

  // ---------- Учебная Windows: отдельный урок
  child = await begin('uchebnaya-windows', 'win-okna');
  await teacher.click('[data-view=lesson]');
  await teacher.click('[data-slide=next]');
  await at(child, 0);
  const win = () => inside(child, '/frames/windows.html');
  await win().waitForSelector('[data-q]');
  const right = await win().evaluate(() => window.eval('CUR.th[TI].q.ok'));
  await press(child, win().locator(`[data-q="${right}"]`));
  await child.screenshot({ path: `${S}/m14-win-theory.png` });
  // The questions of the theory are tasks too: the board is there before the practice.
  await teacher.locator('[data-stage-skip]').click();
  await child.waitForFunction(
    () => Number(document.querySelector('iframe[data-frame]')?.dataset.frame) >= 2,
  );
  await child.waitForTimeout(500);
  const icon = await win()
    .locator('#desk .it', { hasText: 'Этот компьютер' })
    .evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: innerWidth };
    });
  await clickAt(child, icon, { clickCount: 2 });
  await win().waitForSelector('.won');
  await child.waitForTimeout(500);
  await child.screenshot({ path: `${S}/m14-win-task.png` });
  const winStars = await starsOf();
  check('ответ на теории и задание Windows — четыре звезды', winStars === 4, `звёзд: ${winStars}`);
  await end(child);

  // ---------- Учебная Windows: кнопка на практике 2 класса, урок 33
  child = await begin('2-klass-4-chetvert', '2-g33');
  check('до практики кнопки нет', (await child.locator('[data-site]').count()) === 0);
  await toPractice();
  await child.locator('[data-site*="uchebnaya-windows"]').click();
  await child.waitForSelector('[data-lesson-page*="uchebnaya-windows"]');
  await child.waitForTimeout(800);
  const page = inside(child, 'pages/uchebnaya-windows.html');
  check(
    'кнопка на практике открывает свою тему',
    (await page.locator('body').innerText()).includes('Рабочий стол и окна'),
  );
  await child.screenshot({ path: `${S}/m14-win-page.png` });
  await child.locator('[data-lesson-page] button:has-text("Закрыть")').click();
  check('тренажёр закрыт — урок на месте', await child.locator('.lesson-root').isVisible());
  await end(child);

  // What the browser says by itself: there is no WebGL where it was turned off, and the author's
  // page may not take the keyboard before the child touches it.
  const own = /ученик 5-pk1: .*webgl|focus-without-user-activation/i;
  errors.splice(0, errors.length, ...errors.filter((e) => !own.test(e)));
  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 5).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
  await weak.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
