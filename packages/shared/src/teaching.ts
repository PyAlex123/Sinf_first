import { z } from 'zod';

/**
 * What a teacher keeps for themself about a lesson (stage 9): how far they read its preparation,
 * their notes to its screens, what they thought of it afterwards.
 */

const lessonId = z.string().regex(/^[a-z0-9-]+$/);

/** The steps of "Подготовка к уроку" (STAGE7 R4), in the page's order. */
export const PREP_STEPS = ['overview', 'scenario', 'screens', 'quiz', 'grading'] as const;
export const PrepStepSchema = z.enum(PREP_STEPS);
export type PrepStep = z.infer<typeof PrepStepSchema>;

/**
 * How ready this teacher is for a lesson (L2). `done` — every step was opened. `ranBefore` — they
 * have held this lesson already: nobody is asked twice whether they prepared.
 */
export const PrepStateSchema = z.strictObject({
  lessonId,
  steps: z.array(PrepStepSchema),
  done: z.boolean(),
  ranBefore: z.boolean(),
});
export type PrepState = z.infer<typeof PrepStateSchema>;

export const PrepVisitSchema = z.strictObject({ step: PrepStepSchema });
export type PrepVisit = z.infer<typeof PrepVisitSchema>;

/** Every lesson this teacher has opened the preparation of: for the marks in lists. */
export const PrepListResponseSchema = z.strictObject({
  lessons: z.array(
    z.strictObject({ lessonId, opened: z.number().int().nonnegative(), done: z.boolean() }),
  ),
});
export type PrepListResponse = z.infer<typeof PrepListResponseSchema>;

/** Are all the steps there? The order of opening does not matter. */
export function prepDone(steps: readonly string[]): boolean {
  return PREP_STEPS.every((step) => steps.includes(step));
}

// ---------- a teacher's notes to the screens of a lesson (L3)

export const NOTE_MAX = 2000;

/**
 * The notes of one teacher to one lesson: screen number (from 0) → text. Only screens with a note
 * are there. Nobody but their author ever gets them: not the children, not the projector, not
 * another teacher.
 */
export const LessonNotesSchema = z.strictObject({
  lessonId,
  notes: z.record(z.string().regex(/^\d{1,4}$/), z.string().min(1).max(NOTE_MAX)),
});
export type LessonNotes = z.infer<typeof LessonNotesSchema>;

/** An empty text takes the note away. */
export const SetNoteSchema = z.strictObject({ text: z.string().max(NOTE_MAX) });
export type SetNote = z.infer<typeof SetNoteSchema>;

// ---------- what was thought of a lesson when it ended (L5)

/** A child's answer to "Как тебе урок?": one of three big buttons, no words. */
export const LESSON_MOODS = ['liked', 'ok', 'hard'] as const;
export const LessonMoodSchema = z.enum(LESSON_MOODS);
export type LessonMood = z.infer<typeof LessonMoodSchema>;

/** The child's lesson token proves who answers; the answer may be changed while the token lives. */
export const SetMoodSchema = z.strictObject({
  token: z.string().min(8).max(200),
  mood: LessonMoodSchema,
});
export type SetMood = z.infer<typeof SetMoodSchema>;

/** What got in the way, as the teacher ticks it. */
export const FEEDBACK_TAGS = ['time', 'hard', 'easy', 'tech', 'material'] as const;
export const FeedbackTagSchema = z.enum(FEEDBACK_TAGS);
export type FeedbackTag = z.infer<typeof FeedbackTagSchema>;

export const FEEDBACK_COMMENT_MAX = 1000;

/** The teacher's word about a lesson they held: a mark from 1 to 5, ticks, a few lines. */
export const LessonFeedbackSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  tags: z.array(FeedbackTagSchema).max(FEEDBACK_TAGS.length),
  comment: z.string().max(FEEDBACK_COMMENT_MAX),
});
export type LessonFeedback = z.infer<typeof LessonFeedbackSchema>;

const moodCounts = z.strictObject({
  liked: z.number().int().nonnegative(),
  ok: z.number().int().nonnegative(),
  hard: z.number().int().nonnegative(),
});

/** A lesson's feedback, as its results page shows it. */
export const SessionFeedbackSchema = z.strictObject({
  /** The teacher's word; null until they give it. */
  feedback: LessonFeedbackSchema.nullable(),
  /** Only the teacher who held the lesson writes it. */
  canWrite: z.boolean(),
  moods: moodCounts.extend({
    /** Children who were at the lesson and pressed nothing. */
    silent: z.number().int().nonnegative(),
    /** Who found it hard: the ones to sit beside next time. */
    hardBy: z.array(z.string().min(1)),
  }),
});
export type SessionFeedback = z.infer<typeof SessionFeedbackSchema>;

/** Everything said about one lesson, for its author and for the platform. */
export const LessonFeedbackSummarySchema = z.strictObject({
  lessonId,
  lessonTitle: z.string().min(1),
  /** Lessons held with a teacher's word, and the mean of their marks (one decimal). */
  count: z.number().int().nonnegative(),
  rating: z.number().min(1).max(5).nullable(),
  tags: z.record(FeedbackTagSchema, z.number().int().nonnegative()),
  moods: moodCounts,
  /** The newest first; without names — a teacher speaks more freely. */
  comments: z.array(
    z.strictObject({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      rating: z.number().int().min(1).max(5),
      tags: z.array(FeedbackTagSchema),
      comment: z.string(),
    }),
  ),
});
export type LessonFeedbackSummary = z.infer<typeof LessonFeedbackSummarySchema>;

/**
 * Is there anything said about a lesson that this teacher may read? For the link on the lesson's
 * page: asked for every lesson a teacher opens, so "not yours" is an answer, not an error.
 */
export const FeedbackBriefSchema = z.strictObject({
  visible: z.boolean(),
  count: z.number().int().nonnegative(),
  rating: z.number().min(1).max(5).nullable(),
});
export type FeedbackBrief = z.infer<typeof FeedbackBriefSchema>;

/** The lessons that have feedback, for the platform's page. */
export const FeedbackListSchema = z.strictObject({
  lessons: z.array(
    z.strictObject({
      lessonId,
      lessonTitle: z.string().min(1),
      count: z.number().int().positive(),
      rating: z.number().min(1).max(5),
      lastDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  ),
});
export type FeedbackList = z.infer<typeof FeedbackListSchema>;
