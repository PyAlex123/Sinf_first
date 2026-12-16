import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import {
  PREP_STEPS,
  prepDone,
  TEACHING_SYNC_MAX,
  type TeachingPull,
  type TeachingSync,
} from '@sinf/shared';
import { schema, type Db } from '../db/index.js';

/**
 * What a teacher keeps for themself — the preparation read and the notes to the screens (stage 9,
 * L2 and L3) — between the platform and a school computer (ADR-030). The same two functions serve
 * both sides: "what changed since" to send, and "merge what came".
 */

/** A moment just before `iso`: the next question starts from it and misses nothing written in it. */
const justBefore = (iso: string): string => new Date(Date.parse(iso) - 1).toISOString();

/**
 * The rows changed after `since`, the oldest first. `teacherIds` — whose rows (the platform gives a
 * school only its own teachers'); null — everybody's here (a school computer sends all it has).
 */
export function teachingChanges(
  db: Db,
  teacherIds: readonly string[] | null,
  since: string,
  now = new Date(),
  limit = TEACHING_SYNC_MAX,
): TeachingPull {
  if (teacherIds?.length === 0) {
    return { prep: [], notes: [], until: justBefore(now.toISOString()), more: false };
  }
  const prep = db
    .select()
    .from(schema.lessonPrep)
    .where(
      and(
        gt(schema.lessonPrep.updatedAt, since),
        teacherIds ? inArray(schema.lessonPrep.teacherId, [...teacherIds]) : undefined,
      ),
    )
    .orderBy(asc(schema.lessonPrep.updatedAt))
    .limit(limit)
    .all();
  const notes = db
    .select()
    .from(schema.screenNotes)
    .where(
      and(
        gt(schema.screenNotes.updatedAt, since),
        teacherIds ? inArray(schema.screenNotes.teacherId, [...teacherIds]) : undefined,
      ),
    )
    .orderBy(asc(schema.screenNotes.updatedAt))
    .limit(limit)
    .all();
  // A full page may have cut a list short: the next question starts where the shorter one ended.
  const cut = [prep, notes]
    .filter((rows) => rows.length >= limit)
    .map((rows) => rows.at(-1)?.updatedAt ?? '')
    .sort();
  const until = justBefore(cut[0] ?? now.toISOString());
  return {
    prep: prep.map((row) => ({
      teacherId: row.teacherId,
      lessonId: row.lessonId,
      steps: PREP_STEPS.filter((step) => row.steps.includes(step)),
      doneAt: row.doneAt,
      updatedAt: row.updatedAt,
    })),
    notes: notes.map((row) => ({
      teacherId: row.teacherId,
      lessonId: row.lessonId,
      screen: row.screen,
      text: row.text,
      updatedAt: row.updatedAt,
    })),
    until,
    more: cut.length > 0,
  };
}

/**
 * Writes what came. Preparation only grows: the steps of both sides are joined. A note is the newer
 * of the two; a note taken away came as an empty text and stays so. Rows of teachers outside
 * `allowed` are left out: a school computer speaks only for its school's teachers.
 */
export function mergeTeaching(
  db: Db,
  data: TeachingSync,
  allowed: ReadonlySet<string>,
): { prep: number; notes: number } {
  let prep = 0;
  let notes = 0;
  db.transaction((tx) => {
    for (const row of data.prep) {
      if (!allowed.has(row.teacherId)) continue;
      const own = and(
        eq(schema.lessonPrep.teacherId, row.teacherId),
        eq(schema.lessonPrep.lessonId, row.lessonId),
      );
      const mine = tx.select().from(schema.lessonPrep).where(own).get();
      const steps = PREP_STEPS.filter(
        (step) => row.steps.includes(step) || mine?.steps.includes(step),
      );
      if (mine && steps.length === mine.steps.length) continue;
      const earliest = [mine?.doneAt, row.doneAt].filter((d): d is string => !!d).sort()[0];
      const doneAt = prepDone(steps) ? (earliest ?? row.updatedAt) : null;
      const updatedAt = mine && mine.updatedAt > row.updatedAt ? mine.updatedAt : row.updatedAt;
      if (mine) {
        tx.update(schema.lessonPrep).set({ steps, doneAt, updatedAt }).where(own).run();
      } else {
        tx.insert(schema.lessonPrep)
          .values({ teacherId: row.teacherId, lessonId: row.lessonId, steps, doneAt, updatedAt })
          .run();
      }
      prep++;
    }
    for (const row of data.notes) {
      if (!allowed.has(row.teacherId)) continue;
      const own = and(
        eq(schema.screenNotes.teacherId, row.teacherId),
        eq(schema.screenNotes.lessonId, row.lessonId),
        eq(schema.screenNotes.screen, row.screen),
      );
      const mine = tx.select().from(schema.screenNotes).where(own).get();
      if (mine && mine.updatedAt >= row.updatedAt) continue;
      if (mine) {
        tx.update(schema.screenNotes)
          .set({ text: row.text, updatedAt: row.updatedAt })
          .where(own)
          .run();
      } else {
        tx.insert(schema.screenNotes)
          .values({
            teacherId: row.teacherId,
            lessonId: row.lessonId,
            screen: row.screen,
            text: row.text,
            updatedAt: row.updatedAt,
          })
          .run();
      }
      notes++;
    }
  });
  return { prep, notes };
}

/** The teachers of a school: whose rows the platform gives to, and takes from, its computers. */
export function schoolTeacherIds(db: Db, schoolId: string): string[] {
  return db
    .select({ userId: schema.schoolMembers.userId })
    .from(schema.schoolMembers)
    .where(eq(schema.schoolMembers.schoolId, schoolId))
    .all()
    .map((m) => m.userId);
}
