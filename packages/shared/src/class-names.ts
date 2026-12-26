import { z } from 'zod';
import { ClassSummarySchema } from './api.js';
import type { Locale } from './locale.js';

/**
 * Names of classes (fix_bug F7, ADR-032): "5А", "5-A", "5 а" are one class, and "5А" is in the
 * fifth parallel. The same rules on the page and on the server, so a class the grid shows as taken
 * is the one the server skips.
 */

/** One class whatever the letter case, spaces, dashes, dots and quotes: "5-«А»" is "5а". */
export function classKey(name: string): string {
  return name.toLowerCase().replace(/[\s\-–—._'"«»“”‘’`]/g, '');
}

/** The parallel of a class: the number it starts with, 1–11; null for "Кружок", "Робототехника". */
export function parallelOf(name: string): number | null {
  const match = /^\s*(\d{1,2})(?!\d)/.exec(name);
  const n = match ? Number(match[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 11 ? n : null;
}

/** The letters of the grid: the school's alphabet, the first five. */
export const CLASS_LETTERS: Record<Locale, readonly string[]> = {
  ru: ['А', 'Б', 'В', 'Г', 'Д'],
  uz: ['A', 'B', 'V', 'G', 'D'],
  en: ['A', 'B', 'C', 'D', 'E'],
};

/** "5А": the parallel and the letter, as schools write it. */
export const gridClassName = (grade: number, letter: string): string => `${grade}${letter}`;

/** Classes in their natural order: "2А" before "10А", "5А" before "5Б". */
export function compareClassNames(a: string, b: string): number {
  return a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' });
}

const className = z.string().trim().min(1).max(20);

/** Several classes at once (the grid): those already there are skipped, not doubled. */
export const CreateClassesSchema = z.strictObject({
  classes: z
    .array(z.strictObject({ name: className, grade: z.number().int().min(1).max(11) }))
    .min(1)
    .max(60),
  schoolId: z.string().min(1).optional(),
});
export type CreateClasses = z.infer<typeof CreateClassesSchema>;

export const CreateClassesResponseSchema = z.strictObject({
  created: z.array(ClassSummarySchema),
  /** Names that were there already. */
  skipped: z.array(z.string()),
});
export type CreateClassesResponse = z.infer<typeof CreateClassesResponseSchema>;

/** A class renamed ("5А" was "5а") or moved to another parallel. */
export const UpdateClassSchema = z.strictObject({
  name: className,
  grade: z.number().int().min(1).max(11),
});
export type UpdateClass = z.infer<typeof UpdateClassSchema>;
