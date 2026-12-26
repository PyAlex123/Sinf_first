import { describe, expect, it } from 'vitest';
import { address, average, partOfDay, roman, sameDay, shortDay } from '../src/lib/format.js';

describe('cabinet formatting', () => {
  it('addresses a teacher by name and patronymic', () => {
    expect(address('Каримова Дилноза Рустамовна')).toBe('Дилноза Рустамовна');
    expect(address('Демо Учитель')).toBe('Демо Учитель');
    expect(address('  Aziza  ')).toBe('Aziza');
  });

  it('writes averages with the language’s decimal sign', () => {
    expect(average(4.3, 'ru')).toBe('4,3');
    expect(average(4, 'en')).toBe('4.0');
  });

  it('writes quarters in Roman numerals', () => {
    expect([1, 2, 3, 4].map(roman)).toEqual(['I', 'II', 'III', 'IV']);
  });

  it('tells the part of the day and the same day', () => {
    expect(partOfDay(new Date(2026, 11, 10, 8))).toBe('morning');
    expect(partOfDay(new Date(2026, 11, 10, 13))).toBe('day');
    expect(partOfDay(new Date(2026, 11, 10, 19))).toBe('evening');
    const now = new Date(2026, 11, 10, 13);
    expect(sameDay(new Date(2026, 11, 10, 8).toISOString(), now)).toBe(true);
    expect(sameDay(new Date(2026, 11, 9, 23).toISOString(), now)).toBe(false);
  });

  it('writes a short date', () => {
    expect(shortDay('2026-12-08', 'ru')).toBe('8 декабря');
  });
});
