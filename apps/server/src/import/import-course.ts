import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { parse, parseFragment, serialize, type DefaultTreeAdapterTypes as T } from 'parse5';
import {
  CourseSchema,
  courseUrl,
  LessonSchema,
  PicsSchema,
  SCREEN_KINDS,
  type Course,
  type GameLevel,
  type Lesson,
  type LessonApp,
  type LessonFile,
  type LessonPrep,
  type LessonGroup,
  type LessonSummary,
  type Screen,
  type ScreenKind,
  type StageKey,
} from '@sinf/shared';
import { find, findAll, getAttr, hasClass, removeNode, textContent } from './dom.js';
import { collectImageSources, linkImages, takeImageDefs, type ImageDef } from './images.js';
import { adviceForPlatform } from './advice.js';
import { framePageA } from './frames.js';
import type { CourseFiles } from './lesson-files.js';
import { MediaStore, SCENARIO_IMAGE } from './media.js';
import { parsePrep } from './prep.js';
import { hasActiveContent, isSafeCss, sanitizeTree } from './sanitize.js';
import { scopeCss } from './scope-css.js';
import {
  isFrameScreen,
  readKidsFile,
  readTeacherFile,
  type RawApp,
  type RawFrameScreen,
  type RawScreen,
} from './sources.js';
import { parseTimeline, screenStages } from './stages.js';

export interface ImportOptions {
  kidsFile: string;
  teacherFile: string;
  /** Output folder, e.g. `content/1-klass-2-chetvert`. Its name is the course id. */
  outDir: string;
  /**
   * The grade of the course (`pnpm import:year`): lesson ids get it in front (`2-g10`), because the
   * author's own are the same in several grades, and only the pictures in use are kept. Without it
   * the author's ids stay, as in the first course: journals already hold them.
   */
  grade?: number;
  /** Files that go with the lessons (`lesson-files.ts`). */
  files?: CourseFiles;
  /** Name of the course; without it, the children's file names itself. */
  title?: string;
}

export interface LessonReport {
  id: string;
  screens: number;
  media: number;
  mediaBytes: number;
}

export interface ImportReport {
  courseId: string;
  lessons: number;
  screens: Record<ScreenKind, number> & { total: number };
  /** Author's "slides" = our `slide` + `step` screens. */
  authorSlides: number;
  gameTypes: Record<string, number>;
  stagesFound: number;
  media: { files: number; bytes: number; sourceImages: number; sourceBytes: number };
  totalBytes: number;
  perLesson: LessonReport[];
}

/** Root class of the lesson player; the author's stylesheet is scoped under it. */
export const LESSON_ROOT_CLASS = '.lesson-root';

/** Files and folders the import owns inside the output folder; they are recreated on every run. */
const MANAGED = [
  'course.json',
  'pics.json',
  'lesson.css',
  'import-report.json',
  'lessons',
  'scenarios',
  'media',
  'frames',
  'files',
  'pages',
];

interface PreparedScreen {
  raw: RawScreen;
  /** Markup of the screen: a slide, or the picture of a typing task. */
  tree?: T.DocumentFragment;
}

interface PreparedLesson {
  app: RawApp;
  id: string;
  screens: PreparedScreen[];
  scenario: T.Document;
  scenarioImages: Map<string, ImageDef>;
}

