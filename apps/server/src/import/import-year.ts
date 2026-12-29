import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { z } from 'zod';
import { importCourse, type ImportReport } from './import-course.js';
import { importSteps } from './import-steps.js';
import { readLessonFiles } from './lesson-files.js';

/**
 * All the author's quarters at once (STAGE13). Each archive holds one grade: `uroki.json`, the list
 * of its lessons, and a folder per quarter with the children's and the teacher's files.
 */
export interface YearOptions {
  /** Folder with the unpacked archives; `uroki.json` is looked for at any depth. */
  sourceDir: string;
  contentDir: string;
  /** Only these courses; empty — all of them. */
  only?: readonly string[];
  log?: (line: string) => void;
}

/** Imported in stage 1 with its own lesson ids, which journals and sessions hold; its screens are the same. */
const KEEP = new Set(['1-klass-2-chetvert']);

const LessonListSchema = z
  .array(
    z.looseObject({
      klass: z.number().int().min(1).max(11),
      chetvert: z.number().int().min(1).max(4),
      urok: z.number().int().positive(),
      deti: z.string().min(1),
      uchitel: z.string().min(1),
    }),
  )
  .min(1);

interface CourseSource {
  id: string;
  grade: number;
  /** "8 класс · III четверть": the files name themselves in several ways. */
  title: string;
  /** Pairs of files; engine B keeps every lesson of grade 4 in files of its own. */
  files: { kids: string; teacher: string }[];
  /** How many lessons the author's list promises. */
  lessons: number;
}

const QUARTERS = ['I', 'II', 'III', 'IV'];

/** `1_chetvert/x.html?l=k16` → `1_chetvert/x.html`. */
const filePart = (link: string): string => link.replace(/[?#].*$/, '');

export async function findCourses(sourceDir: string): Promise<CourseSource[]> {
  const lists = (await readdir(sourceDir, { recursive: true }))
    .filter((path) => basename(path) === 'uroki.json')
    .sort();
  const courses = new Map<string, CourseSource>();
  for (const path of lists) {
    const file = join(sourceDir, path);
    const list = LessonListSchema.parse(JSON.parse(await readFile(file, 'utf8')));
    for (const row of list) {
      const id = `${row.klass}-klass-${row.chetvert}-chetvert`;
      const title = `${row.klass} класс · ${QUARTERS[row.chetvert - 1] ?? row.chetvert} четверть`;
      const course = courses.get(id) ?? { id, grade: row.klass, title, files: [], lessons: 0 };
      courses.set(id, course);
      course.lessons += 1;
      const kids = join(dirname(file), filePart(row.deti));
      const teacher = join(dirname(file), filePart(row.uchitel));
      if (!course.files.some((pair) => pair.kids === kids)) course.files.push({ kids, teacher });
    }
  }
  return [...courses.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export async function importYear(options: YearOptions): Promise<ImportReport[]> {
  const log = options.log ?? (() => {});
  const only = new Set(options.only ?? []);
  const courses = (await findCourses(options.sourceDir)).filter(
    (c) => !KEEP.has(c.id) && (only.size === 0 || only.has(c.id)),
  );
  if (courses.length === 0) {
    throw new Error(`No lessons to import in ${options.sourceDir}`);
  }
  const reports: ImportReport[] = [];
  for (const course of courses) {
    const outDir = join(options.contentDir, course.id);
    const report = await importOne(course, outDir).catch((error: unknown) => {
      const files = course.files.map((f) => relative(options.sourceDir, f.kids)).join(', ');
      throw new Error(`${course.id} (${files}): ${(error as Error).message}`, { cause: error });
    });
    if (report.lessons !== course.lessons) {
      throw new Error(`${course.id}: ${report.lessons} lessons, the list has ${course.lessons}`);
    }
    reports.push(report);
    log(
      `${course.id}: ${report.lessons} lessons, ${report.screens.total} screens ` +
        `(${report.screens.frame} in the frame), ${(report.totalBytes / 1024 / 1024).toFixed(1)} MB`,
    );
  }
  return reports;
}

async function importOne(course: CourseSource, outDir: string): Promise<ImportReport> {
  const [first] = course.files;
  if (!first) throw new Error('No files');
  const kids = await readFile(first.kids, 'utf8');
  if (!/\bAPPS\s*=/.test(kids)) {
    return importSteps({ files: course.files, outDir, grade: course.grade, title: course.title });
  }
  const files = await readLessonFiles(course.id, dirname(first.kids));
  return importCourse({
    kidsFile: first.kids,
    teacherFile: first.teacher,
    outDir,
    grade: course.grade,
    title: course.title,
    files,
  });
}
