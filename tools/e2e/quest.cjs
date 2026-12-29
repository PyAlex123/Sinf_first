// The hand-check map (`pnpm quest`): notes, screenshots, marks and the way back, with its own
// server and an empty folder — the author's real notes are never touched.
//
//   node tools/e2e/quest.cjs [folder for pictures]
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const PORT = Number(process.env.PORT ?? 4177);
const BASE = `http://localhost:${PORT}`;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-'));
const OUT = process.argv[2];
let passed = 0;
let failed = 0;
function check(what, ok, extra = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${extra}`}`);
}

let server;
async function start() {
  server = spawn(process.execPath, [path.join(__dirname, '../quest/serve.mjs'), '--no-open'], {
    env: { ...process.env, QUEST_PORT: String(PORT), QUEST_DIR: DIR },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => server.stdout.once('data', resolve));
}
const stop = () =>
  new Promise((resolve) => {
    server.once('exit', resolve);
    server.kill();
  });
const notes = () =>
  fs.existsSync(path.join(DIR, 'notes'))
    ? fs.readdirSync(path.join(DIR, 'notes')).map((f) => ({
        file: path.join(DIR, 'notes', f),
        ...JSON.parse(fs.readFileSync(path.join(DIR, 'notes', f), 'utf8')),
      }))
    : [];
/** A request with any headers at all: a browser would not let a page set Host or Origin. */
const raw = (method, url, headers, body) =>
  new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    r.on('error', reject);
    r.end(body);
  });

