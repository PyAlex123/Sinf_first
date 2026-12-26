import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  ClassDetailsResponseSchema,
  CreateClassesResponseSchema,
  ImportStudentsResponseSchema,
  MeResponseSchema,
  ParsedTablesSchema,
  parseStudentTable,
} from '@sinf/shared';
import { schema } from '../src/db/index.js';
import { DEMO } from '../src/db/seed.js';
import { currentAcademicYear } from '../src/routes/classes.js';
import { schoolLicense } from '../src/services/licenses.js';
import { applySchoolSnapshot } from '../src/sync/mirror.js';
import { buildSchoolSnapshot } from '../src/sync/snapshot.js';
import { loginTeacher, testApp, testDatabase, type TestApp } from './helpers.js';

/** fix_bug F7 (ADR-032): classes from the grid, renamed, deleted. */

let t: TestApp;
let cookie: string;

beforeEach(async () => {
  t = await testApp();
  cookie = await loginTeacher(t.app);
  // The demo class is of this school year, so the grid sees it as taken.
  t.database.db
    .update(schema.classes)
    .set({ academicYear: currentAcademicYear() })
    .where(eq(schema.classes.id, DEMO.classId))
    .run();
});

afterEach(async () => {
  for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
  await t.close();
});

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

const myClasses = async (): Promise<string[]> =>
  MeResponseSchema.parse((await call('GET', '/api/me')).json()).classes.map((c) => c.name);

describe('classes from the grid', () => {
  it('makes the new ones and skips those already there, whatever their spelling', async () => {
    const res = await call('POST', '/api/classes/bulk', {
      classes: [
        { name: DEMO.className.toLowerCase(), grade: DEMO.grade },
        { name: '5А', grade: 5 },
        { name: '5-а', grade: 5 },
        { name: '5Б', grade: 5 },
      ],
    });
    expect(res.statusCode).toBe(200);
    const body = CreateClassesResponseSchema.parse(res.json());
    expect(body.created.map((c) => c.name)).toEqual(['5А', '5Б']);
    expect(body.created.every((c) => c.schoolId === DEMO.schoolId && c.grade === 5)).toBe(true);
    expect(body.skipped).toEqual([DEMO.className.toLowerCase(), '5-а']);
    expect(await myClasses()).toEqual(expect.arrayContaining(['5А', '5Б', DEMO.className]));
  });

  it('makes none past what the school paid for', async () => {
    const limit = schoolLicense(t.database.db, DEMO.schoolId).terms?.classesLimit ?? 0;
    const classes = Array.from({ length: limit + 1 }, (_, i) => ({
      name: `${(i % 11) + 1}${'АБВГД'[Math.floor(i / 11)] ?? 'Е'}`,
      grade: (i % 11) + 1,
    })).filter((c) => c.name !== DEMO.className);
    const res = await call('POST', '/api/classes/bulk', { classes });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'license_limit' });
    expect(schoolLicense(t.database.db, DEMO.schoolId).classesUsed).toBe(1);
  });
});

describe('a class changed and deleted', () => {
  it('is renamed, but not to the name of another class', async () => {
    const { created } = CreateClassesResponseSchema.parse(
      (await call('POST', '/api/classes/bulk', { classes: [{ name: '5а', grade: 5 }] })).json(),
    );
    const id = created[0]?.id ?? '';
    const renamed = await call('PATCH', `/api/classes/${id}`, { name: '6А', grade: 6 });
    expect(renamed.statusCode).toBe(200);
    expect(ClassDetailsResponseSchema.parse(renamed.json()).class).toMatchObject({
      name: '6А',
      grade: 6,
    });
    const clash = await call('PATCH', `/api/classes/${id}`, { name: DEMO.className, grade: 1 });
    expect(clash.statusCode).toBe(409);
    expect(clash.json()).toMatchObject({ error: 'class_exists' });
  });

  it('leaves the lists, the license and the school computer, and keeps its students', async () => {
    const { created } = CreateClassesResponseSchema.parse(
      (await call('POST', '/api/classes/bulk', { classes: [{ name: '7В', grade: 7 }] })).json(),
    );
    const id = created[0]?.id ?? '';
    await call('POST', `/api/classes/${id}/students`, {
      students: [{ lastName: 'Алиев', firstName: 'Тимур' }],
    });
    const pc = testDatabase(false);
    try {
      const before = buildSchoolSnapshot(t.database.db, DEMO.schoolId);
      if (!before) throw new Error('no snapshot');
      applySchoolSnapshot(pc.db, before);
      expect(schoolLicense(t.database.db, DEMO.schoolId).classesUsed).toBe(2);

      expect((await call('DELETE', `/api/classes/${id}`)).statusCode).toBe(200);
      expect(await myClasses()).not.toContain('7В');
      expect((await call('GET', `/api/classes/${id}`)).statusCode).toBe(404);
      expect(schoolLicense(t.database.db, DEMO.schoolId).classesUsed).toBe(1);
      const kept = t.database.db
        .select()
        .from(schema.students)
        .where(eq(schema.students.classId, id))
        .all();
      expect(kept).toHaveLength(1);

      const after = buildSchoolSnapshot(t.database.db, DEMO.schoolId);
      if (!after) throw new Error('no snapshot');
      expect(after.classes.map((c) => c.id)).not.toContain(id);
      applySchoolSnapshot(pc.db, after);
      const mirrored = pc.db.select().from(schema.classes).where(eq(schema.classes.id, id)).get();
      expect(mirrored?.deletedAt).not.toBeNull();
      // The same class back on the platform comes back on the computer.
      applySchoolSnapshot(pc.db, before);
      const back = pc.db.select().from(schema.classes).where(eq(schema.classes.id, id)).get();
      expect(back?.deletedAt).toBeNull();
    } finally {
      pc.close();
    }
  });

  it('is not deleted while a lesson of it is on', async () => {
    const start = await call('POST', '/api/sessions', {
      classId: DEMO.classId,
      lessonId: t.app.ctx.content.courses[0]?.lessons[0]?.id,
    });
    expect(start.statusCode).toBe(200);
    const res = await call('DELETE', `/api/classes/${DEMO.classId}`);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'class_in_lesson' });
  });
});

