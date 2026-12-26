// S1.17 (ADR-040): the teacher's pointer — a fading trail on the projector and on the child's screen,
// over a slide and over a shown task, and nowhere while each child goes alone — and one hint per word.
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

/**
 * Where the trail's middle lies inside the thing it should circle (0..1 each way, 0.5 — its middle),
 * and how many pixels are drawn; null — none. The thing is found by its place in the slide.
 */
const ink = (scope, thing) =>
  scope.locator('main.stage').evaluateAll((all, thing) => {
    const stage = all.at(-1);
    const c = stage?.querySelector('canvas.trail');
    if (!c) return null;
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let [n, x, y] = [0, 0, 0];
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] <= 8) continue;
      n += 1;
      x += ((i - 3) / 4) % c.width;
      y += Math.floor((i - 3) / 4 / c.width);
    }
    if (!n) return null;
    const s = c.getBoundingClientRect();
    const r = [...stage.querySelectorAll(thing.css)][thing.nth].getBoundingClientRect();
    return {
      n,
      x: (s.left + (x / n / c.width) * s.width - r.left) / r.width,
      y: (s.top + (y / n / c.height) * s.height - r.top) / r.height,
    };
  }, thing);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (who, width = 1366) => {
    const page = await (await browser.newContext({ viewport: { width, height: 768 } })).newPage();
    page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()}`));
    page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
    return page;
  };
  const teacher = await open('учитель');
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');
  const { sessionId, token, practice, word } = await teacher.evaluate(async () => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const lesson = await json('GET', '/api/lessons/g10');
    const details = await json('GET', '/api/classes/class-1a');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'g10',
    });
    const s = details.students[0];
    const body = { sessionId: session.id, studentId: s.id, code: s.code };
    return {
      sessionId: session.id,
      token: (await json('POST', '/api/join', body)).token,
      practice: lesson.stages.findIndex((x) => x.key === 'practice'),
      word: lesson.screens.find((x) => x.kind === 'type').word,
    };
  });
  const projector = await open('проектор');
  await projector.goto(`${BASE}/present/${sessionId}`);
  // A narrower screen than the teacher's: the slide is laid out anew, the same picture is circled.
  const kid = await open('ученик', 1024);
  await kid.goto(`${BASE}/`);
  await kid.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, token],
  );
  await kid.goto(`${BASE}/s/${sessionId}`);
  await kid.locator('button:has-text("Начать")').first().click();
  await kid.waitForSelector('main.stage');
  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-slidebar] [data-pointer]');
  await projector.waitForSelector('main.stage');

  /** The teacher's mouse goes round inside the thing. */
  const circle = async (stage, thing) => {
    const box = await stage.locator(thing.css).nth(thing.nth).boundingBox();
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      await teacher.mouse.move(
        box.x + box.width * (0.5 + 0.3 * Math.cos(a)),
        box.y + box.height * (0.5 + 0.3 * Math.sin(a)),
      );
      await teacher.waitForTimeout(30);
    }
  };
  const near = (at) => !!at && Math.abs(at.x - 0.5) < 0.15 && Math.abs(at.y - 0.5) < 0.2;
  const say = (at) => (at ? `${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.n} px` : 'нет следа');
  // A picture of the first slide (the sun), and the third letter's box of the word.
  const PICTURE = { css: '.slide svg', nth: 1 };
  const LETTER = { css: '.tbox', nth: 2 };

  // ---------- over a slide
  const slide = teacher.locator('.player main.stage').first();
  await circle(slide, PICTURE);
  check(
    'указка выключена — следа нет нигде',
    !(await ink(kid, PICTURE)) && !(await ink(projector, PICTURE)),
  );
  await teacher.locator('[data-slidebar] [data-pointer]').click();
  await circle(slide, PICTURE);
  const [mine, wall, desk] = await Promise.all([
    ink(teacher, PICTURE),
    ink(projector, PICTURE),
    ink(kid, PICTURE),
  ]);
  check('учитель видит свой след', near(mine), say(mine));
  check('на проекторе обведена та же картинка', near(wall), say(wall));
  check('у ребёнка на узком экране — тоже она', near(desk), say(desk));
  await projector.screenshot({ path: `${S}/s117-projector.png` });
  await teacher.screenshot({ path: `${S}/s117-teacher.png` });

  await teacher.locator('[data-slidebar] [data-pointer]').click();
  await teacher.waitForTimeout(300);
  check(
    'выключили — след исчез у всех',
    !(await ink(kid, PICTURE)) && !(await ink(projector, PICTURE)),
  );

  // ---------- each child alone: nothing to point at; the pointer is in the window of a shown task
  await teacher.locator('[data-slidebar] [data-pointer]').click();
  await teacher.evaluate(
    ([id, index]) =>
      new Promise((resolve) => {
        const ws = new WebSocket(
          `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=teacher`,
        );
        ws.onopen = () => {
          ws.send(JSON.stringify({ v: 1, type: 'teacher.stage.set', index }));
          setTimeout(() => (ws.close(), resolve()), 200);
        };
      }),
    [sessionId, practice],
  );
  await teacher.waitForSelector('[data-practice-board]');
  await teacher.click('[data-view=lesson]');
  await teacher.waitForSelector('[data-slidebar][data-practising]');
  check(
    'на практике кнопки «Указка» нет: у каждого свой экран',
    (await teacher.locator('[data-pointer]').count()) === 0,
  );
  await teacher.click('[data-view=tasks]');
  await teacher.locator('[data-board-show]').first().click();
  const win = teacher.locator('dialog.taskshow');
  await win.locator('.tboxes').waitFor();
  await win.locator('[data-pointer]').click();
  await projector.locator('[data-task-shown]').waitFor();
  await circle(win.locator('main.stage'), LETTER);
  const shown = await ink(projector.locator('[data-task-shown]'), LETTER);
  check('в показе задания указка видна на проекторе', near(shown), say(shown));
  check('показ только на проекторе — у ребёнка следа нет', !(await ink(kid, LETTER)));
  await win.locator('[data-show-to=all]').click();
  await kid.locator('[data-task-shown] .tboxes').waitFor();
  await circle(win.locator('main.stage'), LETTER);
  const both = await ink(kid.locator('[data-task-shown]'), LETTER);
  check('«У всех» — указка видна и ребёнку', near(both), say(both));
  // The pointer does not take the mouse from the task.
  await win.locator('.hintb').click();
  check('с включённой указкой задание нажимается', await win.locator('.hintb').isDisabled());
  await kid.locator('[data-task-shown] .hintb:disabled').waitFor();
  check('взятая подсказка видна и в показе у ребёнка', true);
  await win.locator('[data-show-close]').click();
  await kid.locator('[data-task-shown]').waitFor({ state: 'detached' });

  // ---------- one hint per word
  const hint = kid.locator('.hintb');
  check('показ не потратил подсказку ребёнка', await hint.isEnabled());
  await hint.click();
  check(
    'подсказка — одна буква, первая',
    (await kid.locator('.tbox .ph').count()) === 1 &&
      (await kid.locator('.tbox .ph').innerText()) === [...word][0],
  );
  check(
    'второй нет: кнопка погасла, «Подсказка была»',
    (await hint.isDisabled()) && (await hint.innerText()).includes('Подсказка была'),
  );
  await kid.screenshot({ path: `${S}/s117-hint.png` });
  for (const ch of word) {
    await kid.evaluate(
      (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
      ch,
    );
  }
  await kid.locator('.win, button.go:has-text("Дальше")').first().waitFor();
  check(
    'слово с подсказкой сдано со звездой',
    (await kid.locator('.stars').first().innerText()).includes('1'),
  );

  check('в консоли нет ошибок', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
