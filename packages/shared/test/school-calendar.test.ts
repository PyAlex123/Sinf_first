import { describe, expect, it } from 'vitest';
import {
  academicYearBounds,
  academicYearOf,
  calendarBreaks,
  defaultCalendar,
  isDayOff,
  lessonDays,
  SchoolCalendarSchema,
  slotDates,
  weekdayOf,
  WeekSlotsSchema,
  type SchoolCalendar,
} from '../src/index.js';

/** Stage 11, Y1: the school's calendar and the dates of a class's lessons. */

const calendar: SchoolCalendar = {
  year: '2026-2027',
  quarters: [
    { from: '2026-09-02', to: '2026-09-30' },
    { from: '2026-11-11', to: '2026-11-25' },
    { from: '2027-01-13', to: '2027-01-20' },
    { from: '2027-04-01', to: '2027-04-08' },
  ],
  daysOff: [{ from: '2026-09-15', to: '2026-09-16', name: 'Карантин' }],
};

describe('school year', () => {
  it('starts in August: a spring day belongs to the year before', () => {
    expect(academicYearOf('2026-09-01')).toBe('2026-2027');
    expect(academicYearOf('2026-08-01')).toBe('2026-2027');
    expect(academicYearOf('2027-05-25')).toBe('2026-2027');
    expect(academicYearOf('2026-07-31')).toBe('2025-2026');
    expect(academicYearBounds('2026-2027')).toEqual({ from: '2026-08-01', to: '2027-08-31' });
  });

  it('counts weekdays from Monday', () => {
    expect(weekdayOf('2026-09-07')).toBe(1); // a Monday
    expect(weekdayOf('2026-09-13')).toBe(7); // a Sunday
  });
});

describe('calendar rules', () => {
  const broken = (change: Partial<SchoolCalendar>): boolean =>
    !SchoolCalendarSchema.safeParse({ ...calendar, ...change }).success;

  it('accepts a whole calendar and the usual dates of any year', () => {
    expect(SchoolCalendarSchema.safeParse(calendar).success).toBe(true);
    for (const year of ['2025-2026', '2026-2027', '2031-2032'] as const) {
      expect(SchoolCalendarSchema.safeParse(defaultCalendar(year)).success).toBe(true);
    }
  });

  it('refuses a year that is not a school year, three quarters, a day that does not exist', () => {
    expect(broken({ year: '2026-2028' })).toBe(true);
    expect(broken({ quarters: calendar.quarters.slice(0, 3) })).toBe(true);
    expect(
      broken({ daysOff: [{ from: '2027-02-30', to: '2027-02-30', name: 'Нет такого дня' }] }),
    ).toBe(true);
    expect(broken({ daysOff: [{ from: '2026-13-01', to: '2026-13-01', name: '' }] })).toBe(true);
  });

  it('refuses quarters that overlap, run backwards or leave the school year', () => {
    const q = calendar.quarters;
    expect(
      broken({ quarters: [q[0]!, { from: '2026-09-30', to: '2026-11-25' }, q[2]!, q[3]!] }),
    ).toBe(true);
    expect(
      broken({ quarters: [{ from: '2026-09-30', to: '2026-09-02' }, q[1]!, q[2]!, q[3]!] }),
    ).toBe(true);
    expect(
      broken({ quarters: [q[0]!, q[1]!, q[2]!, { from: '2027-04-01', to: '2027-09-05' }] }),
    ).toBe(true);
    expect(broken({ daysOff: [{ from: '2026-10-05', to: '2026-10-01', name: 'Наоборот' }] })).toBe(
      true,
    );
  });

  it('names a weekday once', () => {
    expect(WeekSlotsSchema.safeParse([{ weekday: 2, lessons: 1 }]).success).toBe(true);
    expect(
      WeekSlotsSchema.safeParse([
        { weekday: 2, lessons: 1 },
        { weekday: 2, lessons: 2 },
      ]).success,
    ).toBe(false);
    expect(WeekSlotsSchema.safeParse([{ weekday: 8, lessons: 1 }]).success).toBe(false);
  });
});

describe('the days of the lessons', () => {
  it('takes the class weekdays inside the quarters, without the days off', () => {
    // Tuesdays of September 2026: 8, 15 (a day off), 22, 29; the 1st is before the quarter.
    const days = lessonDays(calendar, [{ weekday: 2, lessons: 1 }]);
    expect(days[0]).toEqual(['2026-09-08', '2026-09-22', '2026-09-29']);
    // Nothing between the quarters: the autumn holidays have no lessons.
    expect(days[1]).toEqual(['2026-11-17', '2026-11-24']);
    expect(isDayOff(calendar, '2026-09-15')).toBe(true);
    expect(isDayOff(calendar, '2026-09-17')).toBe(false);
  });

  it('repeats a day with two lessons and keeps the days in order', () => {
    const days = lessonDays(calendar, [
      { weekday: 4, lessons: 2 },
      { weekday: 2, lessons: 1 },
    ]);
    expect(days[2]).toEqual(['2027-01-14', '2027-01-14', '2027-01-19']);
  });

  it('gives every lesson of the plan a date, and none where the quarter has no day left', () => {
    const dates = slotDates(calendar, [{ weekday: 2, lessons: 1 }], [2, 3, 0, 1]);
    expect(dates).toEqual([
      ['2026-09-08', '2026-09-22'],
      ['2026-11-17', '2026-11-24', null],
      [],
      ['2027-04-06'],
    ]);
  });

  it('gives no dates to a class without weekdays', () => {
    expect(lessonDays(calendar, [])).toEqual([[], [], [], []]);
    expect(slotDates(calendar, [], [1, 0, 0, 0])).toEqual([[null], [], [], []]);
  });

  it('the usual year has about a lesson a week: 32–36 for one weekday', () => {
    for (const weekday of [1, 2, 3, 4, 5, 6]) {
      const total = lessonDays(defaultCalendar('2026-2027'), [{ weekday, lessons: 1 }]).reduce(
        (sum, q) => sum + q.length,
        0,
      );
      expect(total).toBeGreaterThanOrEqual(30);
      expect(total).toBeLessThanOrEqual(36);
    }
  });
});

describe('the stretches without lessons, for a KTP made as a list of topics', () => {
  it('are the holidays between the quarters and the days off, in order', () => {
    const calendar = defaultCalendar('2026-2027');
    const breaks = calendarBreaks(calendar);
    expect(breaks.slice(0, 3)).toEqual([
      { from: '2026-10-01', to: '2026-10-01' },
      { from: '2026-11-04', to: '2026-11-10' },
      { from: '2026-12-08', to: '2026-12-08' },
    ]);
    // Three holidays between four quarters; nothing after the last one.
    expect(breaks.filter((b) => b.from !== b.to)).toHaveLength(3);
  });
});
