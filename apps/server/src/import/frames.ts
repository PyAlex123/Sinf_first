import { FRAME_CSP } from '../content/frame-csp.js';
import { BRIDGE_A, BRIDGE_B } from './bridge.js';
import { hasAssignment, replaceJsonAssignment, extractJsonAssignment } from './json-literal.js';
import { isFrameScreen, type KidsSource, type RawApp } from './sources.js';

/**
 * The page of a lesson's frame (ADR-041): the author's stylesheet, engine and data, and the bridge.
 * It loads nothing: pictures and fonts are inside, and its policy forbids the network.
 */
export interface FramePage {
  title: string;
  css: string;
  /** Hides what the player draws itself: the header, "Назад" and "Дальше". */
  chromeCss: string;
  body: string;
  code: string;
  bridge: string;
  /** Marks the page as answered: an engine that rewrites the classes of `body` needs another place. */
  shown?: string;
}

export function framePage(page: FramePage): string {
  // The engine is kept as text until the player answers: it reads its storage as it starts.
  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">
<title>${escapeHtml(page.title)}</title>
<style>${page.css}</style>
<style>${page.shown ?? 'body:not(.shown)'}{visibility:hidden}${page.chromeCss}</style>
</head><body>${page.body}
<script type="text/plain" id="engine">${page.code}</script>
<script>${page.bridge}</script>
</body></html>
`;
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Every string inside a value: picture keys of a task may sit at any depth. */
function strings(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof value === 'string') out.add(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (typeof value === 'object' && value !== null)
    for (const v of Object.values(value)) strings(v, out);
  return out;
}

/** An empty slide in place of the screens the player draws itself: the numbers must not move. */
const PLACEHOLDER = { t: 'slide', cls: 'text', html: '<i></i>' };

/** Engine A: one page per lesson with its frame screens only. */
export function framePageA(kids: KidsSource, app: RawApp): string {
  const screens = app.screens.map((s) => (isFrameScreen(s) ? s : PLACEHOLDER));
  const used = strings(screens);
  let code = replaceJsonAssignment(kids.engine.code, 'APPS', [
    { ...app, icon: '', teacher: '#', screens },
  ]);
  for (const name of ['PICS', 'IMGS']) {
    if (!hasAssignment(code, name)) continue;
    const all = extractJsonAssignment(code, name) as Record<string, string>;
    code = replaceJsonAssignment(
      code,
      name,
      Object.fromEntries(Object.entries(all).filter(([key]) => used.has(key))),
    );
  }
  return framePage({
    title: app.title,
    css: kids.css,
    chromeCss: '.bar,.nav{display:none!important}',
    body: kids.engine.body,
    code,
    bridge: BRIDGE_A,
  });
}

/** Engine B: the author's page of a quarter as it is; the address picks the lesson (`#17`). */
export function framePageB(source: { title: string; css: string; code: string }): string {
  return framePage({
    ...source,
    chromeCss: '#stage>header,#prev,#next{visibility:hidden!important}',
    body: '<div id="app"></div><div id="print"></div>',
    bridge: BRIDGE_B,
  });
}
