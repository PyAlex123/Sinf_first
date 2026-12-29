import { describe, expect, it } from 'vitest';
import { FrameKeep } from '../src/player/lib/frame-keep.js';

function memory(full = false): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      if (full) throw new Error('QuotaExceededError');
      map.set(key, value);
    },
    removeItem: (key) => void map.delete(key),
    clear: () => map.clear(),
  };
}

describe('FrameKeep', () => {
  it('gives the work back when the page is opened again', () => {
    const tab = memory();
    const first = new FrameKeep('lesson:anna', tab);
    first.set('site', '<h1>');
    first.set('old', 'x');
    first.set('old', null);
    expect(new FrameKeep('lesson:anna', tab).all()).toEqual({ site: '<h1>' });
  });

  it('does not show one child’s work to the next at the same computer', () => {
    const tab = memory();
    tab.setItem('sinf.other', 'stays');
    new FrameKeep('lesson:anna', tab).set('site', '<h1>');
    expect(new FrameKeep('lesson:timur', tab).all()).toEqual({});
    expect(new FrameKeep('lesson:anna', tab).all()).toEqual({});
    expect(tab.getItem('sinf.other')).toBe('stays');
  });

  it('works without a name, with a full storage and with a broken record', () => {
    const tab = memory();
    const nameless = new FrameKeep('', tab);
    nameless.set('site', '<h1>');
    expect(nameless.all()).toEqual({ site: '<h1>' });
    expect(tab.length).toBe(0);

    const full = new FrameKeep('lesson:anna', memory(true));
    full.set('site', '<h1>');
    expect(full.all()).toEqual({ site: '<h1>' });

    tab.setItem('sinf.frame:lesson:anna', '{broken');
    expect(new FrameKeep('lesson:anna', tab).all()).toEqual({});
  });
});
