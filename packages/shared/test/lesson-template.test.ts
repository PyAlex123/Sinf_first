import { describe, expect, it } from 'vitest';
import {
  authoredToLesson,
  lessonFromRows,
  LessonSchema,
  lessonTemplateRows,
  templateScore,
  type AuthoredBlock,
  type TemplateNote,
} from '../src/index.js';

/** Stage 11, T2: the rows of a filled template become a lesson and a list of notes. */

const HEAD = ['Этап', 'Минуты', 'Блок', 'Заголовок или вопрос', 'Содержание'];
const codes = (notes: TemplateNote[]): string[] => notes.map((n) => `${n.row ?? '-'}:${n.code}`);
const blocksOf = (rows: string[][]): AuthoredBlock[] =>
  lessonFromRows(rows).doc?.stages.flatMap((s) => s.blocks) ?? [];

describe('the template itself', () => {
  for (const locale of ['ru', 'uz'] as const) {
    it(`${locale}: makes a whole lesson with nothing to remark`, () => {
      const result = lessonFromRows(lessonTemplateRows(locale));
      expect(result.notes).toEqual([]);
      expect(result.blocks).toBe(12);
      expect(result.ready).toBe(12);
      const doc = result.doc;
      if (!doc) throw new Error('no lesson');
      expect(doc.stages.map((s) => [s.key, s.minutes, s.blocks.length])).toEqual([
        ['goal', 3, 1],
        ['theory', 10, 2],
        ['practice', 20, 5],
        ['reflection', 7, 3],
        ['summary', 5, 1],
      ]);
      expect(doc.stages.flatMap((s) => s.blocks.map((b) => b.kind))).toEqual([
        'slide',
        'slide',
        'question',
        'task',
        'task',
        'task',
        'task',
        'task',
        'poll',
        'poll',
        'poll',
        'slide',
      ]);
      // And the lesson plays: the author's format takes it.
      const lesson = LessonSchema.parse(
        authoredToLesson({ id: `u-${'a'.repeat(32)}`, title: 'Урок', topic: '', doc }),
      );
      expect(lesson.screens.filter((s) => s.kind === 'task')).toHaveLength(5);
      expect(lesson.screens.filter((s) => s.kind === 'poll')).toHaveLength(3);
    });
  }

  it('reads each kind of block as it is written', () => {
    const blocks = blocksOf(lessonTemplateRows('ru'));
    expect(blocks[0]).toMatchObject({
      kind: 'slide',
      title: 'Цель урока',
      text: '',
      bullets: ['Узнаем, зачем нужны клавиши Enter и Shift', 'Научимся печатать большую букву'],
    });
    expect(blocks[1]).toMatchObject({
      kind: 'slide',
      text: 'Enter начинает новую строку.\nЭто самая большая клавиша справа.',
      bullets: [],
    });
    expect(blocks[2]).toMatchObject({
      kind: 'question',
      mode: 'single',
      options: [
        { text: 'Пробел', correct: false },
        { text: 'Enter', correct: true },
        { text: 'Shift', correct: false },
      ],
    });
    expect(blocks[3]).toMatchObject({
      prompt: 'Соедини клавишу и её дело',
      task: { type: 'match', pairs: [{ left: 'Enter', right: 'новая строка' }, {}, {}] },
    });
    expect(blocks[4]).toMatchObject({
      task: {
        type: 'sort',
        groups: [
          { name: 'Ввод', items: ['мышь', 'клавиатура'] },
          { name: 'Вывод', items: ['монитор', 'принтер'] },
        ],
      },
    });
    expect(blocks[5]).toMatchObject({
      task: {
        type: 'gap',
        text: 'Большую букву пишут с клавишей [Shift].',
        extra: ['Alt', 'Tab'],
      },
    });
    expect(blocks[6]).toMatchObject({
      task: { type: 'order', steps: ['Открой Блокнот', 'Поставь курсор', 'Напечатай слово'] },
    });
    expect(blocks[7]).toMatchObject({
      task: {
        type: 'spot',
        lines: [
          { text: 'Пробел ставит пропуск', wrong: false },
          { text: 'Enter стирает букву', wrong: true },
          { text: 'Shift делает букву большой', wrong: false },
        ],
      },
    });
    expect(blocks.slice(8, 11)).toMatchObject([
      { kind: 'poll', mode: 'light', text: '' },
      { kind: 'poll', mode: 'sentence', text: 'Сегодня я узнал…' },
      { kind: 'poll', mode: 'cloud', text: '' },
    ]);
  });
});

