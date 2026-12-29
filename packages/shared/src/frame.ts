import { MAX_SCREEN_STARS } from './lesson.js';

/**
 * What the lesson page and the author's engine in its frame say to each other (stage 13, ADR-041).
 * The frame runs the author's code and code children write, so everything it says is checked by
 * `readFrameMessage`; `apps/server/src/import/bridge.ts` is the other end. Written by hand and not
 * with zod: this is the lesson player, and zod would double what a slow computer has to load.
 */
export type FrameMessage =
  /** The page is loaded and waits for `start`. */
  | { t: 'ready' }
  /** The engine runs: steps may be asked for. */
  | { t: 'started' }
  | { t: 'shown'; step: number }
  /** The task is done. What it gives at most is the lesson's to say (`screenMaxStars`). */
  | { t: 'done'; step: number; stars: number }
  /** A wrong try. */
  | { t: 'miss'; step: number }
  /** "Дальше" and "Назад" of the engine itself, and the page keys pressed inside the frame. */
  | { t: 'next' }
  | { t: 'prev' }
  /** The engine's session storage: the frame has none of its own. `null` — removed. */
  | { t: 'keep'; key: string; value: string | null };

export type FrameCommand =
  /** `kept` — its storage as it was; `done` — steps the child has done already. */
  | { t: 'start'; kept: Record<string, string>; done: number[] }
  | { t: 'show'; step: number }
  /** Another screen covers the frame: a simulator in 3D stops drawing (ADR-042). */
  | { t: 'hide' }
  | { t: 'freeze'; on: boolean };

/** The longest thing a task may keep between screens: a child's site or cartoon. */
export const FRAME_KEEP_MAX = 2_000_000;
const KEY_MAX = 200;
const STEP_MAX = 500;

const count = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/** The message if it is one of ours, or `null`: a stranger's word changes nothing in the lesson. */
export function readFrameMessage(data: unknown): FrameMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  if (m['sinf'] !== 1) return null;
  const { t, step, stars, key, value } = m;
  switch (t) {
    case 'ready':
    case 'started':
    case 'next':
    case 'prev':
      return { t };
    case 'shown':
    case 'miss':
      return count(step, STEP_MAX) ? { t, step } : null;
    case 'done':
      return count(step, STEP_MAX) && count(stars, MAX_SCREEN_STARS) ? { t, step, stars } : null;
    case 'keep':
      if (typeof key !== 'string' || key.length > KEY_MAX) return null;
      if (value === null) return { t, key, value };
      return typeof value === 'string' && value.length <= FRAME_KEEP_MAX ? { t, key, value } : null;
    default:
      return null;
  }
}
