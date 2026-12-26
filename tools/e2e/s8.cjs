// S8 (STAGE10.md): the warm-up of the waiting room — the child opens it by a button, the lit key
// pressed is a point and another key lights, a wrong key is a miss, Shift is nothing; the star
// caught with the mouse is a point and it moves, a press beside it is a miss; nothing of it is sent;
// the teacher starts the lesson and the game is gone. An older class has more keys and a clock.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const S = require('node:path').join(__dirname, 'out');
const out = [];
const check = (name, pass, extra = '') => {
  out.push(`${pass ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  require('node:fs').mkdirSync(S, { recursive: true });
  const browser = await chromium.launch();
  const errors = [];
  const teacher = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  teacher.on('console', (m) => m.type() === 'error' && errors.push(`учитель: ${m.text()}`));
  await teacher.goto(`${BASE}/teacher/login`);
  await teacher.fill('input[type=email]', 'demo@sinf.local');
  await teacher.fill('input[type=password]', 'demo1234');
  await teacher.click('button[type=submit]');
  await teacher.waitForSelector('[data-dashboard]');

  // The lesson opens in its waiting room.
  await teacher.locator('button:has-text("Начать урок")').first().click();
  await teacher.locator('dialog[open] [data-choice="start"]').click();
  await teacher.waitForURL('**/teacher/session/**');
  const sessionId = new URL(teacher.url()).pathname.split('/')[3];
  await teacher.locator('[data-lobby]').waitFor();
  const token = await teacher.evaluate(async (id) => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    const details = await json('GET', '/api/classes/class-1a');
    const s = details.students[0];
    return (await json('POST', '/api/join', { sessionId: id, studentId: s.id, code: s.code }))
      .token;
  }, sessionId);

  const kid = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  kid.on('console', (m) => m.type() === 'error' && errors.push(`ученик: ${m.text()}`));
  kid.on('pageerror', (e) => errors.push(`ученик: ${e.message}`));
  // What the child's page sends over its socket while the game is played.
  const sent = [];
  kid.on('websocket', (ws) => ws.on('framesent', (frame) => sent.push(String(frame.payload))));
  const chunks = [];
  kid.on('request', (r) => /Warmup-.*\.js/.test(r.url()) && chunks.push(r.url()));
  await kid.goto(`${BASE}/`);
  await kid.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [sessionId, token],
  );
  await kid.goto(`${BASE}/s/${sessionId}`);
  await kid.locator('button:has-text("Начать")').first().click();
  await kid.waitForSelector('[data-lobby-wait]');

  // ---------- the waiting room offers the warm-up; it is loaded only when asked for
  check('в зале ожидания — кнопка «Разминка»', await kid.locator('[data-warmup-open]').isVisible());
  check('игра не грузится, пока её не открыли', chunks.length === 0);
  await kid.locator('[data-warmup-open]').click();
  const game = kid.locator('[data-warmup]');
  await game.waitFor();
  check('по кнопке игра догружается своим куском', chunks.length === 1, chunks.join(' '));
  check('первому классу — уровень младших', (await game.getAttribute('data-level')) === '1');
  const before = sent.length;

  // ---------- "press the key that is lit"
  const lit = () => kid.locator('[data-warmup-keys]').getAttribute('data-lit');
  const points = async () =>
    Number(await kid.locator('[data-warmup-score]').getAttribute('data-warmup-score'));
  const streak = async () =>
    Number(await kid.locator('[data-warmup-streak]').getAttribute('data-warmup-streak'));
  const first = await lit();
  check(
    'одна клавиша горит, и она нарисована на клавиатуре',
    (await kid.locator('.key.on').count()) === 1 &&
      (await kid.locator(`.key.on[data-key="${first}"]`).count()) === 1,
    first,
  );
  check(
    'у младших цифры не загораются',
    (await kid.locator('.key.off[data-key="Digit1"]').count()) === 1 && !first.startsWith('Digit'),
  );
  await kid.screenshot({ path: `${S}/s8-keys.png` });
  await kid.keyboard.press(first);
  const second = await lit();
  check(
    'нажал горящую — очко, загорелась другая',
    (await points()) === 1 && second !== first,
    `${first} → ${second}`,
  );
  await kid.keyboard.press('ShiftLeft');
  await kid.keyboard.press('ArrowUp');
  check('Shift и стрелки ничего не стоят', (await points()) === 1 && (await streak()) === 1);
  const wrong = second === 'KeyM' ? 'KeyN' : 'KeyM';
  await kid.keyboard.press(wrong);
  check(
    'не та клавиша — ряд обнулён, красная клавиша, горит прежняя',
    (await streak()) === 0 &&
      (await points()) === 1 &&
      (await lit()) === second &&
      (await kid.locator(`.key.bad[data-key="${wrong}"]`).count()) === 1,
  );
  for (let i = 0; i < 5; i++) await kid.keyboard.press(await lit());
  check('пять подряд — шесть очков, ряд пять', (await points()) === 6 && (await streak()) === 5);
  check(
    'мышью нарисованную клавишу не нажать: разминка для клавиатуры',
    await kid.locator('.key.on').isDisabled(),
  );

  // ---------- "catch the star"
  await kid.locator('[data-warmup-game=mouse]').click();
  const star = kid.locator('[data-warmup-star]');
  await star.waitFor();
  check('у игры с мышью свой счёт', (await points()) === 0);
  const place = async () => {
    const box = await star.boundingBox();
    return `${Math.round(box.x)},${Math.round(box.y)}`;
  };
  const size = (await star.boundingBox()).width;
  check('звезда у младших большая', size >= 100, `${Math.round(size)} px`);
  const fieldBox = await kid.locator('[data-warmup-field]').boundingBox();
  const starBox = await star.boundingBox();
  check(
    'звезда целиком внутри поля',
    starBox.x >= fieldBox.x &&
      starBox.y >= fieldBox.y &&
      starBox.x + starBox.width <= fieldBox.x + fieldBox.width &&
      starBox.y + starBox.height <= fieldBox.y + fieldBox.height,
  );
  const was = await place();
  await star.click();
  check(
    'попал в звезду — очко, звезда в другом месте',
    (await points()) === 1 && (await place()) !== was,
  );
  // A press in a corner of the field, where the star never is.
  await kid.mouse.click(fieldBox.x + 6, fieldBox.y + 6);
  check(
    'мимо звезды — ряд обнулён, очки на месте',
    (await points()) === 1 && (await streak()) === 0,
  );
  for (let i = 0; i < 3; i++) await star.click();
  check('ещё три звезды — четыре очка', (await points()) === 4);
  await kid.screenshot({ path: `${S}/s8-mouse.png` });
  await wait(2600);
  check('у младших звезда не убегает: часов нет', (await points()) === 4 && (await streak()) === 3);

  // Nothing of the game leaves the computer.
  const told = sent
    .slice(before)
    .filter((text) => !/"type":"(student\.visibility|ping)"/.test(text));
  check('игра ничего не отправляет на сервер', told.length === 0, told.slice(0, 2).join(' '));

  // ---------- closed and opened again: from nought
  await kid.locator('[data-warmup-close]').click();
  await kid.waitForSelector('[data-warmup-open]');
  await kid.locator('[data-warmup-open]').click();
  await game.waitFor();
  check('открыл заново — очки с нуля: их нигде не хранят', (await points()) === 0);

  // ---------- the lesson starts: the game is gone by itself
  await teacher.locator('[data-lobby-start]').click();
  await game.waitFor({ state: 'detached' });
  await kid.waitForSelector('.play');
  check(
    'учитель начал урок — игра исчезла, открыт урок',
    (await kid.locator('[data-warmup]').count()) === 0,
  );
  await kid.keyboard.press('KeyF');
  await kid.keyboard.press('Space');
  check(
    'клавиши разминки больше не слушаются: урок на месте',
    (await kid.locator('.play').count()) === 1,
  );

  // ---------- an older class: more keys, a smaller star and a clock
  const older = await teacher.evaluate(async (first) => {
    const json = (m, u, b) =>
      fetch(u, {
        method: m,
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => r.json());
    await json('POST', `/api/sessions/${first}/end`);
    const made = await json('POST', '/api/classes', { name: '7Б', grade: 7 });
    const details = await json('POST', `/api/classes/${made.class.id}/students`, {
      students: [{ firstName: 'Анвар', lastName: 'Юсупов' }],
    });
    const { session } = await json('POST', '/api/sessions', {
      classId: made.class.id,
      lessonId: 'g10',
      lobby: true,
    });
    const s = details.students[0];
    const joined = await json('POST', '/api/join', {
      sessionId: session.id,
      studentId: s.id,
      code: s.code,
    });
    return { sessionId: session.id, token: joined.token };
  }, sessionId);
  const big = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  big.on('console', (m) => m.type() === 'error' && errors.push(`7 класс: ${m.text()}`));
  await big.goto(`${BASE}/`);
  await big.evaluate(
    ([id, tk]) => sessionStorage.setItem(`sinf.participant.${id}`, tk),
    [older.sessionId, older.token],
  );
  await big.goto(`${BASE}/s/${older.sessionId}`);
  await big.locator('button:has-text("Начать")').first().click();
  await big.locator('[data-warmup-open]').click();
  await big.locator('[data-warmup]').waitFor();
  check(
    'седьмому классу — уровень старших: горят и цифры, и знаки',
    (await big.locator('[data-warmup]').getAttribute('data-level')) === '3' &&
      (await big.locator('.key.off').count()) === 0,
  );
  const litBig = () => big.locator('[data-warmup-keys]').getAttribute('data-lit');
  const then = await litBig();
  await big.waitForFunction(
    (was) => document.querySelector('[data-warmup-keys]')?.getAttribute('data-lit') !== was,
    then,
    { timeout: 6000 },
  );
  check('у старших клавиша сама сменяется через пару секунд', (await litBig()) !== then);
  await big.locator('[data-warmup-game=mouse]').click();
  const small = (await big.locator('[data-warmup-star]').boundingBox()).width;
  check('звезда у старших маленькая', small <= 56, `${Math.round(small)} px`);
  await big.screenshot({ path: `${S}/s8-older.png` });

  check('в консоли нет ошибок', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  await browser.close();
})().catch((e) => {
  console.log(out.join('\n'));
  console.error(e);
  process.exit(1);
});