export async function importCourse(options: ImportOptions): Promise<ImportReport> {
  const courseId = basename(options.outDir);
  if (!/^[a-z0-9-]+$/.test(courseId)) {
    throw new Error(
      `Output folder name "${courseId}" must be a course id: lowercase latin letters, digits, dashes`,
    );
  }
  const kids = readKidsFile(await readFile(options.kidsFile, 'utf8'));
  const teacher = readTeacherFile(await readFile(options.teacherFile, 'utf8'));
  const { grade } = options;
  const idOf = (app: RawApp): string => (grade === undefined ? app.id : lessonId(app, grade));
  // In grade 5 the teacher file numbers the lessons "u12" instead of "5-g12".
  const scenarioIds = new Map(
    kids.apps.map((app) => [app.id, teacher.scenarios.has(app.id) ? app.id : `u${app.num}`]),
  );
  checkSameLessons([...scenarioIds.values()], teacher.lessonIds, [...teacher.scenarios.keys()]);
  if (new Set(kids.apps.map(idOf)).size !== kids.apps.length) {
    throw new Error('Duplicate lesson ids in the children file');
  }
  if (!isSafeCss(kids.css)) {
    throw new Error('Children file: stylesheet imports or loads external resources');
  }

  // 1. Parse everything and collect the pictures that are actually used.
  const prepared: PreparedLesson[] = kids.apps.map((app) => {
    const scenarioHtml = teacher.scenarios.get(scenarioIds.get(app.id) ?? app.id);
    if (!scenarioHtml) throw new Error(`No teacher scenario for lesson ${app.id}`);
    const scenario = parse(scenarioHtml);
    removeDuplicatePresentation(scenario);
    markScenarioStages(scenario);
    return {
      app,
      id: idOf(app),
      screens: app.screens.map((raw) =>
        raw.t === 'slide'
          ? { raw, tree: parseFragment(raw.html) }
          : raw.t === 'type'
            ? { raw, tree: parseFragment(raw.pic) }
            : { raw },
      ),
      scenario,
      scenarioImages: takeImageDefs(scenario),
    };
  });
  // Trainer pictures: all of the first course, only those in use of the others.
  const usedPics = new Set(
    prepared.flatMap((p) => p.screens.flatMap((s) => [...screenPics(s.raw)])),
  );
  const picTrees = new Map(
    Object.entries(kids.pics)
      .filter(([key]) => grade === undefined || usedPics.has(key))
      .map(([key, markup]) => [key, parseFragment(markup)]),
  );
  const media = new MediaStore(courseId);
  await media.prepare([
    ...prepared.flatMap((p) =>
      p.screens.flatMap((s) => (s.tree ? collectImageSources(s.tree, kids.images) : [])),
    ),
    ...[...picTrees.values()].flatMap((tree) => collectImageSources(tree, kids.images)),
  ]);
  await media.prepare(
    prepared.flatMap((p) => collectImageSources(p.scenario, p.scenarioImages)),
    grade === undefined ? undefined : SCENARIO_IMAGE,
  );
  const picMedia = new Map(
    [...picTrees].map(([key, tree]) => [key, linkImages(tree, kids.images, media)]),
  );

  // 2. Build lessons and scenarios.
  const lessons: Lesson[] = [];
  const scenarios = new Map<string, string>();
  const preps = new Map<string, LessonPrep>();
  const frames = new Map<string, string>();
  for (const p of prepared) {
    const named = screenStages(p.screens.map(stageName));
    const stages = parseTimeline(p.scenario).map((stage) =>
      // A control sheet is solved at the computers, whatever the author's timeline says.
      named.controlInTheory && stage.key === 'theory'
        ? { ...stage, title: 'контрольная', place: 'computer' as const }
        : stage,
    );
    linkImages(p.scenario, p.scenarioImages, media);
    sanitizeTree(p.scenario);
    const read = parsePrep(p.scenario);
    const prep =
      grade === undefined ? read : { ...read, before: read.before.flatMap(adviceForPlatform) };
    // The page reads the scenario as data; the document itself is only kept with the first course.
    if (grade === undefined) scenarios.set(p.id, serialize(p.scenario));
    preps.set(p.id, prep);

    const stageKeys = [...named.stages];
    // Grades 8 and 9 have no slide of their own for the greeting: the title is on the screen then.
    const [opening] = p.screens;
    if (
      grade !== undefined &&
      opening?.raw.t === 'slide' &&
      opening.raw.cls === 'title' &&
      stages[0]?.key === 'greeting' &&
      !stageKeys.includes('greeting')
    ) {
      stageKeys[0] = 'greeting';
    }
    const urls: string[] = [];
    let frameTasks = 0;
    const screens = p.screens.map((s, i): Screen => {
      const stage = stageKeys[i] as StageKey;
      if (isFrameScreen(s.raw)) {
        const task = frameTask(s.raw);
        if (task.solved) frameTasks += 1;
        return {
          kind: 'frame',
          stage,
          step: i,
          n: task.solved ? (task.n ?? frameTasks) : null,
          title: task.title,
          stars: task.stars,
          extra: task.extra,
        };
      }
      if (s.raw.t === 'game') {
        const keys = levelPics(s.raw.lv);
        checkPics(keys, kids.pics, `${p.app.id} screen ${i + 1}`);
        urls.push(...keys.flatMap((key) => picMedia.get(key) ?? []));
        return { kind: 'game', stage, n: s.raw.n, level: s.raw.lv };
      }
      if (s.raw.t === 'type') {
        const pic = s.tree as T.DocumentFragment;
        urls.push(...linkImages(pic, kids.images, media));
        return {
          kind: 'type',
          stage,
          question: s.raw.q,
          pic: cleanTree(pic),
          word: s.raw.word,
          n: s.raw.n,
          of: s.raw.of,
        };
      }
      const tree = s.tree as T.DocumentFragment;
      const step =
        s.raw.cls === 'step'
          ? stepInfo(tree)
          : s.raw.cls === 'prac'
            ? { ...partInfo(tree), layout: 'prac' as const }
            : undefined;
      urls.push(...linkImages(tree, kids.images, media));
      sanitizeTree(tree);
      const html = serialize(tree);
      if (step) {
        return { kind: 'step', stage, ...step, html };
      }
      if (s.raw.cls !== 'title' && s.raw.cls !== 'text' && s.raw.cls !== 'text wide') {
        throw new Error(`${p.app.id} screen ${i + 1}: unknown slide class "${s.raw.cls}"`);
      }
      return { kind: 'slide', stage, layout: s.raw.cls, html };
    });

    const hasFrame = screens.some((screen) => screen.kind === 'frame');
    if (hasFrame) frames.set(p.id, framePageA(kids, p.app));
    lessons.push(
      LessonSchema.parse({
        id: p.id,
        group: lessonGroup(p.app.group),
        num: p.app.num,
        title: p.app.title + trialMark(p.app),
        sub: p.app.sub,
        icon: cleanMarkup(p.app.icon),
        stages,
        screens,
        teacherScenario: grade === undefined ? courseUrl(courseId, `scenarios/${p.id}.html`) : null,
        teacherPrep: courseUrl(courseId, `scenarios/${p.id}.json`),
        media: [...new Set(urls)],
        frame: hasFrame ? courseUrl(courseId, `frames/${p.id}.html`) : null,
        ...(grade === undefined
          ? {}
          : { apps: MORE_PROGRAMS[p.id] ?? programsOf(p.app.group, prep) }),
        files: filesOf(options.files, p.id),
      }),
    );
  }

  const lost = [...(options.files?.byLesson.keys() ?? [])].filter(
    (key) => !lessons.some((lesson) => lesson.id.endsWith(`-${key}`)),
  );
  if (lost.length > 0) throw new Error(`Files for lessons that are not here: ${lost.join(', ')}`);

  const pics = PicsSchema.parse(
    Object.fromEntries([...picTrees].map(([key, tree]) => [key, cleanTree(tree)])),
  );
  const course: Course = CourseSchema.parse({
    id: courseId,
    title: options.title ?? kids.title,
    lessons: lessons.map(summaryOf),
    abc: kids.abc,
    abcColors: kids.abcColors,
    svgDefs: kids.svgDefsRoot ? cleanMarkup(serialize(kids.svgDefsRoot)) : '',
    styles: courseUrl(courseId, 'lesson.css'),
    pics: courseUrl(courseId, 'pics.json'),
  });

  // 3. Write. Output is deterministic: same sources → byte-identical files.
  const files = new Map<string, string | Buffer>();
  files.set('course.json', json(course));
  files.set('pics.json', json(pics));
  // The author's CSS is global (body, #stage, .bar…); the player loads it scoped under `.lesson-root`.
  files.set('lesson.css', scopeCss(kids.css, LESSON_ROOT_CLASS));
  for (const lesson of lessons) files.set(`lessons/${lesson.id}.json`, json(lesson));
  for (const [id, html] of scenarios) files.set(`scenarios/${id}.html`, html);
  for (const [id, prep] of preps) files.set(`scenarios/${id}.json`, json(prep));
  for (const [id, html] of frames) files.set(`frames/${id}.html`, html);
  for (const file of media.files()) files.set(`media/${file.name}`, file.bytes);
  for (const [path, bytes] of options.files?.files ?? []) files.set(path, bytes);

  const report = buildReport(courseId, lessons, media, files);
  files.set('import-report.json', json(report));
  await writeCourse(options.outDir, files);
  return report;
}

