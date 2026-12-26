import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The Windows window (`apps/desktop/Palette.cs`) is painted in the colours of the page inside it
 * (`tokens.css`, ADR-027). C# cannot read the CSS, so this test reads both and fails when somebody
 * changes one and forgets the other — the bar and the page would no longer look like one app.
 */
const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const cs = readFileSync(new URL('../../desktop/Palette.cs', import.meta.url), 'utf8');

const tokens = new Map(
  [...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()]),
);

/** Each colour of the palette, with the token its comment names. */
const palette = [
  ...cs.matchAll(
    /<c>(--[\w-]+)<\/c>[^\n]*\n\s*public static readonly Color (\w+) = Color\.FromArgb\(0x([0-9a-f]{2}), 0x([0-9a-f]{2}), 0x([0-9a-f]{2})\);/gi,
  ),
].map(([, token, name, r, g, b]) => ({ token: token!, name: name!, hex: `#${r}${g}${b}` }));

describe('Windows palette', () => {
  it('names a token for every colour', () => {
    const declared = [...cs.matchAll(/public static readonly Color (\w+)/g)].map(([, n]) => n);
    expect(palette.map((p) => p.name)).toEqual(declared);
    expect(palette.length).toBeGreaterThanOrEqual(8);
  });

  it.each(palette)('$name is $token', ({ token, hex }) => {
    expect(tokens.get(token)?.toLowerCase()).toBe(hex.toLowerCase());
  });
});
