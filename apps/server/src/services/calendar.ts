import { and, asc, eq, gte, lt } from 'drizzle-orm';
import { addDays, lessonDate, type CalendarLesson } from '@sinf/shared';
import { visibleClassWhere } from '../auth/access.js';
import type { ContentStore } from '../content/index.js';
import { schema, type Db } from '../db/index.js';

/**
 * The lessons a teacher started from `from` to `to` (both `YYYY-MM-DD`, by the school's clock), in
 * the classes they may still see (STAGE7 R7). Only their own lessons: a school's teachers see each
 * other's classes, and a colleague's lessons would crowd the week.
 */
export function teacherCalendar(
  db: Db,
  content: ContentStore,
  teacherId: string,
  from: string,
  to: string,
): CalendarLesson[] {
  // `startedAt` is an ISO moment in UTC; a day either side covers any school clock, and the exact
  // day is the school's (`lessonDate`).
  const lo = `${addDays(from, -1)}T00:00:00.000Z`;
  const hi = `${addDays(to, 2)}T00:00:00.000Z`;
  return db
    .select({
      sessionId: schema.sessions.id,
      classId: schema.sessions.classId,
      className: schema.classes.name,
      lessonId: schema.sessions.lessonId,
      startedAt: schema.sessions.startedAt,
      endedAt: schema.sessions.endedAt,
      status: schema.sessions.status,
      prepared: schema.sessions.prepared,
    })
    .from(schema.sessions)
    .innerJoin(schema.classes, eq(schema.classes.id, schema.sessions.classId))
    .where(
      and(
        eq(schema.sessions.teacherId, teacherId),
        gte(schema.sessions.startedAt, lo),
        lt(schema.sessions.startedAt, hi),
        visibleClassWhere(db, teacherId),
      ),
    )
    .orderBy(asc(schema.sessions.startedAt))
    .all()
    .map((row) => ({
      ...row,
      lessonTitle: content.getLesson(row.lessonId)?.title ?? row.lessonId,
      date: lessonDate(row.startedAt),
    }))
    .filter((lesson) => lesson.date >= from && lesson.date <= to);
}
