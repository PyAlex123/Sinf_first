import { z } from 'zod';
import {
  AcademicYearSchema,
  CalendarSourceSchema,
  QUARTER_COUNT,
  WeekSlotsSchema,
} from './school-calendar.js';

/**
 * The calendar-thematic plan (КТП; CLAUDE.md §4.10; PLAN.md 5.2–5.3; stage 4, W10–W11): the
 * teacher's own plan of the year, imported from Excel or Word, row by row: number, topic, hours,
 * week or date, note. Rows are tied to lessons and marked "done".
 */

const text = (max: number) => z.string().trim().max(max);

export const KtpRowInputSchema = z.strictObject({
  number: text(12).default(''),
  topic: z.string().trim().min(1).max(300),
  hours: z.number().min(0).max(20).nullable().default(null),
  weekOrDate: text(40).default(''),
  note: text(300).default(''),
});
export type KtpRowInput = z.infer<typeof KtpRowInputSchema>;

export const MAX_KTP_ROWS = 400;

/**
 * A new KTP's row may come linked to its lesson already: a KTP made from a programme of lessons
 * (fix_bug F4). An imported or typed row has none.
 */
export const CreateKtpRowSchema = KtpRowInputSchema.extend({
  lessonId: z.string().min(1).max(64).nullable().default(null),
});

export const CreateKtpSchema = z.strictObject({
  classId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  sourceFile: text(200).default(''),
  rows: z.array(CreateKtpRowSchema).min(1).max(MAX_KTP_ROWS),
});
export type CreateKtp = z.infer<typeof CreateKtpSchema>;

const LessonRefSchema = z.strictObject({ id: z.string().min(1), title: z.string().min(1) });
export type KtpLessonRef = z.infer<typeof LessonRefSchema>;

// ---------- a plan of the year put together on the board (stage 11, Y2; ADR-033)

/** `file` — imported from Excel or Word (W10); `built` — put together from tiles on the board. */
export const KtpKindSchema = z.enum(['file', 'built']);
export type KtpKind = z.infer<typeof KtpKindSchema>;

/** What the plan is of: the state programme, or a club with hours of its own. */
export const KtpSubjectSchema = z.enum(['gos', 'krujok']);
export type KtpSubject = z.infer<typeof KtpSubjectSchema>;

/**
 * What a lesson of the plan counts as: of the state programme, of the club, or the teacher's own.
 * A tile brings its group with it; the teacher may say otherwise — their own lesson on a topic of
 * the state programme is still the state programme.
 */
export const KtpGroupSchema = z.enum(['gos', 'krujok', 'own']);
export type KtpGroup = z.infer<typeof KtpGroupSchema>;

const quarter = z.number().int().min(1).max(QUARTER_COUNT);

/** Lessons in each of the four quarters. */
export const QuarterHoursSchema = z.array(z.number().int().min(0).max(80)).length(QUARTER_COUNT);

/** What only a built plan has. */
export const KtpBuiltSchema = z.strictObject({
  subject: KtpSubjectSchema,
  year: AcademicYearSchema,
  hours: QuarterHoursSchema,
  /** The weekdays the class has the subject on. */
  week: WeekSlotsSchema,
  /** Grows with every save: a stale board is refused, not merged. */
  version: z.number().int().positive(),
  /** Lesson days each quarter has by the calendar and the weekdays: "by the calendar — 8 / 8 / 10 / 8". */
  days: z.array(z.number().int().nonnegative()).length(QUARTER_COUNT),
  calendar: CalendarSourceSchema,
});
export type KtpBuilt = z.infer<typeof KtpBuiltSchema>;

export const KtpRowSchema = KtpRowInputSchema.extend({
  id: z.string().min(1),
  position: z.number().int().nonnegative(),
  /** The lesson this topic is taught with (W11), the author's or the teacher's. */
  lessonId: z.string().nullable(),
  lessonTitle: z.string().nullable(),
  /** Marked "done" by the teacher, or confirmed after a lesson (W11). */
  isDone: z.boolean(),
  doneAt: z.string().nullable(),
  /** The last day the class had the linked lesson: "held — mark it done?" (W11). */
  heldAt: z.string().nullable(),
  /** A lesson whose title looks like the topic, for a topic without one (W11). */
  suggestion: LessonRefSchema.nullable(),
  /** In a built plan: the quarter, what the lesson counts as, and its day by the calendar. */
  quarter: quarter.nullable().default(null),
  group: KtpGroupSchema.nullable().default(null),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
});
export type KtpRow = z.infer<typeof KtpRowSchema>;

