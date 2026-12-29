import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  BASE_COURSE_ID,
  CourseSchema,
  courseUrl,
  LessonSchema,
  PicsSchema,
  type Lesson,
  type LessonPrep,
  type Screen,
} from '@sinf/shared';
import { framePageB } from './frames.js';
import { collectImageSources, linkImages } from './images.js';
import { buildReport, cleanMarkup, json, summaryOf, writeCourse } from './import-course.js';
import type { ImportReport } from './import-course.js';
import { MediaStore, SCENARIO_IMAGE } from './media.js';
import { sanitizeTree } from './sanitize.js';
import { parseStepsScenario, stepsScenarios } from './steps-scenario.js';
import { readStepsFile, type RawStep } from './steps-source.js';

export interface ImportStepsOptions {
  /** One pair for a quarter, or a pair for every lesson (grade 4). */
  files: readonly { kids: string; teacher: string }[];
  outDir: string;
  grade: number;
  /** Name of the course: "1 класс · I четверть". */
  title: string;
}

/**
 * Imports a quarter made with the author's second engine (STAGE13, ADR-041): every screen of it is
 * shown by that engine, in the frame. What the platform needs around it — stages, titles, stars, the
 * scenario — is read from the author's two files.
 */
export async function importSteps(options: ImportStepsOptions): Promise<ImportReport> {
  const courseId = basename(options.outDir);
  const media = new MediaStore(courseId);
  const lessons: Lesson[] = [];
  const files = new Map<string, string | Buffer>();

  for (const [i, pair] of options.files.entries()) {
    const kids = await readStepsFile(await readFile(pair.kids, 'utf8'));
    const scenarios = stepsScenarios(await readFile(pair.teacher, 'utf8'));
    // The page holds the whole quarter; the number after `#` picks the lesson.
    const page = `frames/${options.files.length === 1 ? 'lessons' : `lessons-${i + 1}`}.html`;
    files.set(page, framePageB({ title: options.title, css: kids.css, code: kids.code }));

    for (const raw of kids.lessons) {
      const id = `${options.grade}-g${raw.num}`;
      const root = scenarios.get(raw.num);
      if (!root) throw new Error(`No teacher scenario for lesson ${raw.num}`);
      await media.prepare(collectImageSources(root, new Map()), SCENARIO_IMAGE);
      linkImages(root, new Map(), media);
      sanitizeTree(root);
      const scenario = parseStepsScenario(root);
      if (scenario.screens.length !== raw.steps.length) {
        throw new Error(
          `Lesson ${raw.num}: ${raw.steps.length} screens, ${scenario.screens.length} in the scenario`,
        );
      }
      const prep: LessonPrep = scenario.prep;
      let tasks = 0;
      const screens = raw.steps.map((step, n): Screen => {
        const { stage, title } = scenario.screens[n] as (typeof scenario.screens)[number];
        const extra = Boolean(step.bonus);
        const solved = extra || Boolean(step.stars);
        if (solved) tasks += 1;
        return {
          kind: 'frame',
          stage,
          step: n,
          n: solved ? tasks : null,
          extra,
          title: (solved && step.task) || title,
          stars: starsOf(step),
        };
      });
      files.set(`scenarios/${id}.json`, json(prep));
      const lesson = LessonSchema.parse({
        id,
        group: 'gos',
        num: raw.num,
        title: raw.title,
        sub: raw.sub ?? raw.steps[0]?.sub ?? '',
        icon: cleanMarkup(raw.icon || scenario.mascot),
        stages: scenario.stages,
        screens,
        teacherScenario: null,
        teacherPrep: courseUrl(courseId, `scenarios/${id}.json`),
        media: [],
        frame: `${courseUrl(courseId, page)}#${raw.num}`,
        apps: [],
      });
      lessons.push(lesson);
      files.set(`lessons/${id}.json`, json(lesson));
    }
  }

  const course = CourseSchema.parse({
    id: courseId,
    title: options.title,
    lessons: lessons.map(summaryOf),
    abc: [],
    abcColors: [],
    svgDefs: '',
    // The engine brings its own styles into the frame; around it the player looks as everywhere.
    styles: courseUrl(BASE_COURSE_ID, 'lesson.css'),
    pics: courseUrl(courseId, 'pics.json'),
  });
  files.set('course.json', json(course));
  files.set('pics.json', json(PicsSchema.parse({})));
  for (const file of media.files()) files.set(`media/${file.name}`, file.bytes);

  const report = buildReport(courseId, lessons, media, files);
  files.set('import-report.json', json(report));
  await writeCourse(options.outDir, files);
  return report;
}

/** A task for the quick ones gives no star; a control sheet, one for every right answer. */
function starsOf(step: RawStep): number {
  if (step.t === 'test' && step.from !== undefined && step.to !== undefined) {
    return step.to - step.from;
  }
  return step.stars ?? 0;
}
