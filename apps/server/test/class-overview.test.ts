import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ClassesOverviewResponseSchema,
  courseGrade,
  ProgramSchema,
  type ClassOverview,
} from '@sinf/shared';
import { loginTeacher, registerTeacher, testApp, type TestApp } from './helpers.js';

/** STAGE7 R2: every class the teacher sees, at a glance — and only those. */

let t: TestApp;
let demo: string;

beforeEach(async () => {
  // November: the second quarter goes on.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-20T08:00:00Z') });
  t = await testApp();
  demo = await loginTeacher(t.app);
});

afterEach(async () => {
  for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
  await t.close();
  vi.useRealTimers();
});

const call = async (
  cookie: string,
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  payload?: object,
) =>
  t.app.inject({ method, url, headers: { cookie }, ...(payload !== undefined ? { payload } : {}) });

async function overview(cookie: string): Promise<ClassOverview[]> {
  const res = await call(cookie, 'GET', '/api/classes/overview');
  expect(res.statusCode).toBe(200);
  return ClassesOverviewResponseSchema.parse(res.json()).classes;
}

describe('the course grade', () => {
  it('is read from the course folder name', () => {
    expect(courseGrade('1-klass-2-chetvert')).toBe(1);
    expect(courseGrade('11-klass')).toBe(11);
    expect(courseGrade('proba-praktiki')).toBeNull();
    expect(courseGrade('12-klass')).toBeNull();
  });
});

describe('classes at a glance', () => {
  it('answers only to a signed-in teacher', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/classes/overview' });
    expect(res.statusCode).toBe(401);
  });

  it('follows the state programme of the grade until a programme is chosen', async () => {
    const before = (await overview(demo)).find((c) => c.id === 'class-1a');
    expect(before).toMatchObject({ source: 'state', program: null, open: null });
    expect(before?.courseTitle).toBeTruthy();
    expect(before?.next?.lessonId).toBe('g10');
    expect(before?.next?.number).toBe(10);
    expect(before?.next?.stages.length).toBeGreaterThan(0);
    expect(before?.next?.screens).toBeGreaterThan(0);

    // A lesson started and not finished: open now, and counted as had.
    await call(demo, 'POST', '/api/sessions', { classId: 'class-1a', lessonId: 'g10' });
    const during = (await overview(demo)).find((c) => c.id === 'class-1a');
    expect(during?.open?.lessonId).toBe('g10');
    expect(during?.open?.lessonTitle).toBe('Предыдущий — последующий');
    expect(during?.next?.lessonId).toBe('g11');
    expect(during?.done).toBe((before?.done ?? 0) + 1);
    expect(during?.lastLessonAt).toBeTruthy();
  });

  it('goes on from the lesson the class had last, whatever the calendar says', async () => {
    const next = async () =>
      (await overview(demo)).find((c) => c.id === 'class-1a')?.next?.lessonId;
    vi.setSystemTime(new Date('2027-01-20T08:00:00Z'));
    expect(await next()).toBe('1-g17');
    await call(demo, 'POST', '/api/sessions', { classId: 'class-1a', lessonId: 'g12' });
    expect(await next()).toBe('g13');
    // The last lesson of the quarter is followed by the first of the next one.
    for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
    vi.setSystemTime(new Date('2027-01-21T08:00:00Z'));
    await call(demo, 'POST', '/api/sessions', { classId: 'class-1a', lessonId: 'g16' });
    expect(await next()).toBe('1-g17');
  });

  it('follows the class’s programme once there is one', async () => {
    const made = ProgramSchema.parse(
      (await call(demo, 'POST', '/api/programs', { title: 'Мой 1 класс', grade: 1 })).json(),
    );
    await call(demo, 'PUT', `/api/programs/${made.id}`, {
      title: made.title,
      grade: 1,
      visibility: 'private',
      items: [
        { lessonId: 'k10', quarter: 2 },
        { lessonId: 'g10', quarter: 2 },
      ],
      version: made.version,
    });
    await call(demo, 'PUT', '/api/classes/class-1a/program', { programId: made.id });
    await call(demo, 'POST', '/api/sessions', { classId: 'class-1a', lessonId: 'k10' });

    const cls = (await overview(demo)).find((c) => c.id === 'class-1a');
    expect(cls).toMatchObject({
      source: 'program',
      program: { id: made.id, title: 'Мой 1 класс', mine: true },
      done: 1,
      total: 2,
    });
    expect(cls?.next).toMatchObject({ lessonId: 'g10', number: 2, quarter: 2 });
  });

  it('shows a teacher their own classes only, with their average', async () => {
    const other = await registerTeacher(t.app);
    const created = await call(other, 'POST', '/api/classes', { name: '10Б', grade: 10 });
    expect(created.statusCode).toBe(200);
    const classId = created.json<{ class: { id: string } }>().class.id;
    await call(other, 'POST', `/api/classes/${classId}/students`, {
      students: [
        { lastName: 'Алиев', firstName: 'Тимур' },
        { lastName: 'Каримова', firstName: 'Нигора' },
      ],
    });

    let mine = await overview(other);
    expect(mine.map((c) => c.id)).toEqual([classId]);
    // No imported lessons for grade 10 and no programme: nothing to suggest yet.
    expect(mine[0]).toMatchObject({
      name: '10Б',
      studentCount: 2,
      source: 'none',
      next: null,
      average: null,
      emaktabGrades: 0,
      emaktabHours: null,
    });

    // Two grades in a column without a lesson: the average is theirs.
    const journal = (
      await call(other, 'POST', `/api/journal/${classId}/columns`, {
        date: '2026-11-20',
        title: 'Контрольная',
      })
    ).json<{ lessons: { columnId: string | null }[]; students: { id: string }[] }>();
    const column = { kind: 'manual', columnId: journal.lessons[0]?.columnId };
    const [first, second] = journal.students;
    await call(other, 'PUT', `/api/journal/${classId}/cell`, {
      column,
      studentId: first?.id,
      value: 5,
    });
    await call(other, 'PUT', `/api/journal/${classId}/cell`, {
      column,
      studentId: second?.id,
      value: 4,
    });
    mine = await overview(other);
    expect(mine[0]?.average).toBe(4.5);

    // Neither teacher sees the other's class.
    expect((await overview(demo)).some((c) => c.id === classId)).toBe(false);
    expect(mine.some((c) => c.id === 'class-1a')).toBe(false);
  });
});
