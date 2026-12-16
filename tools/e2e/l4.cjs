// L4 (STAGE9.md): the practice at a glance. Three children on the practice of «Радуга» (three typing
// tasks and nine Paint steps for everybody, seven harder and free steps): one has done nothing, one
// the typing and two steps, one every task for everybody. The teacher's «Задания» shows each task
// with its count and who stands at it — «Ждём», «Доп. задания», «Сделали всё»; the child sees their
// own strip grow with every «Сделал».
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const flat = (text) => text.replace(/\s+/g, ' ').trim();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 } })
  ).newPage();
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`учитель: ${m.text()}`));
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');
  const { sessionId, kids } = await teacher.evaluate(async () => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const details = await json('GET', '/api/classes/class-1a');
    const { session } = await json('POST', '/api/sessions', {
      classId: 'class-1a',
      lessonId: 'k10',
    });
    const kids = [];
    for (const last of ['Алиев', 'Каримова', 'Иванов']) {
      const s = details.students.find((x) => x.lastName === last);
      const j = await json('POST', '/api/join', {
        sessionId: session.id,
        studentId: s.id,
        code: s.code,
      });
      kids.push({ id: s.id, token: j.token });
    }
    return { sessionId: session.id, kids };
  });
  const pages = [];
  for (const [i, kid] of kids.entries()) {
    const p = await (
      await browser.newContext({ viewport: { width: 1366, height: 768 } })
    ).newPage();
    p.on('console', (m) => m.type() === 'error' && errors.push(`ученик ${i + 1}: ${m.text()}`));
    await p.goto(`${BASE}/join`);
    await p.evaluate(
      ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
      [sessionId, kid.token],
    );
    await p.goto(`${BASE}/s/${sessionId}`);
    await p.locator('button:has-text("Начать")').click();
    pages.push(p);
  }
  const [aliev, karimova, ivanov] = pages;
  /** A child's own socket: sends what the page would send. */
  const act = (page, token, messages) =>
    page.evaluate(
      async ([id, tk, list]) => {
        const ws = new WebSocket(
          `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=student&participant=${tk}`,
        );
        await new Promise((r) => (ws.onopen = r));
        for (const m of list) ws.send(JSON.stringify({ v: 1, ...m }));
        await new Promise((r) => setTimeout(r, 400));
        ws.close();
      },
      [sessionId, token, messages],
    );
  const typed = [9, 10, 11].map((index) => ({ type: 'student.screen.done', index, stars: 1 }));
  const steps = (from, to) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({
      type: 'student.step.done',
      index: from + i,
      done: true,
    }));
  const doneOf = (page) =>
    page.locator('[data-task-progress]').getAttribute('data-done').then(Number);

  await teacher.goto(`${BASE}/teacher/session/${sessionId}`);
  await teacher.waitForSelector('[data-topbar]');
  check(
    'на теории вкладки «Задания» нет — заданий на этом этапе нет',
    (await teacher.locator('[data-view="tasks"]').count()) === 0,
  );
  // To the practice, on its first Paint step (screen 13).
  await teacher.evaluate(async (id) => {
    const ws = new WebSocket(
      `${location.origin.replace('http', 'ws')}/ws?session=${id}&role=teacher`,
    );
    await new Promise((r) => (ws.onopen = r));
    ws.send(JSON.stringify({ v: 1, type: 'teacher.screen.set', index: 12 }));
    await new Promise((r) => setTimeout(r, 300));
    ws.close();
  }, sessionId);

  // ---------- The child's own strip
  const strip = aliev.locator('[data-task-progress]');
  await strip.waitFor();
  check(
    'у ученика на практике — полоса «Сделано 0 из 12»: двенадцать заданий для всех, семь — доп.',
    (await strip.innerText()).includes('Сделано 0 из 12') &&
      (await strip.locator('.pieces i').count()) === 19 &&
      (await strip.locator('.pieces i.more').count()) === 7,
    flat(await strip.innerText()),
  );
  await aliev.locator('button.did').click();
  await aliev.waitForFunction(
    () => document.querySelector('[data-task-progress]')?.getAttribute('data-done') === '1',
  );
  check(
    '«Сделал» — полоса выросла: «Сделано 1 из 12», кусочек этого шага закрашен',
    (await strip.innerText()).includes('Сделано 1 из 12') &&
      (await strip.locator('.pieces i.on').count()) === 1 &&
      (await strip.locator('.pieces i.on.here').count()) === 1,
  );
  // Aliev: the typing too. Karimova: every task for everybody. Ivanov: nothing, and a hand up.
  await act(aliev, kids[0].token, typed);
  await act(karimova, kids[1].token, [...typed, ...steps(12, 20)]);
  await aliev.waitForFunction(
    () => document.querySelector('[data-task-progress]')?.getAttribute('data-done') === '4',
  );
  await aliev.screenshot({ path: `${S}/l4-student.png` });
  await karimova.waitForFunction(
    () => document.querySelector('[data-task-progress]')?.getAttribute('data-done') === '12',
  );
  check(
    'всё для всех сделано — «Главное сделано! Ещё задания: 0 из 7»',
    (await karimova.locator('[data-task-progress]').innerText()).includes('Главное сделано') &&
      (await doneOf(karimova)) === 12,
    flat(await karimova.locator('[data-task-progress]').innerText()),
  );
  await act(ivanov, kids[2].token, [{ type: 'student.hand', up: true }]);

  // ---------- The teacher's board
  await teacher.locator('[data-view="tasks"]').click();
  const board = teacher.locator('[data-practice-board]');
  await board.waitFor();
  await teacher.waitForFunction(() =>
    /Иванов/.test(document.querySelector('[data-board-row="9"]')?.textContent ?? ''),
  );
  check(
    'у учителя на практике — вкладка «Задания» со счётом закончивших',
    /Задания\s*0\/3/.test(await teacher.locator('[data-view="tasks"]').innerText()),
    flat(await teacher.locator('[data-view="tasks"]').innerText()),
  );
  const typing = board.locator('[data-board-row="9"]');
  const first = board.locator('[data-board-row="12"]');
  const second = board.locator('[data-board-row="13"]');
  check(
    '«Ждём 2»: первое задание — 2 из 3, на нём Иванов; шаг 1 — 2 из 3; на шаге 2 — Алиев',
    /ждём\s*2/i.test(await board.locator('[data-board-waiting] h3').innerText()) &&
      /Задание 1/.test(await typing.innerText()) &&
      /2 из 3/.test(await typing.innerText()) &&
      /Иванов/.test(await typing.innerText()) &&
      /Шаг 1/.test(await first.innerText()) &&
      /2 из 3/.test(await first.innerText()) &&
      /1 из 3/.test(await second.innerText()) &&
      /Алиев/.test(await second.innerText()),
    `${flat(await typing.innerText())} | ${flat(await second.innerText())}`,
  );
  check(
    'у шага — его заголовок из урока, у задания — его вопрос',
    (await first.locator('.title').innerText()).includes('Paint') &&
      (await typing.locator('.title').innerText()).length > 5,
    `${await typing.locator('.title').innerText()} · ${await first.locator('.title').innerText()}`,
  );
  check(
    '«Доп. задания»: Каримова на первом из них',
    /Каримова/.test(await board.locator('[data-board-extra] [data-board-row="22"]').innerText()),
    flat(await board.locator('[data-board-extra] [data-board-row="22"]').innerText()),
  );
  check(
    '«Сделали всё — ждут»: пока никто; «Руки подняты 1» и рука у имени',
    (await board.locator('[data-board-finished]').innerText()).includes('Пока никто') &&
      (await board.locator('[data-board-hands]').innerText()).includes('1') &&
      (await board.locator('.chip.hand').count()) === 1,
  );
  await teacher.screenshot({ path: `${S}/l4-board.png` });

  // Live: the child does one more, the board follows.
  await act(aliev, kids[0].token, steps(13, 13));
  await teacher.waitForFunction(() =>
    /Алиев/.test(document.querySelector('[data-board-row="14"]')?.textContent ?? ''),
  );
  check('ученик сделал ещё шаг — на доске он уже у следующего', true);

  // Karimova does the rest: everything.
  await act(karimova, kids[1].token, steps(22, 28));
  await teacher.waitForFunction(() =>
    /Каримова/.test(document.querySelector('[data-board-finished]')?.textContent ?? ''),
  );
  check(
    'сделала всё — она в «Сделали всё — ждут», вкладка «Задания 1/3»',
    /1\/3/.test(await teacher.locator('[data-view="tasks"]').innerText()),
  );
  await karimova.waitForFunction(() =>
    document.querySelector('[data-task-progress]')?.textContent?.includes('Всё сделано'),
  );
  check('у неё самой — «Всё сделано, молодец!»', true);

  // A name opens the child's window.
  await board.locator('[data-board-finished] [data-board-child]').click();
  await wait(400);
  check(
    'имя на доске открывает окно ученика',
    (await teacher.locator('dialog[open]').count()) > 0 &&
      /Каримова/.test(await teacher.locator('dialog[open]').innerText()),
  );

  await teacher.evaluate((id) => fetch(`/api/sessions/${id}/end`, { method: 'POST' }), sessionId);
  check('ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