(async () => {
  await start();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => void d.accept());
  const node = (id) => page.locator(`[data-mission="${id}"]`);
  const state = (id) => node(id).getAttribute('data-state');
  const shot = async (name) => OUT && page.screenshot({ path: path.join(OUT, `${name}.png`) });

  await page.goto(BASE);
  await node('camp-login').waitFor();
  const total = await page.locator('.node').count();
  check('every mission is on the map', total >= 50 && total <= 60, String(total));
  const overlaps = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.node')].map((n) => n.getBoundingClientRect());
    return b.some((x, i) =>
      b.some(
        (y, k) =>
          k > i &&
          x.left < y.right - 1 &&
          y.left < x.right - 1 &&
          x.top < y.bottom - 1 &&
          y.top < x.bottom - 1,
      ),
    );
  });
  check('missions do not lie on each other', !overlaps);
  await shot('map');

  // A mission that works.
  await node('camp-login').click();
  check(
    'the mission opens the page of the site',
    /^http:\/\/localhost:\d+\/teacher\/login$/.test(
      await page.locator('[data-open]').getAttribute('href'),
    ),
  );
  await page.locator('.steps input').first().check();
  await shot('mission');
  await page.locator('[data-ok]').click();
  await page.locator('#sheet-title', { hasText: 'Классы сеткой' }).waitFor();
  check('after "works" the next mission is open', true);
  check('the mission is marked', (await state('camp-login')) === 'ok');

  // A note with a pasted and a chosen screenshot.
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } });
  await page.locator('[data-write]').click();
  await page.locator('.noteform button[type="submit"]').click();
  check('an empty note is not written', notes().length === 0);
  await page.locator('.noteform textarea').fill('Кнопка <b>уезжает</b> вправо');
  await page.locator('.noteform label.blocker').click();
  await page.evaluate(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }));
      document.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    },
    [...png],
  );
  await page
    .locator('.noteform input[type="file"]')
    .setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
  await page.locator('.noteform figure').nth(1).waitFor();
  await shot('note-form');
  await page.locator('.noteform button[type="submit"]').click();
  await page.locator('article.note').waitFor();
  const [first] = notes();
  check(
    'the note is in the folder',
    first?.text === 'Кнопка <b>уезжает</b> вправо' && first.level === 'blocker',
  );
  check('with its date and the version', Boolean(first.at && first.commit));
  check(
    'both screenshots are files of the same bytes',
    first.shots.length === 2 &&
      first.shots.every((s) => fs.readFileSync(path.join(DIR, 'shots', s)).equals(png)),
  );
  check('words stay words, not markup', (await page.locator('article.note b').count()) === 0);
  check('after a find the way on is offered', await page.locator('[data-further]').isVisible());
  check('the map shows a find', (await state('camp-classes')) === 'note');
  await page.locator('article.note .shot').first().click();
  check('a screenshot opens large', await page.locator('#photo img').isVisible());
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('#sheet').waitFor({ state: 'hidden' });

  // A find of one's own; what is typed outlives an accident.
  await page.locator('#own').click();
  await page.locator('.noteform textarea').fill('Хочу тёмную тему');
  await page.reload();
  await page.locator('#own').click();
  check(
    'an unsaved text is still there after a reload',
    (await page.locator('.noteform textarea').inputValue()) === 'Хочу тёмную тему',
  );
  await page.locator('.noteform label.idea').click();
  await page.locator('.noteform select').selectOption('lesson');
  await page.locator('.noteform button[type="submit"]').click();
  await page.locator('[data-note]').nth(1).waitFor();
  check(
    'own find is written',
    notes().some((n) => n.mission === null && n.area === 'lesson' && n.level === 'idea'),
  );
  await shot('notes');
  const report = fs.readFileSync(path.join(DIR, 'report.md'), 'utf8');
  check(
    'the report lists both and the screenshots',
    report.includes('уезжает') && report.includes('тёмную') && report.includes(first.shots[0]),
  );

  // The server is restarted, and an answer comes into the folder as `git pull` would bring it.
  await stop();
  await page.locator('[data-copy]').click();
  await page.locator('#toast.bad:popover-open').waitFor();
  check(
    'a stopped map says so',
    (await page.locator('#toast').textContent()).includes('pnpm quest'),
  );
  const { file, ...rest } = first;
  fs.writeFileSync(
    file,
    JSON.stringify({ ...rest, status: 'fixed', answer: 'Кнопка на месте при 1366×768.' }),
  );
  await start();
  await page.reload();
  await node('camp-classes').waitFor();
  check('marks are kept', (await state('camp-login')) === 'ok');
  check('a fixed note asks to look again', (await state('camp-classes')) === 'recheck');
  check(
    'and it is the next step',
    (await node('camp-classes').getAttribute('class')).includes('here'),
  );
  await node('camp-classes').click();
  check('the answer is shown', (await page.locator('.answer').textContent()).includes('1366×768'));
  await shot('recheck');
  await page.locator('[data-reopen]').click();
  await page.locator('.noteform textarea').fill('Всё ещё уезжает');
  await page.locator('.noteform button[type="submit"]').click();
  await page.locator('article.note[data-status="open"]').waitFor();
  const again = notes().find((n) => n.mission === 'camp-classes');
  check(
    '"still wrong" opens it again, screenshots kept',
    again.status === 'open' && again.text === 'Всё ещё уезжает' && again.shots.length === 2,
  );
  fs.writeFileSync(file, JSON.stringify({ ...rest, status: 'fixed' }));
  await page.reload();
  await node('camp-classes').click();
  await page.locator('[data-confirm]').click();
  await page.locator('article.note[data-status="confirmed"]').waitFor();
  check('"now it is good" closes it', (await state('camp-classes')) === 'ok');

  // What must not be written.
  const own = { host: `localhost:${PORT}`, origin: BASE, 'x-quest': '1' };
  const mark = '{"state":"ok"}';
  const put = (headers) => raw('PUT', '/api/missions/camp-lang', headers, mark);
  check(
    'another site cannot write',
    (await put({ ...own, origin: 'http://evil.example' })) === 403,
  );
  check('nor a page without our header', (await put({ host: own.host, origin: BASE })) === 403);
  check('nor under another name', (await put({ ...own, host: 'evil.example' })) === 403);
  check('our own page can', (await put(own)) === 200);
  const shots = `/api/notes/${path.basename(file, '.json')}/shots`;
  check(
    'a fake picture is refused',
    (await raw('POST', shots, own, Buffer.from('<svg onload=alert(1)>'))) === 400,
  );
  check(
    'a picture over 8 MB is refused',
    (await raw('POST', shots, own, Buffer.concat([png, Buffer.alloc(9 << 20)])).catch(
      () => 413,
    )) === 413,
  );
  for (const url of [
    '/shots/..%2Fprogress.json',
    '/samples/..%2F.env',
    '/..%2F..%2Fpackage.json',
    '/samples/constructor',
  ])
    check(`no way out by ${url}`, (await raw('GET', url, own)) === 404);
  check('a sample file is given', (await raw('GET', '/samples/ktp.xlsx', own)) === 200);
  check('nothing extra is on the disk', fs.readdirSync(path.join(DIR, 'shots')).length === 2);

  // A file spoiled by a merge is reported, not overwritten.
  const progress = path.join(DIR, 'progress.json');
  const good = fs.readFileSync(progress);
  fs.writeFileSync(progress, '<<<<<<< HEAD');
  check(
    'a spoiled file is not written over',
    (await put(own)) === 500 && fs.readFileSync(progress, 'utf8') === '<<<<<<< HEAD',
  );
  fs.writeFileSync(progress, good);

  // Deleting takes the pictures too.
  await page.locator('article.note button', { hasText: 'Удалить' }).last().click();
  await page.locator('article.note').waitFor({ state: 'detached' });
  check(
    'a deleted note takes its pictures along',
    notes().length === 1 && fs.readdirSync(path.join(DIR, 'shots')).length === 0,
  );
  await page.keyboard.press('Escape');

  // Filters and a phone.
  await page.locator('#fast').check();
  check('the short route is fourteen missions', (await page.locator('.node').count()) === 14);
  await shot('fast');
  await page.locator('#fast').uncheck();
  await page.locator('#web').check();
  check(
    '"browser only" hides the PC and the server',
    (await page.locator('[data-mission^="room-"], [data-mission^="server-"]').count()) === 0,
  );
  await page.locator('#web').uncheck();
  const real = errors.filter((e) => !/Failed to load resource/.test(e));
  check('no errors on the page', real.length === 0, real.join('; '));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  check(
    'nothing sticks out on a phone',
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await shot('phone');
  await node('lesson-start').click();
  check(
    'nor in a mission',
    await page.evaluate(() => document.querySelector('#sheet').scrollWidth <= innerWidth),
  );
  await shot('phone-mission');
  await browser.close();
})()
  .catch((error) => {
    failed += 1;
    console.error(error);
  })
  .finally(async () => {
    await stop();
    fs.rmSync(DIR, { recursive: true, force: true });
    console.log(`${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
