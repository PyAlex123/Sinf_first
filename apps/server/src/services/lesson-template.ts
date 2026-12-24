import { lessonTemplateRows, type TemplateLocale } from '@sinf/shared';
import { buildDocxTable, DOCX_MIME } from './docx.js';
import { buildXlsx, XLSX_MIME, type Cell } from './xlsx.js';

/**
 * The lesson template as a file to fill in (stage 11, T1; ADR-033): the same table for Excel and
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
    return {
      bytes: buildDocxTable({
        title: text.title,
        intro: text.intro,
        rows,
        widths: [10, 7, 11, 18, 30, 24],
      }),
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
