import { and, avg, count, desc, eq, isNotNull, isNull, max } from 'drizzle-orm';
import {
  courseGrade,
  courseQuarter,
  quarterOn,
  SessionStateSchema,
  type ClassOverview,
  type OverviewNext,
  type ProgramItem,
} from '@sinf/shared';
import { visibleClassWhere } from '../auth/access.js';
import type { ContentStore } from '../content/index.js';
import { schema, type Db } from '../db/index.js';
import { emaktabReminders } from './journal.js';
import { yearPlanOf } from './ktp.js';
import { classJournal } from './results.js';

/**
 * "My classes" at a glance (STAGE7 R2): for each class the teacher sees, where it is in its
 * programme, what comes next, its average and what is waiting — one request for the main page and
 * the classes page instead of one per class.
 */

/** Lessons the class has had (started at least once), in the order it had them: a programme's "done". */
export function heldLessons(db: Db, classId: string): Set<string> {
  return new Set(
    db
      .select({ lessonId: schema.sessions.lessonId })
      .from(schema.sessions)
      .where(eq(schema.sessions.classId, classId))
      .orderBy(schema.sessions.startedAt)
      .all()
      .map((s) => s.lessonId),
  );
}

function nextOf(
  content: ContentStore,
  lessonId: string,
  number: number,
  quarter: number | null,
): OverviewNext | null {
  const lesson = content.getLesson(lessonId);
  if (!lesson) return null;
  return {
    lessonId,
    title: lesson.title,
    number,
    quarter,
    screens: lesson.screens.length,
    questions: content.getQuiz(lessonId)?.questions.length ?? 0,
    stages: lesson.stages.map((stage) => ({
      title: stage.title,
      minutes: Math.max(1, stage.endMin - stage.startMin),
    })),
  };
}

type Progress = Pick<
  ClassOverview,
  'source' | 'program' | 'plan' | 'courseTitle' | 'next' | 'done' | 'total'
>;

/** The class's own programme first; with none, the state programme of its grade, if imported. */
function progressOf(
  db: Db,
  content: ContentStore,
  teacherId: string,
  cls: { id: string; grade: number; programId: string | null },
  held: ReadonlySet<string>,
  now: Date,
): Progress {
  // A plan of the year the teacher put together for this class goes first (stage 11, Y4) — when
  // it has ready lessons at all: a plan of topics in words gives the home page nothing to start.
  const year = yearPlanOf(db, teacherId, cls.id);
  if (year?.rows.some((row) => row.lessonId && content.getLesson(row.lessonId))) {
    const { plan, rows } = year;
    const index = rows.findIndex(
      (row) =>
        row.lessonId !== null &&
        !row.isDone &&
        !held.has(row.lessonId) &&
        content.getLesson(row.lessonId) !== undefined,
    );
    const row = index >= 0 ? rows[index] : undefined;
    return {
      source: 'plan',
      program: null,
      plan: { id: plan.id, title: plan.title },
      courseTitle: null,
      next: row?.lessonId ? nextOf(content, row.lessonId, index + 1, row.quarter) : null,
      done: rows.filter((r) => r.isDone || (r.lessonId !== null && held.has(r.lessonId))).length,
      total: rows.length,
    };
  }

  const program = cls.programId
    ? db
        .select()
        .from(schema.programs)
        .where(and(eq(schema.programs.id, cls.programId), isNull(schema.programs.deletedAt)))
        .get()
    : undefined;
  if (program) {
    const items: readonly ProgramItem[] = program.items;
    const index = items.findIndex(
      (item) => !held.has(item.lessonId) && content.getLesson(item.lessonId) !== undefined,
    );
    const item = index >= 0 ? items[index] : undefined;
    return {
      source: 'program',
      program: { id: program.id, title: program.title, mine: program.ownerId === teacherId },
      plan: null,
      courseTitle: null,
      next: item ? nextOf(content, item.lessonId, index + 1, item.quarter) : null,
      done: items.filter((i) => held.has(i.lessonId)).length,
      total: items.length,
    };
  }

  const courses = content.courses.filter((course) => courseGrade(course.id) === cls.grade);
  const lessons = courses.flatMap((course) =>
    course.lessons
      .filter((lesson) => lesson.group === 'gos')
      .sort((a, b) => a.num - b.num)
      .map((lesson) => ({ lesson, course })),
  );
  if (lessons.length === 0) {
    return {
      source: 'none',
      program: null,
      plan: null,
      courseTitle: null,
      next: null,
      done: 0,
      total: 0,
    };
  }
  // A class goes on from the lesson it had last, and one that has had none begins with the quarter
  // of the year: whoever joins in November is not sent back to September.
  const last = [...held].findLast((id) => lessons.some(({ lesson }) => lesson.id === id));
  const quarter = quarterOn(now.toISOString().slice(0, 10));
  const from = last
    ? lessons.findIndex(({ lesson }) => lesson.id === last) + 1
    : Math.max(
        0,
        lessons.findIndex(({ course }) => (courseQuarter(course.id) ?? 0) >= quarter),
      );
  const first = lessons.slice(from).find(({ lesson }) => !held.has(lesson.id));
  return {
    source: 'state',
    program: null,
    plan: null,
    courseTitle: (first ?? lessons[0])?.course.title ?? null,
    next: first ? nextOf(content, first.lesson.id, first.lesson.num, null) : null,
    done: lessons.filter(({ lesson }) => held.has(lesson.id)).length,
    total: lessons.length,
  };
}

