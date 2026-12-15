// Screens for a "before — after" gallery (STAGE7.md, R10). The same script runs against an old
// build and a new one, so it relies on addresses and the API, not on the markup of either: data
// is made through the API, every screen is opened by its address and photographed when the page
// is quiet. A screen the old build does not have comes out as whatever that address showed then.
//
//   node tools/e2e/shots.cjs <out dir>
//
// BASE (default http://127.0.0.1:3000). The server runs on the platform (no CLASSROOM_MODE) with
// SUPERADMIN_EMAIL=root@sinf.uz and SUPERADMIN_PASSWORD=root-pass-1234 for the admin's page.
const { chromium } = require('playwright');
const fs = require('node:fs');

const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const OUT = process.argv[2] ?? require('node:path').join(__dirname, 'out', 'shots');
fs.mkdirSync(OUT, { recursive: true });
const DESK = { width: 1366, height: 768 };
const PHONE = { width: 390, height: 844 };

(async () => {
  const browser = await chromium.launch();
  const made = [];

  async function snap(page, name, path) {
    if (path) await page.goto(`${BASE}${path}`);
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82 });
    made.push(name);
  }
  /** The child's "Start" opens the lesson full screen; both builds have it. */
  async function start(p) {
    await p
      .locator('button:has-text("Начать")')
      .first()
      .click({ timeout: 4000 })
      .catch(() => undefined);
  }
  async function signIn(ctx, email, password) {
    const page = await ctx.newPage();
    page.on('dialog', (d) => void d.dismiss());
    await page.goto(`${BASE}/teacher/login`);
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', password);
    await page.click('button[type=submit]');
    await page.waitForURL(`${BASE}/teacher`);
    return page;
  }
  const api = (page) => (method, url, body) =>
    page.evaluate(
      async ([m, u, b]) =>
        (
          await fetch(u, {
            method: m,
            headers: b ? { 'content-type': 'application/json' } : {},
            body: b ? JSON.stringify(b) : undefined,
          })
        ).json(),
      [method, url, body],
    );

  // ---------- signed out
  const guest = await (await browser.newContext({ viewport: DESK })).newPage();
  await snap(guest, '01-landing', '/');
  await snap(guest, '02-login', '/teacher/login');
  await snap(guest, '03-register', '/teacher/register');
  const guestPhone = await (await browser.newContext({ viewport: PHONE })).newPage();
  await snap(guestPhone, '04-phone-login', '/teacher/login');

  // ---------- the teacher's data
  const ctx = await browser.newContext({ viewport: DESK });
  const page = await signIn(ctx, 'demo@sinf.local', 'demo1234');
  const json = api(page);
  const me = await json('GET', '/api/me');
  const schoolId = me.schools[0]?.id;
  const details = await json('GET', '/api/classes/class-1a');
  const kids = details.students;
  const own = await json('POST', '/api/authored-lessons', {
    title: 'Мой урок: Клавиатура',
    grade: 1,
    topic: '',
    visibility: 'private',
    template: 'standard45',
  });
  const program = await json('POST', '/api/programs', { title: 'Информатика 1 класс', grade: 1 });
  await json('PUT', `/api/programs/${program.id}`, {
    title: program.title,
    grade: 1,
    visibility: 'private',
    items: [
      ...['g10', 'g11', 'g12'].map((lessonId) => ({ lessonId, quarter: 1 })),
      ...['g13', 'g14', 'g15', 'g16'].map((lessonId) => ({ lessonId, quarter: 2 })),
    ],
    version: program.version,
  });
  await json('PUT', '/api/classes/class-1a/program', { programId: program.id });
  await json('POST', '/api/ktp', {
    classId: 'class-1a',
    title: 'Информатика, 1 класс',
    sourceFile: 'ktp-1a.xlsx',
    rows: ['Компьютер', 'Мышь', 'Клавиатура', 'Рисуем'].map((topic) => ({ topic })),
  });
  const lesson = async (lessonId, n, end) => {
    const { session } = await json('POST', '/api/sessions', { classId: 'class-1a', lessonId });
    const tokens = [];
    for (const s of kids.slice(0, n)) {
      const j = await json('POST', '/api/join', {
        sessionId: session.id,
        studentId: s.id,
        code: s.code,
      });
      tokens.push(j.token);
    }
    if (end) await json('POST', `/api/sessions/${session.id}/end`);
    return { id: session.id, tokens };
  };
  const held = [];
  for (const id of ['g10', 'g11', 'g12']) held.push(await lesson(id, 14, true));
  const live = await lesson('g13', 6, false);

  // ---------- the teacher's cabinet
  await snap(page, '05-dashboard', '/teacher');
  await snap(page, '06-classes', '/teacher/classes');
  await snap(page, '07-class', '/teacher/class/class-1a');
  await snap(page, '08-class-program', '/teacher/class/class-1a/program');
  await snap(page, '09-journal', '/teacher/journal/class-1a');
  await snap(page, '10-calendar', '/teacher/calendar');
  await snap(page, '11-results', `/teacher/session/${held[2].id}/results`);
  await snap(page, '12-lessons', '/teacher/lessons');
  await snap(page, '13-my-lessons', '/teacher/lessons/mine');
  await snap(page, '14-editor', `/teacher/lessons/${own.id}/edit`);
  await snap(page, '15-lesson', '/teacher/lesson/g14');
  await snap(page, '16-prep', '/teacher/lesson/g14/prep?class=class-1a');
  await snap(page, '17-programs', '/teacher/programs?class=class-1a');
  await snap(page, '18-library', '/teacher/library');
  await snap(page, '19-ktp', '/teacher/ktp');
  await snap(page, '20-help', '/teacher/help');
  await snap(page, '21-session', `/teacher/session/${live.id}`);
  const projector = await ctx.newPage();
  await snap(projector, '22-projector', `/present/${live.id}`);
  await projector.close();
  if (schoolId) await snap(page, '23-school', `/school/${schoolId}`);
  await snap(page, '24-cards', '/teacher/class/class-1a/cards');

  // ---------- the child
  const child = await (await browser.newContext({ viewport: DESK })).newPage();
  await child.goto(`${BASE}/join`);
  await snap(child, '25-join');
  await child.evaluate(
    ([id, token]) => sessionStorage.setItem(`sinf.participant.${id}`, token),
    [live.id, live.tokens[0]],
  );
  await snap(child, '26-student-start', `/s/${live.id}`);
  await start(child);
  await snap(child, '27-student-lesson');
  const childPhone = await (await browser.newContext({ viewport: PHONE })).newPage();
  await childPhone.goto(`${BASE}/join`);
  await childPhone.evaluate(
    ([id, token]) => sessionStorage.setItem(`sinf.participant.${id}`, token),
    [live.id, live.tokens[1]],
  );
  await childPhone.goto(`${BASE}/s/${live.id}`);
  await start(childPhone);
  await snap(childPhone, '28-phone-student-lesson');

  // ---------- the teacher on a phone
  const phone = await (await browser.newContext({ viewport: PHONE })).newPage();
  await phone.context().addCookies(await ctx.cookies());
  await snap(phone, '29-phone-dashboard', '/teacher');
  await snap(phone, '30-phone-class', '/teacher/class/class-1a');
  await snap(phone, '31-phone-programs', '/teacher/programs?class=class-1a');

  // ---------- the superadmin
  const rootCtx = await browser.newContext({ viewport: DESK });
  const root = await signIn(rootCtx, 'root@sinf.uz', 'root-pass-1234').catch(() => null);
  if (root) await snap(root, '32-admin', '/admin');

  await browser.close();
  console.log(`${made.length} снимков в ${OUT}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