/** Replaces everything the import owns in the course folder with these files. */
export async function writeCourse(
  outDir: string,
  files: ReadonlyMap<string, string | Buffer>,
): Promise<void> {
  await Promise.all(
    MANAGED.map((name) => rm(join(outDir, name), { recursive: true, force: true })),
  );
  for (const [name, data] of files) {
    const path = join(outDir, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }
}

/** The files of a lesson by its id: "7-g12" is "g12" of its course. */
function filesOf(files: CourseFiles | undefined, id: string): LessonFile[] {
  return files?.byLesson.get(id.slice(id.indexOf('-') + 1)) ?? [];
}

/** The lesson as the list of a course shows it. */
export function summaryOf(l: Lesson): LessonSummary {
  return {
    id: l.id,
    group: l.group,
    num: l.num,
    title: l.title,
    sub: l.sub,
    icon: l.icon,
    screens: l.screens.length,
  };
}

/** `g10` and `2-g10` of grade 2 are both `2-g10`; the two trials of one lesson keep their letter. */
function lessonId(app: RawApp, grade: number): string {
  const match = /^(?:\d+-)?([gk]\d+[ab]?)$/.exec(app.id);
  if (!match?.[1]) throw new Error(`Unexpected lesson id "${app.id}"`);
  return `${grade}-${match[1]}`;
}

/** "Вариант 1 · Pencil2D" → " · проба, вариант 1": lesson 24 of grade 8 came in two (STAGE13). */
function trialMark(app: RawApp): string {
  const variant = app.vl?.split('·')[0]?.trim().toLowerCase();
  return variant ? ` · проба, ${variant}` : '';
}

/** Programs by the words the author names them with. */
const PROGRAMS: readonly (readonly [RegExp, LessonApp])[] = [
  [/\bPaint\b/, 'paint'],
  [/\bWord\b/, 'word'],
  [/\bExcel\b/, 'excel'],
  [/\bPowerPoint\b/, 'powerpoint'],
  [/\bScratch\b/, 'scratch'],
  [/Блокнот/, 'notepad'],
];

/** Lessons whose scenario names only a part of the programs the children work in. */
const MORE_PROGRAMS: Readonly<Record<string, LessonApp[]>> = {
  '7-g32': ['word', 'excel'],
  '7-g34': ['word'],
};

/**
 * Programs of the practice: the scenario's fact "Программа" or the club's name. Those the
 * classroom app cannot open by itself (Access, Pencil2D) are the teacher's "Программы кабинета".
 */
export function programsOf(group: string, prep: LessonPrep): LessonApp[] {
  const facts = prep.facts.filter((f) => /^программ/i.test(f.label)).map((f) => f.value);
  // "Excel или Word (лабиринт), без Scratch"
  const text = [group, ...facts].join(' ').replace(/без [^,;)]+/gi, '');
  return PROGRAMS.filter(([pattern]) => pattern.test(text)).map(([, app]) => app);
}