describe('a table filled by hand', () => {
  it('finds the columns by their headings, in any order, under a title row', () => {
    const result = lessonFromRows([
      ['Технологическая карта урока', '', '', ''],
      ['Содержание', 'Вид блока', 'Этап урока', 'Время, мин'],
      ['Мышь двигает курсор.', 'слайд', 'Объяснение нового материала', '12 мин'],
      ['Включи; Открой; Нарисуй', 'расставь по порядку', 'Закрепление', '25'],
    ]);
    expect(result.doc?.stages.map((s) => [s.key, s.minutes, s.title])).toEqual([
      ['theory', 12, 'Объяснение нового материала'],
      ['practice', 25, 'Закрепление'],
    ]);
    expect(result.doc?.stages[1]?.blocks[0]).toMatchObject({
      task: { type: 'order', steps: ['Включи', 'Открой', 'Нарисуй'] },
    });
    // No goal and no reflection: hints, not mistakes.
    expect(codes(result.notes)).toEqual(['-:gap', '-:gap']);
    expect(result.notes.map((n) => [n.level, n.detail])).toEqual([
      ['info', 'goal'],
      ['info', 'reflection'],
    ]);
  });

  it('without a heading row takes the columns in the template’s order, and says so', () => {
    const result = lessonFromRows([
      ['Теория', '10', 'Слайд', 'Мышь', 'Двигает курсор'],
      ['', '', 'Вопрос', 'Сколько кнопок у мыши?', '=две; Ответ: 2'],
    ]);
    expect(result.blocks).toBe(2);
    expect(result.notes[0]).toMatchObject({ code: 'no_header', row: null });
    expect(result.doc?.stages[0]?.blocks[1]).toMatchObject({
      mode: 'input',
      options: [],
      answers: ['две', '2'],
    });
  });

  it('says which row it could not read, and still makes the lesson', () => {
    const result = lessonFromRows([
      HEAD,
      ['Разминка', 'долго', 'Слайд', 'Привет', ''],
      ['Теория', '10', 'Кроссворд', 'Слова', 'мышь'],
      ['Практика', '20', 'Пары', '', 'Enter = строка\nпросто строка'],
      ['', '', 'Группы', '', 'Ввод: мышь'],
      ['Теория', '', 'Слайд', 'Ещё теория', ''],
    ]);
    expect(codes(result.notes)).toEqual([
      '2:stage_unknown',
      '2:minutes_bad',
      '3:block_unknown',
      '4:line_skipped',
      '4:not_ready',
      '5:not_ready',
      '6:stage_again',
      '-:gap',
      '-:gap',
    ]);
    expect(result.notes.find((n) => n.code === 'not_ready')?.detail).toBe('match.pairs');
    expect(result.blocks).toBe(5);
    expect(result.ready).toBe(3);
    // The unknown stage's slide went to the theory; the later theory slide joined it.
    expect(result.doc?.stages.map((s) => [s.key, s.blocks.length])).toEqual([
      ['theory', 3],
      ['practice', 2],
    ]);
  });

  it('cuts what is too long and too many, and says so', () => {
    const result = lessonFromRows([
      HEAD,
      ['Теория', '10', 'Слайд', 'Я'.repeat(200), ''],
      ['Практика', '', 'Порядок', '', Array.from({ length: 10 }, (_, i) => `шаг ${i}`).join('\n')],
    ]);
    expect(codes(result.notes).slice(0, 2)).toEqual(['2:cut', '3:too_many']);
    const [slide, order] = result.doc?.stages.flatMap((s) => s.blocks) ?? [];
    expect(slide?.kind === 'slide' && slide.title).toHaveLength(120);
    expect(order?.kind === 'task' && order.task.type === 'order' && order.task.steps).toHaveLength(
      8,
    );
  });

  it('keeps a lesson within its ninety minutes', () => {
    const result = lessonFromRows([
      HEAD,
      ['Теория', '60', 'Слайд', 'а', ''],
      ['Практика', '60', 'Слайд', 'б', ''],
    ]);
    expect(result.notes.some((n) => n.code === 'minutes_over')).toBe(true);
    expect(result.doc?.stages.map((s) => s.minutes)).toEqual([10, 20]);
  });

  it('an empty table is not a lesson', () => {
    expect(lessonFromRows([])).toMatchObject({ doc: null, notes: [{ code: 'empty' }] });
    expect(lessonFromRows([HEAD])).toMatchObject({ doc: null, notes: [{ code: 'empty' }] });
  });

  it('understands the other ways teachers write', () => {
    const blocks = blocksOf([
      HEAD,
      ['Практика', '20', 'Тест', 'Что выводит?', '+монитор\n+принтер\nмышь'],
      ['', '', 'Соедини', '', 'Кошка — животное\nБерёза → дерево'],
      ['', '', 'Найди ошибку', '', 'Мышь указывает\nМонитор печатает (неверно)'],
      ['', '', 'Порядок', '', '1. Включи\n2) Открой'],
      ['Рефлексия', '5', 'Настроение', '', 'С каким настроением уходим?'],
    ]);
    expect(blocks[0]).toMatchObject({ kind: 'question', mode: 'multi' });
    expect(blocks[1]).toMatchObject({
      task: {
        pairs: [
          { left: 'Кошка', right: 'животное' },
          { left: 'Берёза', right: 'дерево' },
        ],
      },
    });
    expect(blocks[2]).toMatchObject({
      task: {
        lines: [
          { text: 'Мышь указывает', wrong: false },
          { text: 'Монитор печатает', wrong: true },
        ],
      },
    });
    expect(blocks[3]).toMatchObject({ task: { steps: ['Включи', 'Открой'] } });
    expect(blocks[4]).toMatchObject({ mode: 'mood', text: 'С каким настроением уходим?' });
  });
});

describe('marks that are safe to type in Excel', () => {
  it('the template begins no cell with a sign Excel takes for a formula', () => {
    for (const locale of ['ru', 'uz'] as const) {
      for (const row of lessonTemplateRows(locale).slice(1)) {
        // The last column is the hint: the teacher does not type it.
        for (const cell of row.slice(0, -1)) expect(cell).not.toMatch(/^[=+\-@]/);
      }
    }
  });
});

describe('choosing the table of a file', () => {
  it('prefers the one with the headings and the blocks', () => {
    const cover = [['Школа № 5'], ['Учитель: Иванова']];
    expect(templateScore(lessonTemplateRows('ru'))).toBeGreaterThan(templateScore(cover));
    expect(templateScore(lessonTemplateRows('uz'))).toBeGreaterThan(1000);
  });
});
