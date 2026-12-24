import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ClassCalendarResponseSchema,
  defaultCalendar,
  SchoolCalendarResponseSchema,
  type SchoolCalendar,
} from '@sinf/shared';
import { schema } from '../src/db/index.js';
import { DEMO, resetDemo } from '../src/db/seed.js';
import { loginTeacher, registerTeacher, testApp, type TestApp } from './helpers.js';

/** Stage 11, Y1: the school year's calendar — whose it is and who may change it. */

let t: TestApp;
let admin: string;

beforeEach(async () => {
  t = await testApp();
  admin = await loginTeacher(t.app);
});

afterEach(async () => {
  await t.close();
});

const YEAR = '2026-2027';
const schoolUrl = `/api/schools/${DEMO.schoolId}/calendar/${YEAR}`;
const calendar: SchoolCalendar = {
  ...defaultCalendar(YEAR),
  daysOff: [{ from: '2027-03-21', to: '2027-03-23', name: 'Навруз' }],
};

const get = (url: string, cookie?: string) =>
  t.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
const put = (url: string, payload: unknown, cookie?: string) =>
  t.app.inject({
    method: 'PUT',
    url,
    headers: cookie ? { cookie } : {},
    payload: payload as Record<string, unknown>,
  });

/** Another teacher of the demo school, not its administrator. */
async function colleague(): Promise<string> {
  const cookie = await registerTeacher(t.app, 'colleague@example.com');
  const user = t.database.db
    .select()
    .from(schema.users)
    .all()
    .find((u) => u.email === 'colleague@example.com');
  t.database.db
    .insert(schema.schoolMembers)
    .values({
      schoolId: DEMO.schoolId,
      userId: user!.id,
      role: 'teacher',
      createdAt: new Date().toISOString(),
    })
    .run();
  return cookie;
}

describe("a school's calendar", () => {
  it('is empty until the administrator saves one, and then every teacher of the school reads it', async () => {
    const before = SchoolCalendarResponseSchema.parse((await get(schoolUrl, admin)).json());
    expect(before).toEqual({ year: YEAR, calendar: null, editable: true });

    const saved = await put(schoolUrl, calendar, admin);
    expect(saved.statusCode).toBe(200);
    const teacher = await colleague();
    const seen = SchoolCalendarResponseSchema.parse((await get(schoolUrl, teacher)).json());
    expect(seen).toEqual({ year: YEAR, calendar, editable: false });

    // Saved again, it replaces the year's calendar; another year has its own.
    const moved = { ...calendar, daysOff: [] };
    expect((await put(schoolUrl, moved, admin)).statusCode).toBe(200);
    expect(
      SchoolCalendarResponseSchema.parse((await get(schoolUrl, admin)).json()).calendar,
    ).toEqual(moved);
    const next = `/api/schools/${DEMO.schoolId}/calendar/2027-2028`;
    expect(SchoolCalendarResponseSchema.parse((await get(next, admin)).json()).calendar).toBeNull();
  });

  it('is changed by the administrator alone', async () => {
    expect((await get(schoolUrl)).statusCode).toBe(401);
    expect((await put(schoolUrl, calendar)).statusCode).toBe(401);
    const teacher = await colleague();
    expect((await put(schoolUrl, calendar, teacher)).statusCode).toBe(404);
    const stranger = await registerTeacher(t.app, 'stranger@example.com');
    expect((await get(schoolUrl, stranger)).statusCode).toBe(404);
    expect((await put(schoolUrl, calendar, stranger)).statusCode).toBe(404);
    expect(
      SchoolCalendarResponseSchema.parse((await get(schoolUrl, admin)).json()).calendar,
    ).toBeNull();
  });

  it('refuses a broken calendar and one of another year', async () => {
    const overlap = {
      ...calendar,
      quarters: [
        calendar.quarters[0],
        { from: '2026-10-20', to: '2026-12-27' },
        calendar.quarters[2],
        calendar.quarters[3],
      ],
    };
    expect((await put(schoolUrl, overlap, admin)).statusCode).toBe(400);
    expect((await put(schoolUrl, defaultCalendar('2027-2028'), admin)).statusCode).toBe(400);
    expect((await put(schoolUrl, { ...calendar, extra: 1 }, admin)).statusCode).toBe(400);
    expect((await get(`/api/schools/${DEMO.schoolId}/calendar/2026`, admin)).statusCode).toBe(400);
  });
});

describe("a class's calendar", () => {
  const classUrl = `/api/classes/${DEMO.classId}/calendar/${YEAR}`;

  it("is the school's for a school class: the usual dates until one is saved", async () => {
    const first = ClassCalendarResponseSchema.parse((await get(classUrl, admin)).json());
    expect(first).toMatchObject({ source: 'default', editable: true, schoolId: DEMO.schoolId });
    expect(first.calendar.quarters).toEqual(defaultCalendar(YEAR).quarters);

    await put(schoolUrl, calendar, admin);
    const then = ClassCalendarResponseSchema.parse((await get(classUrl, admin)).json());
    expect(then).toMatchObject({ source: 'school', calendar });

    const stranger = await registerTeacher(t.app, 'stranger@example.com');
    expect((await get(classUrl, stranger)).statusCode).toBe(404);
  });

  it("is the teacher's own for a class without a school", async () => {
    const own = await registerTeacher(t.app, 'own@example.com');
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/classes',
      headers: { cookie: own },
      payload: { name: '5Б', grade: 5 },
    });
    expect(created.statusCode).toBe(200);
    const classId = created.json<{ class: { id: string } }>().class.id;
    const url = `/api/classes/${classId}/calendar/${YEAR}`;
    expect(ClassCalendarResponseSchema.parse((await get(url, own)).json())).toMatchObject({
      source: 'default',
      editable: true,
      schoolId: null,
    });

    const ownUrl = `/api/calendar/own/${YEAR}`;
    expect((await put(ownUrl, calendar)).statusCode).toBe(401);
    expect((await put(ownUrl, calendar, own)).statusCode).toBe(200);
    expect(ClassCalendarResponseSchema.parse((await get(url, own)).json())).toMatchObject({
      source: 'own',
      calendar,
    });
    // Theirs alone: the school's administrator has a calendar of their own, still empty.
    expect(
      SchoolCalendarResponseSchema.parse((await get(ownUrl, admin)).json()).calendar,
    ).toBeNull();
    // And the school's class does not follow a teacher's own calendar.
    const demo = `/api/classes/${DEMO.classId}/calendar/${YEAR}`;
    expect(ClassCalendarResponseSchema.parse((await get(demo, admin)).json()).source).toBe(
      'default',
    );
  });
});

describe('pnpm seed --reset', () => {
  it('clears every table that points at another, the calendar and the teaching notes too', async () => {
    await put(schoolUrl, calendar, admin);
    const now = new Date().toISOString();
    const db = t.database.db;
    db.insert(schema.lessonPrep)
      .values({ teacherId: DEMO.teacherId, lessonId: 'g10', steps: ['screens'], updatedAt: now })
      .run();
    db.insert(schema.screenNotes)
      .values({ teacherId: DEMO.teacherId, lessonId: 'g10', screen: 0, text: 'x', updatedAt: now })
      .run();

    const result = resetDemo(db, { teacherPassword: 'demo1234' });
    expect(result.students).toBeGreaterThan(0);
    expect(db.select().from(schema.schoolCalendars).all()).toEqual([]);
    expect(db.select().from(schema.lessonPrep).all()).toEqual([]);
    expect(db.select().from(schema.screenNotes).all()).toEqual([]);
  });
});
