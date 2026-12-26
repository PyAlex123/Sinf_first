import { z } from 'zod';
import { classKey, parallelOf } from './class-names.js';
import { parseRoster } from './roster.js';

/**
 * Students of several classes from one Excel table (fix_bug F8, ADR-032): a column with the class
 * ("5А"), then the surname and the first name — in one column or two. Pure, so the page shows what
 * was understood before sending and the server checks the same rows the same way. Only the surname
 * and the first name are kept (CLAUDE.md §3.4).
 */

export const MAX_IMPORT_STUDENTS = 500;

export interface StudentImportRow {
  className: string;
  lastName: string;
  firstName: string;
  /** Row of the table, counted from 1, so the teacher can find it. */
  line: number;
}

export type StudentImportProblemReason =
  /** No class in the row. */
  | 'noClass'
  /** A class name without a parallel ("Кружок"): a new class needs one. */
  | 'noParallel'
  /** One word only, or nothing like a name. */
  | 'name'
  /** The same child of the same class earlier in the table. */
  | 'duplicate';

export interface StudentImportProblem {
  line: number;
  text: string;
  reason: StudentImportProblemReason;
}

export interface StudentImportResult {
  rows: StudentImportRow[];
  problems: StudentImportProblem[];
}

const fold = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[‘’ʻ`']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const CLASS_HEADERS = new Set(['класс', 'sinf', 'class', 'grade', 'sinfi']);
const LAST_HEADERS = new Set(['фамилия', 'familiya', 'surname', 'last name']);
const FIRST_HEADERS = new Set(['имя', 'ism', 'ismi', 'first name', 'name']);
const FULL_HEADERS = new Set([
  'фамилия имя',
  'фамилия и имя',
  'фио',
  'ф и о',
  'ученик',
  'familiya ism',
  'familiya va ism',
  'fio',
  'oquvchi',
  'student',
  'full name',
]);
const NUMBER_HEADERS = new Set(['№', 'no', 'n', 'number', 'номер', 'raqam', '']);

interface Columns {
  cls: number;
  /** One column with both, or the surname's — then `first` is the first name's. */
  name: number;
  first: number;
}

function headerColumns(row: string[]): Columns | null {
  const cells = row.map(fold);
  const cls = cells.findIndex((c) => CLASS_HEADERS.has(c));
  if (cls < 0) return null;
  const full = cells.findIndex((c) => FULL_HEADERS.has(c));
  if (full >= 0) return { cls, name: full, first: -1 };
  const last = cells.findIndex((c) => LAST_HEADERS.has(c));
  const first = cells.findIndex((c) => FIRST_HEADERS.has(c));
  if (last >= 0) return { cls, name: last, first };
  return null;
}

/** "5А", "5-A", "11 Б": what a cell with a class looks like when there is no header. */
const looksLikeClass = (cell: string): boolean =>
  /^\s*\d{1,2}\s*[-–]?\s*\p{L}{1,3}\s*$/u.test(cell);

/**
 * Reads the rows of a table. Without a header, the class is the first column that looks like one,
 * and the name is in the cells after it.
 */
export function parseStudentTable(table: string[][]): StudentImportResult {
  const rows: StudentImportRow[] = [];
  const problems: StudentImportProblem[] = [];
  const seen = new Set<string>();
  let columns: Columns | null = null;
  let start = 0;
  const firstFilled = table.findIndex((r) => r.some((c) => c.trim()));
  if (firstFilled >= 0) {
    columns = headerColumns(table[firstFilled] ?? []);
    start = columns ? firstFilled + 1 : firstFilled;
  }

  for (let i = start; i < table.length; i++) {
    const row = (table[i] ?? []).map((c) => c.trim());
    if (!row.some(Boolean)) continue;
    const line = i + 1;
    const text = row.filter(Boolean).join(' · ');
    let className: string;
    let nameText: string;
    if (columns) {
      className = row[columns.cls] ?? '';
      nameText = [row[columns.name] ?? '', columns.first >= 0 ? (row[columns.first] ?? '') : '']
        .filter(Boolean)
        .join(' ');
    } else {
      // A number column in front is skipped: the class is the first cell that looks like one.
      const at = row.findIndex(looksLikeClass);
      className = at >= 0 ? (row[at] ?? '') : '';
      nameText = row
        .slice(at + 1)
        .filter((c) => c && !NUMBER_HEADERS.has(fold(c)))
        .join(' ');
    }
    className = className.replace(/\s+/g, '').slice(0, 20);
    if (!className) {
      problems.push({ line, text, reason: 'noClass' });
      continue;
    }
    if (parallelOf(className) === null) {
      problems.push({ line, text, reason: 'noParallel' });
      continue;
    }
    const name = parseRoster(nameText).students[0];
    if (!name) {
      problems.push({ line, text, reason: 'name' });
      continue;
    }
    const key = `${classKey(className)}|${name.lastName.toLowerCase()}|${name.firstName.toLowerCase()}`;
    if (seen.has(key)) {
      problems.push({ line, text, reason: 'duplicate' });
      continue;
    }
    seen.add(key);
    rows.push({ className, ...name, line });
  }
  return { rows, problems };
}

const nameWord = z.string().trim().min(1).max(60);

export const ImportStudentsSchema = z.strictObject({
  rows: z
    .array(
      z.strictObject({
        className: z.string().trim().min(1).max(20),
        lastName: nameWord,
        firstName: nameWord,
      }),
    )
    .min(1)
    .max(MAX_IMPORT_STUDENTS),
  schoolId: z.string().min(1).optional(),
});
export type ImportStudents = z.infer<typeof ImportStudentsSchema>;

export const ImportStudentsResponseSchema = z.strictObject({
  /** Classes the table brought that were not there: made now. */
  createdClasses: z.array(z.string()),
  added: z.number().int().nonnegative(),
  /** "5А: Алиев Тимур" — in the class already. */
  skipped: z.array(z.string()),
});
export type ImportStudentsResponse = z.infer<typeof ImportStudentsResponseSchema>;
