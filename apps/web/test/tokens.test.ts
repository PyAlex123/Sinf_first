import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The colours of the platform live in `tokens.css` (ADR-027), and so does their contrast: when the
 * look changes, this test says at once which text would become hard to read on an old classroom
 * projector. WCAG AA: 4.5:1 for text, 3:1 for the edges of fields and for icons.
 */
const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const raw = new Map(
  [...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()]),
);

function resolve(name: string, depth = 0): string {
  const value = raw.get(name);
  if (!value) throw new Error(`no token ${name}`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref && depth < 5) return resolve(ref[1]!, depth + 1);
  return value;
}

function luminance(name: string): number {
  const hex = resolve(name);
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`${name} is not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(match[1]!.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a! + 0.05) / (b! + 0.05);
}

const TEXT: [string, string][] = [
  ['--c-dark', '--c-bg'],
  ['--c-dark', '--c-surface'],
  ['--c-text', '--c-bg'],
  ['--c-text', '--c-surface'],
  ['--c-muted', '--c-bg'],
  ['--c-muted', '--c-surface'],
  ['--c-muted', '--c-surface-2'],
  ['--c-link', '--c-surface'],
  ['--c-link', '--c-bg'],
  ['--c-link', '--c-accent-soft'],
  ['--c-on-accent', '--c-accent'],
  ['--c-on-accent', '--c-accent-strong'],
  ['--c-accent-ink', '--c-accent-soft'],
  ['--c-accent-ink', '--c-accent-softer'],
  ['--c-on-forest', '--c-forest'],
  ['--c-on-forest', '--c-forest-2'],
  ['--c-on-forest-2', '--c-forest'],
  ['--c-on-forest-muted', '--c-forest'],
  ['--c-sun', '--c-forest'],
  ['--c-on-sun', '--c-sun'],
  ['--c-on-sun', '--c-sun-strong'],
  ['--c-sun-ink', '--c-sun-soft'],
  ['--c-sun-ink', '--c-sun-softer'],
  ['--c-danger', '--c-surface'],
  ['--c-danger', '--c-danger-soft'],
  ['--c-on-accent', '--c-danger'],
  ['--c-on-accent', '--c-danger-strong'],
  ['--c-ok', '--c-ok-soft'],
  ['--c-warn', '--c-warn-soft'],
  ['--c-info', '--c-info-soft'],
  ['--c-star-ink', '--c-surface'],
  ['--c-rest', '--c-rest-soft'],
];

const EDGES: [string, string][] = [
  ['--c-field-line', '--c-surface'],
  ['--c-accent', '--c-surface'],
  ['--c-accent', '--c-bg'],
  ['--c-forest-line', '--c-forest'],
];

/** Big text only (WCAG AA large: 3:1) — the letters and words on the quiz answers. */
const LARGE: [string, string][] = [
  ['--c-on-quiz', '--c-quiz-1'],
  ['--c-on-quiz', '--c-quiz-2'],
  ['--c-on-quiz', '--c-quiz-3'],
  ['--c-on-quiz', '--c-quiz-4'],
];

describe('colour tokens', () => {
  it.each(TEXT)('text %s on %s is readable (4.5:1)', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(EDGES)('edge %s on %s is visible (3:1)', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it.each(LARGE)('large text %s on %s is readable (3:1)', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
