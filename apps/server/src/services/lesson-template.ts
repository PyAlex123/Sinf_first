import { lessonTemplateRows, type TemplateLocale } from '@sinf/shared';
import { buildDocx, DOCX_MIME, DOCX_WIDTH } from './docx.js';
import { buildXlsx, XLSX_MIME, type Cell } from './xlsx.js';

/**
 * The lesson template as a file to fill in (stage 11, T1; ADR-035): the same table for Excel and
 * for Word — a heading row and a small lesson with a block of every kind, to write over.
 */

const TEXT: Record<
  TemplateLocale,
  { title: string; intro: string[]; sheet: string; file: string }
> = {
  ru: {
    title: 'Шаблон урока',
    intro: [
      'Одна строка таблицы — один блок урока. Строки ниже — пример: замените их своими.',
      'Строки можно добавлять и удалять. Заголовки колонок менять не нужно.',
    ],
    sheet: 'Урок',
    file: 'Shablon-uroka',
  },
  uz: {
    title: 'Dars shabloni',
    intro: [
      'Jadvalning bir qatori — darsning bitta bloki. Quyidagi qatorlar — namuna: o‘zingiznikiga almashtiring.',
      'Qator qo‘shish va o‘chirish mumkin. Ustun sarlavhalarini o‘zgartirmang.',
    ],
    sheet: 'Dars',
    file: 'Dars-shabloni',
  },
};

export type TemplateFormat = 'xlsx' | 'docx';

export function lessonTemplateFile(
  format: TemplateFormat,
  locale: TemplateLocale,
): { bytes: Uint8Array; mime: string; name: string } {
  const text = TEXT[locale];
  const rows = lessonTemplateRows(locale);
  if (format === 'docx') {
    // The same writer as the lesson plan's (fix_bug F6): a title, two lines, the table.
    const shares = [10, 7, 11, 18, 30, 24];
    const widths = shares.map((share) => Math.round((DOCX_WIDTH.landscape * share) / 100));
    return {
      bytes: buildDocx(
        [
          { kind: 'p', runs: [{ text: text.title }], style: 'title' },
          ...text.intro.map((line) => ({ kind: 'p' as const, runs: [{ text: line }] })),
          { kind: 'table', widths, rows },
        ],
        { landscape: true },
      ),
      mime: DOCX_MIME,
      name: `${text.file}.docx`,
    };
  }
  const sheet: Cell[][] = rows.map((row, r) =>
    row.map((value, c): Cell => {
      if (r === 0) return { value, style: 'bold' };
      // The hints are grey and wrap; numbers stay numbers.
      if (c === row.length - 1) return { value, style: 'muted' };
      // Lines inside a cell show only when the cell wraps; everything sits at the top of its row.
      return { value: c === 1 && value ? Number(value) : value, style: 'wrap' };
    }),
  );
  return {
    bytes: buildXlsx({
      name: text.sheet,
      rows: sheet,
      widths: [14, 9, 16, 34, 52, 60],
      freeze: { rows: 1, cols: 1 },
    }),
    mime: XLSX_MIME,
    name: `${text.file}.xlsx`,
  };
}
