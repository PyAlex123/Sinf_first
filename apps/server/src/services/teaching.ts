import { and, desc, eq } from 'drizzle-orm';
import {
  FEEDBACK_TAGS,
  lessonDate,
  PREP_STEPS,
  prepDone,
  type FeedbackList,
  type FeedbackTag,
  type LessonFeedback,
  type LessonFeedbackSummary,
  type LessonMood,
  type LessonNotes,
  type SessionFeedback,
  type SessionPolls,
  type PrepListResponse,
  type PrepState,
  type PrepStep,
} from '@sinf/shared';
import { schema, type Db } from '../db/index.js';

/**
 * What a teacher keeps for themself about a lesson (stage 9): how far they read its preparation
 * (L2), their notes to its screens (L3) — these belong to one teacher and are never shown to
 * another — and what they and the children thought of a lesson held (L5).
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

// ---------- notes to the screens (L3)

export function lessonNotes(db: Db, teacherId: string, lessonId: string): LessonNotes {
  const rows = db
    .select({ screen: schema.screenNotes.screen, text: schema.screenNotes.text })
    .from(schema.screenNotes)
    .where(
      and(eq(schema.screenNotes.teacherId, teacherId), eq(schema.screenNotes.lessonId, lessonId)),
    )
    .all();
  return {
    lessonId,
    // A note taken away stays as an empty row, so the other side of ADR-030 hears of it.
    notes: Object.fromEntries(
      rows.filter((r) => r.text.trim().length > 0).map((r) => [String(r.screen), r.text]),
    ),
  };
}

/** Writes the note of one screen; a text of spaces alone takes it away. */
export function setNote(
  db: Db,
  teacherId: string,
  lessonId: string,
  screen: number,
  text: string,
  now = new Date(),
): LessonNotes {
  // A text of spaces alone is "no note": kept as an empty row with its time, so a school computer
  // and the platform both learn the note is gone (ADR-030).
  const kept = text.trim().length === 0 ? '' : text;
  const updatedAt = now.toISOString();
  db.insert(schema.screenNotes)
    .values({ teacherId, lessonId, screen, text: kept, updatedAt })
    .onConflictDoUpdate({
      target: [
        schema.screenNotes.teacherId,
        schema.screenNotes.lessonId,
        schema.screenNotes.screen,
      ],
      set: { text: kept, updatedAt },
    })
    .run();
  return lessonNotes(db, teacherId, lessonId);
}

// ---------- what was thought of a lesson (L5)

const round1 = (value: number): number => Math.round(value * 10) / 10;
const knownTags = (tags: readonly string[]): FeedbackTag[] =>
  FEEDBACK_TAGS.filter((tag) => tags.includes(tag));

/** The teacher's word about a lesson they held; a second one replaces the first. */
export function setFeedback(
  db: Db,
  session: { id: string; teacherId: string; lessonId: string },
  input: LessonFeedback,
  now = new Date(),
): void {
  const at = now.toISOString();
  const tags = knownTags(input.tags);
  const comment = input.comment.trim();
  db.insert(schema.lessonFeedback)
    .values({
      sessionId: session.id,
      teacherId: session.teacherId,
      lessonId: session.lessonId,
      rating: input.rating,
      tags,
      comment,
      createdAt: at,
      updatedAt: at,
    })
    .onConflictDoUpdate({
      target: schema.lessonFeedback.sessionId,
      set: { rating: input.rating, tags, comment, updatedAt: at },
    })
    .run();
  resend(db, session.id);
}

/** On a school computer the lesson goes to the platform again, with what was just said (ADR-030). */
function resend(db: Db, sessionId: string): void {
  db.update(schema.sessions).set({ syncedAt: null }).where(eq(schema.sessions.id, sessionId)).run();
}

/** A child's answer when the lesson ended; pressing another button changes it. */
export function setMood(
  db: Db,
  sessionId: string,
  studentId: string,
  mood: LessonMood,
  now = new Date(),
): void {
  const at = now.toISOString();
  db.insert(schema.lessonMoods)
    .values({ sessionId, studentId, mood, at })
    .onConflictDoUpdate({
      target: [schema.lessonMoods.sessionId, schema.lessonMoods.studentId],
      set: { mood, at },
    })
    .run();
  resend(db, sessionId);
}

/** A lesson's feedback for its results page: the teacher's word and how the class answered. */
export function sessionFeedback(
  db: Db,
  session: { id: string; teacherId: string },
  viewerId: string,
): SessionFeedback {
  const row = db
    .select()
    .from(schema.lessonFeedback)
    .where(eq(schema.lessonFeedback.sessionId, session.id))
    .get();
  const moods = db
    .select({
      mood: schema.lessonMoods.mood,
      first: schema.students.firstName,
      last: schema.students.lastName,
    })
    .from(schema.lessonMoods)
    .innerJoin(schema.students, eq(schema.students.id, schema.lessonMoods.studentId))
    .where(eq(schema.lessonMoods.sessionId, session.id))
    .all();
  const present = db
    .select({ studentId: schema.attendance.studentId })
    .from(schema.attendance)
    .where(
      and(eq(schema.attendance.sessionId, session.id), eq(schema.attendance.status, 'present')),
    )
    .all().length;
  const count = (mood: LessonMood): number => moods.filter((m) => m.mood === mood).length;
  return {
    feedback: row ? { rating: row.rating, tags: knownTags(row.tags), comment: row.comment } : null,
    canWrite: session.teacherId === viewerId,
    moods: {
      liked: count('liked'),
      ok: count('ok'),
      hard: count('hard'),
      silent: Math.max(0, present - moods.length),
      hardBy: moods
        .filter((m) => m.mood === 'hard')
        .map((m) => `${m.last} ${m.first}`.trim())
        .sort((a, b) => a.localeCompare(b, 'ru')),
    },
  };
}

