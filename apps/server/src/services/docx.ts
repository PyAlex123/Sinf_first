import { strToU8, zipSync } from 'fflate';
import { xmlText } from './xlsx.js';

/**
 * The smallest Word document with one table (stage 11, T1): a heading, a few lines of text, a
 * bordered table on a landscape page. Enough for the lesson template a teacher fills in Word; no
 * library beyond the zip, as for the spreadsheet (`xlsx.ts`).
 */

export interface DocxTableSpec {
  title: string;
  /** Lines above the table. */
  intro: string[];
  /** The first row is the heading row. A cell's "\n" starts a new paragraph. */
  rows: string[][];
  /** Column widths as shares of the page, from the first column on. */
  widths: number[];
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** A landscape A4 page between its margins, in twentieths of a point. */
const PAGE = { width: 16838, height: 11906, margin: 850 };

const run = (text: string, bold: boolean, size: number): string =>
  `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlText(text)}</w:t></w:r>`;

const paragraph = (text: string, bold = false, size = 20): string =>
  `<w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${text ? run(text, bold, size) : ''}</w:p>`;

function cell(text: string, width: number, bold: boolean): string {
  const lines = text.split('\n');
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>` +
    (bold ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EFEB"/>' : '') +
    `</w:tcPr>${lines.map((line) => paragraph(line, bold)).join('')}</w:tc>`
  );
}

export function buildDocxTable(spec: DocxTableSpec): Uint8Array {
  const usable = PAGE.width - 2 * PAGE.margin;
  const total = spec.widths.reduce((sum, w) => sum + w, 0) || 1;
  const widths = spec.widths.map((w) => Math.round((usable * w) / total));
  const border = (side: string): string =>
    `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`;
  const table =
    `<w:tbl><w:tblPr><w:tblW w:w="${usable}" w:type="dxa"/><w:tblBorders>` +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('') +
    `</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>` +
    `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    spec.rows
      .map(
        (row, r) =>
          `<w:tr>${r === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}` +
          widths.map((w, c) => cell(row[c] ?? '', w, r === 0)).join('') +
          '</w:tr>',
      )
      .join('') +
    '</w:tbl>';
  const document =
    `${HEAD}<w:document xmlns:w="${W}"><w:body>` +
    paragraph(spec.title, true, 32) +
    spec.intro.map((line) => paragraph(line)).join('') +
    table +
    paragraph('') +
    `<w:sectPr><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}" w:orient="landscape"/>` +
    `<w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>` +
    '</w:body></w:document>';
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\
<Default Extension="xml" ContentType="application/xml"/>\
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\
</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PKG_REL}">\
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>\
</Relationships>`,
    'word/document.xml': document,
  };
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])),
    { level: 6 },
  );
}

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