/** fix_bug F8: students of several classes from one table (ADR-032). */
describe('students from Excel', () => {
  it('adds them to their classes, makes the missing ones, and skips who is there', async () => {
    const res = await call('POST', '/api/students/import', {
      rows: [
        { className: '5А', lastName: 'Алиев', firstName: 'Тимур' },
        { className: '5-а', lastName: 'Каримова', firstName: 'Нилуфар' },
        { className: '5Б', lastName: 'Юсупов', firstName: 'Сардор' },
      ],
    });
    expect(res.statusCode).toBe(200);
    expect(ImportStudentsResponseSchema.parse(res.json())).toEqual({
      createdClasses: ['5А', '5Б'],
      added: 3,
      skipped: [],
    });
    const again = ImportStudentsResponseSchema.parse(
      (
        await call('POST', '/api/students/import', {
          rows: [
            { className: '5а', lastName: 'Алиев', firstName: 'Тимур' },
            { className: '5А', lastName: 'Рахимов', firstName: 'Жасур' },
          ],
        })
      ).json(),
    );
    expect(again).toEqual({ createdClasses: [], added: 1, skipped: ['5а: Алиев Тимур'] });
    const me = MeResponseSchema.parse((await call('GET', '/api/me')).json());
    const fiveA = me.classes.find((c) => c.name === '5А');
    expect(fiveA?.studentCount).toBe(3);
    const details = ClassDetailsResponseSchema.parse(
      (await call('GET', `/api/classes/${fiveA?.id}`)).json(),
    );
    expect(details.students.map((s) => s.lastName)).toEqual(['Алиев', 'Каримова', 'Рахимов']);
    expect(details.students.every((s) => /^\d{4,6}$/.test(s.code.join('')))).toBe(true);
  });

  it('adds nobody when one class would pass 40', async () => {
    const rows = [
      { className: '8А', lastName: 'Первый', firstName: 'Ученик' },
      ...Array.from({ length: 41 }, (_, i) => ({
        className: '8Б',
        lastName: `Фамилия${String.fromCharCode(1072 + (i % 26))}${String.fromCharCode(1072 + Math.floor(i / 26))}`,
        firstName: 'Имя',
      })),
    ];
    const res = await call('POST', '/api/students/import', { rows });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'class_full', details: { name: '8Б' } });
    expect(await myClasses()).not.toContain('8А');
  });

  it('gives a template the import reads', async () => {
    const res = await call('GET', '/api/students/template.xlsx?lang=ru');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    const tables = ParsedTablesSchema.parse(
      (
        await t.app.inject({
          method: 'POST',
          url: '/api/tables/parse?name=students.xlsx',
          headers: { cookie, 'content-type': 'application/octet-stream' },
          payload: res.rawPayload,
        })
      ).json(),
    );
    const parsed = parseStudentTable(tables.tables[0]?.rows ?? []);
    expect(parsed.problems).toEqual([]);
    expect(parsed.rows.map((r) => r.className)).toEqual(['5А', '5А', '5Б']);
  });
});
