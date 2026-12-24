import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  builtChanges,
  CalendarResponseSchema,
  ClassesOverviewResponseSchema,
  courseQuarter,
  defaultCalendar,
  ktpChangesOver,
  KtpListResponseSchema,
  KtpPlanSchema,
  type BuiltSlot,
  type KtpPlan,
} from '@sinf/shared';
import { DEMO } from '../src/db/seed.js';
import { loginTeacher, registerTeacher, testApp, type TestApp } from './helpers.js';

/** Stage 11, Y2: a plan of the year put together on the board. */

let t: TestApp;
let cookie: string;

beforeEach(async () => {
  t = await testApp();
  cookie = await loginTeacher(t.app);
});

afterEach(async () => {
  await t.close();
});

const YEAR = '2026-2027';
/** Tuesdays, one lesson. */
const WEEK = [{ weekday: 2, lessons: 1 }];

const post = (url: string, payload: unknown, as = cookie) =>
  t.app.inject({
    method: 'POST',
    url,
    headers: as ? { cookie: as } : {},
    payload: payload as Record<string, unknown>,
  });
const put = (url: string, payload: unknown, as = cookie) =>
  t.app.inject({
    method: 'PUT',
    url,
    headers: as ? { cookie: as } : {},
    payload: payload as Record<string, unknown>,
  });
const get = (url: string, as = cookie) =>
  t.app.inject({ method: 'GET', url, headers: { cookie: as } });

const lesson = (
  lessonId: string,
  topic: string,
  quarter: number,
  group: BuiltSlot['group'],
): BuiltSlot => ({
  id: null,
  quarter,
  lessonId,
  topic,
  group,
});
const topic = (text: string, quarter: number, group: BuiltSlot['group'] = 'gos'): BuiltSlot => ({
  id: null,
  quarter,
  lessonId: null,
  topic: text,
  group,
});

const create = async (extra: Record<string, unknown> = {}, as = cookie) =>
  post(
    '/api/ktp/built',
    {
      classId: DEMO.classId,
      title: 'Информатика, 1А',
      year: YEAR,
      hours: [2, 2, 3, 2],
      week: WEEK,
      ...extra,
    },
    as,
  );

/** The board as the page keeps it, ready to send back. */
const board = (plan: KtpPlan, slots: BuiltSlot[], change: Record<string, unknown> = {}) => ({
  version: plan.built?.version,
  title: plan.title,
  subject: plan.built?.subject,
  hours: plan.built?.hours,
  week: plan.built?.week,
  slots,
  ...change,
});
const slotsOf = (plan: KtpPlan): BuiltSlot[] =>
  plan.items.map((i) => ({
    id: i.id,
    quarter: i.quarter ?? 1,
    lessonId: i.lessonId,
    topic: i.topic,
    group: i.group ?? 'gos',
  }));

describe('the share that is not the state programme', () => {
  it('counts club and own lessons of the lessons of the year', () => {
    const slots = [
      { group: 'gos' },
      { group: 'krujok' },
      { group: 'own' },
      { group: 'gos' },
    ] as const;
    expect(builtChanges('gos', [2, 2, 3, 3], slots)).toEqual({ base: 10, changed: 2 });
    // More lessons on the board than hours in the year: the share is of what is there.
    expect(builtChanges('gos', [1, 0, 0, 0], slots)).toEqual({ base: 4, changed: 2 });
    // A club has hours of its own: nothing of the state programme is replaced.
    expect(builtChanges('krujok', [2, 2, 3, 3], slots)).toEqual({ base: 10, changed: 0 });
    expect(ktpChangesOver({ base: 10, changed: 3, allowedPercent: 30 })).toBe(false);
    expect(ktpChangesOver({ base: 10, changed: 4, allowedPercent: 30 })).toBe(true);
  });

  it('reads the quarter of an author course from its id', () => {
    expect(courseQuarter('1-klass-2-chetvert')).toBe(2);
    expect(courseQuarter('proba-praktiki')).toBeNull();
    expect(courseQuarter('5-klass-5-chetvert')).toBeNull();
  });
});

