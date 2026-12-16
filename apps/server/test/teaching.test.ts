import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CalendarResponseSchema,
  LessonNotesSchema,
  NOTE_MAX,
  PREP_STEPS,
  PrepListResponseSchema,
  PrepStateSchema,
  SessionResponseSchema,
  SessionResultsSchema,
  lessonDate,
  type PrepState,
} from '@sinf/shared';
import { loginTeacher, registerTeacher, testApp, type TestApp } from './helpers.js';

/** Stage 9: what a teacher keeps for themself about a lesson. */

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

function call(method: 'GET' | 'PUT' | 'POST', url: string, cookie?: string, payload?: object) {
  return t.app.inject({
    method,
    url,
    headers: cookie ? { cookie } : {},
    ...(payload ? { payload } : {}),
  });
}

describe('the preparation a teacher has read (L2)', () => {
  const state = async (cookie: string, lessonId = 'g10'): Promise<PrepState> =>
    PrepStateSchema.parse(
      (await call('GET', `/api/lessons/${lessonId}/prep-state`, cookie)).json(),
    );
  const visit = (cookie: string, step: string, lessonId = 'g10') =>
    call('PUT', `/api/lessons/${lessonId}/prep-state`, cookie, { step });
  const start = async (cookie: string, lessonId = 'g10'): Promise<string> => {
    const res = await call('POST', '/api/sessions', cookie, { classId: 'class-1a', lessonId });
    expect(res.statusCode).toBe(200);
    return SessionResponseSchema.parse(res.json()).session.id;
  };

  it('is kept step by step, and done when every step was opened', async () => {
    expect(await state(demo)).toEqual({
      lessonId: 'g10',
      steps: [],
      done: false,
      ranBefore: false,
    });
    expect((await visit(demo, 'screens')).statusCode).toBe(200);
    await visit(demo, 'overview');
    await visit(demo, 'screens');
    // In the page's order, each step once.
    expect(await state(demo)).toMatchObject({ steps: ['overview', 'screens'], done: false });
    for (const step of PREP_STEPS) await visit(demo, step);
    expect(await state(demo)).toMatchObject({ steps: [...PREP_STEPS], done: true });

    const list = PrepListResponseSchema.parse((await call('GET', '/api/prep-states', demo)).json());
    expect(list.lessons).toEqual([{ lessonId: 'g10', opened: PREP_STEPS.length, done: true }]);
  });

  it('belongs to one teacher, needs a teacher, a real lesson and a real step', async () => {
    await visit(demo, 'overview');
    const other = await registerTeacher(t.app, 'prep@example.com');
    expect(await state(other)).toMatchObject({ steps: [], done: false });
    expect(
      PrepListResponseSchema.parse((await call('GET', '/api/prep-states', other)).json()).lessons,
    ).toEqual([]);
    expect((await call('GET', '/api/lessons/g10/prep-state')).statusCode).toBe(401);
    expect(
      (await call('PUT', '/api/lessons/g10/prep-state', undefined, { step: 'quiz' })).statusCode,
    ).toBe(401);
    expect((await visit(demo, 'overview', 'no-such-lesson')).statusCode).toBe(404);
    expect((await visit(demo, 'cheat')).statusCode).toBe(400);
  });

  it('is remembered with the lesson: started with or without it', async () => {
    const without = await start(demo, 'g10');
    // Held once: nobody is asked about this lesson again.
    expect(await state(demo)).toMatchObject({ done: false, ranBefore: true });
    expect((await state(demo, 'g11')).ranBefore).toBe(false);

    for (const step of PREP_STEPS) await visit(demo, step, 'g11');
    const withIt = await start(demo, 'g11');

    const results = async (id: string) =>
      SessionResultsSchema.parse((await call('GET', `/api/sessions/${id}/results`, demo)).json());
    expect((await results(without)).prepared).toBe(false);
    expect((await results(withIt)).prepared).toBe(true);

    const today = lessonDate(new Date().toISOString());
    const calendar = CalendarResponseSchema.parse(
      (await call('GET', `/api/sessions?from=${today}&to=${today}`, demo)).json(),
    ).lessons;
    expect(calendar.find((l) => l.sessionId === without)?.prepared).toBe(false);
    expect(calendar.find((l) => l.sessionId === withIt)?.prepared).toBe(true);
  });
});

describe("a teacher's notes to the screens (L3)", () => {
  const notes = async (cookie: string, lessonId = 'g10') =>
    LessonNotesSchema.parse((await call('GET', `/api/lessons/${lessonId}/notes`, cookie)).json())
      .notes;
  const write = (
    cookie: string | undefined,
    screen: number | string,
    text: string,
    lesson = 'g10',
  ) => call('PUT', `/api/lessons/${lesson}/notes/${screen}`, cookie, { text });

  it('are kept by screen, changed in place and taken away by an empty text', async () => {
    expect(await notes(demo)).toEqual({});
    expect((await write(demo, 0, 'Спросить, кто дежурный')).statusCode).toBe(200);
    await write(demo, 3, 'Показать на проекторе');
    await write(demo, 0, 'Спросить, кто дежурный. Раздать карточки');
    expect(await notes(demo)).toEqual({
      '0': 'Спросить, кто дежурный. Раздать карточки',
      '3': 'Показать на проекторе',
    });
    // Another lesson has its own.
    expect(await notes(demo, 'g11')).toEqual({});
    await write(demo, 3, '   ');
    expect(await notes(demo)).toEqual({ '0': 'Спросить, кто дежурный. Раздать карточки' });
  });

  it("are the author's alone", async () => {
    await write(demo, 0, 'Только для меня');
    const other = await registerTeacher(t.app, 'notes@example.com');
    expect(await notes(other)).toEqual({});
    await write(other, 0, 'Чужая заметка');
    expect(await notes(demo)).toEqual({ '0': 'Только для меня' });
    expect((await call('GET', '/api/lessons/g10/notes')).statusCode).toBe(401);
    expect((await write(undefined, 0, 'x')).statusCode).toBe(401);
    // Nothing a child or the projector reads carries them.
    const lesson = (await call('GET', '/api/lessons/g10')).body;
    expect(lesson).not.toContain('Только для меня');
  });

  it('refuse a screen the lesson does not have, a missing lesson and a text too long', async () => {
    expect((await write(demo, 9999, 'x')).statusCode).toBe(404);
    expect((await write(demo, -1, 'x')).statusCode).toBe(400);
    expect((await write(demo, 'two', 'x')).statusCode).toBe(400);
    expect((await write(demo, 0, 'x', 'no-such-lesson')).statusCode).toBe(404);
    expect((await write(demo, 0, 'я'.repeat(NOTE_MAX + 1))).statusCode).toBe(400);
    expect((await write(demo, 0, 'я'.repeat(NOTE_MAX))).statusCode).toBe(200);
  });
});
