import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  courseGrade,
  courseQuarter,
  LessonPrepSchema,
  type Lesson,
  type LessonPrep,
} from '@sinf/shared';
import { REPO_ROOT } from '../../src/config.js';
import { importTrainers, WINDOWS_BUTTON } from '../../src/import/trainers.js';
import { answerOf, readWorkshop, rowSlide } from '../../src/import/trainer-workshop.js';
import { readWindows } from '../../src/import/trainer-windows.js';
import { testContent } from '../helpers.js';

/** The author's simulators (stage 14, ADR-042): what lies in `content/` and what the import makes. */
const SOURCES = join(REPO_ROOT, 'content-src');
const CONTENT = join(REPO_ROOT, 'content');
const PAGES = [
  'trenazhyory/frames/pk.html',
  'trenazhyory/frames/windows.html',
  'trenazhyory/pages/uchebnaya-windows.html',
];

const content = testContent();
const lessonsOf = (courseId: string): Lesson[] =>
  (content.courses.find((c) => c.id === courseId)?.lessons ?? []).map((summary) => {
    const lesson = content.getLesson(summary.id);
    if (!lesson) throw new Error(`no lesson ${summary.id}`);
    return lesson;
  });
const WORKSHOP = ['4-klass-pk', '5-klass-pk', '6-klass-pk', '9-klass-pk'];
const workshop = WORKSHOP.flatMap(lessonsOf);
const windows = lessonsOf('uchebnaya-windows');
const prepOf = async (lesson: Lesson): Promise<LessonPrep> =>
  LessonPrepSchema.parse(
    JSON.parse(await readFile(join(REPO_ROOT, lesson.teacherPrep ?? ''), 'utf8')),
  );
const frames = (lesson: Lesson) => lesson.screens.filter((s) => s.kind === 'frame');

describe('the import of the simulators', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'sinf-trainers-'));
    // The lessons the button is added to are there already, as after `import:year`.
    for (const name of await readdir(CONTENT)) {
      if (courseQuarter(name) === null) continue;
      await cp(join(CONTENT, name, 'lessons'), join(dir, name, 'lessons'), { recursive: true });
    }
    await importTrainers({ sourceDir: SOURCES, contentDir: dir });
  }, 60_000);
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('gives the very files that are in content/', async () => {
    const files = (await readdir(dir, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => relative(dir, join(entry.parentPath, entry.name)));
    expect(files.length).toBeGreaterThan(80);
    // git may give text files other line ends.
    const read = async (base: string, file: string): Promise<string> =>
      (await readFile(join(base, file), 'utf8')).replace(/\r\n/g, '\n');
    for (const file of files) {
      expect((await read(dir, file)) === (await read(CONTENT, file)), file).toBe(true);
    }
  });
});

