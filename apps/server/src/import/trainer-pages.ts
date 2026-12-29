import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build, type Plugin } from 'esbuild';
import { parse, serialize } from 'parse5';
import { findAll, textContent } from './dom.js';
import { framePage } from './frames.js';
import {
  BRIDGE_WINDOWS,
  BRIDGE_WORKSHOP,
  TRAINER_SHOWN,
  WINDOWS_CHROME,
  WORKSHOP_CHROME,
  WORKSHOP_PRELUDE,
} from './trainer-bridges.js';

/**
 * The pages of the author's simulators (stage 14, ADR-042), put together from their sources in
 * `content-src/`. Each holds everything it needs — the engine, the lessons, the fonts: a frame has
 * no network.
 */

/** A source as text with the same line ends on every computer: git may have changed them. */
const read = async (...path: string[]): Promise<string> =>
  (await readFile(join(...path), 'utf8')).replace(/\r\n/g, '\n');

const sameLineEnds: Plugin = {
  name: 'same-line-ends',
  setup: (builder) => {
    builder.onLoad({ filter: /\.js$/ }, async ({ path }) => ({ contents: await read(path) }));
  },
};

/** One script of the workshop's modules, starting from `entry`. */
export async function bundleWorkshop(sourceDir: string, entry: string): Promise<string> {
  const result = await build({
    stdin: { contents: entry, resolveDir: sourceDir, loader: 'js' },
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: 'es2022',
    charset: 'utf8',
    alias: { three: resolve(sourceDir, 'vendor/three.module.min.js') },
    plugins: [sameLineEnds],
    // The bridge answers for the address and for the page above.
    define: {
      'location.search': 'sinfWorkshop.search',
      'window.parent': 'sinfWorkshop.host',
    },
    logLevel: 'silent',
  });
  const [script] = result.outputFiles;
  if (!script) throw new Error('The workshop was not bundled');
  return script.text;
}

/** Fonts written into the stylesheet, `url(…)` by `url(…)`. */
async function inlineFonts(css: string, dir: string): Promise<string> {
  const urls = [...new Set([...css.matchAll(/url\("\.\/([^"]+\.woff2)"\)/g)].map((m) => m[1]))];
  let result = css;
  for (const name of urls) {
    if (name === undefined) continue;
    const bytes = await readFile(join(dir, name));
    result = result.replaceAll(
      `url("./${name}")`,
      `url(data:font/woff2;base64,${bytes.toString('base64')})`,
    );
  }
  return result;
}

/** Text that stands inside `<script>`: it must not end the element or open another. */
function scriptText(code: string): string {
  if (/<\/script|<!--/i.test(code))
    throw new Error('The code cannot stand inside a script element');
  return code;
}

/** The 3D workshop: the game, its 22 lessons and three.js in one page. */
export async function workshopPage(sourceDir: string): Promise<string> {
  const doc = parse(await read(sourceDir, 'index.html'));
  const [body] = findAll(doc, (el) => el.tagName === 'body');
  if (!body) throw new Error('The workshop: no page');
  const styles = findAll(doc, (el) => el.tagName === 'style').map(textContent);
  const markup = serialize(body).replace(/<script\b[^>]*><\/script>/g, '');
  const code = await bundleWorkshop(
    sourceDir,
    `import { sfx } from './js/audio.js';
     import './js/main.js';
     import './lessons/engine.js';
     sinfWorkshop.sfx = sfx;`,
  );
  return framePage({
    title: 'Мастерская ПК',
    css: [
      await inlineFonts(await read(sourceDir, 'fonts', 'fonts.css'), join(sourceDir, 'fonts')),
      ...styles,
      await read(sourceDir, 'lessons', 'lessons.css'),
    ].join('\n'),
    chromeCss: WORKSHOP_CHROME,
    body: markup.trim(),
    code: scriptText(`${WORKSHOP_PRELUDE}\n${code}`),
    bridge: BRIDGE_WORKSHOP,
    shown: TRAINER_SHOWN,
  });
}

/** Scripts of the training Windows, in the order of the author's `build.js`. */
const WINDOWS_SCRIPTS = ['icons', 'svg', 'fs', 'apps', 'shell', 'lessons', 'app'];
/** The same weights and ranges as in `build.js`. */
const WEIGHTS = { 600: '400 600', 800: '700 800', 900: '900' };
const RANGES = {
  cyrillic: 'U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
  latin: 'U+0000-00FF,U+2000-206F',
};

export async function readWindowsCode(sourceDir: string): Promise<string> {
  const parts = await Promise.all(WINDOWS_SCRIPTS.map((name) => read(sourceDir, `${name}.js`)));
  return parts.join('\n');
}

async function windowsCss(sourceDir: string): Promise<string> {
  const faces: string[] = [];
  const files = new Set(await readdir(join(sourceDir, 'fonts')));
  for (const [file, weight] of Object.entries(WEIGHTS)) {
    for (const [subset, range] of Object.entries(RANGES)) {
      const name = `nunito-${subset}-${file}-normal.woff2`;
      if (!files.has(name)) throw new Error(`The training Windows: no font ${name}`);
      const bytes = await readFile(join(sourceDir, 'fonts', name));
      faces.push(
        `@font-face{font-family:Nunito;font-weight:${weight};src:url(data:font/woff2;base64,${bytes.toString('base64')});unicode-range:${range}}`,
      );
    }
  }
  return `${faces.join('')}\n${await read(sourceDir, 'style.css')}`;
}

/** The training Windows as the screens of a lesson. */
export async function windowsFrame(sourceDir: string): Promise<string> {
  return framePage({
    title: 'Учебная Windows',
    css: await windowsCss(sourceDir),
    chromeCss: WINDOWS_CHROME,
    body: await read(sourceDir, 'body.html'),
    code: scriptText(await readWindowsCode(sourceDir)),
    bridge: BRIDGE_WINDOWS,
    shown: TRAINER_SHOWN,
  });
}

/** The training Windows as the author made it, to open over a lesson from its files (stage 13, L5). */
export async function windowsPage(sourceDir: string): Promise<string> {
  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>Учебная Windows</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${await windowsCss(sourceDir)}</style>
<style>#fs{display:none!important}</style></head><body class="home">
${await read(sourceDir, 'body.html')}
<script>${scriptText(await readWindowsCode(sourceDir))}</script>
</body></html>
`;
}