export const KtpPlanSummarySchema = z.strictObject({
  id: z.string().min(1),
  classId: z.string().min(1),
  className: z.string().min(1),
  title: z.string().min(1),
  sourceFile: z.string(),
  kind: KtpKindSchema.default('file'),
  rows: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  /** Topics due by today by their dates or weeks; null when the plan has neither (W11). */
  planned: z.number().int().nonnegative().nullable(),
  updatedAt: z.string().min(1),
});
export type KtpPlanSummary = z.infer<typeof KtpPlanSummarySchema>;

export const KtpChangesSchema = z.strictObject({
  /** Topics of the imported file; in a built plan — the lessons of the year. */
  base: z.number().int().nonnegative(),
  /**
   * Of them changed (topic or date), removed, plus topics added by hand; in a built plan — the
   * lessons that are not of the state programme.
   */
  changed: z.number().int().nonnegative(),
  /** What the school allows, in percent (CLAUDE.md §4.10); 30 when the class has no school. */
  allowedPercent: z.number().int().min(0).max(100),
});
export type KtpChanges = z.infer<typeof KtpChangesSchema>;

export const KtpPlanSchema = KtpPlanSummarySchema.extend({
  items: z.array(KtpRowSchema),
  changes: KtpChangesSchema,
  built: KtpBuiltSchema.nullable().default(null),
});
export type KtpPlan = z.infer<typeof KtpPlanSchema>;

export const KtpListResponseSchema = z.strictObject({ plans: z.array(KtpPlanSummarySchema) });
export type KtpListResponse = z.infer<typeof KtpListResponseSchema>;

/** A lesson of a built plan as the board sends it. */
export const BuiltSlotSchema = z.strictObject({
  /** A lesson already in the plan keeps its id, and with it "done"; a new one has none. */
  id: z.string().min(1).nullable(),
  quarter,
  /** A ready lesson, or null — a topic in words, a lesson for it comes later. */
  lessonId: z.string().min(1).max(64).nullable(),
  topic: z.string().trim().min(1).max(300),
  group: KtpGroupSchema,
});
export type BuiltSlot = z.infer<typeof BuiltSlotSchema>;

export const CreateBuiltKtpSchema = z.strictObject({
  classId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  subject: KtpSubjectSchema.default('gos'),
  year: AcademicYearSchema,
  hours: QuarterHoursSchema,
  week: WeekSlotsSchema,
  slots: z.array(BuiltSlotSchema).max(MAX_KTP_ROWS).default([]),
  /** Start from the topics of an imported KTP of the teacher's, instead of `slots`. */
  fromPlanId: z.string().min(1).nullable().default(null),
});
export type CreateBuiltKtp = z.infer<typeof CreateBuiltKtpSchema>;

/** The whole board, saved at once. */
export const SaveBuiltKtpSchema = z.strictObject({
  version: z.number().int().positive(),
  title: z.string().trim().min(1).max(120),
  subject: KtpSubjectSchema,
  hours: QuarterHoursSchema,
  week: WeekSlotsSchema,
  slots: z.array(BuiltSlotSchema).max(MAX_KTP_ROWS),
});
export type SaveBuiltKtp = z.infer<typeof SaveBuiltKtpSchema>;

/**
 * The share of a built plan that is not the state programme (CLAUDE.md §4.10): lessons of the club
 * and the teacher's own, of all the lessons of the year. A plan of a club has no such share — its
 * hours are the club's own.
 */
export function builtChanges(
  subject: KtpSubject,
  hours: readonly number[],
  slots: readonly { group: KtpGroup | null }[],
): { base: number; changed: number } {
  const year = hours.reduce((sum, h) => sum + h, 0);
  return {
    // More lessons on the board than hours in the year: the share is of what is there.
    base: Math.max(year, slots.length),
    changed: subject === 'krujok' ? 0 : slots.filter((s) => s.group !== 'gos').length,
  };
}

