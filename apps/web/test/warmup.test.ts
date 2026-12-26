import { describe, expect, it } from 'vitest';
import {
  KEY_ROWS,
  NO_SCORE,
  catchTarget,
  keyLabel,
  keyTimedOut,
  missTarget,
  nextKey,
  nextSpot,
  pressKey,
  startKeys,
  startTargets,
  targetTimedOut,
  warmupLevel,
} from '../src/lib/warmup.js';

/** STAGE10 S8: the warm-up of the waiting room — the rules of its two games. */

/** A chance that goes round a fixed list, so a test knows what comes. */
const dice = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
};

describe('the warm-up’s level by the class’s year', () => {
  it('the youngest, and a class of an unknown year: letters, a big star, no clock', () => {
    for (const grade of [null, 1, 2]) {
      const level = warmupLevel(grade);
      expect(level.step).toBe(1);
      expect(level.keySeconds).toBeNull();
      expect(level.targetSeconds).toBeNull();
      expect(level.keys).toContain('KeyF');
      expect(level.keys).toContain('Space');
      expect(level.keys.some((code) => code.startsWith('Digit'))).toBe(false);
    }
  });

  it('older classes: more keys, a smaller star, and things move on by themselves', () => {
    const [young, middle, old] = [warmupLevel(1), warmupLevel(4), warmupLevel(8)];
    expect(middle.keys).toContain('Digit7');
    expect(middle.keySeconds).toBeNull();
    expect(middle.targetSeconds).not.toBeNull();
    expect(old.keys).toContain('Semicolon');
    expect(old.keySeconds).not.toBeNull();
    expect(young.targetSize).toBeGreaterThan(middle.targetSize);
    expect(middle.targetSize).toBeGreaterThan(old.targetSize);
    expect(old.targetSeconds ?? 0).toBeLessThan(middle.targetSeconds ?? 0);
  });

  it('every key that may light is drawn on the keyboard', () => {
    const drawn = KEY_ROWS.flat();
    for (const grade of [1, 4, 9]) {
      for (const code of warmupLevel(grade).keys) expect(drawn).toContain(code);
    }
  });
});

describe('press the key that is lit', () => {
  const level = warmupLevel(1);

  it('the lit key is a point and another key lights — never the same one', () => {
    const run = startKeys(level, dice(0));
    const pressed = pressKey(run, run.lit, level, dice(0));
    expect(pressed.result).toBe('hit');
    expect(pressed.run.score).toMatchObject({ hits: 1, misses: 0, streak: 1, best: 1 });
    expect(pressed.run.lit).not.toBe(run.lit);
    for (let i = 0; i < 50; i++) expect(nextKey(level, 'KeyQ', Math.random)).not.toBe('KeyQ');
  });

  it('another key is a miss: the lit key stays, the row of right ones is over', () => {
    let run = startKeys(level, dice(0));
    run = pressKey(run, run.lit, level, dice(0.5)).run;
    run = pressKey(run, run.lit, level, dice(0.2)).run;
    const wrong = run.lit === 'KeyM' ? 'KeyN' : 'KeyM';
    const missed = pressKey(run, wrong, level);
    expect(missed.result).toBe('miss');
    expect(missed.run.lit).toBe(run.lit);
    expect(missed.run.score).toMatchObject({ hits: 2, misses: 1, streak: 0, best: 2 });
  });

  it('a key that is not drawn is nothing: Shift and arrows cost no point', () => {
    const run = startKeys(level, dice(0));
    for (const code of ['ShiftLeft', 'ArrowUp', 'F5', 'Tab', '']) {
      const pressed = pressKey(run, code, level);
      expect(pressed.result).toBe('ignored');
      expect(pressed.run).toBe(run);
    }
  });

  it('the key is known by its place, whatever the layout types', () => {
    // The same press is "Ф" in Russian and "A" in English: the code is one.
    const run = { lit: 'KeyA', score: NO_SCORE };
    expect(pressKey(run, 'KeyA', level).result).toBe('hit');
    expect(keyLabel('KeyA')).toBe('A');
    expect(keyLabel('Digit7')).toBe('7');
    expect(keyLabel('Semicolon')).toBe(';');
    expect(keyLabel('Space')).toBe('');
  });

  it('the clock of the older classes moves the light on and ends the row, without a miss', () => {
    const old = warmupLevel(9);
    let run = startKeys(old, dice(0));
    run = pressKey(run, run.lit, old, dice(0.4)).run;
    const late = keyTimedOut(run, old, dice(0.9));
    expect(late.lit).not.toBe(run.lit);
    expect(late.score).toMatchObject({ hits: 1, misses: 0, streak: 0, best: 1 });
  });
});

describe('catch the star', () => {
  it('the star is whole inside the field, wherever chance puts it', () => {
    for (const value of [0, 0.5, 0.999]) {
      const spot = nextSpot(null, dice(value));
      for (const part of [spot.x, spot.y]) {
        expect(part).toBeGreaterThanOrEqual(0.12);
        expect(part).toBeLessThanOrEqual(0.88);
      }
    }
  });

  it('a new star is away from the last one', () => {
    for (let i = 0; i < 200; i++) {
      const first = nextSpot(null);
      const second = nextSpot(first);
      expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeGreaterThanOrEqual(0.3);
    }
  });

  it('a catch is a point and the star moves; a press beside it is a miss and it stays', () => {
    const run = startTargets(dice(0.1, 0.1));
    const caught = catchTarget(run, dice(0.9, 0.9));
    expect(caught.score).toMatchObject({ hits: 1, streak: 1 });
    expect(caught.spot).not.toEqual(run.spot);
    const beside = missTarget(caught);
    expect(beside.spot).toBe(caught.spot);
    expect(beside.score).toMatchObject({ hits: 1, misses: 1, streak: 0, best: 1 });
  });

  it('the clock moves the star and ends the row, without a miss', () => {
    const run = catchTarget(startTargets(dice(0.1, 0.1)), dice(0.9, 0.9));
    const late = targetTimedOut(run, dice(0.1, 0.1));
    expect(late.spot).not.toEqual(run.spot);
    expect(late.score).toMatchObject({ hits: 1, misses: 0, streak: 0, best: 1 });
  });
});
