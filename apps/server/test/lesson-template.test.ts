import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readTables } from '@sinf/checkers';
import {
  AuthoredLessonSchema,
  lessonFromRows,
  LessonSchema,
  lessonTemplateRows,
  ParsedTablesSchema,
  templateScore,
  type TemplateResult,
} from '@sinf/shared';
import { DOCX_MIME } from '../src/services/docx.js';
import { lessonTemplateFile } from '../src/services/lesson-template.js';
import { XLSX_MIME } from '../src/services/xlsx.js';
import { loginTeacher, testApp, type TestApp } from './helpers.js';

/**
 * Stage 11, T1–T3 (ADR-035): the lesson template as a file, and a filled file as a lesson — through
 * the platform's own writers and through files made by other programs.
 */

const fixtures = join(import.meta.dirname, 'fixtures/lesson-template');
const fixture = (name: string) => new Uint8Array(readFileSync(join(fixtures, name)));

/** The lesson of a file: its best table, read with the lines of the cells kept. */
function lessonOf(bytes: Uint8Array, name: string): TemplateResult {
  const tables = readTables(bytes, name, { lines: true }).filter((t) => t.rows.length > 0);
  const best = [...tables].sort((a, b) => templateScore(b.rows) - templateScore(a.rows))[0];
  return lessonFromRows(best?.rows ?? []);
}
const codes = (result: TemplateResult): string[] =>
  result.notes.map((n) => `${n.row ?? '-'}:${n.code}`);

describe('the template file', () => {
  for (const format of ['xlsx', 'docx'] as const) {
    for (const locale of ['ru', 'uz'] as const) {
      it(`${format}, ${locale}: read back, it is the template's lesson with nothing to remark`, () => {
        const file = lessonTemplateFile(format, locale);
        expect(file.name.endsWith(`.${format}`)).toBe(true);
        const tables = readTables(file.bytes, file.name, { lines: true });
        expect(tables).toHaveLength(1);
        // Every cell comes back as it was written, lines and all.
        expect(tables[0]?.rows).toEqual(lessonTemplateRows(locale));
        const result = lessonOf(file.bytes, file.name);
        expect(result.notes).toEqual([]);
        expect([result.blocks, result.ready]).toEqual([12, 12]);
      });
    }
  }

  it('a Word cell read the old way is one line: why the lesson reader asks for lines', () => {
    const file = lessonTemplateFile('docx', 'ru');
    const [table] = readTables(file.bytes, file.name);
    expect(table?.rows[3]?.[4]).toBe('Пробел *Enter Shift');
  });
});

describe('files a teacher filled in other programs', () => {
  it('Excel: a title row above the headings, lines inside cells, minutes as numbers', () => {
    const result = lessonOf(fixture('urok.xlsx'), 'urok.xlsx');
    expect(result.notes).toEqual([]);
    expect(result.doc?.stages.map((s) => [s.key, s.minutes, s.blocks.length])).toEqual([
      ['goal', 3, 1],
      ['theory', 12, 2],
      ['practice', 20, 2],
      ['reflection', 7, 2],
      ['summary', 3, 1],
    ]);
    expect(result.doc?.stages[2]?.blocks[1]).toMatchObject({
      prompt: 'Как перетащить значок',
      task: { type: 'order', steps: ['Наведи указатель', 'Нажми и держи', 'Веди мышь', 'Отпусти'] },
    });
  });

  it('Word: the lesson table among others, columns in another order, Shift+Enter in a cell', () => {
    const result = lessonOf(fixture('urok.docx'), 'urok.docx');
    // Rows are counted as the teacher sees them in the table, the heading row being the first.
    expect(codes(result)).toEqual(['3:stage_unknown', '5:not_ready', '6:block_unknown', '-:gap']);
    expect(result.notes.map((n) => n.detail)).toEqual([
      'Актуализация знаний',
      'match.pairs',
      'Ребус',
      'goal',
    ]);
    expect(result.doc?.stages.map((s) => [s.key, s.title, s.minutes, s.blocks.length])).toEqual([
      ['greeting', 'Организационный момент', 2, 2],
      ['practice', 'Закрепление', 20, 4],
      ['reflection', 'Рефлексия', 5, 1],
    ]);
    const practice = result.doc?.stages[1]?.blocks ?? [];
    expect(practice[0]).toMatchObject({
      task: {
        type: 'sort',
        groups: [
          { name: 'Буквы', items: ['А', 'Б', 'В'] },
          { name: 'Цифры', items: ['1', '2', '3'] },
        ],
      },
    });
    expect(practice[3]).toMatchObject({
      task: {
        type: 'spot',
        lines: [
          { text: 'Пробел ставит пропуск', wrong: false },
          { text: 'Enter стирает букву', wrong: true },
          { text: 'Shift делает букву большой', wrong: false },
        ],
      },
    });
    expect([result.blocks, result.ready]).toEqual([7, 6]);
  });
});

