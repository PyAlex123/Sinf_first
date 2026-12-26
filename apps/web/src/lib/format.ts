import { SCHOOL_TIME_ZONE, type Locale } from '@sinf/shared';
import { localeTag } from './i18n/index.svelte.js';

/**
 * Dates and numbers of the cabinet in the teacher's language (STAGE7 R2): the browser formats them,
 * so "четверг, 10 декабря", "payshanba, 10-dekabr" and "Thursday 10 December" need no strings of ours.
 */

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "Четверг, 10 декабря". */
export function longDay(date: Date, locale: Locale): string {
  return capital(
    new Intl.DateTimeFormat(localeTag(locale), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(date),
  );
}

/** "8 декабря" from `2026-12-08` or an ISO time. */
export function shortDay(value: string, locale: Locale): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return new Intl.DateTimeFormat(localeTag(locale), { day: 'numeric', month: 'long' }).format(date);
}

/** A `YYYY-MM-DD` as a moment the formatters read as that very day, whatever the computer's clock. */
const utcDay = (date: string): Date => new Date(`${date}T00:00:00Z`);

/** "Пн" / "Du" / "Mon" for `2026-12-14`. */
export function weekdayShort(date: string, locale: Locale): string {
  return capital(
    new Intl.DateTimeFormat(localeTag(locale), { weekday: 'short', timeZone: 'UTC' }).format(
      utcDay(date),
    ),
  );
}

/** "14–19 декабря 2026 г." (or across months and years) for a span of days. */
export function dayRange(from: string, to: string, locale: Locale): string {
  return new Intl.DateTimeFormat(localeTag(locale), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(utcDay(from), utcDay(to));
}

/** "09:05" of a moment by the school's clock (the calendar's days are the school's too). */
export function schoolTime(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(localeTag(locale), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: SCHOOL_TIME_ZONE,
  }).format(new Date(iso));
}

/** "4,3" in Russian and Uzbek, "4.3" in English. */
export function average(value: number, locale: Locale): string {
  return new Intl.NumberFormat(localeTag(locale), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

/** Quarters are written in Roman numerals in Uzbek and Russian schools: "II четверть". */
export function roman(n: number): string {
  return ['', 'I', 'II', 'III', 'IV'][n] ?? String(n);
}

/** The same calendar day on this computer. */
export function sameDay(iso: string, now = new Date()): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

/** Morning, day or evening — for the greeting on the main page. */
export function partOfDay(now = new Date()): 'morning' | 'day' | 'evening' {
  const hour = now.getHours();
  if (hour < 12) return 'morning';
  if (hour < 18) return 'day';
  return 'evening';
}

/**
 * How the main page addresses the teacher: "Каримова Дилноза Рустамовна" → "Дилноза Рустамовна",
 * as children do; a name of one or two words stays whole.
 */
export function address(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length >= 3 ? parts.slice(1).join(' ') : fullName.trim();
}
