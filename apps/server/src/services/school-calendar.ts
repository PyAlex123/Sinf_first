import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  defaultCalendar,
  SchoolCalendarSchema,
  type AcademicYear,
  type CalendarSource,
  type SchoolCalendar,
} from '@sinf/shared';
import { schema, type Db } from '../db/index.js';

/**
 * The calendar of a school year (stage 11, Y1; ADR-031): the school's, kept once for all its
 * teachers, or a teacher's own for classes without a school. A class follows the school's when it
 * has a school, else its teacher's; until either is saved — the usual dates.
 */

/** What is stored is read through the schema: a row written by an older version is "none". */
function read(data: unknown): SchoolCalendar | null {
  const parsed = SchoolCalendarSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export function schoolCalendar(
  db: Db,
  schoolId: string,
  year: AcademicYear,
): SchoolCalendar | null {
  const row = db
    .select({ data: schema.schoolCalendars.data })
    .from(schema.schoolCalendars)
    .where(
      and(eq(schema.schoolCalendars.schoolId, schoolId), eq(schema.schoolCalendars.year, year)),
    )
    .get();
  return row ? read(row.data) : null;
}

export function ownCalendar(db: Db, userId: string, year: AcademicYear): SchoolCalendar | null {
  const row = db
    .select({ data: schema.schoolCalendars.data })
    .from(schema.schoolCalendars)
    .where(and(eq(schema.schoolCalendars.ownerId, userId), eq(schema.schoolCalendars.year, year)))
    .get();
  return row ? read(row.data) : null;
}

function save(
  db: Db,
  key: { schoolId: string } | { ownerId: string },
  calendar: SchoolCalendar,
  by: string,
  now: Date,
): void {
  const where =
    'schoolId' in key
      ? eq(schema.schoolCalendars.schoolId, key.schoolId)
      : eq(schema.schoolCalendars.ownerId, key.ownerId);
  const at = now.toISOString();
  db.transaction((tx) => {
    const existing = tx
      .select({ id: schema.schoolCalendars.id })
      .from(schema.schoolCalendars)
      .where(and(where, eq(schema.schoolCalendars.year, calendar.year)))
      .get();
    if (existing) {
      tx.update(schema.schoolCalendars)
        .set({ data: calendar, updatedBy: by, updatedAt: at })
        .where(eq(schema.schoolCalendars.id, existing.id))
        .run();
    } else {
      tx.insert(schema.schoolCalendars)
        .values({
          id: randomUUID(),
          schoolId: 'schoolId' in key ? key.schoolId : null,
          ownerId: 'ownerId' in key ? key.ownerId : null,
          year: calendar.year,
          data: calendar,
          updatedBy: by,
          updatedAt: at,
        })
        .run();
    }
  });
}

export function saveSchoolCalendar(
  db: Db,
  schoolId: string,
  calendar: SchoolCalendar,
  by: string,
  now = new Date(),
): void {
  save(db, { schoolId }, calendar, by, now);
}

export function saveOwnCalendar(
  db: Db,
  userId: string,
  calendar: SchoolCalendar,
  now = new Date(),
): void {
  save(db, { ownerId: userId }, calendar, userId, now);
}

/** The calendar a class follows in a year, always a whole one, and whose it is. */
export function calendarForClass(
  db: Db,
  cls: { schoolId: string | null },
  teacherId: string,
  year: AcademicYear,
): { calendar: SchoolCalendar; source: CalendarSource } {
  const saved = cls.schoolId
    ? schoolCalendar(db, cls.schoolId, year)
    : ownCalendar(db, teacherId, year);
  if (saved) return { calendar: saved, source: cls.schoolId ? 'school' : 'own' };
  return { calendar: defaultCalendar(year), source: 'default' };
}
