import { parse, serializeOuter, type DefaultTreeAdapterTypes as T } from 'parse5';
import { z } from 'zod';
import { GameLevelSchema } from '@sinf/shared';
import { find, findAll, getAttr, textContent } from './dom.js';
import { takeImageDefs, type ImageDef } from './images.js';
import { extractJsonAssignment } from './json-literal.js';

/** Input format of the author's files (STAGE1.md §2). Strict: an unknown field means the format has changed. */

const RawSlideSchema = z.strictObject({
  t: z.literal('slide'),
  cls: z.string(),
  html: z.string().min(1),
});
const RawTypeSchema = z.strictObject({
  t: z.literal('type'),
  q: z.string().min(1),
  pic: z.string().min(1),
  word: z.string().min(1),
  n: z.number().int().positive(),
  of: z.number().int().positive(),
});
/** The author leaves unused notes as empty strings (`hint: ""`): for us that is no note at all. */
const dropEmptyNotes = (level: unknown): unknown =>
  typeof level === 'object' && level !== null && !Array.isArray(level)
    ? Object.fromEntries(Object.entries(level).filter(([, value]) => value !== ''))
    : level;
const RawGameSchema = z.strictObject({
  t: z.literal('game'),
  lv: z.preprocess(dropEmptyNotes, GameLevelSchema),
  n: z.number().int().positive(),
  stage: z.string().min(1),
});

/**
 * Tasks only the author's engine can show (ADR-041). Their fields are the engine's business, so
 * they are loose here: we read what the platform needs, and the frame gets the whole object.
 */
export const FRAME_GAME_TYPES = ['robot', 'pour', 'hanoi'] as const;
const RawFrameGameSchema = z.strictObject({
  t: z.literal('game'),
  lv: z.looseObject({
    type: z.enum(FRAME_GAME_TYPES),
    stars: z.number().int().min(1).max(3),
    say: z.string().min(1),
  }),
  n: z.number().int().positive(),
  stage: z.string().min(1),
});
const sheet = {
  stage: z.string().min(1),
  title: z.string().min(1),
  pic: z.string().nullish(),
};
const questions = z.array(z.looseObject({ k: z.enum(['c', 't']), q: z.string().min(1) })).min(1);
const work = {
  stage: z.string().min(1),
  title: z.string().min(1),
  level: z.number().int().min(0).max(3),
  exam: z.boolean().nullish(),
};
export const RawFrameSchema = z.discriminatedUnion('t', [
  /** Questions on one sheet; `exam` — a control sheet: two checks, then closed. */
  z.looseObject({
    t: z.literal('quiz'),
    ...sheet,
    qs: questions,
    exam: z.boolean().nullish(),
  }),
  /** The next question opens after a right answer. */
  z.looseObject({ t: z.literal('chain'), ...sheet, qs: questions }),
  /** An answer in the child's own words, compared with a sample. */
  z.looseObject({ t: z.literal('own'), ...sheet }),
  /** The site editor: HTML, CSS, JavaScript and the page they make. */
  z.looseObject({ t: z.literal('code'), ...work }),
  /** The cartoon editor. */
  z.looseObject({ t: z.literal('mult'), ...work }),
  /** The training browser and mail. */
  z.looseObject({
    t: z.literal('sim'),
    title: z.string().min(1),
    tasks: z
      .array(z.looseObject({ id: z.string().min(1), lv: z.number().int().optional() }))
      .min(1),
  }),
]);

export const RawScreenSchema = z.union([
  z.discriminatedUnion('t', [RawSlideSchema, RawTypeSchema]),
  RawGameSchema,
  RawFrameGameSchema,
  RawFrameSchema,
]);
export type RawScreen = z.infer<typeof RawScreenSchema>;
export type RawFrameGame = z.infer<typeof RawFrameGameSchema>;
export type RawFrameScreen = z.infer<typeof RawFrameSchema> | RawFrameGame;

/** Is this a task for the frame rather than for the player's own screens? */
export function isFrameScreen(screen: RawScreen): screen is RawFrameScreen {
  if (screen.t === 'slide' || screen.t === 'type') return false;
  if (screen.t !== 'game') return true;
  return (FRAME_GAME_TYPES as readonly string[]).includes(screen.lv.type);
}

