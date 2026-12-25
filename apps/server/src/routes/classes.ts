import { randomUUID } from 'node:crypto';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import {
  AddStudentsSchema,
  classKey,
  CreateClassesSchema,
  CreateClassSchema,
  ImportStudentsSchema,
  LocaleSchema,
  parallelOf,
  MoveStudentSchema,
  MAX_STUDENTS_PER_CLASS,
  SeatUpdateSchema,
  UpdateClassSchema,
  UpdateClassSettingsSchema,
  UpdateStudentSchema,
  type AddStudentsResponse,
  type ClassDetailsResponse,
  type ClassesOverviewResponse,
  type ClassSettings,
  type ClassSummary,
  type CreateClassesResponse,
  type ImportStudentsResponse,
  type Locale,
  type MoveStudentResponse,
  type SeatPlan,
  type Student,
  type StudentCodeResponse,
  type Teacher,
} from '@sinf/shared';
import { requireClass, requireStudent, schoolsOf, type ClassRow } from '../auth/access.js';
import { hashSecret, hashSecretSync } from '../auth/password.js';
import { buildXlsx, XLSX_MIME } from '../services/xlsx.js';
import { attachmentHeader } from './results.js';
import { ensureHomeCodes } from '../services/student-files.js';
import { requireTeacher } from '../auth/teacher.js';
import { schema } from '../db/index.js';
import { requireClassSeat, requirePersonalSeat } from '../services/licenses.js';
import { ApiHttpError, notFound } from '../errors.js';
import { classesOverview } from '../services/class-overview.js';
import { moveSeat, seatPlan } from '../services/seats.js';
import {
  DEFAULT_CODE_PICS,
  randomDigitCode,
  randomPictureCode,
  splitCode,
} from '../services/codes.js';

const Params = z.object({ id: z.string().min(1) });
const LangQuery = z.object({ lang: LocaleSchema.optional() });

/** The students' template in the teacher's language (F8): the header the import recognises. */
const STUDENTS_TEMPLATE: Record<Locale, { file: string; head: string[]; rows: string[][] }> = {
  ru: {
    file: 'Ученики-шаблон.xlsx',
    head: ['Класс', 'Фамилия', 'Имя'],
    rows: [
      ['5А', 'Алиев', 'Тимур'],
      ['5А', 'Каримова', 'Нилуфар'],
      ['5Б', 'Юсупов', 'Сардор'],
    ],
  },
  uz: {
    file: 'Oquvchilar-shablon.xlsx',
    head: ['Sinf', 'Familiya', 'Ism'],
    rows: [
      ['5A', 'Aliyev', 'Temur'],
      ['5A', 'Karimova', 'Nilufar'],
      ['5B', 'Yusupov', 'Sardor'],
    ],
  },
  en: {
    file: 'Students-template.xlsx',
    head: ['Class', 'Surname', 'First name'],
    rows: [
      ['5A', 'Aliyev', 'Temur'],
      ['5A', 'Karimova', 'Nilufar'],
      ['5B', 'Yusupov', 'Sardor'],
    ],
  },
};

export function studentsTemplateXlsx(locale: Locale): Uint8Array {
  const t = STUDENTS_TEMPLATE[locale];
  return buildXlsx({
    name: t.head[0] ?? 'Sheet1',
    rows: [t.head.map((value) => ({ value, style: 'boldCenter' as const })), ...t.rows],
    widths: [10, 22, 18],
    freeze: { rows: 1, cols: 1 },
  });
}

type StudentRow = typeof schema.students.$inferSelect;

/** Same name twice in a class is a mistake, whatever the letter case. */
function nameKey(name: { lastName: string; firstName: string }): string {
  return `${name.lastName.toLowerCase()}|${name.firstName.toLowerCase()}`;
}

function toStudent(row: StudentRow): Student {
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    codeKind: row.codeKind,
    code: splitCode(row.codeKind, row.codePublic),
  };
}

