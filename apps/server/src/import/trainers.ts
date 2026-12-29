import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import {
  CourseSchema,
  courseUrl,
  LessonSchema,
  PicsSchema,
  type Lesson,
  type LessonFile,
} from '@sinf/shared';
import { buildReport, json, summaryOf, writeCourse, type ImportReport } from './import-course.js';
import { MediaStore } from './media.js';
import { TRAINERS_DIR, type TrainerCourse } from './trainer-lessons.js';
import { windowsFrame, windowsPage, workshopPage } from './trainer-pages.js';
import { readWindows, windowsCourse } from './trainer-windows.js';
import { readWorkshop, workshopCourses } from './trainer-workshop.js';

export interface ImportTrainersOptions {
  /** `content-src/`: the folders `masterskaya-pk` and `uchebnaya-windows`. */
  sourceDir: string;
  contentDir: string;
}

/** Slides of the simulators' lessons look as those of the author's lessons for the older grades. */
const STYLES = courseUrl('9-klass-3-chetvert', 'lesson.css');

const WINDOWS_PAGE = 'pages/uchebnaya-windows.html';

/**
 * Lessons of the grades whose practice the training Windows prepares, by the author's own table
 * (`gos` of a topic) and the lessons' subjects; the topic opens first, the others are in its menu.
 */
export const WINDOWS_BUTTON: Readonly<Record<string, string>> = {
  '2-g6': 'perenos',
  '2-g33': 'okna',
  '3-g3': 'perenos',
  '5-g7': 'papki',
  '6-g8': 'imena',
  '9-g33': 'put',
  '9-g34': 'zip',
};

/**
 * Imports the author's simulators (stage 14, ADR-042): the pages all lessons share, 22 lessons
 * about hardware in four courses, 12 about Windows, and the button "Учебная Windows" in the lessons
 * it suits. Run it again after `import:year`, which writes those lessons anew.
 */
export async function importTrainers(options: ImportTrainersOptions): Promise<ImportReport[]> {
  const workshopDir = join(options.sourceDir, 'masterskaya-pk');
  const windowsDir = join(options.sourceDir, 'uchebnaya-windows');

  const page = await windowsPage(windowsDir);
  const shared = join(options.contentDir, TRAINERS_DIR);
  await rm(shared, { recursive: true, force: true });
  await write(shared, 'frames/pk.html', await workshopPage(workshopDir));
  await write(shared, 'frames/windows.html', await windowsFrame(windowsDir));
  await write(shared, WINDOWS_PAGE, page);

  const reports: ImportReport[] = [];
  for (const course of [
    ...workshopCourses(await readWorkshop(workshopDir)),
    windowsCourse(await readWindows(windowsDir)),
  ]) {
    reports.push(await writeTrainerCourse(options.contentDir, course));
  }
  await addWindowsButton(options.contentDir, Buffer.byteLength(page));
  return reports;
}

async function write(dir: string, name: string, data: string): Promise<void> {
  const path = join(dir, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

async function writeTrainerCourse(
  contentDir: string,
  course: TrainerCourse,
): Promise<ImportReport> {
  const files = new Map<string, string | Buffer>();
  files.set(
    'course.json',
    json(
      CourseSchema.parse({
        id: course.id,
        title: course.title,
        lessons: course.lessons.map(summaryOf),
        abc: [],
        abcColors: [],
        svgDefs: '',
        styles: STYLES,
        pics: courseUrl(course.id, 'pics.json'),
      }),
    ),
  );
  files.set('pics.json', json(PicsSchema.parse({})));
  for (const lesson of course.lessons) files.set(`lessons/${lesson.id}.json`, json(lesson));
  for (const [id, prep] of course.preps) files.set(`scenarios/${id}.json`, json(prep));
  const report = buildReport(course.id, course.lessons, new MediaStore(course.id), files);
  files.set('import-report.json', json(report));
  await writeCourse(join(contentDir, course.id), files);
  return report;
}

/** The training Windows among the files of the lessons it suits: opens over the lesson (L5). */
async function addWindowsButton(contentDir: string, size: number): Promise<void> {
  for (const [id, topic] of Object.entries(WINDOWS_BUTTON)) {
    const path = await lessonPath(contentDir, id);
    const lesson = LessonSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    const url = courseUrl(TRAINERS_DIR, WINDOWS_PAGE);
    const button: LessonFile = {
      name: 'Учебная Windows',
      url: `${url}#${topic}`,
      size,
      for: 'all',
      kind: 'page',
    };
    const files = lesson.files.filter((file) => !file.url.startsWith(url));
    await writeFile(path, json({ ...lesson, files: [button, ...files] } satisfies Lesson));
  }
}

/** Where a lesson of a grade lies: its quarter is in the name of the folder. */
async function lessonPath(contentDir: string, id: string): Promise<string> {
  const grade = id.split('-')[0] ?? '';
  for (const quarter of [1, 2, 3, 4]) {
    const path = join(contentDir, `${grade}-klass-${quarter}-chetvert`, 'lessons', `${id}.json`);
    try {
      await readFile(path);
      return path;
    } catch {
      // not in this quarter
    }
  }
  throw new Error(`No lesson ${id} in ${basename(contentDir)}: run import:year first`);
}
