import { describe, expect, it } from 'vitest';
import { clickerKey, turnsSlide } from '../src/lib/keys.js';

describe('slide keys', () => {
  const event = (inside: string | null, extra: Partial<Record<string, boolean>> = {}) => ({
    defaultPrevented: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...extra,
    target: { closest: (selector: string) => (inside && selector.includes(inside) ? {} : null) },
  });

  it('turns the slide from the page and from a button', () => {
    expect(turnsSlide(event(null))).toBe(true);
    expect(turnsSlide({ ...event(null), target: null })).toBe(true);
  });

  it('leaves the keys to a text field, a list or a menu', () => {
    expect(turnsSlide(event('textarea'))).toBe(false);
    expect(turnsSlide(event('input'))).toBe(false);
    expect(turnsSlide(event('[role="menu"]'))).toBe(false);
    expect(turnsSlide(event('[contenteditable="true"]'))).toBe(false);
  });

  it('ignores keys with a modifier or already handled', () => {
    expect(turnsSlide(event(null, { altKey: true }))).toBe(false);
    expect(turnsSlide(event(null, { ctrlKey: true }))).toBe(false);
    expect(turnsSlide(event(null, { defaultPrevented: true }))).toBe(false);
  });
});

describe('clicker keys (K1)', () => {
  it('turns forward and back with the page keys and the arrows', () => {
    expect(clickerKey({ key: 'PageDown', code: 'PageDown' })).toBe('next');
    expect(clickerKey({ key: 'ArrowRight', code: 'ArrowRight' })).toBe('next');
    expect(clickerKey({ key: 'PageUp', code: 'PageUp' })).toBe('prev');
    expect(clickerKey({ key: 'ArrowLeft', code: 'ArrowLeft' })).toBe('prev');
  });

  it('calls "Attention!" with the black-screen button, whatever the layout', () => {
    expect(clickerKey({ key: 'b', code: 'KeyB' })).toBe('attention');
    expect(clickerKey({ key: 'и', code: 'KeyB' })).toBe('attention');
    expect(clickerKey({ key: '.', code: 'Period' })).toBe('attention');
    expect(clickerKey({ key: 'ю', code: 'Period' })).toBe('attention');
  });

  it('leaves every other key alone', () => {
    for (const [key, code] of [
      [' ', 'Space'],
      ['Enter', 'Enter'],
      ['ArrowDown', 'ArrowDown'],
      ['a', 'KeyA'],
      ['Escape', 'Escape'],
    ] as const) {
      expect(clickerKey({ key, code }), key).toBeNull();
    }
  });
});
