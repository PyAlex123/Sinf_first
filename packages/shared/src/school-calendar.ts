import { z } from 'zod';
import { addDays } from './calendar.js';

/**
 * The school's calendar of a school year (stage 11, Y1; ADR-033): four quarters and the days
 * without lessons. The school's administrator sets it once for every teacher; a teacher with a class
 * of their own sets theirs. From it and the weekdays a class has informatics on, the dates of the
 * year's lessons are counted — never stored, so moving a holiday moves the dates.
 */

/** `2026-02-30` has the shape of a day and is none: the date is read back and compared. */
function isRealDay(value: string): boolean {
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDay, { message: 'not a day of the calendar' });

/** `2026-2027`: the year that starts in the autumn of the first and ends in the summer of the second. */
export const AcademicYearSchema = z
  .string()
  .regex(/^\d{4}-\d{4}$/)
  .refine((y) => Number(y.slice(5)) === Number(y.slice(0, 4)) + 1, {
    message: 'the second year follows the first',
  });
export type AcademicYear = z.infer<typeof AcademicYearSchema>;

/** The school year a day belongs to: August and later — the year starting then (as `ktpDueDate`). */
export function academicYearOf(date: string): AcademicYear {
  const year = Number(date.slice(0, 4));
  const start = Number(date.slice(5, 7)) >= 8 ? year : year - 1;
  return `${start}-${start + 1}`;
}

/** The first and the last day a school year's calendar may name. */
export function academicYearBounds(year: AcademicYear): { from: string; to: string } {
  const start = Number(year.slice(0, 4));
  return { from: `${start}-08-01`, to: `${start + 1}-08-31` };
}

export const DateSpanSchema = z.strictObject({ from: day, to: day });
export type DateSpan = z.infer<typeof DateSpanSchema>;

export const DayOffSchema = z.strictObject({
  from: day,
  to: day,
  /** What the day is, as the school calls it: «Навруз», «Карантин». */
  name: z.string().trim().max(60),
});
export type DayOff = z.infer<typeof DayOffSchema>;

export const QUARTER_COUNT = 4;
export const MAX_DAYS_OFF = 40;

export const SchoolCalendarSchema = z
  .strictObject({
    year: AcademicYearSchema,
    quarters: z.array(DateSpanSchema).length(QUARTER_COUNT),
    daysOff: z.array(DayOffSchema).max(MAX_DAYS_OFF),
  })
  .superRefine((calendar, ctx) => {
    const bounds = academicYearBounds(calendar.year);
    const inYear = (d: string): boolean => d >= bounds.from && d <= bounds.to;
    calendar.quarters.forEach((q, i) => {
      if (q.from > q.to) {
        ctx.addIssue({ code: 'custom', path: ['quarters', i], message: 'ends before it starts' });
      }
      if (!inYear(q.from) || !inYear(q.to)) {
        ctx.addIssue({ code: 'custom', path: ['quarters', i], message: 'outside the school year' });
      }
      const previous = calendar.quarters[i - 1];
      if (previous && q.from <= previous.to) {
        ctx.addIssue({
          code: 'custom',
          path: ['quarters', i],
          message: 'starts before the previous quarter ends',
        });
      }
    });
    calendar.daysOff.forEach((off, i) => {
      if (off.from > off.to) {
        ctx.addIssue({ code: 'custom', path: ['daysOff', i], message: 'ends before it starts' });
      }
      if (!inYear(off.from) || !inYear(off.to)) {
        ctx.addIssue({ code: 'custom', path: ['daysOff', i], message: 'outside the school year' });
      }
    });
  });
export type SchoolCalendar = z.infer<typeof SchoolCalendarSchema>;

/** Whose calendar a class follows: the school's, the teacher's own, or the usual dates until one is set. */
export const CalendarSourceSchema = z.enum(['school', 'own', 'default']);
export type CalendarSource = z.infer<typeof CalendarSourceSchema>;

/** A school's calendar as its page shows it; `calendar` is null until somebody saved one. */
export const SchoolCalendarResponseSchema = z.strictObject({
  year: AcademicYearSchema,
  calendar: SchoolCalendarSchema.nullable(),
  /** May this teacher change it: the school's administrator, or the owner of a personal one. */
  editable: z.boolean(),
});
export type SchoolCalendarResponse = z.infer<typeof SchoolCalendarResponseSchema>;

/** The calendar a class follows this year, always a whole one. */
export const ClassCalendarResponseSchema = z.strictObject({
  calendar: SchoolCalendarSchema,
  source: CalendarSourceSchema,
  editable: z.boolean(),
  /** The school whose page holds the calendar; null for a class without a school. */
  schoolId: z.string().min(1).nullable(),
});
export type ClassCalendarResponse = z.infer<typeof ClassCalendarResponseSchema>;

// ---------- the usual dates