describe('the pages of the simulators', () => {
  it('ask nothing of the network', async () => {
    for (const page of PAGES) {
      const html = await readFile(join(CONTENT, page), 'utf8');
      // Said in short: a page is a megabyte.
      const found = [
        /googleapis|gstatic|@import|<link|importmap|type="module"/,
        /(src|href)="?https?:/,
        // `url(${…})` are the pictures the game draws itself.
        /url\((?!["']?(data:|#|\$\{))/,
      ].map((outside) => outside.exec(html)?.[0]);
      expect(found, page).toEqual([undefined, undefined, undefined]);
    }
  });

  it('are one for all the courses', () => {
    for (const lesson of workshop) {
      const [grade, number] = lesson.id.split('-pk');
      expect(lesson.frame).toBe(`/content/${PAGES[0]}#${grade}-${number}`);
    }
    for (const lesson of windows) {
      expect(lesson.frame).toBe(`/content/${PAGES[1]}#${lesson.id.replace('win-', '')}`);
    }
  });
});

describe('the workshop', () => {
  it('has 22 lessons of the club for grades 4, 5, 6 and 9', () => {
    expect(WORKSHOP.map((id) => lessonsOf(id).length)).toEqual([4, 4, 5, 9]);
    expect(WORKSHOP.map(courseGrade)).toEqual([4, 5, 6, 9]);
    // The next lesson of a class is counted by the state programme alone.
    expect(new Set(workshop.map((l) => l.group))).toEqual(new Set(['krujok']));
  });

  it('keeps the author’s plan: 45 minutes, a rest in the practice, every task a screen', async () => {
    const { classes } = await readWorkshop(join(SOURCES, 'masterskaya-pk'));
    for (const lesson of workshop) {
      const [grade, number] = lesson.id.split('-pk').map(Number);
      const raw = classes.find((c) => c.id === grade)?.lessons[(number ?? 0) - 1];
      if (!raw) throw new Error(lesson.id);
      expect(lesson.stages.at(-1)?.endMin, lesson.id).toBe(45);
      const practice = lesson.stages.find((s) => s.key === 'practice');
      expect(practice?.parts?.map((p) => p.kind)).toEqual(['work', 'rest', 'work']);
      expect(practice?.parts?.map((p) => p.minutes)).toEqual(
        raw.teacher.plan.slice(2, 5).map(([minutes]) => minutes),
      );
      const tasks = raw.blocks.filter((b) => b.type !== 'rest');
      const steps = frames(lesson);
      expect(
        steps.map((s) => s.step),
        lesson.id,
      ).toEqual([...tasks.keys(), tasks.length]);
      // Looking at the parts and the workshop itself are no tasks: they give nothing.
      expect(steps.map((s) => s.stars)).toEqual([
        ...tasks.map((b) => (b.type === 'explore' ? 0 : 3)),
        0,
      ]);
      expect(steps.filter((s) => s.n !== null).map((s) => s.n)).toEqual(
        tasks.filter((b) => b.type !== 'explore').map((_, i) => i + 1),
      );
      expect(steps.at(-1)).toMatchObject({ n: null, extra: true, title: 'Свободная мастерская' });
    }
  });

  it('gives the teacher the plan, the answers and the mistakes', async () => {
    for (const lesson of workshop) {
      const prep = await prepOf(lesson);
      expect(prep.stages.length, lesson.id).toBe(lesson.stages.length);
      for (const part of ['goal', 'grading', 'mistakes', 'lead'] as const)
        expect(prep[part], `${lesson.id}: ${part}`).not.toBe('');
      expect(prep.stages[2]?.html).not.toMatch(/undefined|<br><\/li>/);
    }
    const first = await prepOf(workshop[0] as Lesson);
    expect(first.stages[2]?.html).toContain('Чем печатают буквы на экране: клавиатура');
    expect(first.stages[3]?.html).toContain('На настоящей технике');
  });

  it('makes slides of the rows of the plan', () => {
    expect(rowSlide('Теория: сокет, тип памяти, размер', 'Совместимость')).toEqual({
      title: 'Совместимость',
      items: ['Сокет', 'Тип памяти', 'Размер'],
    });
    expect(rowSlide('Теория: драйвер как переводчик', 'x')).toEqual({
      title: 'Драйвер как переводчик',
      items: [],
    });
    expect(rowSlide('Беседа: что из этого есть дома? Показ на экране', 'x').title).toBe(
      'Что из этого есть дома?',
    );
    expect(rowSlide('Условия: ошибки считаются', 'x')).toEqual({
      title: 'Условия: ошибки считаются',
      items: [],
    });
    expect(rowSlide('Разбор ошибок', 'x')).toEqual({ title: 'Разбор ошибок', items: [] });
  });

  it('writes an answer in a line', () => {
    expect(
      answerOf({ type: 'text', ask: '?', fields: [{ label: 'Память', num: 7.5, unit: 'ГБ' }] }, {}),
    ).toBe('Память: 7,5 ГБ');
    expect(
      answerOf({ type: 'choice', ask: '?', options: [{ text: 'нет' }, 'да'], right: 1 }, {}),
    ).toBe('да');
    expect(
      answerOf({ type: 'find', title: 'x', items: [{ ask: 'Где?', t: 'cpu' }] }, { cpu: 'тут' }),
    ).toBe('Где: тут');
  });
});

describe('the training Windows', () => {
  it('is twelve lessons with all the 57 tasks', async () => {
    expect(windows).toHaveLength(12);
    const { topics } = await readWindows(join(SOURCES, 'uchebnaya-windows'));
    expect(topics.flatMap((t) => t.tasks)).toHaveLength(57);
    for (const [i, lesson] of windows.entries()) {
      const stage = (key: string) => frames(lesson).filter((s) => s.stage === key);
      expect(lesson.id).toBe(`win-${topics[i]?.id}`);
      expect(stage('theory').map((s) => s.stars)).toEqual(topics[i]?.th.map(() => 1));
      expect(stage('practice').map((s) => s.title)).toEqual(topics[i]?.tasks.map((t) => t.t));
      expect(stage('practice').every((s) => s.stars === 3)).toBe(true);
      expect(lesson.stages.at(-1)?.endMin, lesson.id).toBe(35);
      expect(frames(lesson).map((s) => s.step)).toEqual([...frames(lesson).keys()]);
      const prep = await prepOf(lesson);
      expect(prep.stages.length).toBe(lesson.stages.length);
      expect(prep.stages[1]?.html).not.toContain('undefined');
    }
  });

  it('opens over the practice of the lessons it suits', () => {
    const page = `/content/${PAGES[2]}`;
    const withButton = content.courses
      .flatMap((c) => c.lessons)
      .flatMap(({ id }) => {
        const files = content.getLesson(id)?.files.filter((f) => f.url.startsWith(page)) ?? [];
        return files.map((f) => [id, f.kind, f.url.replace(`${page}#`, '')]);
      });
    expect(withButton.sort()).toEqual(
      Object.entries(WINDOWS_BUTTON)
        .map(([id, topic]) => [id, 'page', topic])
        .sort(),
    );
    const topics = windows.map((l) => l.id.replace('win-', ''));
    for (const topic of Object.values(WINDOWS_BUTTON)) expect(topics).toContain(topic);
    // What was among the files of a lesson before stays there.
    expect(content.childFiles('5-g7').map((f) => f.name)).toEqual(['Letter.docx']);
  });
});