/** What the platform needs to know of a task the author's engine shows (ADR-041). */
function frameTask(screen: RawFrameScreen): {
  title: string;
  /** Number the author gave it, if any. */
  n?: number;
  /** `false` — nothing to solve: "Без отметки". */
  solved: boolean;
  stars: number;
  extra: boolean;
} {
  switch (screen.t) {
    case 'game':
      return {
        title: screen.lv.say,
        n: screen.n,
        solved: true,
        stars: screen.lv.stars,
        extra: screen.lv.stars > 1,
      };
    case 'quiz':
      // A control sheet gives a star for every right answer; another, two for the first try.
      return {
        title: screen.title,
        solved: true,
        stars: screen.exam ? screen.qs.length : 2,
        extra: false,
      };
    case 'chain':
      return { title: screen.title, solved: true, stars: 3, extra: true };
    case 'own':
      return { title: screen.title, solved: true, stars: 1, extra: true };
    case 'code':
    case 'mult':
      return {
        title: screen.title,
        solved: screen.level > 0,
        stars: screen.level,
        extra: !screen.exam && screen.level > 1,
      };
    case 'sim':
      return {
        title: screen.title,
        solved: true,
        stars: screen.tasks.length,
        extra: screen.tasks.every((task) => (task.lv ?? 1) > 1),
      };
  }
}