export const UpdateKtpRowSchema = z
  .strictObject({
    number: text(12),
    topic: z.string().trim().min(1).max(300),
    hours: z.number().min(0).max(20).nullable(),
    weekOrDate: text(40),
    note: text(300),
    lessonId: z.string().min(1).max(64).nullable(),
    isDone: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export type UpdateKtpRow = z.infer<typeof UpdateKtpRowSchema>;

export const AddKtpRowSchema = z
  .strictObject({
    row: KtpRowInputSchema.optional(),
    /** Several topics at once, pasted as a list (fix_bug F3); in this order. */
    rows: z.array(KtpRowInputSchema).min(1).max(MAX_KTP_ROWS).optional(),
    /** The new topics go after this one; null — first. */
    afterId: z.string().min(1).nullable(),
  })
  .refine((v) => (v.row === undefined) !== (v.rows === undefined), 'Send row or rows');
export type AddKtpRow = z.infer<typeof AddKtpRowSchema>;

/** A topic one place up or down among the live ones (fix_bug F3). */
export const MoveKtpRowSchema = z.strictObject({ direction: z.enum(['up', 'down']) });
export type MoveKtpRow = z.infer<typeof MoveKtpRowSchema>;

/** Several topics linked at once: "link all suggestions". */
export const LinkKtpRowsSchema = z.strictObject({
  links: z
    .array(z.strictObject({ rowId: z.string().min(1), lessonId: z.string().min(1).max(64) }))
    .min(1)
    .max(MAX_KTP_ROWS),
});
export type LinkKtpRows = z.infer<typeof LinkKtpRowsSchema>;

/** After a lesson (W11): the KTP topic to mark done, if the class has a KTP. */
export const SessionKtpSchema = z.strictObject({
  planId: z.string().min(1),
  planTitle: z.string().min(1),
  row: KtpRowSchema.nullable(),
  /** The row is linked to this lesson already; otherwise it is the next topic not done yet. */
  linked: z.boolean(),
});
export const SessionKtpResponseSchema = z.strictObject({ ktp: SessionKtpSchema.nullable() });
export type SessionKtpResponse = z.infer<typeof SessionKtpResponseSchema>;

export const KtpLessonsResponseSchema = z.strictObject({ lessons: z.array(LessonRefSchema) });
export type KtpLessonsResponse = z.infer<typeof KtpLessonsResponseSchema>;

export const ParsedTablesSchema = z.strictObject({
  tables: z.array(z.strictObject({ name: z.string(), rows: z.array(z.array(z.string())) })),
});
export type ParsedTables = z.infer<typeof ParsedTablesSchema>;

// ---------- the column wizard (PLAN.md 5.2, 5.5)

export const KTP_FIELDS = ['number', 'topic', 'hours', 'weekOrDate', 'note'] as const;
export type KtpField = (typeof KTP_FIELDS)[number];
/** Column index per field; -1 — not in the file. */
export type KtpMapping = Record<KtpField, number>;

/** Lower case, «ё» as «е», without the soft hyphens the author's titles carry. */
const fold = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\u00ad/g, '');

/** What a header says, in Russian, Uzbek and English (our own template), as teachers write it. */
const HEADER_HINTS: Record<KtpField, RegExp[]> = {
  number: [/^(n|no|n°|#|номер|т\/р|t\/r)\.?$|№/],
  topic: [/тем|mavzu|название|раздел|topic/],
  hours: [/час|soat|кол|hour/],
  // A date beats a week number when the file has both: the plan is followed by dates.
  weekOrDate: [/дат|sana|срок|date/, /недел|hafta|week/],
  note: [/примеч|izoh|коммент|изох|note/],
};

/**
 * The guess needs no checking (fix_bug F2): there is a header, the topic is found, and every
 * column the header names is taken by some field. The wizard then folds its column choices away.
 */
export function ktpMappingKnown(
  rows: readonly string[][],
  header: number,
  mapping: KtpMapping,
): boolean {
  if (header < 0 || mapping.topic < 0) return false;
  const taken = new Set(Object.values(mapping));
  return (rows[header] ?? []).every((cell, c) => cell.trim() === '' || taken.has(c));
}

/**
 * Where the table's header is and which column is which, guessed from the words in the first rows.
 * The teacher sees the guess and corrects it.
 */
export function guessKtpMapping(rows: readonly string[][]): {
  header: number;
  mapping: KtpMapping;
} {
  let best = { header: 0, mapping: emptyMapping(), score: -1 };
  rows.slice(0, 10).forEach((row, r) => {
    const mapping = emptyMapping();
    let score = 0;
    for (const field of KTP_FIELDS) {
      let col = -1;
      for (const hint of HEADER_HINTS[field]) {
        col = row.findIndex(
          (cell, c) =>
            cell.length <= 40 &&
            hint.test(fold(cell.trim())) &&
            !Object.values(mapping).includes(c),
        );
        if (col >= 0) break;
      }
      if (col >= 0) {
        mapping[field] = col;
        score += field === 'topic' ? 3 : 1;
      }
    }
    if (score > best.score) best = { header: r, mapping, score };
  });
  // No header found: the widest text column is the topic.
  if (best.mapping.topic < 0) {
    const widths = (rows[0] ?? []).map((_, c) =>
      rows.reduce((sum, row) => sum + (row[c]?.length ?? 0), 0),
    );
    best.mapping.topic = widths.indexOf(Math.max(...widths, 0));
    best.header = -1;
  }
  return { header: best.header, mapping: best.mapping };
}

export function emptyMapping(): KtpMapping {
  return { number: -1, topic: -1, hours: -1, weekOrDate: -1, note: -1 };
}

export interface KtpPreviewRow {
  /** Row in the file, 1-based, for "row 14: …". */
  line: number;
  row: KtpRowInput | null;
  /** Why this row is skipped or doubtful. */
  problem: 'no_topic' | 'section' | 'bad_hours' | null;
}

/**
 * The file's rows as KTP rows. A row without a topic is skipped; a row whose only text spans the
 * width ("I четверть") is a section, skipped too; hours that are not a number are kept empty and
 * shown.
 */
export function mapKtpRows(
  rows: readonly string[][],
  header: number,
  mapping: KtpMapping,
): KtpPreviewRow[] {
  const at = (row: readonly string[], field: KtpField): string =>
    mapping[field] >= 0 ? (row[mapping[field]] ?? '').trim() : '';
  return rows.slice(header + 1).map((row, i): KtpPreviewRow => {
    const line = header + 2 + i;
    const topic = at(row, 'topic');
    const filled = row.map((c) => c.trim()).filter(Boolean);
    if (!topic) {
      // "I четверть" across the table is a section; a lone number is a row left empty.
      const section = filled.length === 1 && !/^\d+\.?$/.test(filled[0] ?? '');
      return { line, row: null, problem: section ? 'section' : 'no_topic' };
    }
    const hoursText = at(row, 'hours').replace(',', '.');
    const hours = hoursText === '' ? null : Number(hoursText);
    const bad = hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 20);
    return {
      line,
      row: {
        number: at(row, 'number').slice(0, 12),
        topic: topic.slice(0, 300),
        hours: bad ? null : hours,
        weekOrDate: at(row, 'weekOrDate').slice(0, 40),
        note: at(row, 'note').slice(0, 300),
      },
      problem: bad ? 'bad_hours' : null,
    };
  });
}

// ---------- a KTP from scratch (fix_bug F3, F4)

/** Days of the week as `Date.getUTCDay()` counts them: Monday is 1, Saturday 6. */
export const KTP_WEEKDAYS = [1, 2, 3, 4, 5, 6] as const;

/** A school holiday, both days included, `YYYY-MM-DD`. */
export interface KtpBreak {
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;

function isoDay(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? null : t;
}

/**
 * The dates of `count` lessons from `start` on, on the given days of the week, around the
 * holidays. Fewer when the days run out (no weekday chosen, or over ten years of lessons).
 */
export function ktpSchedule(
  start: string,
  weekdays: readonly number[],
  count: number,
  breaks: readonly KtpBreak[] = [],
): string[] {
  const first = isoDay(start);
  const days = new Set(weekdays);
  if (first === null || days.size === 0 || count <= 0) return [];
  const off = breaks.flatMap((b) => {
    const from = isoDay(b.from);
    const to = isoDay(b.to);
    return from !== null && to !== null && from <= to ? [[from, to] as const] : [];
  });
  const dates: string[] = [];
  for (let day = first; dates.length < count && day < first + 3650 * DAY_MS; day += DAY_MS) {
    if (!days.has(new Date(day).getUTCDay())) continue;
    if (off.some(([from, to]) => day >= from && day <= to)) continue;
    dates.push(new Date(day).toISOString().slice(0, 10));
  }
  return dates;
}

/** `2026-09-05` → `05.09.2026`, as KTP files write a date. */
export function ktpDateText(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/**
 * Topics pasted as a list: one per line, a column copied from Excel or Word. A leading number —
 * its own cell or «12.» / «12)» — is the row's number, not the topic; empty lines are dropped.
 */
export function ktpTopicLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const cells = line
        .split('\t')
        .map((c) => c.trim())
        .filter((c) => c !== '' && !/^\d{1,3}[.)]?$/.test(c));
      return (cells[0] ?? '').replace(/^\d{1,3}[.)]\s+/, '').slice(0, 300);
    })
    .filter(Boolean);
}

