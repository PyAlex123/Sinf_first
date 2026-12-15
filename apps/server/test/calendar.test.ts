import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  CalendarResponseSchema,
  daysBetween,
  lessonDate,
  weekStart,
  type CalendarLesson,
} from '@sinf/shared';
import { schema } from '../src/db/index.js';
import { DEMO } from '../src/db/seed.js';
import { loginTeacher, registerTeacher, testApp, type TestApp } from './helpers.js';

/** STAGE7 R7: the teacher's own lessons, by the school's day, and nobody else's. */

let t: TestApp;
let demo: string;

beforeEach(async () => {
  t = await testApp();
  demo = await loginTeacher(t.app);
});

afterEach(async () => {
  for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
  await t.close();
});

async function calendar(cookie: string, from: string, to: string): Promise<CalendarLesson[]> {
  const res = await t.app.inject({
    method: 'GET',
    url: `/api/sessions?from=${from}&to=${to}`,
    headers: { cookie },
  });
  expect(res.statusCode).toBe(200);
  return CalendarResponseSchema.parse(res.json()).lessons;
}

/** A lesson of 1А started at a given moment (UTC), as the demo teacher or another one. */
function held(id: string, startedAt: string, teacherId: string = DEMO.teacherId, ended = true) {
  t.database.db
    .insert(schema.sessions)
    .values({
      id,
      classId: 'class-1a',
      lessonId: 'g10',
      teacherId,
      joinCode: String(100000 + id.length * 7919).slice(0, 6),
      status: ended ? 'ended' : 'active',
      startedAt,
      endedAt: ended ? startedAt : null,
    })
    .run();
}

describe('dates of the calendar', () => {
  it('counts days, moves by days and finds the Monday', () => {
    expect(daysBetween('2026-12-14', '2026-12-19')).toBe(5);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(weekStart('2026-12-14')).toBe('2026-12-14'); // a Monday
    expect(weekStart('2026-12-19')).toBe('2026-12-14'); // Saturday
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Sunday ends the week
  });
});

describe('calendar of lessons', () => {
  it('answers only to a signed-in teacher', async () => {
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/sessions?from=2026-12-14&to=2026-12-19',
    });
    expect(res.statusCode).toBe(401);
  });

  it('refuses a span the wrong way round, too long or not of dates', async () => {
    for (const q of [
      'from=2026-12-19&to=2026-12-14',
      'from=2026-01-01&to=2026-12-31',
      'from=yesterday&to=2026-12-14',
      'from=2026-12-14',
    ]) {
      const res = await t.app.inject({
        method: 'GET',
        url: `/api/sessions?${q}`,
        headers: { cookie: demo },
      });
      expect(res.statusCode, q).toBe(400);
    }
  });

  it('gives the lessons of the span by the school’s day, in order', async () => {
    held('s-mon', '2026-12-14T04:00:00.000Z'); // Monday, 9:00 in Tashkent
    held('s-sat', '2026-12-19T06:30:00.000Z'); // Saturday
    // 20:30 UTC on Sunday 13th is already 01:30 on Monday 14th in Tashkent.
    held('s-early', '2026-12-13T20:30:00.000Z');
    // 19:30 UTC on Saturday 19th is already 00:30 on Sunday 20th in Tashkent.
    held('s-late', '2026-12-19T19:30:00.000Z');
    held('s-before', '2026-12-13T10:00:00.000Z'); // Sunday before
    held('s-after', '2026-12-21T04:00:00.000Z'); // the next Monday

    const week = await calendar(demo, '2026-12-14', '2026-12-19');
    expect(week.map((l) => l.sessionId)).toEqual(['s-early', 's-mon', 's-sat']);
    expect(week[0]).toMatchObject({
      date: '2026-12-14',
      className: '1А',
      lessonTitle: 'Предыдущий — последующий',
      status: 'ended',
    });
    expect((await calendar(demo, '2026-12-20', '2026-12-20')).map((l) => l.sessionId)).toEqual([
      's-late',
    ]);
  });

  it('shows a lesson going on now', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: { cookie: demo },
      payload: { classId: 'class-1a', lessonId: 'g10' },
    });
    const id = res.json<{ session: { id: string } }>().session.id;
    const today = lessonDate(new Date().toISOString());
    const now = await calendar(demo, today, today);
    expect(now.find((l) => l.sessionId === id)).toMatchObject({ status: 'active', endedAt: null });
  });

  it('keeps each teacher to their own lessons', async () => {
    held('s-demo', '2026-12-15T05:00:00.000Z');
    const other = await registerTeacher(t.app);
    const made = await t.app.inject({
      method: 'POST',
      url: '/api/classes',
      headers: { cookie: other },
      payload: { name: '5Б', grade: 5 },
    });
    const classId = made.json<{ class: { id: string } }>().class.id;
    const otherId = t.database.db
      .select({ id: schema.users.id, email: schema.users.email })
      .from(schema.users)
      .all()
      .find((u) => u.email === 'second@example.com')?.id;
    expect(otherId).toBeTruthy();
    t.database.db
      .insert(schema.sessions)
      .values({
        id: 's-other',
        classId,
        lessonId: 'g10',
        teacherId: otherId as string,
        joinCode: '424242',
        status: 'ended',
        startedAt: '2026-12-15T06:00:00.000Z',
        endedAt: '2026-12-15T06:45:00.000Z',
      })
      .run();
    // The other teacher once ran a lesson in 1А too — demo's class, not theirs to see.
    held('s-stray', '2026-12-16T05:00:00.000Z', otherId);

    expect((await calendar(demo, '2026-12-14', '2026-12-19')).map((l) => l.sessionId)).toEqual([
      's-demo',
    ]);
    expect((await calendar(other, '2026-12-14', '2026-12-19')).map((l) => l.sessionId)).toEqual([
      's-other',
    ]);
  });
});
