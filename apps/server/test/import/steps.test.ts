import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseSchema, LessonPrepSchema, LessonSchema } from '@sinf/shared';
import { importSteps } from '../../src/import/import-steps.js';
import { readStepsFile } from '../../src/import/steps-source.js';

/** The second engine of the author: lessons are a program, the teacher's file has its own markup. */
const page = (
  extra = '',
): string => `<!doctype html><html><head><style>.step{color:red}</style></head>
<body><div id="main"></div><script>
const Art = { item: (name) => '<svg viewBox="0 0 1 1"><title>' + name + '</title></svg>' };
const QUARTER = { lessons: [{ num: 3, title: 'Звуки', sub: 'Что мы слышим', ic: 'bell', steps: [
  { t: 'title' }, { t: 'riddle', task: 'Отгадай' }, { t: 'pair', task: 'Найди пару', stars: 2 },
  { t: 'rest' }, { t: 'pair', task: 'Ещё пара', bonus: 1 }, { t: 'final' } ] }] };
${extra}
window.TYPES = {};
window.goStep = function goStep(n) {};
document.getElementById('main');
</script></body></html>`;

const section = (n: number, title: string, time: string, articles: string[]): string =>
  `<section><h2><span>${n}</span>${title}<em>${time} минута</em></h2>${articles
    .map((a) => `<article><h3>${a}</h3><blockquote>«${a}!»</blockquote></article>`)
    .join('')}</section>`;
const TEACHER = `<!doctype html><html><body><div class="les" id="u3">
<header><svg viewBox="0 0 2 2"></svg><div><h1>Урок 3. Звуки</h1><p>Учебник, с. 10</p></div></header>
<div class="g"><div class="c"><h4>Цель</h4><p>Различать звуки.</p><p>Слова: звук, ухо.</p></div>
<div class="c"><h4>Перед уроком</h4><ul><li>Файл 1_klass_1_chetvert.html открыт.</li><li>Колокольчик.</li></ul></div></div>
${section(1, 'Приветствие', '0–2', ['Титул'])}
${section(2, 'Загадка и цель', '2–5', ['Загадка'])}
${section(3, 'Практика 1', '5–15', ['Найди пару'])}
${section(4, 'Отдых', '15–18', ['Зарядка'])}
${section(5, 'Практика 2', '18–30', ['Ещё пара'])}
${section(6, 'Заключение', '30–35', ['Диплом'])}
</div></body></html>`;

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sinf-steps-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('readStepsFile', () => {
  it('runs the page up to its document and reads the lessons', async () => {
    const { lessons, css } = await readStepsFile(page());
    expect(css).toContain('.step');
    expect(lessons).toHaveLength(1);
    expect(lessons[0]).toMatchObject({ num: 3, title: 'Звуки' });
    expect(lessons[0]?.steps.map((s) => s.t)).toEqual([
      'title',
      'riddle',
      'pair',
      'rest',
      'pair',
      'final',
    ]);
    expect(lessons[0]?.icon).toContain('bell');
  });

  it('gives the page neither files nor the outside world', async () => {
    const escape = `
      let got = 'nothing';
      try { got = typeof require + typeof process; } catch (e) { got = 'none'; }
      QUARTER.lessons[0].title = got;`;
    const { lessons } = await readStepsFile(page(escape));
    expect(lessons[0]?.title).toBe('undefinedundefined');

    // Even through the constructor of a foreign object the disk stays shut.
    const climb = `
      let got = 'shut';
      try {
        const p = addEventListener.constructor('return process')();
        got = p.getBuiltinModule('fs').readFileSync('${join(process.cwd(), 'package.json').replaceAll('\\', '/')}', 'utf8');
      } catch (e) {}
      QUARTER.lessons[0].title = got;`;
    expect((await readStepsFile(page(climb))).lessons[0]?.title).toBe('shut');
  });
});

describe('importSteps', () => {
  it('makes a lesson of frame screens with the stages of the scenario', async () => {
    const kids = join(dir, 'kids.html');
    const teacher = join(dir, 'teacher.html');
    await writeFile(kids, page());
    await writeFile(teacher, TEACHER);
    const outDir = join(dir, '1-klass-1-chetvert');
    const report = await importSteps({
      files: [{ kids, teacher }],
      outDir,
      grade: 1,
      title: '1 класс · I четверть',
    });
    expect(report.lessons).toBe(1);

    const read = async (path: string): Promise<unknown> =>
      JSON.parse(await readFile(join(outDir, path), 'utf8'));
    expect(CourseSchema.parse(await read('course.json')).lessons.map((l) => l.id)).toEqual([
      '1-g3',
    ]);
    const lesson = LessonSchema.parse(await read('lessons/1-g3.json'));
    expect(lesson.stages.map((s) => [s.key, s.startMin, s.endMin])).toEqual([
      ['greeting', 0, 2],
      ['goal', 2, 5],
      ['practice', 5, 30],
      ['summary', 30, 35],
    ]);
    expect(lesson.stages[2]?.parts).toEqual([
      { kind: 'work', minutes: 10 },
      { kind: 'rest', minutes: 3 },
      { kind: 'work', minutes: 12 },
    ]);
    expect(lesson.frame).toBe('/content/1-klass-1-chetvert/frames/lessons.html#3');
    expect(
      lesson.screens.map((s) =>
        s.kind === 'frame' ? [s.stage, s.step, s.n, s.extra, s.stars] : s,
      ),
    ).toEqual([
      ['greeting', 0, null, false, 0],
      ['goal', 1, null, false, 0],
      ['practice', 2, 1, false, 2],
      ['practice', 3, null, false, 0],
      ['practice', 4, 2, true, 0],
      ['summary', 5, null, false, 0],
    ]);

    const prep = LessonPrepSchema.parse(await read('scenarios/1-g3.json'));
    expect(prep.words).toEqual(['звук', 'ухо']);
    expect(prep.before).toEqual(['Колокольчик.']);
    expect(prep.stages[2]?.html).toContain('Практика 2 · 18–30');

    const frame = await readFile(join(outDir, 'frames/lessons.html'), 'utf8');
    expect(frame).toContain('Content-Security-Policy');
  });
});
