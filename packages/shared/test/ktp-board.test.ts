import { describe, expect, it } from 'vitest';
import {
  firstFreeQuarter,
  insertSlot,
  moveSlot,
  quarterSlots,
  removeSlot,
  splitHours,
} from '../src/index.js';

/** Stage 11, Y3: the moves of the board of a plan of the year. */

const slot = (key: string, quarter: number) => ({ key, quarter });
const board = [slot('a', 1), slot('b', 1), slot('c', 1), slot('d', 2), slot('e', 4)];
const keys = (slots: readonly { key: string; quarter: number }[]): string =>
  [1, 2, 3, 4]
    .map((q) =>
      quarterSlots(slots, q)
        .map((s) => s.key)
        .join(''),
    )
    .join('|');

describe('the board of the year', () => {
  it('puts a new lesson at a place of a quarter, and past the end — last', () => {
    expect(keys(insertSlot(board, slot('x', 9), 1, 1))).toBe('axbc|d||e');
    expect(keys(insertSlot(board, slot('x', 9), 1, 0))).toBe('xabc|d||e');
    expect(keys(insertSlot(board, slot('x', 9), 3, 0))).toBe('abc|d|x|e');
    expect(keys(insertSlot(board, slot('x', 9), 2, 99))).toBe('abc|dx||e');
    expect(insertSlot(board, slot('x', 9), 3, 0).find((s) => s.key === 'x')?.quarter).toBe(3);
    // The board given is not changed.
    expect(keys(board)).toBe('abc|d||e');
  });

  it('moves a lesson to the place it was dropped on, up or down the same quarter', () => {
    // Dropped on «c» (the third): before what is third now.
    expect(keys(moveSlot(board, 'a', 1, 2))).toBe('bac|d||e');
    expect(keys(moveSlot(board, 'a', 1, 3))).toBe('bca|d||e');
    expect(keys(moveSlot(board, 'c', 1, 0))).toBe('cab|d||e');
    // Dropped on itself or just below itself: nothing moves.
    expect(keys(moveSlot(board, 'b', 1, 1))).toBe('abc|d||e');
    expect(keys(moveSlot(board, 'b', 1, 2))).toBe('abc|d||e');
  });

  it('moves a lesson to another quarter and keeps the rest in order', () => {
    expect(keys(moveSlot(board, 'b', 2, 0))).toBe('ac|bd||e');
    expect(keys(moveSlot(board, 'e', 3, 5))).toBe('abc|d|e|');
    expect(keys(moveSlot(board, 'nobody', 3, 0))).toBe('abc|d||e');
    expect(keys(removeSlot(board, 'd'))).toBe('abc|||e');
  });

  it('finds the first quarter with a free hour for "+"', () => {
    expect(firstFreeQuarter(board, [3, 2, 1, 1])).toBe(2);
    expect(firstFreeQuarter(board, [4, 2, 1, 1])).toBe(1);
    expect(firstFreeQuarter(board, [3, 1, 0, 1])).toBe(4);
    expect(firstFreeQuarter([], [0, 0, 0, 0])).toBe(4);
  });
});

describe('the lessons of a year by quarters', () => {
  it('follows the lesson days of the calendar and keeps the total', () => {
    expect(splitHours(34, [9, 5, 9, 8])).toEqual([10, 5, 10, 9]);
    expect(splitHours(31, [9, 5, 9, 8])).toEqual([9, 5, 9, 8]);
    expect(splitHours(68, [9, 5, 9, 8])).toEqual([20, 11, 20, 17]);
    for (const total of [0, 1, 17, 33, 34, 35, 102]) {
      expect(splitHours(total, [9, 5, 9, 8]).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it('splits evenly when the calendar gives no days, and takes no half lessons', () => {
    expect(splitHours(34, [0, 0, 0, 0])).toEqual([9, 9, 8, 8]);
    expect(splitHours(33.9, [1, 1, 1, 1])).toEqual([9, 8, 8, 8]);
    expect(splitHours(-5, [9, 5, 9, 8])).toEqual([0, 0, 0, 0]);
  });
});
