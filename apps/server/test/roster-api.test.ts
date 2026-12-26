import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AddStudentsResponseSchema,
  ClassDetailsResponseSchema,
  ClassSummarySchema,
  MAX_STUDENTS_PER_CLASS,
  MeResponseSchema,
  MoveStudentResponseSchema,
  parseRoster,
  SessionResponseSchema,
  type ClassSummary,
} from '@sinf/shared';
import { currentAcademicYear } from '../src/routes/classes.js';
import { DEMO } from '../src/db/seed.js';
import { loginTeacher, testApp, type TestApp } from './helpers.js';

/** S2.2: a teacher creates a class, pastes a roster, fixes a name and removes a student. */

let t: TestApp;
let cookie: string;

beforeEach(async () => {
  t = await testApp();
  cookie = await loginTeacher(t.app);
});

afterEach(async () => {
  await t.close();
});

/** 30 fictional names in the shape Excel gives: a row number, then two columns. */
const CLASS_OF_30 = Array.from({ length: 30 }, (_, i) => {
  const letters = [...'абвгдежзийклмнопрстуфхцчшщэюя'];
  const suffix = `${letters[Math.floor(i / letters.length)] ?? ''}${letters[i % letters.length] ?? ''}`;
  return `${i + 1}.\tФамилия${suffix}\tИмя${suffix}`;
}).join('\n');

const CreatedSchema = z.strictObject({ class: ClassSummarySchema });

async function createClass(
  payload: Record<string, unknown> = { name: '5Б', grade: 5 },
  who = cookie,
) {
  return t.app.inject({ method: 'POST', url: '/api/classes', headers: { cookie: who }, payload });
}

/** Creates a class and returns it, failing loudly when the request did not succeed. */
async function newClass(
  payload: Record<string, unknown> = { name: '5Б', grade: 5 },
): Promise<ClassSummary> {
  const res = await createClass(payload);
  expect(res.statusCode).toBe(200);
  return CreatedSchema.parse(res.json()).class;
}

async function addStudents(classId: string, text: string, who = cookie) {
  const { students } = parseRoster(text);
  return t.app.inject({
    method: 'POST',
    url: `/api/classes/${classId}/students`,
    headers: { cookie: who },
    payload: { students },
  });
}

async function registerOutsider(): Promise<string> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { fullName: 'Чужой Учитель', email: 'outsider@example.com', password: 'parol12345' },
  });
  const jar = res.cookies.find((c) => c.name === 'sinf_teacher');
  if (!jar) throw new Error('no cookie');
  return `${jar.name}=${jar.value}`;
}

describe('creating a class', () => {
  it('puts it in the school the teacher belongs to and fills the academic year', async () => {
    const created = await newClass();
    expect(created.schoolId).toBe(DEMO.schoolId);
    expect(created.academicYear).toBe(currentAcademicYear());

    const me = MeResponseSchema.parse(
      (await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).json(),
    );
    expect(me.classes.map((c) => c.name)).toContain('5Б');
  });

  it('makes a personal class for a teacher who is in no school', async () => {
    const outsider = await registerOutsider();
    const res = await createClass({ name: '7А', grade: 7 }, outsider);
    expect(res.statusCode).toBe(200);
    expect(CreatedSchema.parse(res.json()).class.schoolId).toBeNull();
  });

  it('refuses a school the teacher does not belong to', async () => {
    const outsider = await registerOutsider();
    const res = await createClass({ name: '7А', grade: 7, schoolId: DEMO.schoolId }, outsider);
    expect(res.statusCode).toBe(404);
  });

  it('checks the name and the grade', async () => {
    expect((await createClass({ name: '', grade: 5 })).statusCode).toBe(400);
    expect((await createClass({ name: '5Б', grade: 12 })).statusCode).toBe(400);
  });
});

describe('pasting a roster', () => {
  it('adds 30 students with unique codes, in alphabetical order', async () => {
    const classId = (await newClass()).id;
    const res = await addStudents(classId, CLASS_OF_30);
    expect(res.statusCode).toBe(200);
    const body = AddStudentsResponseSchema.parse(res.json());
    expect(body.added).toBe(30);
    expect(body.skipped).toEqual([]);
    expect(body.students).toHaveLength(30);

    const codes = body.students.map((s) => s.code.join('+'));
    expect(new Set(codes).size).toBe(30);
    // Grade 5 gets digit codes (grades 1–2 get pictures).
    expect(body.students[0]?.codeKind).toBe('digits');

    const names = body.students.map((s) => s.lastName);
    expect([...names].sort((a, b) => a.localeCompare(b, 'ru'))).toEqual(names);
    expect(body.students.map((s) => s.sortOrder)).toEqual(
      Array.from({ length: 30 }, (_, i) => i + 1),
    );
  });

  it('gives picture codes to the first grade', async () => {
    const classId = (await newClass({ name: '1Б', grade: 1 })).id;
    const body = AddStudentsResponseSchema.parse(
      (await addStudents(classId, 'Алиев\tТимур')).json(),
    );
    expect(body.students[0]?.codeKind).toBe('pics');
    expect(body.students[0]?.code).toHaveLength(2);
  });

  it('skips names already in the class instead of duplicating them', async () => {
    const classId = (await newClass()).id;
    await addStudents(classId, 'Алиев\tТимур\nКаримова\tМадина');
    const again = AddStudentsResponseSchema.parse(
      (await addStudents(classId, 'алиев\tтимур\nНовиков\tЕгор')).json(),
    );
    expect(again.added).toBe(1);
    expect(again.skipped).toEqual(['алиев тимур']);
    expect(again.students).toHaveLength(3);
  });

  it('refuses to go past the class limit and says why', async () => {
    const classId = (await newClass()).id;
    const many = Array.from({ length: MAX_STUDENTS_PER_CLASS }, (_, i) => {
      const letters = [...'абвгдежзийклмнопрстуфхцчшщэюя'];
      const suffix = `${letters[Math.floor(i / letters.length)] ?? ''}${letters[i % letters.length] ?? ''}`;
      return `Фамилия${suffix}\tИмя${suffix}`;
    }).join('\n');
    expect((await addStudents(classId, many)).statusCode).toBe(200);
    const over = await addStudents(classId, 'Лишний\tУченик');
    expect(over.statusCode).toBe(400);
    expect(over.json()).toMatchObject({ error: 'class_full' });
  });
});