/** "2025/2026": a school year starts in September, so before September it is the previous one. */
export function currentAcademicYear(now = new Date()): string {
  const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}/${start + 1}`;
}

/** Picture codes for the youngest, digits from the third grade on (services/codes.ts). */
function codeKindFor(grade: number): 'pics' | 'digits' {
  return grade <= 2 ? 'pics' : 'digits';
}

/** Surname, then first name — the order of the class register and of the printed cards. */
function byName(
  a: { lastName: string; firstName: string },
  b: { lastName: string; firstName: string },
): number {
  return a.lastName.localeCompare(b.lastName, 'ru') || a.firstName.localeCompare(b.firstName, 'ru');
}

/** Class details and student codes for the teacher (S1.6); creating classes and rosters (S2.2). */
export const classRoutes: FastifyPluginCallback = (app, _opts, done) => {
  const { db, content } = app.ctx;

  /** The register: virtual students of the demo (S1.15) are not on it and get no cards. */
  const studentsOf = (classId: string): StudentRow[] =>
    db
      .select()
      .from(schema.students)
      .where(and(eq(schema.students.classId, classId), eq(schema.students.isVirtual, false)))
      .orderBy(schema.students.sortOrder)
      .all();

  const schoolNameOf = (schoolId: string | null): string | null =>
    schoolId
      ? (db.select().from(schema.schools).where(eq(schema.schools.id, schoolId)).get()?.name ??
        null)
      : null;

  const summaryOf = (cls: ClassRow, studentCount: number): ClassSummary => ({
    id: cls.id,
    name: cls.name,
    grade: cls.grade,
    academicYear: cls.academicYear,
    settings: cls.settings,
    studentCount,
    schoolId: cls.schoolId,
    schoolName: schoolNameOf(cls.schoolId),
    homeCode: cls.homeCode,
  });

  /**
   * Settings belong to the teachers of the class, not to everyone at its school; and on a school
   * computer they come down from the platform with the roster, so a change there would not last.
   */
  const canEditSettings = (cls: ClassRow, teacher: Teacher): boolean => {
    if (app.sync) return false;
    if (cls.ownerId === teacher.id) return true;
    return Boolean(
      db
        .select({ userId: schema.classTeachers.userId })
        .from(schema.classTeachers)
        .where(
          and(
            eq(schema.classTeachers.classId, cls.id),
            eq(schema.classTeachers.userId, teacher.id),
          ),
        )
        .get(),
    );
  };

  const details = (cls: ClassRow, teacher: Teacher): ClassDetailsResponse => {
    const students = studentsOf(cls.id);
    return {
      class: summaryOf(cls, students.length),
      students: students.map(toStudent),
      canEditSettings: canEditSettings(cls, teacher),
    };
  };

  /** Keeps the register in alphabetical order after every change (S2.2). */
  const renumber = (classId: string): void => {
    const rows = [...studentsOf(classId)].sort(byName);
    db.transaction((tx) => {
      rows.forEach((row, i) => {
        if (row.sortOrder !== i + 1) {
          tx.update(schema.students)
            .set({ sortOrder: i + 1 })
            .where(eq(schema.students.id, row.id))
            .run();
        }
      });
    });
  };

  // Every class the teacher sees, at a glance (STAGE7 R2): main page and "My classes".
  app.get(
    '/classes/overview',
    { preHandler: requireTeacher },
    (request): ClassesOverviewResponse => ({
      classes: classesOverview(db, content, (request.teacher as Teacher).id, {
        // On a school computer eMaktab is not kept (W12): the website reminds.
        emaktab: app.sync?.link() == null,
      }),
    }),
  );

  app.get('/classes/:id', { preHandler: requireTeacher }, (request): ClassDetailsResponse => {
    const { id } = Params.parse(request.params);
    const teacher = request.teacher as Teacher;
    return details(requireClass(db, teacher, id), teacher);
  });

  /**
   * The seating of the class (stage 3, H8): which child sits at which computer of the room. It lives
   * on the teacher's computer only (`CLASSROOM_MODE`, ADR-014); elsewhere there is no room.
   */
  app.get('/classes/:id/seats', { preHandler: requireTeacher }, (request): SeatPlan => {
    if (!app.ctx.config.classroom) throw notFound('Not a classroom computer');
    const { id } = Params.parse(request.params);
    const cls = requireClass(db, request.teacher as Teacher, id);
    return seatPlan(db, cls.id);
  });

  /** The teacher moves a child to a computer, swaps two, or frees a computer (H8). */
  app.put('/classes/:id/seats', { preHandler: requireTeacher }, (request): SeatPlan => {
    if (!app.ctx.config.classroom) throw notFound('Not a classroom computer');
    const { id } = Params.parse(request.params);
    const body = SeatUpdateSchema.parse(request.body);
    const cls = requireClass(db, request.teacher as Teacher, id);
    if (body.studentId !== null) {
      const student = db
        .select()
        .from(schema.students)
        .where(eq(schema.students.id, body.studentId))
        .get();
      // Only a real child of this class sits at a computer: virtual ones play on the server (S1.15).
      if (!student || student.classId !== cls.id || !student.isActive || student.isVirtual) {
        throw new ApiHttpError(400, 'not_in_class', 'Student is not in this class');
      }
    }
    moveSeat(db, cls.id, body.pc, body.studentId);
    request.log.info({ classId: cls.id, pc: body.pc, studentId: body.studentId }, 'seat moved');
    return seatPlan(db, cls.id);
  });

  /** "Turn stars into a 2–5 grade" (S1.13). Grades are worked out on reading, so past lessons follow. */
  app.patch(
    '/classes/:id/settings',
    { preHandler: requireTeacher },
    (request): ClassDetailsResponse => {
      const { id } = Params.parse(request.params);
      const body = UpdateClassSettingsSchema.parse(request.body);
      const teacher = request.teacher as Teacher;
      const cls = requireClass(db, teacher, id);
      if (!canEditSettings(cls, teacher)) {
        throw new ApiHttpError(
          403,
          'settings_locked',
          app.sync
            ? 'Class settings are changed on the platform'
            : 'Only a teacher of this class changes its settings',
        );
      }
      const settings: ClassSettings = { ...cls.settings, starsToGrade: body.starsToGrade };
      db.update(schema.classes).set({ settings }).where(eq(schema.classes.id, cls.id)).run();
      request.log.info(
        { classId: cls.id, starsToGrade: body.starsToGrade },
        'class settings changed',
      );
      return details({ ...cls, settings }, teacher);
    },
  );

  /** A class of a school the teacher belongs to, or a personal one when they belong to none (ADR-009). */
  const schoolFor = (teacher: Teacher, wanted: string | undefined): string | null => {
    const schools = schoolsOf(db, teacher.id);
    if (wanted) {
      if (!schools.includes(wanted)) throw new ApiHttpError(404, 'not_found', 'School not found');
      return wanted;
    }
    if (schools.length === 1) return schools[0] as string;
    if (schools.length > 1) {
      throw new ApiHttpError(400, 'school_required', 'Choose the school for this class');
    }
    return null;
  };

  type NewClass = ClassRow;

  /**
   * One more class, its creator its teacher. What the school paid for, or the free plan's one
   * personal class (stage 6, B2), is checked first: inside a transaction, a refusal undoes the rest.
   */
  const insertClass = (
    tx: Pick<typeof db, 'insert' | 'select'>,
    teacher: Teacher,
    schoolId: string | null,
    fields: { name: string; grade: number; academicYear?: string | undefined },
  ): NewClass => {
    if (schoolId) requireClassSeat(db, schoolId);
    else requirePersonalSeat(db, teacher.id);
    const settings: ClassSettings = {
      starsToGrade: fields.grade >= 3,
      codePics: [...DEFAULT_CODE_PICS],
    };
    const row: NewClass = {
      id: randomUUID(),
      schoolId,
      ownerId: teacher.id,
      name: fields.name,
      grade: fields.grade,
      academicYear: fields.academicYear ?? currentAcademicYear(),
      settings,
      createdAt: new Date().toISOString(),
      homeCode: null,
      programId: null,
      deletedAt: null,
    };
    tx.insert(schema.classes).values(row).run();
    tx.insert(schema.classTeachers)
      .values({ classId: row.id, userId: teacher.id, createdAt: row.createdAt })
      .run();
    return row;
  };

  /** The code for "Мои работы" at home; a school computer gets the platform's with the roster. */
  const withHomeCode = (row: NewClass): ClassRow => {
    const homeCode =
      db
        .select({ homeCode: schema.classes.homeCode })
        .from(schema.classes)
        .where(eq(schema.classes.id, row.id))
        .get()?.homeCode ?? null;
    return { ...row, homeCode };
  };

  /**
   * The live classes a new name must not repeat (ADR-032): of the school, whoever made them, or the
   * teacher's personal ones — of the same school year.
   */
  const takenNames = (
    teacher: Teacher,
    schoolId: string | null,
    year: string,
  ): Map<string, ClassRow> =>
    new Map(
      db
        .select()
        .from(schema.classes)
        .where(
          and(
            schoolId
              ? eq(schema.classes.schoolId, schoolId)
              : and(eq(schema.classes.ownerId, teacher.id), isNull(schema.classes.schoolId)),
            eq(schema.classes.academicYear, year),
            isNull(schema.classes.deletedAt),
          ),
        )
        .all()
        .map((row) => [classKey(row.name), row]),
    );

  app.post('/classes', { preHandler: requireTeacher }, (request): { class: ClassSummary } => {
    const body = CreateClassSchema.parse(request.body);
    const teacher = request.teacher as Teacher;
    const schoolId = schoolFor(teacher, body.schoolId);
    const row = db.transaction((tx) => insertClass(tx, teacher, schoolId, body));
    if (!app.sync) ensureHomeCodes(db);
    request.log.info({ classId: row.id, schoolId }, 'class created');
    return { class: summaryOf(withHomeCode(row), 0) };
  });

  /**
   * Several classes at once, from the grid (fix_bug F7, ADR-032): the ones already there are
   * skipped; the rest are made together or, past what the school paid for, not at all.
   */
  app.post('/classes/bulk', { preHandler: requireTeacher }, (request): CreateClassesResponse => {
    const body = CreateClassesSchema.parse(request.body);
    const teacher = request.teacher as Teacher;
    const schoolId = schoolFor(teacher, body.schoolId);
    const year = currentAcademicYear();
    const taken = takenNames(teacher, schoolId, year);
    const skipped: string[] = [];
    const fresh: { name: string; grade: number }[] = [];
    for (const c of body.classes) {
      const key = classKey(c.name);
      if (!key || taken.has(key) || fresh.some((f) => classKey(f.name) === key)) {
        skipped.push(c.name);
        continue;
      }
      fresh.push(c);
    }
    const rows = db.transaction((tx) =>
      fresh.map((c) => insertClass(tx, teacher, schoolId, { ...c, academicYear: year })),
    );
    if (rows.length > 0 && !app.sync) ensureHomeCodes(db);
    request.log.info(
      { schoolId, created: rows.length, skipped: skipped.length },
      'classes created',
    );
    return { created: rows.map((row) => summaryOf(withHomeCode(row), 0)), skipped };
  });

  /** The teachers of the class, on the platform; a school computer's copy would be overwritten. */
  const requireEditable = (cls: ClassRow, teacher: Teacher): void => {
    if (!canEditSettings(cls, teacher)) {
      throw new ApiHttpError(
        403,
        'class_locked',
        app.sync
          ? 'Classes are changed on the platform'
          : 'Only a teacher of this class changes it',
      );
    }
  };

  /** A new name or parallel ("5а" → "5А"); a name another class has is refused (ADR-032). */
  app.patch('/classes/:id', { preHandler: requireTeacher }, (request): ClassDetailsResponse => {
    const { id } = Params.parse(request.params);
    const body = UpdateClassSchema.parse(request.body);
    const teacher = request.teacher as Teacher;
    const cls = requireClass(db, teacher, id);
    requireEditable(cls, teacher);
    const same = takenNames(teacher, cls.schoolId, cls.academicYear).get(classKey(body.name));
    if (same && same.id !== cls.id) {
      throw new ApiHttpError(409, 'class_exists', 'There is a class with this name already', {
        name: same.name,
      });
    }
    db.update(schema.classes)
      .set({ name: body.name, grade: body.grade })
      .where(eq(schema.classes.id, cls.id))
      .run();
    request.log.info({ classId: cls.id }, 'class changed');
    return details({ ...cls, name: body.name, grade: body.grade }, teacher);
  });

  /**
   * Deletes a class (ADR-032): it leaves the lists, the license and the school computers; its
   * lessons, grades and works stay in the database. Not while a lesson of it is on.
   */
  app.delete('/classes/:id', { preHandler: requireTeacher }, (request): { ok: true } => {
    const { id } = Params.parse(request.params);
    const teacher = request.teacher as Teacher;
    const cls = requireClass(db, teacher, id);
    requireEditable(cls, teacher);
    if (app.sessions.activeSessionOfClass(cls.id)) {
      throw new ApiHttpError(409, 'class_in_lesson', 'The class has a lesson on now');
    }
    db.update(schema.classes)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(schema.classes.id, cls.id))
      .run();
    request.log.info({ classId: cls.id }, 'class deleted');
    return { ok: true };
  });

  /**
   * Who of `names` is new to the class, each with a fresh code; the rest are skipped. A class never
   * grows past 40 (CLAUDE.md §2): then nobody is added.
   */
  const freshStudents = (
    cls: { name: string; grade: number; codePics: string[] },
    existing: StudentRow[],
    names: readonly { lastName: string; firstName: string }[],
  ): {
    skipped: string[];
    kind: 'pics' | 'digits';
    fresh: { lastName: string; firstName: string; code: string }[];
  } => {
    const have = new Set(existing.map((st) => nameKey(st)));
    const skipped: string[] = [];
    const chosen: { lastName: string; firstName: string }[] = [];
    for (const name of names) {
      if (have.has(nameKey(name))) {
        skipped.push(`${name.lastName} ${name.firstName}`);
        continue;
      }
      have.add(nameKey(name));
      chosen.push(name);
    }
    if (existing.length + chosen.length > MAX_STUDENTS_PER_CLASS) {
      throw new ApiHttpError(
        400,
        'class_full',
        `A class holds at most ${MAX_STUDENTS_PER_CLASS} students`,
        {
          limit: MAX_STUDENTS_PER_CLASS,
          current: existing.length,
          adding: chosen.length,
          name: cls.name,
        },
      );
    }
    const kind = codeKindFor(cls.grade);
    const taken = new Set(existing.map((st) => st.codePublic));
    const fresh = chosen.map((name) => {
      const code =
        kind === 'pics' ? randomPictureCode(cls.codePics, taken) : randomDigitCode(taken);
      taken.add(code);
      return { ...name, code };
    });
    return { skipped, kind, fresh };
  };

  const studentRow = (
    classId: string,
    kind: 'pics' | 'digits',
    st: { lastName: string; firstName: string; code: string },
    codeHash: string,
    sortOrder: number,
  ): StudentRow => ({
    id: randomUUID(),
    classId,
    firstName: st.firstName,
    lastName: st.lastName,
    codeKind: kind,
    codeHash,
    codePublic: st.code,
    isVirtual: false,
    isActive: true,
    sortOrder,
  });

  /** Adds a pasted roster. Names already in the class are skipped, never duplicated. */
  app.post(
    '/classes/:id/students',
    { preHandler: requireTeacher },
    (request): AddStudentsResponse => {
      const { id } = Params.parse(request.params);
      const body = AddStudentsSchema.parse(request.body);
      const cls = requireClass(db, request.teacher as Teacher, id);
      const existing = studentsOf(cls.id);
      const { skipped, kind, fresh } = freshStudents(
        { name: cls.name, grade: cls.grade, codePics: cls.settings.codePics },
        existing,
        body.students,
      );
      if (fresh.length > 0) {
        const rows = fresh.map((st, i) =>
          studentRow(cls.id, kind, st, hashSecretSync(st.code), existing.length + i + 1),
        );
        db.insert(schema.students).values(rows).run();
        renumber(cls.id);
      }
      request.log.info(
        { classId: cls.id, added: fresh.length, skipped: skipped.length },
        'roster added',
      );
      return { ...details(cls, request.teacher as Teacher), added: fresh.length, skipped };
    },
  );

  /**
   * Students of several classes from one Excel table (fix_bug F8, ADR-032): the classes it names
   * that are not there are made, the children already in their class are skipped; all of it at
   * once or, if anything is refused (a class past 40, past the license), nothing.
   */
  app.post(
    '/students/import',
    { preHandler: requireTeacher },
    async (request): Promise<ImportStudentsResponse> => {
      const body = ImportStudentsSchema.parse(request.body);
      const teacher = request.teacher as Teacher;
      const schoolId = schoolFor(teacher, body.schoolId);
      const year = currentAcademicYear();
      const taken = takenNames(teacher, schoolId, year);
      const groups = new Map<
        string,
        { name: string; names: { lastName: string; firstName: string }[] }
      >();
      for (const row of body.rows) {
        const key = classKey(row.className);
        const group = groups.get(key) ?? { name: row.className, names: [] };
        group.names.push({ lastName: row.lastName, firstName: row.firstName });
        groups.set(key, group);
      }
      const plans = [...groups.entries()].map(([key, group]) => {
        const found = taken.get(key);
        const cls = found ? requireClass(db, teacher, found.id) : null;
        const grade = cls?.grade ?? parallelOf(group.name);
        if (!grade) {
          throw new ApiHttpError(400, 'class_grade', 'A new class needs a parallel', {
            name: group.name,
          });
        }
        const existing = cls ? studentsOf(cls.id) : [];
        const codePics = cls?.settings.codePics ?? [...DEFAULT_CODE_PICS];
        return {
          cls,
          name: group.name,
          grade,
          existing,
          ...freshStudents({ name: group.name, grade, codePics }, existing, group.names),
        };
      });
      // The codes are hashed off the main thread: a whole school is hundreds of them.
      const hashes = await Promise.all(
        plans.map((plan) => Promise.all(plan.fresh.map((st) => hashSecret(st.code)))),
      );
      const touched = db.transaction((tx) =>
        plans.map((plan, p) => {
          const classId =
            plan.cls?.id ??
            insertClass(tx, teacher, schoolId, {
              name: plan.name,
              grade: plan.grade,
              academicYear: year,
            }).id;
          const rows = plan.fresh.map((st, i) =>
            studentRow(classId, plan.kind, st, hashes[p]?.[i] ?? '', plan.existing.length + i + 1),
          );
          if (rows.length > 0) tx.insert(schema.students).values(rows).run();
          return classId;
        }),
      );
      for (const classId of touched) renumber(classId);
      const createdClasses = plans.filter((plan) => !plan.cls).map((plan) => plan.name);
      if (createdClasses.length > 0 && !app.sync) ensureHomeCodes(db);
      const added = plans.reduce((sum, plan) => sum + plan.fresh.length, 0);
      request.log.info(
        { schoolId, added, classes: plans.length, created: createdClasses.length },
        'students imported',
      );
      return {
        createdClasses,
        added,
        skipped: plans.flatMap((plan) => plan.skipped.map((name) => `${plan.name}: ${name}`)),
      };
    },
  );

  /** An empty table to fill in Excel and load back: class, surname, first name (F8). */
  app.get('/students/template.xlsx', { preHandler: requireTeacher }, (request, reply) => {
    const { lang } = LangQuery.parse(request.query);
    const locale = lang ?? (request.teacher as Teacher).locale;
    return reply
      .header('Content-Type', XLSX_MIME)
      .header('Content-Disposition', attachmentHeader(STUDENTS_TEMPLATE[locale].file))
      .header('Cache-Control', 'no-store')
      .send(Buffer.from(studentsTemplateXlsx(locale)));
  });

  /** Fixes a misspelled name; the code and the card stay as they are. */
  app.patch('/students/:id', { preHandler: requireTeacher }, (request): ClassDetailsResponse => {
    const { id } = Params.parse(request.params);
    const body = UpdateStudentSchema.parse(request.body);
    const { student, class: cls } = requireStudent(db, request.teacher as Teacher, id);
    db.update(schema.students)
      .set({
        lastName: body.lastName ?? student.lastName,
        firstName: body.firstName ?? student.firstName,
      })
      .where(eq(schema.students.id, id))
      .run();
    renumber(cls.id);
    return details(cls, request.teacher as Teacher);
  });

  /** Has the child taken part in a lesson: joined it, answered a screen or left a trace? */
  const hasHistory = (studentId: string): boolean =>
    Boolean(
      db
        .select({ id: schema.attendance.studentId })
        .from(schema.attendance)
        .where(eq(schema.attendance.studentId, studentId))
        .get() ??
      db
        .select({ id: schema.screenResults.studentId })
        .from(schema.screenResults)
        .where(eq(schema.screenResults.studentId, studentId))
        .get() ??
      db
        .select({ id: schema.activityEvents.studentId })
        .from(schema.activityEvents)
        .where(eq(schema.activityEvents.studentId, studentId))
        .get() ??
      db
        .select({ id: schema.grades.studentId })
        .from(schema.grades)
        .where(eq(schema.grades.studentId, studentId))
        .get() ??
      db
        .select({ id: schema.quizAttempts.studentId })
        .from(schema.quizAttempts)
        .where(eq(schema.quizAttempts.studentId, studentId))
        .get() ??
      db
        .select({ id: schema.practiceResults.studentId })
        .from(schema.practiceResults)
        .where(eq(schema.practiceResults.studentId, studentId))
        .get(),
    );

  /**
   * Removes a student. One who already took part in a lesson is only switched off, so the register and
   * the results of past lessons keep making sense.
   */
  app.delete('/students/:id', { preHandler: requireTeacher }, (request): ClassDetailsResponse => {
    const { id } = Params.parse(request.params);
    const { class: cls } = requireStudent(db, request.teacher as Teacher, id);
    if (hasHistory(id)) {
      db.update(schema.students).set({ isActive: false }).where(eq(schema.students.id, id)).run();
      request.log.info({ studentId: id }, 'student deactivated (has lesson history)');
    } else {
      db.delete(schema.students).where(eq(schema.students.id, id)).run();
      request.log.info({ studentId: id }, 'student removed');
    }
    renumber(cls.id);
    return details(cls, request.teacher as Teacher);
  });

  /**
   * Moves a child to another class of the same school (STAGE7 R3, ADR-027): pasted into the wrong
   * class, or moved at the start of the year. The record moves with its "Мои работы"; the code stays
   * when it fits the new class, otherwise a new one is issued. A child who already has lessons here is
   * not moved: the journal and the results of those lessons belong to this class (the author decides
   * how a transfer with history should work).
   */
  app.post('/students/:id/move', { preHandler: requireTeacher }, (request): MoveStudentResponse => {
    const { id } = Params.parse(request.params);
    const body = MoveStudentSchema.parse(request.body);
    const teacher = request.teacher as Teacher;
    const { student, class: from } = requireStudent(db, teacher, id);
    const to = requireClass(db, teacher, body.classId);
    if (to.id === from.id) throw new ApiHttpError(400, 'same_class', 'The child is already there');
    if (to.schoolId !== from.schoolId) {
      throw new ApiHttpError(400, 'other_school', 'Only within one school');
    }
    if (student.isVirtual) throw new ApiHttpError(400, 'virtual', 'A demo student stays put');
    if (hasHistory(id)) {
      throw new ApiHttpError(409, 'has_history', 'The child already has lessons in this class');
    }
    const others = studentsOf(to.id);
    if (others.length >= MAX_STUDENTS_PER_CLASS) {
      throw new ApiHttpError(
        400,
        'class_full',
        `A class holds at most ${MAX_STUDENTS_PER_CLASS} students`,
        { limit: MAX_STUDENTS_PER_CLASS, current: others.length, adding: 1 },
      );
    }
    if (others.some((s) => nameKey(s) === nameKey(student))) {
      throw new ApiHttpError(409, 'name_taken', 'A child of that name is already there');
    }
    // The code stays if it is of the new class's kind, made of its pictures and nobody's there.
    const kind = codeKindFor(to.grade);
    const taken = new Set(others.map((s) => s.codePublic));
    const fits =
      kind === student.codeKind &&
      !taken.has(student.codePublic) &&
      (kind === 'digits' ||
        splitCode('pics', student.codePublic).every((pic) => to.settings.codePics.includes(pic)));
    const code = fits
      ? student.codePublic
      : kind === 'pics'
        ? randomPictureCode(to.settings.codePics, taken)
        : randomDigitCode(taken);
    db.transaction((tx) => {
      // The seat was this class's: in the new one the child picks their computer again (H8).
      tx.delete(schema.seats).where(eq(schema.seats.studentId, id)).run();
      tx.update(schema.students)
        .set({
          classId: to.id,
          sortOrder: others.length + 1,
          ...(fits ? {} : { codeKind: kind, codePublic: code, codeHash: hashSecretSync(code) }),
        })
        .where(eq(schema.students.id, id))
        .run();
    });
    renumber(from.id);
    renumber(to.id);
    request.log.info(
      { studentId: id, from: from.id, to: to.id, codeChanged: !fits },
      'student moved',
    );
    return { ...details(from, teacher), codeChanged: !fits };
  });

  /** Issues a new code; the old card stops working. */
  app.post('/students/:id/code', { preHandler: requireTeacher }, (request): StudentCodeResponse => {
    const { id } = Params.parse(request.params);
    const { student, class: cls } = requireStudent(db, request.teacher as Teacher, id);
    // Codes of the other students, plus this student's current code: "new code" must really change it.
    const taken = new Set(
      db
        .select({ code: schema.students.codePublic })
        .from(schema.students)
        .where(and(eq(schema.students.classId, cls.id), ne(schema.students.id, id)))
        .all()
        .map((r) => r.code),
    );
    taken.add(student.codePublic);
    const code =
      student.codeKind === 'pics'
        ? randomPictureCode(cls.settings.codePics, taken)
        : randomDigitCode(taken);
    db.update(schema.students)
      .set({ codePublic: code, codeHash: hashSecretSync(code) })
      .where(eq(schema.students.id, id))
      .run();
    request.log.info({ studentId: id }, 'student code reissued');
    const updated = db.select().from(schema.students).where(eq(schema.students.id, id)).get();
    return { student: toStudent(updated as StudentRow) };
  });

  done();
};