// ---------- where am I by the plan (W11)

/** The school year a day belongs to starts on 1 September; summer counts towards the next one. */
function yearStart(today: Date): number {
  return today.getUTCMonth() >= 7 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
}

/**
 * The day a KTP row is due: `03.09.2026`, `3.9.26`, `03.09` (the school year's), or a week number
 * (`5` — the fifth week from 1 September, its Monday). Anything else — null.
 */
export function ktpDueDate(weekOrDate: string, today: Date): Date | null {
  const text = weekOrDate.trim();
  const start = yearStart(today);
  const date = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2}|\d{4}))?\b/.exec(text);
  if (date) {
    const day = Number(date[1]);
    const month = Number(date[2]);
    let year = date[3] ? Number(date[3]) : month >= 8 ? start : start + 1;
    if (year < 100) year += 2000;
    if (day < 1 || day > 31 || month < 1 || month > 12) return null;
    return new Date(Date.UTC(year, month - 1, day));
  }
  const week = /^(\d{1,2})(?:\s*(?:-?я|нед\w*|hafta))?$/i.exec(text);
  if (week) {
    const n = Number(week[1]);
    if (n < 1 || n > 45) return null;
    const first = new Date(Date.UTC(start, 8, 1));
    // The week of 1 September is the first, from its Monday.
    const monday = Date.UTC(start, 8, 1) - ((first.getUTCDay() + 6) % 7) * 86_400_000;
    return new Date(monday + (n - 1) * 7 * 86_400_000);
  }
  return null;
}

