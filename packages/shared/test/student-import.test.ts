import { describe, expect, it } from 'vitest';
import { parseStudentTable } from '../src/index.js';

/** fix_bug F8: students of several classes from one table (ADR-032). */
describe('a table of students', () => {
  it('reads the template: class, surname, first name', () => {
    const { rows, problems } = parseStudentTable([
      ['Класс', 'Фамилия', 'Имя'],
      ['5А', 'Алиев', 'Тимур'],
      ['5 а', 'Каримова', 'Нилуфар'],
      ['', '', ''],
      ['5Б', 'Юсупов', 'Сардор'],
    ]);
    expect(problems).toEqual([]);
    expect(rows).toEqual([
      { className: '5А', lastName: 'Алиев', firstName: 'Тимур', line: 2 },
      { className: '5а', lastName: 'Каримова', firstName: 'Нилуфар', line: 3 },
      { className: '5Б', lastName: 'Юсупов', firstName: 'Сардор', line: 5 },
    ]);
  });

  it('reads one name column and a header in Uzbek, and drops the patronymic', () => {
    const { rows } = parseStudentTable([
      ['№', 'Sinf', 'Familiya va ism'],
      ['1', '7-B', 'Rahimov Jasur Akmalovich'],
    ]);
    expect(rows).toEqual([{ className: '7-B', lastName: 'Rahimov', firstName: 'Jasur', line: 2 }]);
  });

  it('finds the class without a header, after a number column', () => {
    const { rows } = parseStudentTable([['1', '6В', 'Ахмедов Али']]);
    expect(rows[0]).toMatchObject({ className: '6В', lastName: 'Ахмедов', firstName: 'Али' });
  });

  it('says what it could not read, row by row', () => {
    const { rows, problems } = parseStudentTable([
      ['Класс', 'ФИО'],
      ['', 'Без Класса'],
      ['Кружок', 'Иванов Иван'],
      ['5А', 'Одно'],
      ['5А', 'Алиев Тимур'],
      ['5-а', 'алиев тимур'],
    ]);
    expect(rows).toHaveLength(1);
    expect(problems.map((p) => [p.line, p.reason])).toEqual([
      [2, 'noClass'],
      [3, 'noParallel'],
      [4, 'name'],
      [6, 'duplicate'],
    ]);
  });
});
