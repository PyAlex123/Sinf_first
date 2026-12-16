import { and, eq } from 'drizzle-orm';
import {
  PREP_STEPS,
  prepDone,
  type PrepListResponse,
  type PrepState,
  type PrepStep,
} from '@sinf/shared';
import { schema, type Db } from '../db/index.js';

/**
 * What a teacher keeps for themself about a lesson (stage 9): how far they read its preparation
 * (L2). Everything here belongs to one teacher and is never shown to another.
 */

const known = (steps: readonly string[]): PrepStep[] =>
  PREP_STEPS.filter((step) => steps.includes(step));

function prepRow(db: Db, teacherId: string, lessonId: string) {
  return db
    .select()
    .from(schema.lessonPrep)
    .where(
      and(eq(schema.lessonPrep.teacherId, teacherId), eq(schema.lessonPrep.lessonId, lessonId)),
    )
    .get();
}

/** Has the teacher read the whole preparation of this lesson? */
export function isPrepared(db: Db, teacherId: string, lessonId: string): boolean {
  return prepDone(prepRow(db, teacherId, lessonId)?.steps ?? []);
}

export function prepState(db: Db, teacherId: string, lessonId: string): PrepState {
  const steps = known(prepRow(db, teacherId, lessonId)?.steps ?? []);
  const ranBefore = !!db
    .select({ id: schema.sessions.id })
    .from(schema.sessions)
    .where(and(eq(schema.sessions.teacherId, teacherId), eq(schema.sessions.lessonId, lessonId)))
    .get();
  return { lessonId, steps, done: prepDone(steps), ranBefore };
}

/** A step of the preparation was opened. */
export function visitPrep(
  db: Db,
  teacherId: string,
  lessonId: string,
  step: PrepStep,
  now = new Date(),
): PrepState {
  const before = prepRow(db, teacherId, lessonId);
  const steps = known([...(before?.steps ?? []), step]);
  const at = now.toISOString();
  const doneAt = before?.doneAt ?? (prepDone(steps) ? at : null);
  db.insert(schema.lessonPrep)
    .values({ teacherId, lessonId, steps, doneAt, updatedAt: at })
    .onConflictDoUpdate({
      target: [schema.lessonPrep.teacherId, schema.lessonPrep.lessonId],
      set: { steps, doneAt, updatedAt: at },
    })
    .run();
  return prepState(db, teacherId, lessonId);
}

/** Every lesson whose preparation this teacher has opened. */
export function prepList(db: Db, teacherId: string): PrepListResponse {
  const rows = db
    .select()
    .from(schema.lessonPrep)
    .where(eq(schema.lessonPrep.teacherId, teacherId))
    .all();
  return {
    lessons: rows.map((row) => {
      const steps = known(row.steps);
      return { lessonId: row.lessonId, opened: steps.length, done: prepDone(steps) };
    }),
  };
}
