import { spawn } from 'node:child_process';
import { parse } from 'parse5';
import { z } from 'zod';
import { findAll, textContent } from './dom.js';

/**
 * Reads the children's file of the author's second engine (`engine.js`, STAGE13): grades 1–3 keep a
 * quarter in one page, grade 4 a page per lesson. Its lessons are not data but a program that builds
 * them, so the page's script is run — in a process of its own that may touch neither disk nor
 * network — up to the point where it asks for the document, and its lessons are read from there.
 */
const StepSchema = z.looseObject({
  /** Kind of the step: "title", "riddle", "pair", "rest", "final"… */
  t: z.string().min(1),
  task: z.string().optional(),
  sub: z.string().optional(),
  /** Stars of a task everybody does. */
  stars: z.number().int().min(1).max(3).nullish(),
  /** A task for the quick ones: "Для быстрых". */
  bonus: z.union([z.number(), z.boolean()]).nullish(),
  /** Questions `from`…`to` of a control sheet (`t: 'test'`). */
  from: z.number().int().optional(),
  to: z.number().int().optional(),
});
export type RawStep = z.infer<typeof StepSchema>;

const StepsLessonSchema = z.looseObject({
  num: z.number().int().positive(),
  title: z.string().min(1),
  /** What the diploma calls the child, "Зоркий глаз", or a line for the list of lessons. */
  sub: z.string().optional(),
  /** `<svg>` the author draws the lesson with. */
  icon: z.string(),
  steps: z.array(StepSchema).min(2),
});
export type StepsLesson = z.infer<typeof StepsLessonSchema>;

export interface StepsSource {
  css: string;
  code: string;
  lessons: StepsLesson[];
}

export async function readStepsFile(html: string): Promise<StepsSource> {
  const doc = parse(html);
  const text = (tag: string): string =>
    findAll(doc, (el) => el.tagName === tag)
      .map(textContent)
      .join('\n');
  const code = text('script');
  if (!/\bgoStep\b/.test(code)) throw new Error('Children file: the engine of steps was not found');
  return {
    css: text('style'),
    code,
    lessons: z
      .array(StepsLessonSchema)
      .min(1)
      .parse(JSON.parse(await runLessons(code))),
  };
}

const RUN_LIMIT_MS = 30_000;

/** Runs in the child process: `require` is all it has, the page's script gets none of it. */
const READER = String.raw`
const vm = require('node:vm');
const code = require('node:fs').readFileSync(0, 'utf8');
const page = vm.createContext(Object.create(null));
vm.runInContext('globalThis.window = globalThis; globalThis.location = { hash: "", search: "" }; globalThis.addEventListener = () => {};', page);
let failed = '';
try { vm.runInContext(code, page, { timeout: 20000 }); } catch (error) { failed = String(error && error.message); }
if (!/document is not defined/.test(failed)) throw new Error('The page did not stop at its document: ' + failed);
process.stdout.write(vm.runInContext('(' + collect + ')()', page));
function collect() {
  const of = (read) => { try { return read(); } catch { return undefined; } };
  const quarter = of(() => QUARTER), all = of(() => LESSONS), one = of(() => LESSON);
  const lessons = quarter && quarter.lessons ? quarter.lessons : all ? Object.values(all) : [one];
  // A picture the author's artist knows; an unknown name draws "undefined".
  const draw = (name) => {
    const svg = typeof name === 'string' && /^[a-z][A-Za-z0-9_]*$/.test(name) ? of(() => Art.item(name)) : undefined;
    return typeof svg === 'string' && svg.startsWith('<svg') && !svg.includes('undefined') ? svg : undefined;
  };
  const firstPicture = (value, depth) => {
    if (typeof value === 'string') return draw(value);
    if (depth > 5 || typeof value !== 'object' || value === null) return undefined;
    for (const [key, v] of Object.entries(value)) {
      if (key === 't' || key === 'id' || key === 'part') continue;
      const svg = firstPicture(v, depth + 1);
      if (svg) return svg;
    }
    return undefined;
  };
  return JSON.stringify(lessons.map((l) => ({
    num: l.num,
    title: l.title,
    sub: l.sub,
    icon: draw(l.ic) || draw(l.icon) || firstPicture(l.steps, 0) || '',
    steps: l.steps.map(({ t, task, sub, stars, bonus, from, to }) => ({ t, task, sub, stars, bonus, from, to })),
  })));
}
`;

function runLessons(code: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--permission', '-e', READER], {
      // Nothing of ours is in its environment; Windows needs its own folder to start a program.
      env: process.env['SystemRoot'] ? { SystemRoot: process.env['SystemRoot'] } : {},
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: RUN_LIMIT_MS,
      windowsHide: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
    child.on('error', reject);
    child.on('close', (exit) => {
      if (exit === 0) resolve(Buffer.concat(out).toString('utf8'));
      else reject(new Error(`Lessons were not read: ${Buffer.concat(err).toString('utf8')}`));
    });
    child.stdin.on('error', () => {}); // the reason is in stderr
    child.stdin.end(code);
  });
}