describe('a plan of the year', () => {
  it('is created empty, with the lesson days the calendar gives each quarter', async () => {
    const res = await create();
    expect(res.statusCode).toBe(200);
    const plan = KtpPlanSchema.parse(res.json());
    expect(plan).toMatchObject({ kind: 'built', rows: 0, items: [], title: 'Информатика, 1А' });
    expect(plan.built).toMatchObject({
      subject: 'gos',
      year: YEAR,
      hours: [2, 2, 3, 2],
      week: WEEK,
      version: 1,
      calendar: 'default',
    });
    // Tuesdays inside the usual quarters of 2026–2027; 8 December, a Tuesday, is a holiday.
    expect(plan.built?.days).toEqual([9, 5, 9, 8]);
    expect(plan.changes).toEqual({ base: 9, changed: 0, allowedPercent: 30 });
    const list = KtpListResponseSchema.parse((await get('/api/ktp')).json()).plans;
    expect(list).toEqual([expect.objectContaining({ id: plan.id, kind: 'built', rows: 0 })]);
  });

  it('keeps the board: quarters in order, dates from the calendar, the share counted', async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    const saved = await put(
      `/api/ktp/${plan.id}/built`,
      board(plan, [
        // Sent out of order: the plan goes quarter by quarter.
        lesson('k10', 'Радуга', 2, 'krujok'),
        lesson('g10', 'Предыдущий — последующий', 1, 'gos'),
        topic('Правила кабинета', 1),
        topic('Мой проект', 1, 'own'),
        lesson('g11', 'До — после', 2, 'gos'),
      ]),
    );
    expect(saved.statusCode).toBe(200);
    const next = KtpPlanSchema.parse(saved.json());
    expect(next.built?.version).toBe(2);
    expect(next.items.map((i) => [i.quarter, i.topic, i.group, i.date, i.number])).toEqual([
      [1, 'Предыдущий — последующий', 'gos', '2026-09-08', '1'],
      [1, 'Правила кабинета', 'gos', '2026-09-15', '2'],
      [1, 'Мой проект', 'own', '2026-09-22', '3'],
      [2, 'Радуга', 'krujok', '2026-11-17', '4'],
      [2, 'До — после', 'gos', '2026-11-24', '5'],
    ]);
    // The table and the Excel file show the day as teachers write it.
    expect(next.items[0]?.weekOrDate).toBe('08.09.2026');
    expect(next.items[0]?.lessonTitle).toMatch(/\S/);
    // Two of nine lessons of the year are not the state programme: 22 %, under 30.
    expect(next.changes).toEqual({ base: 9, changed: 2, allowedPercent: 30 });
    expect(ktpChangesOver(next.changes)).toBe(false);
  });

  it('keeps a lesson and its "done" when the board moves it, and drops what is taken off', async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    const first = KtpPlanSchema.parse(
      (
        await put(
          `/api/ktp/${plan.id}/built`,
          board(plan, [lesson('g10', 'А', 1, 'gos'), topic('Б', 1), topic('В', 2)]),
        )
      ).json(),
    );
    const a = first.items[0]!;
    const done = await t.app.inject({
      method: 'PATCH',
      url: `/api/ktp/${plan.id}/rows/${a.id}`,
      headers: { cookie },
      payload: { isDone: true },
    });
    expect(done.statusCode).toBe(200);

    // «А» moves to the third quarter, «Б» is taken off, a new topic comes.
    const moved = slotsOf(first)
      .filter((s) => s.topic !== 'Б')
      .map((s) => (s.topic === 'А' ? { ...s, quarter: 3 } : s));
    const second = KtpPlanSchema.parse(
      (await put(`/api/ktp/${plan.id}/built`, board(first, [...moved, topic('Г', 1)]))).json(),
    );
    expect(second.items.map((i) => [i.topic, i.quarter, i.isDone])).toEqual([
      ['Г', 1, false],
      ['В', 2, false],
      ['А', 3, true],
    ]);
    expect(second.items.find((i) => i.topic === 'А')?.id).toBe(a.id);
    expect(second.done).toBe(1);
  });

  it('refuses a stale board, a lesson that does not exist and a lesson twice', async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    const url = `/api/ktp/${plan.id}/built`;
    const first = KtpPlanSchema.parse((await put(url, board(plan, [topic('А', 1)]))).json());
    // The first tab saved; the second still has version 1.
    const stale = await put(url, board(plan, [topic('Б', 1)]));
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ error: 'version_conflict', details: { version: 2 } });

    const unknown = await put(url, board(first, [lesson('no-such-lesson', 'Нет', 1, 'gos')]));
    expect(unknown.statusCode).toBe(400);
    const twice = slotsOf(first);
    expect((await put(url, board(first, [...twice, ...twice]))).statusCode).toBe(400);
    expect((await put(url, board(first, [topic('А', 5)]))).statusCode).toBe(400);
    expect((await put(url, board(first, [], { hours: [1, 2, 3] }))).statusCode).toBe(400);
    // Nothing of that was kept.
    expect(
      KtpPlanSchema.parse((await get(`/api/ktp/${plan.id}`)).json()).items.map((i) => i.topic),
    ).toEqual(['А']);
  });

  it("is the teacher's own: another teacher neither sees nor saves it, nor plans a class of theirs", async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    const stranger = await registerTeacher(t.app, 'stranger@example.com');
    expect((await get(`/api/ktp/${plan.id}`, stranger)).statusCode).toBe(404);
    expect((await put(`/api/ktp/${plan.id}/built`, board(plan, []), stranger)).statusCode).toBe(
      404,
    );
    expect((await create({}, stranger)).statusCode).toBe(404);
    expect((await create({}, '')).statusCode).toBe(401);
  });

  it('follows the calendar of the school: a saved holiday moves the dates', async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    const url = `/api/ktp/${plan.id}/built`;
    await put(url, board(plan, [topic('А', 1), topic('Б', 1)]));
    const calendar = {
      ...defaultCalendar(YEAR),
      daysOff: [{ from: '2026-09-08', to: '2026-09-08', name: 'Карантин' }],
    };
    const saved = await put(`/api/schools/${DEMO.schoolId}/calendar/${YEAR}`, calendar);
    expect(saved.statusCode).toBe(200);
    const after = KtpPlanSchema.parse((await get(`/api/ktp/${plan.id}`)).json());
    expect(after.items.map((i) => i.date)).toEqual(['2026-09-15', '2026-09-22']);
    // The school's calendar has that one day off: a Tuesday less in the first quarter, and
    // 8 December is a school day again.
    expect(after.built).toMatchObject({ calendar: 'school', days: [8, 6, 9, 8] });
  });

  it('says where the class is by the plan from the counted dates', async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    await put(
      `/api/ktp/${plan.id}/built`,
      board(plan, [topic('А', 1), topic('Б', 1), topic('В', 2)]),
    );
    const { ktpPlan, ownPlan } = await import('../src/services/ktp.js');
    const view = (day: string) =>
      ktpPlan(
        t.database.db,
        t.app.ctx.content,
        ownPlan(t.database.db, DEMO.teacherId, plan.id),
        new Date(`${day}T12:00:00Z`),
      );
    expect(view('2026-09-01').planned).toBe(0);
    expect(view('2026-09-16').planned).toBe(2);
    expect(view('2026-12-01').planned).toBe(3);
  });

  it('a plan of a club has no share to watch', async () => {
    const plan = KtpPlanSchema.parse((await create({ subject: 'krujok' })).json());
    const saved = KtpPlanSchema.parse(
      (
        await put(
          `/api/ktp/${plan.id}/built`,
          board(plan, [lesson('k10', 'Радуга', 1, 'krujok'), topic('Своё', 1, 'own')]),
        )
      ).json(),
    );
    expect(saved.changes.changed).toBe(0);
  });

  it('an imported KTP cannot be saved as a board', async () => {
    const file = await post('/api/ktp', {
      classId: DEMO.classId,
      title: 'Из файла',
      rows: [{ topic: 'Тема 1' }],
    });
    const imported = KtpPlanSchema.parse(file.json());
    expect(imported).toMatchObject({ kind: 'file', built: null });
    expect(imported.items[0]).toMatchObject({ quarter: null, group: null, date: null });
    const res = await put(`/api/ktp/${imported.id}/built`, {
      version: 1,
      title: 'x',
      subject: 'gos',
      hours: [1, 1, 1, 1],
      week: WEEK,
      slots: [],
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'not_built' });
  });
});

