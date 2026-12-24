import { z } from 'zod';

/**
 * Reflection of a teacher's lesson (stage 11, E1; ADR-032): a traffic light, a mood, an unfinished
 * sentence, a cloud of words. There is no right answer and no star: the child says how it went, and
 * the teacher sees the class.
 *
 * Who sees what is the point of this file's shapes:
 * - an **answer** carries the child and their words — it goes to the teacher only;
 * - a **summary** carries counts and words without names — it is what the class may see, and only
 *   after the teacher presses "show".
 */

export const POLL_MODES = ['light', 'mood', 'sentence', 'cloud'] as const;
export const PollModeSchema = z.enum(POLL_MODES);
export type PollMode = z.infer<typeof PollModeSchema>;

/** How many buttons a mode with buttons has: green, yellow, red; five faces. */
export const POLL_CHOICES = { light: 3, mood: 5 } as const;
export const POLL_SENTENCE_MAX = 80;
export const POLL_WORD_MAX = 24;
export const POLL_WORDS = 3;

/** A button's number, the end of a sentence, or up to three words. */
export const PollValueSchema = z.union([
  z.number().int().min(0).max(4),
  z.string().trim().min(1).max(POLL_SENTENCE_MAX),
  z.array(z.string().trim().min(1).max(POLL_WORD_MAX)).min(1).max(POLL_WORDS),
]);
export type PollValue = z.infer<typeof PollValueSchema>;

/** Does this value answer a poll of this mode? */
export function pollValueFits(mode: PollMode, value: PollValue): boolean {
  if (mode === 'light' || mode === 'mood') {
    return typeof value === 'number' && value < POLL_CHOICES[mode];
  }
  if (mode === 'sentence') return typeof value === 'string';
  // One word is one word: "очень интересно" is two.
  return Array.isArray(value) && value.every((word) => !/\s/.test(word));
}

export const PollAnswerSchema = z.strictObject({
  participantId: z.string().min(1),
  value: PollValueSchema,
  /** The teacher took this one out: it is never shown to the class. */
  hidden: z.boolean().default(false),
  /**
   * The teacher has seen it and showed it to the class. Words that come after "show" wait for the
   * teacher's next press: nothing a child types goes to the projector unread.
   */
  shown: z.boolean().default(false),
});
export type PollAnswer = z.infer<typeof PollAnswerSchema>;

/** What the class sees of a poll: no names. */
export const PollSummarySchema = z.strictObject({
  /** The screen of the lesson the poll is on. */
  index: z.number().int().nonnegative(),
  mode: PollModeSchema,
  /** How many children answered. */
  answered: z.number().int().nonnegative(),
  /** For buttons: how many chose each one. */
  counts: z.array(z.number().int().nonnegative()).max(5),
  /** For words: each sentence or word, and how many children wrote it. */
  texts: z.array(z.strictObject({ text: z.string(), n: z.number().int().positive() })).max(200),
});
export type PollSummary = z.infer<typeof PollSummarySchema>;

const wordKey = (value: string): string => value.trim().toLowerCase().replace(/ё/g, 'е');

/**
 * The summary of a poll. Buttons are counted whole: a count names nobody. Words are only those the
 * teacher has shown and not hidden; equal ones are put together, the most frequent first.
 */
export function pollSummary(
  index: number,
  mode: PollMode,
  answers: readonly PollAnswer[],
): PollSummary {
  const summary: PollSummary = { index, mode, answered: answers.length, counts: [], texts: [] };
  if (mode === 'light' || mode === 'mood') {
    summary.counts = Array.from({ length: POLL_CHOICES[mode] }, () => 0);
    for (const a of answers) {
      if (typeof a.value === 'number' && a.value < summary.counts.length) {
        summary.counts[a.value] = (summary.counts[a.value] ?? 0) + 1;
      }
    }
    return summary;
  }
  const seen = new Map<string, { text: string; n: number }>();
  for (const a of answers) {
    if (a.hidden || !a.shown || typeof a.value === 'number') continue;
    // A child who writes one word three times says it once.
    const said = typeof a.value === 'string' ? [a.value] : [...new Set(a.value.map(wordKey))];
    for (const raw of said) {
      const text = mode === 'cloud' ? wordKey(raw) : raw.trim();
      const k = wordKey(text);
      const entry = seen.get(k);
      if (entry) entry.n += 1;
      else seen.set(k, { text, n: 1 });
    }
  }
  summary.texts = [...seen.values()].sort((a, b) => b.n - a.n);
  return summary;
}

/** Answers the teacher has not shown yet, for "3 new — show them". */
export function pollWaiting(answers: readonly PollAnswer[]): number {
  return answers.filter((a) => !a.hidden && !a.shown).length;
}

// ---------- after the lesson (stage 11, E4)

/** An answer as it is kept with the lesson's results and sent to the platform (ADR-032). */
export const StoredPollAnswerSchema = z.strictObject({
  studentId: z.string().min(1),
  /** The screen of the lesson the reflection was on. */
  screen: z.number().int().nonnegative(),
  mode: PollModeSchema,
  /** The question as the class saw it; empty — the mode's own question. */
  question: z.string().max(200),
  value: PollValueSchema,
  hidden: z.boolean(),
});
export type StoredPollAnswer = z.infer<typeof StoredPollAnswerSchema>;

/** The reflections of a lesson held, for its results page: with names, for the teacher. */
export const SessionPollsSchema = z.strictObject({
  polls: z.array(
    z.strictObject({
      screen: z.number().int().nonnegative(),
      mode: PollModeSchema,
      question: z.string(),
      answers: z.array(
        z.strictObject({ name: z.string(), value: PollValueSchema, hidden: z.boolean() }),
      ),
    }),
  ),
});
export type SessionPolls = z.infer<typeof SessionPollsSchema>;