describe('over the API', () => {
  let t: TestApp;
  let cookie: string;

  beforeEach(async () => {
    t = await testApp();
    cookie = await loginTeacher(t.app);
  });
  afterEach(async () => {
    await t.close();
  });

  it('gives the template to a teacher, in both formats', async () => {
    const anon = await t.app.inject({ method: 'GET', url: '/api/lesson-template?format=xlsx' });
    expect(anon.statusCode).toBe(401);
    for (const [format, mime] of [
      ['xlsx', XLSX_MIME],
      ['docx', DOCX_MIME],
    ] as const) {
      const res = await t.app.inject({
        method: 'GET',
        url: `/api/lesson-template?format=${format}&lang=uz`,
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe(mime);
      expect(String(res.headers['content-disposition'])).toContain(`Dars-shabloni.${format}`);
      expect(lessonOf(new Uint8Array(res.rawPayload), `t.${format}`).blocks).toBe(12);
    }
    const bad = await t.app.inject({
      method: 'GET',
      url: '/api/lesson-template?format=pdf',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('reads a filled file with its lines, and makes the lesson with its stages and blocks', async () => {
    const parsed = await t.app.inject({
      method: 'POST',
      url: '/api/tables/parse?name=urok.docx&lines=1',
      headers: { cookie, 'content-type': 'application/octet-stream' },
      payload: Buffer.from(fixture('urok.docx')),
    });
    expect(parsed.statusCode).toBe(200);
    const { tables } = ParsedTablesSchema.parse(parsed.json());
    expect(tables).toHaveLength(2);
    const best = [...tables].sort((a, b) => templateScore(b.rows) - templateScore(a.rows))[0];
    const result = lessonFromRows(best?.rows ?? []);
    expect(result.blocks).toBe(7);

    const created = await t.app.inject({
      method: 'POST',
      url: '/api/authored-lessons',
      headers: { cookie },
      payload: { title: 'Клавиатура', grade: 3, doc: result.doc },
    });
    expect(created.statusCode).toBe(200);
    const lesson = AuthoredLessonSchema.parse(created.json());
    expect(lesson.doc.stages.map((s) => s.key)).toEqual(['greeting', 'practice', 'reflection']);

    // It plays: the unfinished pairs are a slide, the rest are what they were written as.
    const played = await t.app.inject({ method: 'GET', url: `/api/lessons/${lesson.id}` });
    const kinds = LessonSchema.parse(played.json()).screens.map((s) => s.kind);
    expect(kinds).toEqual(['slide', 'slide', 'task', 'slide', 'slide', 'task', 'poll']);
  });

  it('refuses a lesson document that is not one', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/authored-lessons',
      headers: { cookie },
      payload: { title: 'Плохой', grade: 3, doc: { stages: [] } },
    });
    expect(res.statusCode).toBe(400);
  });
});
