import { strToU8, zipSync } from 'fflate';
import { xmlText } from './xlsx.js';

/**
 * The smallest Word document Word opens without complaint (fix_bug F6, ADR-031): paragraphs of
 * plain and bold text, headings, and tables with borders. Like `xlsx.ts`, no library beyond the
 * zip: a lesson plan needs nothing more.
 */

export interface DocxRun {
  text: string;
  bold?: boolean;
}

export type DocxBlock =
  | {
      kind: 'p';
      runs: DocxRun[];
      /** `title` is large and centred; `heading` is a "Heading 2" Word knows as such. */
      style?: 'title' | 'heading';
    }
  | {
      kind: 'table';
      /** Widths in twentieths of a point; the first row is the header, repeated on every page. */
      widths: number[];
      rows: string[][];
    };

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** A run; a line break in the text stays a line break in Word. */
function runXml(run: DocxRun): string {
  const props = run.bold ? '<w:rPr><w:b/></w:rPr>' : '';
  const parts = run.text.split(/\r?\n/);
  const body = parts
    .map((part, i) => `${i > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlText(part)}</w:t>`)
    .join('');
  return `<w:r>${props}${body}</w:r>`;
}

function paragraphXml(runs: DocxRun[], style?: 'title' | 'heading'): string {
  const props =
    style === 'title'
      ? '<w:pPr><w:pStyle w:val="Title"/><w:jc w:val="center"/></w:pPr>'
      : style === 'heading'
        ? '<w:pPr><w:pStyle w:val="Heading2"/></w:pPr>'
        : '';
  return `<w:p>${props}${runs.map(runXml).join('')}</w:p>`;
}

const BORDER = '<w:top w:val="single" w:sz="4" w:space="0" w:color="808080"/>'
  .concat('<w:left w:val="single" w:sz="4" w:space="0" w:color="808080"/>')
  .concat('<w:bottom w:val="single" w:sz="4" w:space="0" w:color="808080"/>')
  .concat('<w:right w:val="single" w:sz="4" w:space="0" w:color="808080"/>')
  .concat('<w:insideH w:val="single" w:sz="4" w:space="0" w:color="808080"/>')
  .concat('<w:insideV w:val="single" w:sz="4" w:space="0" w:color="808080"/>');

function tableXml(widths: number[], rows: string[][]): string {
  const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const body = rows
    .map((row, r) => {
      const header = r === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : '';
      const cells = widths
        .map((w, c) => {
          const text = row[c] ?? '';
          return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${paragraphXml([{ text, bold: r === 0 }])}</w:tc>`;
        })
        .join('');
      return `<w:tr>${header}${cells}</w:tr>`;
    })
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${BORDER}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${body}</w:tbl>`;
}

const STYLES = `${HEAD}<w:styles xmlns:w="${W}">\
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>\
<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault>\
<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>\
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>\
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/>\
<w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>\
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/>\
<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>\
</w:styles>`;

/** The width between the margins, in twentieths of a point: what a table's columns add up to. */
export const DOCX_WIDTH = { portrait: 11906 - 2 * 1134, landscape: 16838 - 2 * 1134 } as const;

/**
 * A `.docx` file of these blocks, on A4 with 2 cm margins. `landscape` turns the page: a wide table
 * (the lesson template, stage 11) needs it.
 */
export function buildDocx(blocks: DocxBlock[], options: { landscape?: boolean } = {}): Uint8Array {
  const body = blocks
    .map((b) => (b.kind === 'p' ? paragraphXml(b.runs, b.style) : tableXml(b.widths, b.rows)))
    .join('');
  // A table must not be the last thing in a cell or a body: Word wants a paragraph after it.
  const section = `<w:p/><w:sectPr>${options.landscape ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>'}<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>`;
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\
<Default Extension="xml" ContentType="application/xml"/>\
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>\
</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PKG_REL}">\
<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>\
</Relationships>`,
    'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="${PKG_REL}">\
<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/>\
</Relationships>`,
    'word/styles.xml': STYLES,
    'word/document.xml': `${HEAD}<w:document xmlns:w="${W}" xmlns:r="${REL}"><w:body>${body}${section}</w:body></w:document>`,
  };
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])),
    { level: 6 },
  );
}

/** The MIME type browsers and Word expect for `.docx`. */
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
