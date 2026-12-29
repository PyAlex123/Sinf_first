import { z } from 'zod';
import { ProgramIdSchema } from './programs.js';

/**
 * "My classes" at a glance (STAGE7 R2, ADR-027): what the main page and the classes page show of
 * each class the teacher sees, in one request — the programme, the next lesson, how far the class
 * is, the average grade, the eMaktab deadline and a lesson left running.
 */

const id = z.string().min(1);
const isoDate = z.string().min(1);

export const OverviewStageSchema = z.strictObject({
  title: z.string().min(1),
  minutes: z.number().int().positive(),
});
export type OverviewStage = z.infer<typeof OverviewStageSchema>;

export const OverviewNextSchema = z.strictObject({
  lessonId: id,
  title: z.string().min(1),
  /** "Lesson 7": its place in the class's programme, or its number in the course. */
  number: z.number().int().positive(),
  /** 1–4 when the programme sets it. */
  quarter: z.number().int().min(1).max(4).nullable(),
  screens: z.number().int().nonnegative(),
  /** Questions of the lesson's live quiz; 0 when it has none. */
  questions: z.number().int().nonnegative(),
  stages: z.array(OverviewStageSchema),
});
export type OverviewNext = z.infer<typeof OverviewNextSchema>;

export const ClassOverviewSchema = z.strictObject({
  id,
  name: z.string().min(1),
  grade: z.number().int().min(1).max(11),
  studentCount: z.number().int().nonnegative(),
  schoolId: id.nullable(),
  /**
   * Where the next lesson comes from: the class's programme, or — with none chosen — the state
   * programme of the class's grade from the imported lessons; `none` when there is neither.
   */
  source: z.enum(['program', 'state', 'none', 'plan']),
  program: z
    .strictObject({ id: ProgramIdSchema, title: z.string().min(1), mine: z.boolean() })
    .nullable(),
  /**
   * The teacher's plan of the year for the class (stage 11, Y4), when the next lesson comes from
   * it: a plan put together on the board goes before the class's programme.
   */
  plan: z
    .strictObject({ id: z.string().min(1), title: z.string().min(1) })
    .nullable()
    .default(null),
  /** The course of the state programme ("1 класс · II четверть") when `source` is `state`. */
  courseTitle: z.string().nullable(),
  next: OverviewNextSchema.nullable(),
  /** Lessons of the programme the class has had, and all of them. */
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  /** Mean of the class's grades, one decimal; null before the first grade. */
  average: z.number().min(2).max(5).nullable(),
  /** Grades waiting for eMaktab, and the fewest hours left to move them in. */
  emaktabGrades: z.number().int().nonnegative(),
  emaktabHours: z.number().int().positive().nullable(),
  /** A lesson started and not finished; the page tells "now" from "left open" by its start. */
  open: z
    .strictObject({
      sessionId: id,
      lessonId: id,
      lessonTitle: z.string().min(1),
      startedAt: isoDate,
    })
    .nullable(),
  /**
   * Lessons put aside to go on later (stage 9, L1), the newest first: where each stopped. Absent in
   * an answer of an older server.
   */
  postponed: z
    .array(
      z.strictObject({
        sessionId: id,
        lessonId: id,
        lessonTitle: z.string().min(1),
        startedAt: isoDate,
        /** 1-based: "этап 3 из 6, экран 12 из 35". */
        stage: z.number().int().positive(),
        stages: z.number().int().nonnegative(),
        screen: z.number().int().positive(),
        screens: z.number().int().positive(),
      }),
    )
    .default([]),
  lastLessonAt: isoDate.nullable(),
});
export type ClassOverview = z.infer<typeof ClassOverviewSchema>;

export const ClassesOverviewResponseSchema = z.strictObject({
  classes: z.array(ClassOverviewSchema),
});
export type ClassesOverviewResponse = z.infer<typeof ClassesOverviewResponseSchema>;

/**
 * The first course imported: its trainer pictures are the picture codes children log in with (their
 * cards are printed), and its stylesheet dresses the player for lessons that have none of their own.
 */
export const BASE_COURSE_ID = '1-klass-2-chetvert';

export function baseCourse<T extends { id: string }>(courses: readonly T[]): T | undefined {
  return courses.find((c) => c.id === BASE_COURSE_ID) ?? courses[0];
}

/** The grade a course of imported lessons is for: `1-klass-2-chetvert` → 1. */
export function courseGrade(courseId: string): number | null {
  const found = /^(\d{1,2})-klass\b/.exec(courseId);
  const grade = found ? Number(found[1]) : NaN;
  return grade >= 1 && grade <= 11 ? grade : null;
}

/** The quarter an author's course is of, from its id: `1-klass-2-chetvert` → 2; null where it says none. */
export function courseQuarter(courseId: string): number | null {
  const found = /(?:^|-)([1-4])-chetvert(?:-|$)/.exec(courseId);
  return found ? Number(found[1]) : null;
}