export const RawAppSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  group: z.string().min(1),
  num: z.number().int().positive(),
  title: z.string().min(1),
  sub: z.string(),
  icon: z.string().min(1),
  teacher: z.string(),
  screens: z.array(RawScreenSchema).min(1),
  /** The grade, in files that may hold several. */
  cls: z.number().int().min(1).max(11).optional(),
  /** Name of the variant, where one lesson came in two (grade 8, lesson 24). */
  vl: z.string().optional(),
});
export type RawApp = z.infer<typeof RawAppSchema>;

export interface KidsSource {
  title: string;
  apps: RawApp[];
  pics: Record<string, string>;
  abc: string[];
  abcColors: string[];
  /** The author's stylesheet. */
  css: string;
  /** Shared non-image SVG definitions (patterns, gradients, clip paths), serialized. */
  svgDefsRoot: T.Element | undefined;
  /** Base64 screenshots from the hidden `<defs>`, by id. */
  images: Map<string, ImageDef>;
  /** The engine with its data, and the page's own markup: the frame is made of them (ADR-041). */
  engine: { code: string; body: string };
}

/** Parses the children's file `1_klass_2_chetvert.html`. No code from the file is executed. */
export function readKidsFile(html: string): KidsSource {
  const doc = parse(html);
  const script = findAll(doc, (el) => el.tagName === 'script' && !getAttr(el, 'src')).find((el) =>
    /\bAPPS\s*=/.test(textContent(el)),
  );
  if (!script) {
    throw new Error('Children file: script with APPS not found');
  }
  const code = textContent(script);
  const title = z.string().min(1).parse(extractJsonAssignment(code, 'TITLE'));
  const apps = z.array(RawAppSchema).min(1).parse(extractJsonAssignment(code, 'APPS'));
  const pics = z.record(z.string(), z.string().min(1)).parse(extractJsonAssignment(code, 'PICS'));
  const abc = z.array(z.string().min(1)).parse(extractJsonAssignment(code, 'ABC'));
  const abcColors = z.array(z.string().min(1)).parse(extractJsonAssignment(code, 'ABCC'));

  const css = findAll(doc, (el) => el.tagName === 'style')
    .map(textContent)
    .join('\n');
  const images = takeImageDefs(doc);
  const svgDefsRoot = find(doc, (el) => el.tagName === 'defs');
  const engine = { code, body: pageBody(doc) };
  return { title, apps, pics, abc, abcColors, css, svgDefsRoot, images, engine };
}

/** The page around the engine: header, stage and footer, without scripts and the hidden pictures. */
function pageBody(doc: T.Document): string {
  const body = find(doc, (el) => el.tagName === 'body');
  if (!body) throw new Error('Children file: no <body>');
  return body.childNodes
    .filter((n) => !('tagName' in n) || !['script', 'style', 'svg'].includes(n.tagName))
    .map((n) => serializeOuter(n))
    .join('')
    .trim();
}

export interface TeacherSource {
  /** Lesson ids listed in the teacher file (`const IT = [...]`). */
  lessonIds: string[];
  /** Full HTML document of each lesson scenario, by lesson id. */
  scenarios: Map<string, string>;
}

/** Parses the teacher file `1_klass_2_chetvert_uchitel.html`. */
export function readTeacherFile(html: string): TeacherSource {
  const doc = parse(html);
  const scenarios = new Map<string, string>();
  for (const el of findAll(
    doc,
    (e) => e.tagName === 'script' && getAttr(e, 'type') === 'application/json',
  )) {
    const id = getAttr(el, 'id');
    if (!id?.startsWith('d-')) continue;
    scenarios.set(
      id.slice(2),
      z
        .string()
        .min(1)
        .parse(JSON.parse(textContent(el))),
    );
  }
  const listScript = findAll(doc, (el) => el.tagName === 'script' && !getAttr(el, 'type')).find(
    (el) => /\bIT\s*=/.test(textContent(el)),
  );
  if (!listScript) {
    throw new Error('Teacher file: script with IT not found');
  }
  const list = z
    .array(z.looseObject({ id: z.string().min(1) }))
    .parse(extractJsonAssignment(textContent(listScript), 'IT'));
  return { lessonIds: list.map((l) => l.id), scenarios };
}
