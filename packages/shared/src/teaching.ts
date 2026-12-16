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
