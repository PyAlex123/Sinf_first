import { describe, expect, it } from 'vitest';
import { adviceForPlatform } from '../../src/import/advice.js';

describe('adviceForPlatform', () => {
  it('leaves out what is about the author’s html files', () => {
    for (const item of [
      'Файл «5_klass_3_chetvert.html» на каждом ПК.',
      'Файл <b>2_klass_2_chetvert.html</b> лежит на рабочем столе каждого ПК.',
      'Детский файл открыт на уроке 9.',
      'Детский файл в Chrome.',
      'Детский файл открыт в браузере на каждом ПК.',
      'Детский файл открыть в Chrome на каждом ПК, интернет не нужен.',
      'Детский файл открыт на каждом ПК: редактор внутри него, интернет не нужен.',
    ]) {
      expect(adviceForPlatform(item), item).toEqual([]);
    }
  });

  it('keeps the rest, also of a line that begins with the file', () => {
    expect(adviceForPlatform('Файл Letter.docx в папке класса.')).toEqual([
      'Файл Letter.docx в папке класса.',
    ]);
    expect(adviceForPlatform('Детский файл открыт на уроке 9, лист учёта, Word.')).toEqual([
      'Лист учёта, Word.',
    ]);
  });
});
