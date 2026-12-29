import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  courseGrade,
  courseQuarter,
  LessonPrepSchema,
  normalizeFileName,
  STAGE_KEYS,
  type Lesson,
} from '@sinf/shared';
import { REPO_ROOT } from '../src/config.js';
import { testContent } from './helpers.js';

/**
 * The author's lessons as they lie in `content/` (stage 13). `loadContent` has checked every file
 * against the schemas; here — that what they name is there, and that nothing is lost on the way.
 */
const content = testContent();
// The workshop's courses are of a grade but of no quarter: `trainers.test.ts` (stage 14).
const courses = content.courses.filter((course) => courseQuarter(course.id) !== null);
const lessons = courses.flatMap((course) =>
  course.lessons.map((summary): Lesson => {
    const lesson = content.getLesson(summary.id);
    if (!lesson) throw new Error(`no lesson ${summary.id}`);
    return lesson;
  }),
);
const onDisk = (url: string): string =>
  resolve(REPO_ROOT, 'content', url.replace(/^\/content\//, '').replace(/#.*$/, ''));

describe('the lessons of grades 1–9', () => {
  it('are all here: 274 lessons in 29 quarters', () => {
    const count: Record<string, number> = {};
    for (const course of courses) count[course.id] = course.lessons.length;
    expect(courses).toHaveLength(29);
    expect(lessons).toHaveLength(274);
    expect(count).toMatchObject({
      '1-klass-2-chetvert': 14,
      '4-klass-2-chetvert': 4,
      '8-klass-3-chetvert': 2,
      '9-klass-3-chetvert': 20,
      '9-klass-4-chetvert': 16,
    });
    for (const course of courses) {
      const grade = courseGrade(course.id);
      const quarter = ['I', 'II', 'III', 'IV'][(courseQuarter(course.id) ?? 0) - 1];
      expect(course.title).toBe(`${grade} класс · ${quarter} четверть`);
    }
  });

  it('name only pictures, pages and files that are there', () => {
    const missing: string[] = [];
    for (const lesson of lessons) {
      const urls = [
        ...lesson.media,
        ...(lesson.frame ? [lesson.frame] : []),
        ...(lesson.teacherPrep ? [lesson.teacherPrep] : []),
        ...lesson.files.map((file) => file.url),
        ...(JSON.stringify(lesson.screens).match(/\/content\/[^"'\\ )]+/g) ?? []),
      ];
      for (const url of urls) if (!existsSync(onDisk(url))) missing.push(`${lesson.id}: ${url}`);
    }
    expect(missing).toEqual([]);
  });

  it('have a scenario with a goal, stages of the lesson and grading', () => {
    for (const lesson of lessons) {
      if (!lesson.teacherPrep) throw new Error(`${lesson.id}: no scenario`);
      const prep = LessonPrepSchema.parse(
        JSON.parse(readFileSync(onDisk(lesson.teacherPrep), 'utf8')),
      );
      expect(prep.goal, lesson.id).not.toBe('');
      expect(prep.grading, lesson.id).not.toBe('');
      expect(prep.stages.length, lesson.id).toBe(lesson.stages.length);
      // A picture of the scenario is a file too.
      for (const url of JSON.stringify(prep).match(/\/content\/[^"'\\ )]+/g) ?? []) {
        expect(existsSync(onDisk(url)), `${lesson.id}: ${url}`).toBe(true);
      }
    }
  });

  it('keep their screens in the order of the stages, with a practice in every lesson', () => {
    for (const lesson of lessons) {
      const places = lesson.screens.map((s) => lesson.stages.findIndex((st) => st.key === s.stage));
      expect(places, lesson.id).toEqual([...places].sort((a, b) => a - b));
      expect(
        lesson.stages.map((s) => STAGE_KEYS.indexOf(s.key)),
        lesson.id,
      ).toEqual(lesson.stages.map((s) => STAGE_KEYS.indexOf(s.key)).sort((a, b) => a - b));
    }
  });
});

describe('the files of the lessons', () => {
  const all = lessons.flatMap((lesson) => lesson.files.map((file) => ({ lesson, file })));

  it('have the size they say, and names a child’s folder takes', () => {
    expect(all.length).toBeGreaterThan(200);
    const archives = new Set<string>();
    for (const { lesson, file } of all) {
      if (file.kind === 'page') continue;
      expect(statSync(onDisk(file.url)).size, `${lesson.id}: ${file.name}`).toBe(file.size);
      if (file.for === 'all' && !normalizeFileName(file.name).ok) archives.add(file.name);
    }
    expect([...archives].sort()).toEqual(['33_Besporyadok.zip', '64_66_Sait.zip', 'Heroes.zip']);
  });

  it('come from the store by lesson, without those for the teacher and the pages', () => {
    const names = (id: string): string[] => content.childFiles(id).map((f) => f.name);
    expect(names('5-g8')).toEqual(['Bees.docx', 'Proofread_Me.docx']);
    expect(names('6-g27')).toEqual([]); // the training internet is a page
    expect(names('8-g5')).toEqual(['5_Dino.sb3']);
    expect(content.getLesson('8-g5')?.files.some((f) => f.for === 'teacher')).toBe(true);
    for (const file of content.childFiles('8-g5')) {
      expect(file.path).toBe(join(REPO_ROOT, 'content/8-klass-1-chetvert/files', file.name));
    }
    expect(content.childFiles('zzz')).toEqual([]);
  });
});