export function classesOverview(
  db: Db,
  content: ContentStore,
  teacherId: string,
  options: { emaktab: boolean; now?: Date },
): ClassOverview[] {
  const classes = db
    .select({
      id: schema.classes.id,
      name: schema.classes.name,
      grade: schema.classes.grade,
      schoolId: schema.classes.schoolId,
      programId: schema.classes.programId,
      studentCount: count(schema.students.id),
    })
    .from(schema.classes)
    // Virtual students of the demo (S1.15) are not members of the class.
    .leftJoin(
      schema.students,
      and(eq(schema.students.classId, schema.classes.id), eq(schema.students.isVirtual, false)),
    )
    .where(visibleClassWhere(db, teacherId))
    .groupBy(schema.classes.id)
    .orderBy(schema.classes.grade, schema.classes.name)
    .all();

  return classes.map((cls) => {
    const held = heldLessons(db, cls.id);
    const progress = progressOf(db, content, teacherId, cls, held, options.now ?? new Date());

    const mean = db
      .select({ value: avg(schema.grades.value) })
      .from(schema.grades)
      .where(and(eq(schema.grades.classId, cls.id), isNotNull(schema.grades.value)))
      .get()?.value;
    const average =
      mean == null ? null : Math.min(5, Math.max(2, Math.round(Number(mean) * 10) / 10));

    const journal = options.emaktab ? classJournal(db, content, cls.id) : undefined;
    const due = journal ? emaktabReminders([journal], options.now) : [];

    const open = db
      .select({
        id: schema.sessions.id,
        lessonId: schema.sessions.lessonId,
        startedAt: schema.sessions.startedAt,
      })
      .from(schema.sessions)
      .where(and(eq(schema.sessions.classId, cls.id), eq(schema.sessions.status, 'active')))
      .orderBy(desc(schema.sessions.startedAt))
      .get();
    const postponed = db
      .select({
        id: schema.sessions.id,
        lessonId: schema.sessions.lessonId,
        startedAt: schema.sessions.startedAt,
        stateJson: schema.sessions.stateJson,
      })
      .from(schema.sessions)
      .where(and(eq(schema.sessions.classId, cls.id), eq(schema.sessions.status, 'postponed')))
      .orderBy(desc(schema.sessions.startedAt))
      .limit(5)
      .all()
      .map((row) => {
        const lesson = content.getLesson(row.lessonId);
        const state = SessionStateSchema.safeParse(
          (row.stateJson as { state?: unknown } | null)?.state,
        );
        return {
          sessionId: row.id,
          lessonId: row.lessonId,
          lessonTitle: lesson?.title ?? row.lessonId,
          startedAt: row.startedAt,
          stage: (state.success ? state.data.stage.index : 0) + 1,
          stages: lesson?.stages.length ?? 0,
          screen: (state.success ? state.data.screenIndex : 0) + 1,
          screens: state.success ? state.data.screenCount : (lesson?.screens.length ?? 1),
        };
      });
    const last = db
      .select({ at: max(schema.sessions.startedAt) })
      .from(schema.sessions)
      .where(eq(schema.sessions.classId, cls.id))
      .get()?.at;

    return {
      id: cls.id,
      name: cls.name,
      grade: cls.grade,
      studentCount: cls.studentCount,
      schoolId: cls.schoolId,
      ...progress,
      average,
      emaktabGrades: due.reduce((sum, d) => sum + d.grades, 0),
      emaktabHours: due.length > 0 ? Math.min(...due.map((d) => d.hoursLeft)) : null,
      open: open
        ? {
            sessionId: open.id,
            lessonId: open.lessonId,
            lessonTitle: content.getLesson(open.lessonId)?.title ?? open.lessonId,
            startedAt: open.startedAt,
          }
        : null,
      postponed,
      lastLessonAt: last ?? null,
    };
  });
}