/** How many topics are due by today; null when no row has a date or a week. */
export function ktpPlanned(rows: readonly { weekOrDate: string }[], today: Date): number | null {
  const dates = rows.map((r) => ktpDueDate(r.weekOrDate, today));
  if (dates.every((d) => d === null)) return null;
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  // A row without a date is due when the row after it is: plans write the date once per two lessons.
  let due = 0;
  dates.forEach((d, i) => {
    if (d && d.getTime() <= end) due = i + 1;
  });
  return due;
}

// ---------- a lesson for a topic (W11)

const STOP = new Set(['для', 'как', 'что', 'это', 'урок', 'тема', 'dars', 'mavzu', 'и', 'в', 'на']);

/** Words of a title as stems: folded, without the short and the common ones. */
function stems(text: string): Set<string> {
  return new Set(
    fold(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map((w) => w.slice(0, 5)),
  );
}

/**
 * The lesson whose title shares most of the topic's words, if it shares at least half of them —
 * a guess the teacher confirms, never a link made silently.
 */
export function suggestLesson<T extends { title: string }>(
  topic: string,
  lessons: readonly T[],
): T | null {
  const want = stems(topic);
  if (want.size === 0) return null;
  let best: { lesson: T; score: number } | null = null;
  for (const lesson of lessons) {
    const have = stems(lesson.title);
    let common = 0;
    for (const w of want) if (have.has(w)) common += 1;
    const score = common / Math.max(want.size, have.size);
    if (common > 0 && score >= 0.5 && (!best || score > best.score)) best = { lesson, score };
  }
  return best?.lesson ?? null;
}

/** Whether the share of changes is over what the school allows. */
export function ktpChangesOver(changes: KtpChanges): boolean {
  return changes.base > 0 && (changes.changed * 100) / changes.base > changes.allowedPercent;
}

export const DEFAULT_KTP_CHANGE_PERCENT = 30;
