import { describe, expect, it } from 'vitest';
import { classKey, compareClassNames, parallelOf } from '../src/index.js';

/** fix_bug F7: one rule for "the same class" on the page and on the server (ADR-032). */
describe('class names', () => {
  it('takes "5-А", "5 а" and "5А" for one class, and not "5Б" or "15А"', () => {
    expect(classKey('5-А')).toBe(classKey('5а'));
    expect(classKey(' 5 «А» ')).toBe(classKey('5А'));
    expect(classKey('5А')).not.toBe(classKey('5Б'));
    expect(classKey('5А')).not.toBe(classKey('15А'));
  });

  it('finds the parallel in the number a name starts with', () => {
    expect(parallelOf('5А')).toBe(5);
    expect(parallelOf('11-B')).toBe(11);
    expect(parallelOf(' 1 а')).toBe(1);
    expect(parallelOf('12А')).toBeNull();
    expect(parallelOf('0А')).toBeNull();
    expect(parallelOf('Кружок')).toBeNull();
    expect(parallelOf('123')).toBeNull();
  });

  it('orders "2А" before "10А" and "5А" before "5Б"', () => {
    expect(['10А', '5Б', '2А', '5А'].sort(compareClassNames)).toEqual(['2А', '5А', '5Б', '10А']);
  });
});
