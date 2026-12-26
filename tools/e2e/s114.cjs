// S1.14 (STAGE12.md, ADR-039): the child's screen from a browser — offered only in a practice held
// in a real program, by the child's own press; the teacher's tile gets the picture, "Я закончил"
// puts one into the gallery; "no", "stop" and the end of the practice are respected.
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

(async () => {
  // Chromium's own answer to "which screen?": a window with this title, without a person pressing.
  // A window, not headless: a headless Chromium has no screens to show (see tools/e2e/README.md).
  const browser = await chromium.launch({
    headless: false,
    executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
    args: ['--auto-select-tab-capture-source-by-title=Drawing'],
  });
  const errors = [];
  const open = async (who, context) => {
    const page = await (
      context ?? (await browser.newContext({ viewport: { width: 1366, height: 768 } }))
    ).newPage();
    page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()}`));
    return page;
  };

  const teacher = await open('учитель');
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');
  const { sessionId, tokens, practice } = await teacher.evaluate(async () => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const lesson = await json('GET', '/api/lessons/k10');
    const details = await json('GET', '/api/classes/class-1a');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'k10',
    });
    const tokens = [];
    for (const s of details.students.slice(0, 2)) {
      const body = { sessionId: session.id, studentId: s.id, code: s.code };
      tokens.push((await json('POST', '/api/join', body)).token);
    }
    return {
      sessionId: session.id,
      tokens,
      practice: lesson.stages.findIndex((x) => x.key === 'practice'),
    };
  });
  const child = async (token, who) => {
    const page = await open(who);
    await page.goto(`${BASE}/`);
    await page.evaluate(
      ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
      [sessionId, token],
    );
    await page.goto(`${BASE}/s/${sessionId}`);
    await page.locator('button:has-text("Начать")').first().click();
    return page;
  };
  const kid = await child(tokens[0], 'ученик');
  const other = await child(tokens[1], 'сосед');
  // What the child draws in: another page of the same browser, picked by its title.
  const drawing = await open('рисунок', kid.context());
  await drawing.setContent(
    '<title>Drawing</title><body style="margin:0;background:#c00"><div id="d" style="width:50vw;height:100vh;background:#06c"></div>',
  );

  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-view=screens]');
  check(
    'на теории экран показать не предлагают',
    (await kid.locator('[data-share]').count()) === 0,
  );

  const stage = (index) =>
    teacher.evaluate(
      ([id, i]) =>
        new Promise((resolve) => {
          const ws = new WebSocket(
            `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=teacher`,
          );
          ws.onopen = () => {
            ws.send(JSON.stringify({ v: 1, type: 'teacher.stage.set', index: i }));
            setTimeout(() => (ws.close(), resolve()), 200);
          };
        }),
      [sessionId, index],
    );
  await stage(practice);
  await kid.waitForSelector('[data-share=offer]');
  check(
    'на практике в Paint — предложение и что увидит учитель',
    /Учитель увидит твой экран/.test(await kid.locator('[data-share=offer]').innerText()),
  );
  await kid.screenshot({ path: `${S}/s114-offer.png` });
  await teacher.click('[data-view=screens]');
  await teacher.waitForFunction(() => document.querySelectorAll('[data-no-screen]').length === 2);
  check('у учителя на плитках «экран не передаётся»', true);

  // "Не показывать": a quiet button stays, nothing is asked again.
  await other.locator('[data-share-later]').click();
  await other.waitForSelector('[data-share=small]');
  check('«Не показывать» — остаётся тихая кнопка', true);

  // The browser's own "Cancel" is an answer too.
  await other.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = () =>
      Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await other.locator('[data-share-start]').click();
  await other.waitForSelector('[data-share=small] .said:text("Экран не показан")');
  check('ребёнок отказал браузеру — показа нет, снова не спрашивает', true);

  // ---------- the child agrees
  await kid.bringToFront();
  await kid.locator('[data-share-start]').click();
  await kid.waitForSelector('[data-share=on]', { timeout: 10000 });
  check('идёт показ: полоса «Учитель видит твой экран» и «Остановить»', true);
  await kid.screenshot({ path: `${S}/s114-on.png` });
  const thumb = teacher.locator('.tile img.thumb');
  await thumb.first().waitFor({ timeout: 10000 });
  const size = await thumb.first().evaluate((img) => [img.naturalWidth, img.src.length]);
  check(
    'на плитке учителя — экран ребёнка, 320 px и до 30 КБ',
    size[0] === 320 && size[1] < 41000,
    size.join(' / '),
  );
  check(
    'у соседа по-прежнему «экран не передаётся»',
    (await teacher.locator('[data-no-screen]').count()) === 1,
  );

  // Only a change is sent: a still screen is silent, a new drawing comes within one turn.
  const before = await thumb.first().getAttribute('src');
  await teacher.waitForTimeout(3600);
  check('экран не менялся — картинка та же', (await thumb.first().getAttribute('src')) === before);
  await drawing.evaluate(() => (document.getElementById('d').style.background = '#0a0'));
  await teacher.waitForFunction(
    (was) => document.querySelector('.tile img.thumb')?.src !== was,
    before,
    { timeout: 8000 },
  );
  check('ребёнок дорисовал — картинка сменилась', true);
  await teacher.screenshot({ path: `${S}/s114-teacher.png` });

  // ---------- "Я закончил" and the gallery
  await kid.locator('[data-share-done]').click();
  await kid.waitForSelector('[data-share-sent=yes]');
  check('«Я закончил» — «Снимок у учителя»', true);

  // ---------- stop
  await kid.locator('[data-share-stop]').click();
  await teacher.waitForFunction(() => !document.querySelector('.tile img.thumb'));
  check(
    '«Остановить» — картинка у учителя пропала',
    (await teacher.locator('[data-no-screen]').count()) === 2,
  );

  // ---------- shown again; the practice ends: one more picture, and the showing is over
  // The server takes one picture in five seconds.
  await kid.waitForTimeout(5200);
  await kid.locator('[data-share-start]').click();
  await kid.waitForSelector('[data-share=on]');
  await kid.waitForTimeout(500);
  const shot = kid.waitForResponse((r) => r.url().endsWith('/screenshots'));
  await stage(practice + 1);
  check('конец практики — снимок ушёл сам', (await shot).status() === 200);
  await kid.waitForSelector('[data-share]', { state: 'detached' });
  await teacher.waitForFunction(() => !document.querySelector('.tile img.thumb'));
  check('и показ кончился без нажатий', true);

  await teacher.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), sessionId);
  await teacher.goto(`${BASE}/teacher/session/${sessionId}/results`);
  await teacher
    .locator('dialog[open] [data-feedback-later]')
    .click({ timeout: 5000 })
    .catch(() => undefined);
  const shots = teacher.locator('img[src*="/api/screenshots/"]');
  await shots.first().waitFor();
  check('снимки в галерее итогов', (await shots.count()) >= 1, String(await shots.count()));
  await teacher.screenshot({ path: `${S}/s114-gallery.png`, fullPage: true });

  check('в консоли нет ошибок', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