describe('a plan of the year from an imported KTP', () => {
  const importFile = async (rows: { topic: string; weekOrDate?: string }[]) =>
    KtpPlanSchema.parse(
      (await post('/api/ktp', { classId: DEMO.classId, title: 'КТП из файла', rows })).json(),
    );

  it('puts each topic into the quarter of its date', async () => {
    const file = await importFile([
      { topic: 'Вводный урок', weekOrDate: '08.09.2026' },
      { topic: 'Без даты — с предыдущей' },
      { topic: 'Вторая четверть', weekOrDate: '17.11' },
      { topic: 'На каникулах — в следующую', weekOrDate: '05.01.2027' },
      { topic: 'После года — в четвёртую', weekOrDate: '10.06.2027' },
    ]);
    const plan = KtpPlanSchema.parse((await create({ fromPlanId: file.id })).json());
    expect(plan.items.map((i) => [i.topic, i.quarter, i.group])).toEqual([
      ['Вводный урок', 1, 'gos'],
      ['Без даты — с предыдущей', 1, 'gos'],
      ['Вторая четверть', 2, 'gos'],
      ['На каникулах — в следующую', 3, 'gos'],
      ['После года — в четвёртую', 4, 'gos'],
    ]);
    // The imported plan stays as it was.
    expect(KtpPlanSchema.parse((await get(`/api/ktp/${file.id}`)).json()).rows).toBe(5);
  });

  it('without dates fills the quarters in order by their hours, and keeps linked lessons', async () => {
    const file = await importFile(
      ['Один', 'Два', 'Три', 'Четыре', 'Пять', 'Шесть'].map((topic) => ({ topic })),
    );
    await t.app.inject({
      method: 'PATCH',
      url: `/api/ktp/${file.id}/rows/${file.items[1]!.id}`,
      headers: { cookie },
      payload: { lessonId: 'k10' },
    });
    const plan = KtpPlanSchema.parse(
      (await create({ fromPlanId: file.id, hours: [2, 1, 2, 9] })).json(),
    );
    expect(plan.items.map((i) => i.quarter)).toEqual([1, 1, 2, 3, 3, 4]);
    // A club lesson linked in the file counts as the club's.
    expect(plan.items[1]).toMatchObject({ lessonId: 'k10', group: 'krujok' });
    expect(plan.changes.changed).toBe(1);
  });

  it("takes only the teacher's own imported plan", async () => {
    const file = await importFile([{ topic: 'Тема' }]);
    const stranger = await registerTeacher(t.app, 'stranger@example.com');
    const own = await t.app.inject({
      method: 'POST',
      url: '/api/classes',
      headers: { cookie: stranger },
      payload: { name: '5Б', grade: 5 },
    });
    const classId = own.json<{ class: { id: string } }>().class.id;
    const res = await create({ classId, fromPlanId: file.id }, stranger);
    expect(res.statusCode).toBe(404);
  });
});

