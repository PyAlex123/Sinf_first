#!/usr/bin/env node
/**
 * Design lint (STAGE7 R1, ADR-027): keeps the look in one place, so a later restyle is a change of
 * `tokens.css` and a few components, not of forty pages.
 *
 * In the web app (`apps/web/src`) it counts, per file:
 *  - colours written in place — `#12805c`, `rgb(…)`, `hsl(…)` — outside `styles/tokens.css`;
 *    the lesson player (`player/`) is left alone: it draws the author's slides as they are (ADR-010 §4);
 *  - the browser's own `confirm(…)` and `prompt(…)` — pages ask through `lib/ui/dialogs.svelte.ts`.
 *
 * Older screens still have some of both. They are written down in `tools/design-lint-baseline.json`
 * and may only go down: a file fails when it has more than its line in the baseline, and a new file
 * may have none. When a screen is cleaned up, `node tools/design-lint.mjs --update` writes the lower
 * numbers (and drops files that are clean).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const webSrc = join(root, 'apps', 'web', 'src');
const baselinePath = join(root, 'tools', 'design-lint-baseline.json');

const TOKENS = 'apps/web/src/styles/tokens.css';
const DIALOGS = 'apps/web/src/lib/ui/dialogs.svelte.ts';
const PLAYER = 'apps/web/src/player/';

// `#abc`, `#aabbcc`, `#aabbccdd` — but not `{#each}` of Svelte or `&#123;` of HTML.
const HEX = /(?<![{&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const FUNC = /\b(?:rgba?|hsla?)\(/g;
// `confirm(` / `window.prompt(` called as the browser's — not `dialogs.confirm(`.
const NATIVE = /(?<![.\w$])(?:window\.)?(?:confirm|prompt)\s*\(/g;

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return /\.(svelte|ts|css)$/.test(entry.name) ? [path] : [];
  });
}

/** @param {string} text */
function stripComments(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** @returns {Record<string, { colors?: number; dialogs?: number }>} */
function count() {
  /** @type {Record<string, { colors?: number; dialogs?: number }>} */
  const found = {};
  for (const path of walk(webSrc)) {
    const file = relative(root, path).split(sep).join('/');
    if (file === TOKENS) continue;
    const text = stripComments(readFileSync(path, 'utf8'));
    const entry = {};
    if (!file.startsWith(PLAYER)) {
      const colors = (text.match(HEX)?.length ?? 0) + (text.match(FUNC)?.length ?? 0);
      if (colors > 0) entry.colors = colors;
    }
    if (file !== DIALOGS && !file.endsWith('.css')) {
      const dialogs = text.match(NATIVE)?.length ?? 0;
      if (dialogs > 0) entry.dialogs = dialogs;
    }
    if (Object.keys(entry).length > 0) found[file] = entry;
  }
  return found;
}

const found = count();

if (process.argv.includes('--update')) {
  const sorted = Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(baselinePath, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`design-lint: baseline written, ${Object.keys(sorted).length} files`);
  process.exit(0);
}

/** @type {Record<string, { colors?: number; dialogs?: number }>} */
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
const problems = [];
const lower = [];
for (const [file, entry] of Object.entries(found)) {
  for (const kind of /** @type {const} */ (['colors', 'dialogs'])) {
    const now = entry[kind] ?? 0;
    const allowed = baseline[file]?.[kind] ?? 0;
    if (now > allowed) problems.push(`${file}: ${kind} ${now} > ${allowed}`);
  }
}
for (const [file, entry] of Object.entries(baseline)) {
  for (const kind of /** @type {const} */ (['colors', 'dialogs'])) {
    if ((found[file]?.[kind] ?? 0) < (entry[kind] ?? 0)) lower.push(file);
  }
}

if (problems.length > 0) {
  console.error('design-lint: colours belong in styles/tokens.css, questions in lib/ui/dialogs:');
  for (const line of problems) console.error(`  ${line}`);
  process.exit(1);
}
if (lower.length > 0) {
  console.log(
    `design-lint: ok; ${new Set(lower).size} files are cleaner than the baseline — ` +
      'run `node tools/design-lint.mjs --update` to lock that in',
  );
} else {
  console.log('design-lint: ok');
}
