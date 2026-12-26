import { z } from 'zod';

/**
 * "Calendar of lessons" (STAGE7 R7, ADR-027): the lessons this teacher has started in a span of
 * days, by the school's clock (`lessonDate`). The page asks for a week at a time.
 */

const id = z.string().min(1);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** At most six weeks in one request: a month view with its edges, never a whole year. */
export const CALENDAR_MAX_DAYS = 42;

export const CalendarQuerySchema = z
  .strictObject({ from: day, to: day })
  .refine((q) => q.from <= q.to, { message: '`from` is after `to`' })
  .refine((q) => daysBetween(q.from, q.to) < CALENDAR_MAX_DAYS, {
    message: `At most ${CALENDAR_MAX_DAYS} days`,
  });
export type CalendarQuery = z.infer<typeof CalendarQuerySchema>;

export const CalendarLessonSchema = z.strictObject({
  sessionId: id,
  classId: id,
  className: z.string().min(1),
  lessonId: id,
  lessonTitle: z.string().min(1),
  /** `YYYY-MM-DD` of the start by the school's clock. */
  date: day,
  startedAt: z.string().min(1),
  endedAt: z.string().min(1).nullable(),
  status: z.enum(['active', 'postponed', 'ended']),
  /** Had the teacher read the preparation when the lesson started (stage 9, L2)? Null — not kept. */
  prepared: z.boolean().nullable().default(null),
});
export type CalendarLesson = z.infer<typeof CalendarLessonSchema>;

/**
 * A lesson of a plan of the year that falls on a day and has not been held yet (stage 11, Y4): the
 * calendar shows what is coming, not only what was.
 */
export const CalendarPlannedSchema = z.strictObject({
  planId: id,
  rowId: id,
  classId: id,
  className: z.string().min(1),
  date: day,
  /** The lesson's number in the year. */
  number: z.number().int().positive(),
  topic: z.string().min(1),
  /** The ready lesson of the topic; null — a topic in words. */
  lessonId: id.nullable(),
});
export type CalendarPlanned = z.infer<typeof CalendarPlannedSchema>;

export const CalendarResponseSchema = z.strictObject({
  lessons: z.array(CalendarLessonSchema),
  planned: z.array(CalendarPlannedSchema).default([]),
});
export type CalendarResponse = z.infer<typeof CalendarResponseSchema>;

/** Whole days from one `YYYY-MM-DD` to another (dates only, so no clock or time zone matters). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** `YYYY-MM-DD` that many days after (or before) a date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Monday of the week a date falls in (school weeks start on Monday). */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}
