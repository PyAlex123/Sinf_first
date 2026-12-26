/**
 * The warm-up of the waiting room (STAGE10 S8): two small games of our own for the minutes before
 * the teacher starts — "press the key that is lit" and "catch the star with the mouse". Pure rules
 * here; the screen is `pages/student/Warmup.svelte`. Points live on the child's screen only: they
 * are neither sent nor stored.
 */

export type Rng = () => number;

/** The drawn keyboard, by the place of each key (`KeyboardEvent.code`), not by its letter. */
export const KEY_ROWS: readonly (readonly string[])[] = [
  [
    'Digit1',
    'Digit2',
    'Digit3',
    'Digit4',
    'Digit5',
    'Digit6',
    'Digit7',
    'Digit8',
    'Digit9',
    'Digit0',
  ],
  [
    'KeyQ',
    'KeyW',
    'KeyE',
    'KeyR',
    'KeyT',
    'KeyY',
    'KeyU',
    'KeyI',
    'KeyO',
    'KeyP',
    'BracketLeft',
    'BracketRight',
  ],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period'],
  ['Space'],
];
const ALL_KEYS: readonly string[] = KEY_ROWS.flat();
const LETTERS = ALL_KEYS.filter((code) => code.startsWith('Key'));
const DIGITS = ALL_KEYS.filter((code) => code.startsWith('Digit'));

/** What a key shows in its Latin corner: the letter, the digit or the sign of its place. */
const SIGNS: Readonly<Record<string, string>> = {
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Space: '',
};
export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return SIGNS[code] ?? '';
}

export interface WarmupLevel {
  /** 1 — the youngest, 3 — the oldest. */
  step: 1 | 2 | 3;
  /** The keys that may light. */
  keys: readonly string[];
  /** Seconds a key stays lit before another takes its turn; null — it waits for the child. */
  keySeconds: number | null;
  /** The star's size, in pixels. */
  targetSize: number;
  /** Seconds a star waits before it moves; null — it waits for the child. */
  targetSeconds: number | null;
}

/**
 * How hard the warm-up is, by the class's year. The first and second years, and a class whose year
 * is not known, have letters, a big star and no clock at all; older children have more keys, a
 * smaller star, and both move on by themselves.
 */
export function warmupLevel(grade: number | null): WarmupLevel {
  if (grade === null || grade <= 2) {
    return {
      step: 1,
      keys: [...LETTERS, 'Space'],
      keySeconds: null,
      targetSize: 104,
      targetSeconds: null,
    };
  }
  if (grade <= 4) {
    return {
      step: 2,
      keys: [...LETTERS, ...DIGITS, 'Space'],
      keySeconds: null,
      targetSize: 76,
      targetSeconds: 4,
    };
  }
  return { step: 3, keys: ALL_KEYS, keySeconds: 2.5, targetSize: 52, targetSeconds: 2 };
}

export interface Score {
  /** Right presses and catches. */
  hits: number;
  misses: number;
  /** Right ones in a row, now. */
  streak: number;
  /** The longest row of right ones. */
  best: number;
}
export const NO_SCORE: Score = { hits: 0, misses: 0, streak: 0, best: 0 };

const hit = (score: Score): Score => ({
  hits: score.hits + 1,
  misses: score.misses,
  streak: score.streak + 1,
  best: Math.max(score.best, score.streak + 1),
});
const miss = (score: Score): Score => ({ ...score, misses: score.misses + 1, streak: 0 });

// ---------- "press the key that is lit"

export interface KeyRun {
  /** The key that is lit. */
  lit: string;
  score: Score;
}

/** A key of the level, never the one that was lit just now. */
export function nextKey(
  level: WarmupLevel,
  previous: string | null,
  rng: Rng = Math.random,
): string {
  const pool = level.keys.filter((code) => code !== previous);
  return pool[Math.floor(rng() * pool.length)] ?? level.keys[0] ?? 'Space';
}

export function startKeys(level: WarmupLevel, rng: Rng = Math.random): KeyRun {
  return { lit: nextKey(level, null, rng), score: NO_SCORE };
}

export type PressResult = 'hit' | 'miss' | 'ignored';

/**
 * A key pressed. The lit one is a point and another key lights; another key of the drawn keyboard
 * is a miss, and the lit key stays; a key that is not drawn (Shift, an arrow) is nothing at all.
 */
export function pressKey(
  run: KeyRun,
  code: string,
  level: WarmupLevel,
  rng: Rng = Math.random,
): { run: KeyRun; result: PressResult } {
  if (!ALL_KEYS.includes(code)) return { run, result: 'ignored' };
  if (code === run.lit) {
    return { run: { lit: nextKey(level, run.lit, rng), score: hit(run.score) }, result: 'hit' };
  }
  return { run: { lit: run.lit, score: miss(run.score) }, result: 'miss' };
}

/** The clock of the older classes ran out: another key lights, the row of right ones is over. */
export function keyTimedOut(run: KeyRun, level: WarmupLevel, rng: Rng = Math.random): KeyRun {
  return { lit: nextKey(level, run.lit, rng), score: { ...run.score, streak: 0 } };
}

// ---------- "catch the star"

/** Where the star's middle is, as parts of the field's width and height. */
export interface Spot {
  x: number;
  y: number;
}
export interface TargetRun {
  spot: Spot;
  score: Score;
}

/** The star stays whole inside the field: its middle keeps this far from every edge. */
const EDGE = 0.12;
/** A new star is at least this far from the last one, so the mouse has a way to go. */
const FAR = 0.3;

export function nextSpot(previous: Spot | null, rng: Rng = Math.random): Spot {
  const place = (): Spot => ({
    x: EDGE + rng() * (1 - 2 * EDGE),
    y: EDGE + rng() * (1 - 2 * EDGE),
  });
  let spot = place();
  for (
    let i = 0;
    i < 12 && previous && Math.hypot(spot.x - previous.x, spot.y - previous.y) < FAR;
    i++
  ) {
    spot = place();
  }
  return spot;
}

export function startTargets(rng: Rng = Math.random): TargetRun {
  return { spot: nextSpot(null, rng), score: NO_SCORE };
}

/** The star was pressed: a point, and it appears elsewhere. */
export function catchTarget(run: TargetRun, rng: Rng = Math.random): TargetRun {
  return { spot: nextSpot(run.spot, rng), score: hit(run.score) };
}

/** A press beside the star: a miss, and the star waits where it is. */
export function missTarget(run: TargetRun): TargetRun {
  return { spot: run.spot, score: miss(run.score) };
}

/** The clock of the older classes ran out: the star moves, the row of right ones is over. */
export function targetTimedOut(run: TargetRun, rng: Rng = Math.random): TargetRun {
  return { spot: nextSpot(run.spot, rng), score: { ...run.score, streak: 0 } };
}
