import { describe, expect, it } from 'vitest';
import {
  guessKtpMapping,
  ktpChangesOver,
  ktpDateText,
  ktpDueDate,
  ktpMappingKnown,
  ktpPlanned,
  ktpSchedule,
  ktpTopicLines,
  mapKtpRows,
  suggestLesson,
} from '../src/index.js';

/** W10: the column wizard of the KTP import. */

const excel = [
  ['Календарно-тематический план. Информатика, 5 класс', '', '', '', '', ''],
  ['№', 'Тема урока', 'Кол-во часов', 'Неделя', 'Дата', 'Примечание'],
  ['1', 'Техника безопасности', '1', '1', '03.09.2026', ''],
  ['I четверть', '', '', '', '', ''],
  ['2', 'Клавиатура', 'один', '1', '05.09.2026', 'практика'],
  ['3', '', '', '', '', ''],
];

describe('the column wizard', () => {
  it('finds the header under a title row, and each column by its words', () => {
    expect(guessKtpMapping(excel)).toEqual({
      header: 1,
      mapping: { number: 0, topic: 1, hours: 2, weekOrDate: 4, note: 5 },
    });
    expect(guessKtpMapping([['T/r', 'Mavzu', 'Soat', 'Sana', 'Izoh']]).mapping).toEqual({
      number: 0,
      topic: 1,
      hours: 2,
      weekOrDate: 3,
      note: 4,
    });
  });

  it('turns rows into KTP rows, skipping sections and empty topics, keeping odd hours visible', () => {
    const { header, mapping } = guessKtpMapping(excel);
    const preview = mapKtpRows(excel, header, mapping);
    expect(preview.map((p) => [p.line, p.problem, p.row?.topic ?? null])).toEqual([
      [3, null, 'Техника безопасности'],
      [4, 'section', null],
      [5, 'bad_hours', 'Клавиатура'],
      [6, 'no_topic', null],
    ]);
    expect(preview[2]?.row).toMatchObject({
      hours: null,
      note: 'практика',
      weekOrDate: '05.09.2026',
    });
  });

  it('without any header, takes the widest column as the topic', () => {
    const rows = [
      ['1', 'Компьютер и его устройства: мышь'],
      ['2', 'Клавиатура'],
    ];
    const guess = guessKtpMapping(rows);
    expect(guess.header).toBe(-1);
    expect(guess.mapping.topic).toBe(1);
    expect(mapKtpRows(rows, guess.header, guess.mapping)).toHaveLength(2);
  });
});

describe('a file that needs no column choices (fix_bug F2)', () => {
  it('is known when every named column is taken', () => {
    const rows = [
      ['№', 'Тема урока', 'Часы', 'Неделя / дата', 'Примечание'],
      ['1', 'Компьютер', '1', '05.09', ''],
    ];
    const { header, mapping } = guessKtpMapping(rows);
    expect(ktpMappingKnown(rows, header, mapping)).toBe(true);
  });

  it('is not known when a column is left over, or there is no header', () => {
    // «Неделя» stays without a field: the date column won it.
    const { header, mapping } = guessKtpMapping(excel);
    expect(ktpMappingKnown(excel, header, mapping)).toBe(false);
    const bare = [['1', 'Компьютер']];
    const guess = guessKtpMapping(bare);
    expect(ktpMappingKnown(bare, guess.header, guess.mapping)).toBe(false);
  });
});

describe('where the class is by the plan', () => {
  const today = new Date(Date.UTC(2026, 9, 1)); // 1 October 2026

  it('reads dates with and without a year, and week numbers from 1 September', () => {
    expect(ktpDueDate('03.09.2026', today)?.toISOString().slice(0, 10)).toBe('2026-09-03');
    expect(ktpDueDate('3.9.26', today)?.toISOString().slice(0, 10)).toBe('2026-09-03');
    // Without a year: autumn of this school year, spring of the next calendar year.
    expect(ktpDueDate('15.01', today)?.toISOString().slice(0, 10)).toBe('2027-01-15');
    expect(ktpDueDate('15.10', today)?.toISOString().slice(0, 10)).toBe('2026-10-15');
    // 1 September 2026 is a Tuesday: the first week starts on Monday 31 August.
    expect(ktpDueDate('1', today)?.toISOString().slice(0, 10)).toBe('2026-08-31');
    expect(ktpDueDate('5-я', today)?.toISOString().slice(0, 10)).toBe('2026-09-28');
    expect(ktpDueDate('сентябрь', today)).toBeNull();
  });

  it('counts the topics due by today; a row without a date goes with the next', () => {
    const rows = ['03.09', '', '17.09', '01.10', '08.10'].map((weekOrDate) => ({ weekOrDate }));
    expect(ktpPlanned(rows, today)).toBe(4);
    expect(ktpPlanned([{ weekOrDate: '' }], today)).toBeNull();
  });
});

describe('a lesson for a topic', () => {
  const lessons = [
    { id: 'a', title: 'Клавиатура и мышь' },
    { id: 'b', title: 'Текстовый редактор Word' },
    { id: 'c', title: 'Рисуем в Paint' },
  ];

  it('suggests the lesson sharing most words, folding case and endings', () => {
    expect(suggestLesson('Устройства ввода: клавиатура и мышь', lessons)?.id).toBe('a');
    expect(suggestLesson('Текстовый редактор WORD', lessons)?.id).toBe('b');
  });

  it('suggests nothing when little is shared', () => {
    expect(suggestLesson('Техника безопасности', lessons)).toBeNull();
    expect(suggestLesson('Файлы и папки на компьютере', lessons)).toBeNull();
  });

  it('tells when the changes are over what the school allows', () => {
    expect(ktpChangesOver({ base: 10, changed: 3, allowedPercent: 30 })).toBe(false);
    expect(ktpChangesOver({ base: 10, changed: 4, allowedPercent: 30 })).toBe(true);
  });
});

describe('a KTP from scratch (fix_bug F3)', () => {
  it('puts lessons on the chosen days, around the holidays', () => {
    // 1 September 2026 is a Tuesday; lessons on Tuesdays and Thursdays.
    expect(ktpSchedule('2026-09-01', [2, 4], 4)).toEqual([
      '2026-09-01',
      '2026-09-03',
      '2026-09-08',
      '2026-09-10',
    ]);
    expect(
      ktpSchedule('2026-09-01', [2, 4], 3, [{ from: '2026-09-02', to: '2026-09-08' }]),
    ).toEqual(['2026-09-01', '2026-09-10', '2026-09-15']);
    expect(ktpSchedule('2026-09-01', [], 3)).toEqual([]);
    expect(ktpSchedule('not a date', [1], 3)).toEqual([]);
  });

  it('writes a date as KTP files do', () => {
    expect(ktpDateText('2026-09-05')).toBe('05.09.2026');
  });

  it('reads topics pasted from a list or a table', () => {
    expect(
      ktpTopicLines('1. Компьютер\n\n2) Мышь\r\n3\tКлавиатура\t1\t05.09\n  Без номера  '),
    ).toEqual(['Компьютер', 'Мышь', 'Клавиатура', 'Без номера']);
  });
});