describe('fixing and removing a student', () => {
  it('renames and reorders the register', async () => {
    const classId = (await newClass()).id;
    const added = AddStudentsResponseSchema.parse(
      (await addStudents(classId, 'Яковлев\tИван\nАлиев\tТимур')).json(),
    );
    const last = added.students[1];
    if (!last) throw new Error('no second student');
    expect(last.lastName).toBe('Яковлев');

    const res = await t.app.inject({
      method: 'PATCH',
      url: `/api/students/${last.id}`,
      headers: { cookie },
      payload: { lastName: 'Абрамов' },
    });
    expect(res.statusCode).toBe(200);
    const after = ClassDetailsResponseSchema.parse(res.json());
    expect(after.students.map((s) => s.lastName)).toEqual(['Абрамов', 'Алиев']);
    expect(after.students.map((s) => s.sortOrder)).toEqual([1, 2]);
  });

  it('deletes a student who never took part in a lesson', async () => {
    const classId = (await newClass()).id;
    const added = AddStudentsResponseSchema.parse(
      (await addStudents(classId, 'Алиев\tТимур\nКаримова\tМадина')).json(),
    );
    const victim = added.students[0];
    if (!victim) throw new Error('no student');
    const res = await t.app.inject({
      method: 'DELETE',
      url: `/api/students/${victim.id}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const after = ClassDetailsResponseSchema.parse(res.json());
    expect(after.students).toHaveLength(1);
    expect(after.students[0]?.lastName).toBe('Каримова');
  });

  it('only switches off a student who already has a lesson history', async () => {
    // The demo class has attendance as soon as a lesson ends; write one row directly.
    const student = t.database.db
      .select()
      .from((await import('../src/db/index.js')).schema.students)
      .all()[0];
    if (!student) throw new Error('no demo students');
    const { schema } = await import('../src/db/index.js');
    const session = SessionResponseSchema.parse(
      (
        await t.app.inject({
          method: 'POST',
          url: '/api/sessions',
          headers: { cookie },
          payload: { classId: DEMO.classId, lessonId: 'g10' },
        })
      ).json(),
    ).session;
    t.database.db
      .insert(schema.attendance)
      .values({ sessionId: session.id, studentId: student.id, status: 'present', joinedAt: null })
      .run();

    const res = await t.app.inject({
      method: 'DELETE',
      url: `/api/students/${student.id}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const after = ClassDetailsResponseSchema.parse(res.json());
    const kept = after.students.find((s) => s.id === student.id);
    expect(kept?.isActive).toBe(false);
  });
});

describe('moving a student to another class (STAGE7 R3)', () => {
  async function classWith(name: string, grade: number, roster: string) {
    const cls = await newClass({ name, grade });
    const added = AddStudentsResponseSchema.parse((await addStudents(cls.id, roster)).json());
    return { cls, students: added.students };
  }

  async function move(studentId: string, classId: string, who = cookie) {
    return t.app.inject({
      method: 'POST',
      url: `/api/students/${studentId}/move`,
      headers: { cookie: who },
      payload: { classId },
    });
  }

  async function roster(classId: string) {
    return ClassDetailsResponseSchema.parse(
      (
        await t.app.inject({ method: 'GET', url: `/api/classes/${classId}`, headers: { cookie } })
      ).json(),
    ).students;
  }

  it('moves a child within the school and keeps a code that fits', async () => {
    const from = await classWith('5Б', 5, 'Алиев\tТимур\nКаримова\tМадина');
    const to = await classWith('5В', 5, 'Юсупов\tБобур');
    const child = from.students[0];
    if (!child) throw new Error('no student');

    const res = await move(child.id, to.cls.id);
    expect(res.statusCode).toBe(200);
    const body = MoveStudentResponseSchema.parse(res.json());
    expect(body.codeChanged).toBe(false);
    // The answer is the class the child left, renumbered.
    expect(body.students.map((s) => [s.lastName, s.sortOrder])).toEqual([['Каримова', 1]]);
    const there = await roster(to.cls.id);
    expect(there.map((s) => [s.lastName, s.sortOrder])).toEqual([
      ['Алиев', 1],
      ['Юсупов', 2],
    ]);
    expect(there[0]?.code).toEqual(child.code);
  });

  it('gives a new code when the kind of code changes with the grade', async () => {
    const from = await classWith('1В', 1, 'Алиев\tТимур');
    const to = await newClass({ name: '5Г', grade: 5 });
    const child = from.students[0];
    if (!child) throw new Error('no student');
    expect(child.codeKind).toBe('pics');

    const body = MoveStudentResponseSchema.parse((await move(child.id, to.id)).json());
    expect(body.codeChanged).toBe(true);
    const there = (await roster(to.id))[0];
    expect(there?.codeKind).toBe('digits');
    expect(there?.code.join('')).toMatch(/^\d{4,6}$/);
  });

  it('refuses a child with lessons in this class, a full class and a name already there', async () => {
    const to = await classWith('5Д', 5, 'Алиев\tТимур');
    const from = await classWith('5Е', 5, 'Алиев\tТимур\nКаримова\tМадина\nРахимов\tАзиз');
    const [twin, withLessons, last] = from.students;
    if (!twin || !withLessons || !last) throw new Error('no students');

    const sameName = await move(twin.id, to.cls.id);
    expect(sameName.statusCode).toBe(409);
    expect(sameName.json()).toMatchObject({ error: 'name_taken' });

    const { schema } = await import('../src/db/index.js');
    t.database.db
      .insert(schema.grades)
      .values({
        id: 'grade-moved',
        studentId: withLessons.id,
        classId: from.cls.id,
        date: '2026-12-01',
        value: 5,
        source: 'manual',
        createdAt: new Date().toISOString(),
      })
      .run();
    const history = await move(withLessons.id, to.cls.id);
    expect(history.statusCode).toBe(409);
    expect(history.json()).toMatchObject({ error: 'has_history' });

    const same = await move(last.id, from.cls.id);
    expect(same.statusCode).toBe(400);

    const full = await classWith(
      '5Ж',
      5,
      `${CLASS_OF_30}\n${Array.from({ length: MAX_STUDENTS_PER_CLASS - 30 }, (_, i) => `Запасной${'абвгдежзий'[i] ?? ''}\tУченик`).join('\n')}`,
    );
    expect(full.students).toHaveLength(MAX_STUDENTS_PER_CLASS);
    const over = await move(last.id, full.cls.id);
    expect(over.statusCode).toBe(400);
    expect(over.json()).toMatchObject({ error: 'class_full' });

    // Nothing moved.
    expect(await roster(from.cls.id)).toHaveLength(3);
  });

  it('moves neither into nor out of another teacher class', async () => {
    const mine = await classWith('5З', 5, 'Алиев\tТимур');
    const child = mine.students[0];
    if (!child) throw new Error('no student');
    const outsider = await registerOutsider();
    const theirs = CreatedSchema.parse(
      (await createClass({ name: '5И', grade: 5 }, outsider)).json(),
    ).class;

    expect((await move(child.id, theirs.id)).statusCode).toBe(404);
    expect((await move(child.id, mine.cls.id, outsider)).statusCode).toBe(404);
    expect(await roster(mine.cls.id)).toHaveLength(1);
  });

  it('tells the web whether this server is a classroom computer', async () => {
    const me = MeResponseSchema.parse(
      (await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).json(),
    );
    expect(me.classroom).toBe(false);
  });
});

describe('access boundary of the new routes', () => {
  it('hides another teacher class from the roster routes', async () => {
    const classId = (await newClass()).id;
    const added = AddStudentsResponseSchema.parse(
      (await addStudents(classId, 'Алиев\tТимур')).json(),
    );
    const studentId = added.students[0]?.id as string;
    const outsider = await registerOutsider();

    const attempts = [
      {
        method: 'POST' as const,
        url: `/api/classes/${classId}/students`,
        payload: { students: [{ lastName: 'Чужой', firstName: 'Ученик' }] },
      },
      {
        method: 'PATCH' as const,
        url: `/api/students/${studentId}`,
        payload: { lastName: 'Взлом' },
      },
      { method: 'DELETE' as const, url: `/api/students/${studentId}` },
    ];
    for (const attempt of attempts) {
      const res = await t.app.inject({ ...attempt, headers: { cookie: outsider } });
      expect(`${attempt.method} ${attempt.url} → ${res.statusCode}`).toBe(
        `${attempt.method} ${attempt.url} → 404`,
      );
    }
    // Nothing of it changed.
    const mine = ClassDetailsResponseSchema.parse(
      (
        await t.app.inject({ method: 'GET', url: `/api/classes/${classId}`, headers: { cookie } })
      ).json(),
    );
    expect(mine.students).toHaveLength(1);
    expect(mine.students[0]?.lastName).toBe('Алиев');
  });
});