/** Holidays of fixed dates that fall on school days; the school adds the ones that move. */
export const DEFAULT_DAYS_OFF = [
  { key: 'teachers', month: 10, day: 1 },
  { key: 'constitution', month: 12, day: 8 },
  { key: 'women', month: 3, day: 8 },
  { key: 'memory', month: 5, day: 9 },
] as const;
export type DefaultDayOffKey = (typeof DEFAULT_DAYS_OFF)[number]['key'];

/**
 * The usual dates of a school year in Uzbekistan — a start to correct, not a fact: the quarters as
 * schools commonly have them and the holidays of fixed dates. `name` gives each holiday its name in
 * the language of the person who will read it.
 */
export function defaultCalendar(
  year: AcademicYear,
  name: (key: DefaultDayOffKey) => string = (key) => key,
): SchoolCalendar {
  const a = Number(year.slice(0, 4));
  const b = a + 1;
  return {
    year,
    quarters: [
      { from: `${a}-09-02`, to: `${a}-11-03` },
      { from: `${a}-11-11`, to: `${a}-12-27` },
      { from: `${b}-01-13`, to: `${b}-03-20` },
      { from: `${b}-04-01`, to: `${b}-05-25` },
    ],
    daysOff: DEFAULT_DAYS_OFF.map((off) => {
      const date = `${off.month >= 8 ? a : b}-${String(off.month).padStart(2, '0')}-${String(off.day).padStart(2, '0')}`;
      return { from: date, to: date, name: name(off.key) };
    }),
  };
}

/**
 * The quarter (1–4) a teacher prepares for on this day, by the usual dates: the one that goes on, in
 * the holidays the next one, in summer the first.
 */
export function quarterOn(date: string): number {
  const at = defaultCalendar(academicYearOf(date)).quarters.findIndex((q) => date <= q.to);
  return at < 0 ? 1 : at + 1;
}

// ---------- the days of a class's lessons

/** Lessons a class has on one day of the week: 1 — Monday … 7 — Sunday. */
export const WeekSlotSchema = z.strictObject({
  weekday: z.number().int().min(1).max(7),
  lessons: z.number().int().min(1).max(4),
});
export type WeekSlot = z.infer<typeof WeekSlotSchema>;

export const WeekSlotsSchema = z
  .array(WeekSlotSchema)
  .max(7)
  .refine((week) => new Set(week.map((w) => w.weekday)).size === week.length, {
    message: 'a weekday is named once',
  });

/** 1 — Monday … 7 — Sunday. */
export function weekdayOf(date: string): number {
  return ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export function isDayOff(calendar: Pick<SchoolCalendar, 'daysOff'>, date: string): boolean {
  return calendar.daysOff.some((off) => date >= off.from && date <= off.to);
}

/**
 * The days of the class's lessons in each quarter, in order: a day with two lessons is there twice.
 * Days off and everything between the quarters (the holidays) have none.
 */
export function lessonDays(calendar: SchoolCalendar, week: readonly WeekSlot[]): string[][] {
  const perDay = new Map(week.map((w) => [w.weekday, w.lessons]));
  return calendar.quarters.map((quarter) => {
    const days: string[] = [];
    for (let date = quarter.from; date <= quarter.to; date = addDays(date, 1)) {
      const lessons = perDay.get(weekdayOf(date)) ?? 0;
      if (lessons === 0 || isDayOff(calendar, date)) continue;
      for (let i = 0; i < lessons; i++) days.push(date);
    }
    return days;
  });
}

/**
 * The date of every lesson of a plan: `hours[q]` lessons in quarter `q`, taken from that quarter's
 * days in order. A lesson the quarter has no day left for gets null — the plan has more hours than
 * the calendar has days.
 */
export function slotDates(
  calendar: SchoolCalendar,
  week: readonly WeekSlot[],
  hours: readonly number[],
): (string | null)[][] {
  const days = lessonDays(calendar, week);
  return calendar.quarters.map((_, q) =>
    Array.from({ length: hours[q] ?? 0 }, (_unused, i) => days[q]?.[i] ?? null),
  );
}

/**
 * The stretches without lessons of a calendar, both days included: the holidays between the
 * quarters and every single day off. For a KTP made as a list of topics (fix_bug F3), whose dates
 * skip such stretches: the school's calendar fills them in.
 */
export function calendarBreaks(calendar: SchoolCalendar): { from: string; to: string }[] {
  const breaks: { from: string; to: string }[] = [];
  calendar.quarters.forEach((quarter, i) => {
    const next = calendar.quarters[i + 1];
    if (!next) return;
    const from = addDays(quarter.to, 1);
    const to = addDays(next.from, -1);
    if (from <= to) breaks.push({ from, to });
  });
  for (const off of calendar.daysOff) breaks.push({ from: off.from, to: off.to });
  return breaks.sort((a, b) => a.from.localeCompare(b.from));
}