/** Files of a course are written so that git shows what changed in them. */
export function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

function checkSameLessons(apps: string[], listed: string[], scenarioIds: string[]): void {
  const ids = [...apps].sort().join(',');
  if (ids !== [...listed].sort().join(',') || ids !== [...scenarioIds].sort().join(',')) {
    throw new Error(
      `Lessons differ between files: children [${ids}], teacher list [${listed.join(',')}], ` +
        `scenarios [${scenarioIds.join(',')}]`,
    );
  }
}

function lessonGroup(group: string): LessonGroup {
  if (group.startsWith('Кружок')) return 'krujok';
  if (group === 'Информатика') return 'gos';
  throw new Error(`Unknown lesson group "${group}"`);
}

/** Stage written on the screen itself, or `null` (title slides, typing tasks). */
function stageName({ raw, tree }: PreparedScreen): string | null {
  if (raw.t === 'type') return null;
  // The training browser and mail are the practice itself, and say so only in the engine.
  if (raw.t === 'sim') return 'практическая часть';
  if (raw.t !== 'slide') return raw.stage;
  const label = tree && find(tree, (el) => hasClass(el, 's-stage'));
  if (!label) return null;
  const name = textContent(label);
  // A control lesson: questions first, then its tasks in a real program — those are the practice.
  return raw.cls === 'step' && /^контрольная/i.test(name.trim()) ? 'контрольная' : name;
}

/** "Часть 2" of the practice in a program (grade 5): one step, and everybody does it. */
function partInfo(tree: T.DocumentFragment): { step: number | null; level: null } {
  const heading = find(tree, (el) => el.tagName === 'h2');
  const match = heading ? /Часть\s*(\d+)/i.exec(textContent(heading)) : null;
  return { step: match?.[1] ? Number(match[1]) : null, level: null };
}

/** "Шаг 3" and the difficulty mark `<span class="stars">★★</span>` / `<span class="stars free">`. */
function stepInfo(tree: T.DocumentFragment): {
  step: number | null;
  level: 1 | 2 | 3 | 'free' | null;
} {
  const num = find(tree, (el) => hasClass(el, 's-num'));
  const stepMatch = num ? /Шаг\s*(\d+)/i.exec(textContent(num)) : null;
  const stars = find(tree, (el) => hasClass(el, 'stars'));
  let level: 1 | 2 | 3 | 'free' | null = null;
  if (stars && hasClass(stars, 'free')) {
    level = 'free';
  } else if (stars) {
    const count = [...textContent(stars)].filter((ch) => ch === '★').length;
    if (count === 1 || count === 2 || count === 3) level = count;
  }
  return { step: stepMatch?.[1] ? Number(stepMatch[1]) : null, level };
}

/** Sanitizes inline markup that must not reference images (icons, PICS, typing pictures). */
export function cleanMarkup(markup: string): string {
  return cleanTree(parseFragment(markup));
}

