import { describe, expect, it } from 'vitest';
import { faceName, shortName } from '../src/pages/teacher/session/names.js';

describe('names of the lesson panel', () => {
  it('shortens the register name for the side list', () => {
    expect(shortName('Алиев Тимур')).toBe('Алиев Т.');
    expect(shortName('Алиев')).toBe('Алиев');
  });

  it('puts the first name first for the circle, as the child sees it (МК, not КМ)', () => {
    expect(faceName('Каримова Мадина')).toBe('Мадина Каримова');
    expect(faceName('  Каримова   Мадина ')).toBe('Мадина Каримова');
    expect(faceName('Каримова')).toBe('Каримова');
  });
});
