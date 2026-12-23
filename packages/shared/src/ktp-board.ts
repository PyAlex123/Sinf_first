import type { KtpGroup } from './ktp.js';
import { QUARTER_COUNT } from './school-calendar.js';

/**
 * The board of a plan of the year (stage 11, Y3; ADR-031) as the page keeps it: lessons quarter by
 * quarter, moved about by dragging. Pure functions, so the moves are tested without a browser.
 */

/** A lesson on the board. */
export interface BoardSlot {
  /** The page's own name for the tile; a lesson saved before also has its row `id`. */
  key: string;
  id: string | null;
  quarter: number;
  lessonId: string | null;
  topic: string;
  group: KtpGroup;
  isDone: boolean;
}

const QUARTERS = Array.from({ length: QUARTER_COUNT }, (_, i) => i + 1);

/** The lessons of one quarter, in their order. */
export function quarterSlots<T extends { quarter: number }>(
  slots: readonly T[],
  quarter: number,
): T[] {
  return slots.filter((slot) => slot.quarter === quarter);
}

/** Quarter by quarter, each in its own order: the order the plan is saved and numbered in. */
function inOrder<T extends { quarter: number }>(slots: readonly T[]): T[] {
  return QUARTERS.flatMap((quarter) => quarterSlots(slots, quarter));
}

/** Puts a lesson into a quarter at a place among that quarter's lessons; past the end — last. */
export function insertSlot<T extends { quarter: number }>(
  slots: readonly T[],
  slot: T,
  quarter: number,
  index: number,
): T[] {
  const there = quarterSlots(slots, quarter);
  const at = Math.max(0, Math.min(index, there.length));
  const placed = { ...slot, quarter };
  const others = slots.filter((s) => s.quarter !== quarter);
  return inOrder([...others, ...there.slice(0, at), placed, ...there.slice(at)]);
}

/**
 * Moves the lesson with this key to a place of a quarter. The place is counted among the quarter's
 * lessons as they are before the move, so "drop on the fourth tile" means "before what is fourth
 * now" — also when the moved lesson is above it in the same quarter.
 */
export function moveSlot<T extends { quarter: number; key: string }>(
  slots: readonly T[],
  key: string,
  quarter: number,
  index: number,
): T[] {
  const moved = slots.find((slot) => slot.key === key);
  if (!moved) return [...slots];
  const before = quarterSlots(slots, quarter);
  const from = moved.quarter === quarter ? before.findIndex((slot) => slot.key === key) : -1;
  const at = from !== -1 && from < index ? index - 1 : index;
  return insertSlot(
    slots.filter((slot) => slot.key !== key),
    moved,
    quarter,
    at,
  );
}

export function removeSlot<T extends { key: string }>(slots: readonly T[], key: string): T[] {
  return slots.filter((slot) => slot.key !== key);
}

/**
 * The lessons of a year split into quarters as the calendar has lesson days: 34 lessons over
 * 9 / 5 / 9 / 8 days → 10 / 5 / 10 / 9. Whole lessons, the same total; without any days — evenly.
 */
export function splitHours(total: number, days: readonly number[]): number[] {
  const whole = Math.max(0, Math.floor(total));
  const all = days.reduce((sum, d) => sum + d, 0);
  const weights = all > 0 ? days : days.map(() => 1);
  const weightSum = all > 0 ? all : days.length;
  const exact = weights.map((w) => (whole * w) / weightSum);
  const hours = exact.map((x) => Math.floor(x));
  let left = whole - hours.reduce((sum, h) => sum + h, 0);
  // The lessons left over go to the quarters that lost the most to rounding down.
  const byLoss = exact
    .map((x, i) => ({ i, loss: x - Math.floor(x) }))
    .sort((a, b) => b.loss - a.loss || a.i - b.i);
  for (const { i } of byLoss) {
    if (left <= 0) break;
    hours[i] = (hours[i] ?? 0) + 1;
    left -= 1;
  }
  return hours;
}

/** The quarter a new lesson goes to when the teacher just presses "+": the first with a free hour. */
export function firstFreeQuarter(
  slots: readonly { quarter: number }[],
  hours: readonly number[],
): number {
  const free = QUARTERS.find((q) => quarterSlots(slots, q).length < (hours[q - 1] ?? 0));
  return free ?? QUARTER_COUNT;
}