function cleanTree(tree: T.DocumentFragment): string {
  sanitizeTree(tree);
  if (hasActiveContent(tree)) {
    throw new Error('Markup still has active content after sanitizing');
  }
  return serialize(tree);
}

/**
 * Marks the stage headings of a teacher scenario with `id="stage-N"` (N from the heading's own number),
 * so the teacher panel can open the scenario straight at the current stage (S1.9).
 */
function markScenarioStages(doc: T.Document): void {
  let fallback = 0;
  for (const heading of findAll(doc, (el) => el.tagName === 'h3' && hasClass(el, 'stage'))) {
    fallback += 1;
    const label = find(heading, (el) => hasClass(el, 'st-n'));
    const number = Number(
      textContent(label ?? heading)
        .trim()
        .split(/\s/)[0],
    );
    const index = Number.isInteger(number) && number > 0 ? number : fallback;
    heading.attrs.push({ name: 'id', value: `stage-${index}` });
  }
}

/** The scenario embeds a copy of the children's slides (#deck) and buttons that need scripts. */
function removeDuplicatePresentation(doc: T.Document): void {
  for (const el of findAll(doc, (e) => getAttr(e, 'id') === 'deck' || hasClass(e, 'top-btns'))) {
    if (el.parentNode) removeNode(el);
  }
}

/** Trainer pictures one of the player's own screens draws. */
function screenPics(screen: RawScreen): string[] {
  return screen.t === 'game' && !isFrameScreen(screen) ? levelPics(screen.lv) : [];
}

function levelPics(level: GameLevel): string[] {
  const keys: string[] = [...(level.show ?? [])];
  if (level.pic) keys.push(level.pic);
  if (level.type === 'story') keys.push(...level.cards);
  if (level.type === 'pick')
    for (const [kind, value] of level.opts) if (kind === 'pic') keys.push(value);
  if (level.type === 'groups') for (const g of level.groups) keys.push(...g.keys);
  return keys;
}

function checkPics(keys: string[], pics: Record<string, string>, where: string): void {
  const missing = keys.filter((k) => !(k in pics));
  if (missing.length > 0) {
    throw new Error(`${where}: unknown pictures ${missing.join(', ')}`);
  }
}

export function buildReport(
  courseId: string,
  lessons: Lesson[],
  media: MediaStore,
  files: Map<string, string | Buffer>,
): ImportReport {
  const screens = Object.fromEntries(SCREEN_KINDS.map((k) => [k, 0])) as Record<ScreenKind, number>;
  const gameTypes: Record<string, number> = {};
  for (const lesson of lessons) {
    for (const screen of lesson.screens) {
      screens[screen.kind]++;
      if (screen.kind === 'game')
        gameTypes[screen.level.type] = (gameTypes[screen.level.type] ?? 0) + 1;
    }
  }
  const mediaFiles = media.files();
  const sizeOf = new Map(
    mediaFiles.map((f) => [courseUrl(courseId, `media/${f.name}`), f.bytes.length]),
  );
  const total = Object.values(screens).reduce((a, b) => a + b, 0);
  return {
    courseId,
    lessons: lessons.length,
    screens: { ...screens, total },
    authorSlides: screens.slide + screens.step,
    gameTypes: Object.fromEntries(Object.entries(gameTypes).sort(([a], [b]) => a.localeCompare(b))),
    stagesFound: lessons.filter((l) => l.stages.length > 0).length,
    media: {
      files: mediaFiles.length,
      bytes: mediaFiles.reduce((sum, f) => sum + f.bytes.length, 0),
      sourceImages: mediaFiles.length,
      sourceBytes: mediaFiles.reduce((sum, f) => sum + f.sourceBytes, 0),
    },
    totalBytes: [...files.values()].reduce((sum, data) => sum + Buffer.byteLength(data), 0),
    perLesson: lessons.map((l) => ({
      id: l.id,
      screens: l.screens.length,
      media: l.media.length,
      mediaBytes: l.media.reduce((sum, url) => sum + (sizeOf.get(url) ?? 0), 0),
    })),
  };
}
