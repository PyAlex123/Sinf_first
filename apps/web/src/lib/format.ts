import type { Locale } from '@sinf/shared';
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