/** Everything said about one lesson: the mean mark, the ticks, the comments, the children's answers. */
export function lessonFeedbackSummary(
  db: Db,
  lessonId: string,
  lessonTitle: string,
): LessonFeedbackSummary {
  const rows = db
    .select({
      rating: schema.lessonFeedback.rating,
      tags: schema.lessonFeedback.tags,
      comment: schema.lessonFeedback.comment,
      startedAt: schema.sessions.startedAt,
    })
    .from(schema.lessonFeedback)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.lessonFeedback.sessionId))
    .where(eq(schema.lessonFeedback.lessonId, lessonId))
    .orderBy(desc(schema.sessions.startedAt))
    .all();
  const moods = db
    .select({ mood: schema.lessonMoods.mood })
    .from(schema.lessonMoods)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.lessonMoods.sessionId))
    .where(eq(schema.sessions.lessonId, lessonId))
    .all();
  const tags = Object.fromEntries(FEEDBACK_TAGS.map((tag) => [tag, 0])) as Record<
    FeedbackTag,
    number
  >;
  for (const row of rows) for (const tag of knownTags(row.tags)) tags[tag]++;
  return {
    lessonId,
    lessonTitle,
    count: rows.length,
    rating:
      rows.length > 0 ? round1(rows.reduce((sum, r) => sum + r.rating, 0) / rows.length) : null,
    tags,
    moods: {
      liked: moods.filter((m) => m.mood === 'liked').length,
      ok: moods.filter((m) => m.mood === 'ok').length,
      hard: moods.filter((m) => m.mood === 'hard').length,
    },
    comments: rows
      .filter((r) => r.comment.length > 0 || r.tags.length > 0)
      .slice(0, 100)
      .map((r) => ({
        date: lessonDate(r.startedAt),
        rating: r.rating,
        tags: knownTags(r.tags),
        comment: r.comment,
      })),
  };
}

/** The lessons that have a teacher's word, the most talked about first. */
export function feedbackList(db: Db, titleOf: (lessonId: string) => string): FeedbackList {
  const rows = db
    .select({
      lessonId: schema.lessonFeedback.lessonId,
      rating: schema.lessonFeedback.rating,
      startedAt: schema.sessions.startedAt,
    })
    .from(schema.lessonFeedback)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.lessonFeedback.sessionId))
    .all();
  const byLesson = new Map<string, { sum: number; count: number; last: string }>();
  for (const row of rows) {
    const entry = byLesson.get(row.lessonId) ?? { sum: 0, count: 0, last: '' };
    entry.sum += row.rating;
    entry.count++;
    if (row.startedAt > entry.last) entry.last = row.startedAt;
    byLesson.set(row.lessonId, entry);
  }
  return {
    lessons: [...byLesson.entries()]
      .map(([lessonId, e]) => ({
        lessonId,
        lessonTitle: titleOf(lessonId),
        count: e.count,
        rating: round1(e.sum / e.count),
        lastDate: lessonDate(e.last),
      }))
      .sort((a, b) => b.count - a.count || a.lessonTitle.localeCompare(b.lessonTitle, 'ru')),
  };
}

/**
 * The reflections of a lesson held, for its results page (stage 11, E4; ADR-032): each screen's
 * question and who said what. For the teachers of the class: the route checks that.
 */
export function sessionPolls(db: Db, sessionId: string): SessionPolls {
  const rows = db
    .select({
      screen: schema.pollAnswers.screen,
      mode: schema.pollAnswers.mode,
      question: schema.pollAnswers.question,
      value: schema.pollAnswers.value,
      hidden: schema.pollAnswers.hidden,
      first: schema.students.firstName,
      last: schema.students.lastName,
      order: schema.students.sortOrder,
    })
    .from(schema.pollAnswers)
    .innerJoin(schema.students, eq(schema.students.id, schema.pollAnswers.studentId))
    .where(eq(schema.pollAnswers.sessionId, sessionId))
    .all()
    .sort((a, b) => a.screen - b.screen || a.order - b.order);
  const polls: SessionPolls['polls'] = [];
  for (const row of rows) {
    let poll = polls.at(-1);
    if (!poll || poll.screen !== row.screen) {
      poll = { screen: row.screen, mode: row.mode, question: row.question, answers: [] };
      polls.push(poll);
    }
    poll.answers.push({
      name: `${row.last} ${row.first}`.trim(),
      value: row.value,
      hidden: row.hidden,
    });
  }
  return { polls };
}
