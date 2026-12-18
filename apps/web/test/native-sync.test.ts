import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Stage 10, S4: the Windows window draws its buttons in the look the author approved in the
 * simulator. The simulator's `NativeButton.svelte` and the window's `NativeLook.cs` name the same
 * tokens for every kind of button, and the window's palette has each of them — so a change to one
 * side that forgets the other fails here, as `palette-sync.test.ts` does for the colours themselves.
 */
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const look = read('../../desktop-core/NativeLook.cs');
const button = read('../src/pages/teacher/simulator/native/NativeButton.svelte');
const palette = read('../../desktop/Palette.cs');

const KINDS = ['Accent', 'Plain', 'Sun', 'Danger', 'Ghost', 'Dark'] as const;

/** `ButtonVariant.Accent => new("--c-accent", "--c-on-accent", "--c-accent-strong", "--c-accent-strong")`. */
function csTokens(kind: (typeof KINDS)[number]): (string | null)[] {
  const pattern =
    kind === 'Plain'
      ? /_ => new\(([^)]*)\)/
      : new RegExp(`ButtonVariant\\.${kind} => new\\(([^)]*)\\)`);
  const args = pattern.exec(look)?.[1];
  if (!args) throw new Error(`NativeLook.cs has no tokens for ${kind}`);
  return args.split(',').map((a) => {
    const t = a.trim();
    return t === 'null' ? null : t.replace(/"/g, '');
  });
}

/** The CSS of `.nb` and of one kind: background, colour, edge, background under the mouse. */
function cssTokens(kind: (typeof KINDS)[number]): (string | null)[] {
  const rule = (selector: string): string =>
    new RegExp(`\\n  ${selector.replace('.', '\\.').replace(':', '\\:')} \\{([^}]*)\\}`).exec(
      button,
    )?.[1] ?? '';
  const prop = (body: string, name: string): string | undefined =>
    new RegExp(`(?:^|\\n)\\s*${name}:\\s*([^;]+);`).exec(body)?.[1]?.trim();
  const token = (value: string | undefined): string | null | undefined =>
    value === undefined
      ? undefined
      : value === 'transparent'
        ? null
        : /var\((--[\w-]+)\)/.exec(value)?.[1];

  const base = rule('.nb');
  const baseHover = rule('.nb:hover');
  const cls = kind.toLowerCase();
  const own = kind === 'Plain' ? '' : rule(`.${cls}`);
  const ownHover = kind === 'Plain' ? '' : rule(`.${cls}:hover`);
  // The kind's own value wins, `transparent` included; else the one of every button.
  const pick = (mine: string | undefined, all: string | undefined): string | null =>
    token(mine ?? all) ?? null;
  const fill = pick(prop(own, 'background'), prop(base, 'background'));
  const ink = pick(prop(own, 'color'), prop(base, 'color'));
  const edge = pick(prop(own, 'border-color'), prop(base, 'border'));
  const hover = pick(prop(ownHover, 'background'), prop(baseHover, 'background'));
  return [fill, ink, edge, hover];
}

describe('Windows buttons look as in the simulator', () => {
  it.each(KINDS)('%s: the same tokens in C# and in the simulator', (kind) => {
    expect(csTokens(kind)).toEqual(cssTokens(kind));
  });

  it("every token of a button is a colour of the window's palette", () => {
    for (const kind of KINDS) {
      for (const token of csTokens(kind)) {
        if (token === null) continue;
        expect(palette, token).toContain(`<c>${token}</c>`);
        expect(palette, token).toContain(`"${token}" =>`);
      }
    }
  });
});