describe('the plan of the year elsewhere', () => {
  const overview = async () =>
    ClassesOverviewResponseSchema.parse((await get('/api/classes/overview')).json()).classes.find(
      (c) => c.id === DEMO.classId,
    );
  const calendar = async (from: string, to: string) =>
    CalendarResponseSchema.parse((await get(`/api/sessions?from=${from}&to=${to}`)).json());

  it('gives the home page its next lesson, before the programme of the class', async () => {
    // Without a plan the class goes by the state programme of its grade.
    expect(await overview()).toMatchObject({ source: 'state', plan: null });

    const plan = KtpPlanSchema.parse((await create()).json());
    const url = `/api/ktp/${plan.id}/built`;
    // A plan of topics in words has nothing to start: the state programme stays.
    const words = KtpPlanSchema.parse(
      (await put(url, board(plan, [topic('Правила кабинета', 1)]))).json(),
    );
    expect((await overview())?.source).toBe('state');

    const full = KtpPlanSchema.parse(
      (
        await put(
          url,
          board(words, [
            ...slotsOf(words),
            lesson('k10', 'Радуга', 1, 'krujok'),
            lesson('g10', 'Предыдущий — последующий', 2, 'gos'),
          ]),
        )
      ).json(),
    );
    expect(await overview()).toMatchObject({
      source: 'plan',
      plan: { id: plan.id, title: 'Информатика, 1А' },
      next: { lessonId: 'k10', number: 2, quarter: 1 },
      done: 0,
      total: 3,
    });

    // The club lesson is marked done: the next one is the lesson after it.
    const radar = full.items.find((i) => i.lessonId === 'k10')!;
    await t.app.inject({
      method: 'PATCH',
      url: `/api/ktp/${plan.id}/rows/${radar.id}`,
      headers: { cookie },
      payload: { isDone: true },
    });
    expect(await overview()).toMatchObject({
      source: 'plan',
      next: { lessonId: 'g10', number: 3, quarter: 2 },
      done: 1,
    });
  });

  it('shows the lessons ahead in the calendar of lessons, on their days', async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    const saved = KtpPlanSchema.parse(
      (
        await put(
          `/api/ktp/${plan.id}/built`,
          board(plan, [
            lesson('g10', 'Предыдущий — последующий', 1, 'gos'),
            topic('Правила кабинета', 1),
          ]),
        )
      ).json(),
    );
    const week = await calendar('2026-09-07', '2026-09-13');
    expect(week.lessons).toEqual([]);
    expect(week.planned).toEqual([
      {
        planId: plan.id,
        rowId: saved.items[0]!.id,
        classId: DEMO.classId,
        className: '1А',
        date: '2026-09-08',
        number: 1,
        topic: 'Предыдущий — последующий',
        lessonId: 'g10',
      },
    ]);
    expect((await calendar('2026-09-14', '2026-09-20')).planned).toMatchObject([
      { date: '2026-09-15', number: 2, topic: 'Правила кабинета', lessonId: null },
    ]);
    expect((await calendar('2026-08-31', '2026-09-06')).planned).toEqual([]);

    // Marked done, the lesson is no longer ahead.
    await t.app.inject({
      method: 'PATCH',
      url: `/api/ktp/${plan.id}/rows/${saved.items[0]!.id}`,
      headers: { cookie },
      payload: { isDone: true },
    });
    expect((await calendar('2026-09-07', '2026-09-13')).planned).toEqual([]);
    // Another teacher sees nothing of it.
    const stranger = await registerTeacher(t.app, 'stranger@example.com');
    const theirs = CalendarResponseSchema.parse(
      (await get('/api/sessions?from=2026-09-14&to=2026-09-20', stranger)).json(),
    );
    expect(theirs.planned).toEqual([]);
  });

  it('the table of the plan and its Excel file carry the counted dates', async () => {
    const plan = KtpPlanSchema.parse((await create()).json());
    await put(
      `/api/ktp/${plan.id}/built`,
      board(plan, [topic('Правила кабинета', 1), topic('Мышь', 2)]),
    );
    const file = await get(`/api/ktp/${plan.id}/export.xlsx?lang=ru`);
    expect(file.statusCode).toBe(200);
    const { strFromU8, unzipSync } = await import('fflate');
    const sheet = strFromU8(unzipSync(file.rawPayload)['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('Правила кабинета');
    expect(sheet).toContain('08.09.2026');
    expect(sheet).toContain('17.11.2026');
  });
});
