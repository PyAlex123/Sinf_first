import {
  AuthoredLessonDocSchema,
  defaultStage,
  lessonGaps,
  MAX_LESSON_MINUTES,
  newBlockId,
  pollProblem,
  questionProblem,
  type AuthoredBlock,
  type AuthoredLessonDoc,
  type AuthoredStage,
  type LessonGap,
} from './authored.js';
import { STAGE_KEYS, type StageKey } from './lesson.js';
import type { PollMode } from './polls.js';
import { TASK_LIMITS, taskProblem, type TaskType } from './tasks.js';

/**
 * A lesson from a table (stage 11, T1–T2; ADR-035): the teacher fills a template in Word or Excel —
 * one row is one block — and the platform makes the lesson of it.
 *
 * `lessonFromRows` is a pure function from the rows of the table, as text, to the lesson's document
 * and a list of notes: what was not understood, what was cut, what is not finished. Nothing is
 * refused for a small thing: a row that cannot be read as written becomes a slide, and the note
 * says which row and why. The teacher sees the notes before the lesson is made.
 *
 * The columns are found by the words of their headings, in Russian, Uzbek or English, in any
 * order; other columns (the template's own "how to fill" one) are left alone.
 */

// ---------- words

/** Apostrophes of Uzbek are typed in four ways; text is compared without case and with one. */
const norm = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[‘’ʻʼ`´]/g, "'")
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();

type Column = 'stage' | 'minutes' | 'block' | 'title' | 'content';
const COLUMNS: Column[] = ['stage', 'minutes', 'block', 'title', 'content'];

const COLUMN_WORDS: Record<Column, string[]> = {
  stage: ['этап', 'bosqich', 'stage'],
  minutes: ['мин', 'время', 'daqiqa', 'vaqt', 'min', 'time'],
  block: ['блок', 'вид', 'тип', 'blok', 'tur', 'block', 'kind', 'type'],
  title: ['заголов', 'вопрос', 'назван', 'sarlavha', 'savol', 'title', 'question'],
  content: ['содержан', 'текст', 'mazmun', 'matn', 'content', 'text'],
};

const STAGE_WORDS: Record<StageKey, string[]> = {
  greeting: ['приветств', 'орг', 'salomlash', 'tashkiliy', 'greet'],
  goal: ['цел', 'maqsad', 'goal'],
  // Not the bare «нов»: «основной этап» has it inside.
  theory: ['теор', 'нового', 'новый', 'новая', 'новой', 'объясн', 'nazariy', 'yangi', 'theory'],
  practice: ['практ', 'закрепл', 'amaliy', 'mustahkam', 'practice'],
  reflection: ['рефлекс', 'викторин', 'refleks', 'viktorina', 'reflection', 'quiz'],
  summary: ['итог', 'домашн', 'yakun', 'xulosa', 'uyga', 'summary'],
};

export type TemplateBlock = 'slide' | 'question' | TaskType | PollMode;

/** In the order they are tried: "Закончи предложение" before the English "gap". */
const BLOCK_WORDS: [TemplateBlock, string[]][] = [
  ['sentence', ['предлож', 'законч', 'gapni', 'tugat', 'sentence']],
  ['cloud', ['облак', 'bulut', 'cloud']],
  ['light', ['светофор', 'svetofor', 'light']],
  ['mood', ['настроен', 'смайл', 'kayfiyat', 'mood']],
  ['spot', ['ошибк', 'xato', 'mistake', 'spot']],
  ['match', ['пар', 'соедин', 'juft', 'pair', 'match']],
  ['sort', ['групп', 'сортир', 'guruh', 'group', 'sort']],
  ['gap', ['пропус', 'пропущ', 'встав', 'tushir', "bo'sh", 'gap']],
  ['order', ['поряд', 'последов', 'tartib', 'order']],
  ['question', ['вопрос', 'тест', 'savol', 'test', 'question']],
  ['slide', ['слайд', 'slayd', 'slide']],
];

const wordOf = <K extends string>(text: string, words: [K, string[]][]): K | null => {
  const n = norm(text);
  if (!n) return null;
  return words.find(([, stems]) => stems.some((stem) => n.includes(stem)))?.[0] ?? null;
};

const stageOf = (text: string): StageKey | null =>
  wordOf(
    text,
    STAGE_KEYS.map((key): [StageKey, string[]] => [key, STAGE_WORDS[key]]),
  );

// ---------- notes

export type TemplateNoteCode =
  /** Nothing to make a lesson of. */
  | 'empty'
  /** No heading row was found: the columns are taken in the template's order. */
  | 'no_header'
  /** The stage's name is not one of the six: the block stays in the stage above. */
  | 'stage_unknown'
  /** A stage came again after a later one: its blocks join the first. */
  | 'stage_again'
  /** The block's kind is not known: it is made a slide. */
  | 'block_unknown'
  /** Minutes are not a number from 1 to 90: the stage keeps its usual time. */
  | 'minutes_bad'
  /** The lesson is longer than it may be: the stages keep their usual times. */
  | 'minutes_over'
  /** A line of the content could not be read as this block needs it. */
  | 'line_skipped'
  /** A text was longer than the block takes and was cut. */
  | 'cut'
  /** More lines than the block takes: the rest is left out. */
  | 'too_many'
  /** The block is made, but not finished: the class would see a slide in its place. */
  | 'not_ready'
  /** The lesson has no goal, nothing to consolidate with, or no reflection. */
  | 'gap';

export interface TemplateNote {
  code: TemplateNoteCode;
  /** `error`: the lesson cannot be made; `warn`: made, look at this; `info`: a hint. */
  level: 'error' | 'warn' | 'info';
  /** The row of the table, counted from 1 as the teacher sees it; null for the whole lesson. */
  row: number | null;
  /** What the note is about: the cell's words, a block's kind, what is missing. */
  detail: string;
}

export interface TemplateResult {
  /** The lesson; null when there is nothing to make it of. */
  doc: AuthoredLessonDoc | null;
  notes: TemplateNote[];
  /** Blocks made, and how many of them are ready for the class. */
  blocks: number;
  ready: number;
}

// ---------- content

/** The lines of a cell; a cell typed in one line may separate them with ";". */
function linesOf(content: string): string[] {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 1 && lines[0]?.includes(';')) {
    return lines[0]
      .split(';')
      .map((l) => l.trim())
      .filter(Boolean);
  }
  return lines;
}

/** The usual time of each stage: 45 minutes when a lesson has all six. */
export const STAGE_MINUTES: Record<StageKey, number> = {
  greeting: 2,
  goal: 3,
  theory: 10,
  practice: 20,
  reflection: 7,
  summary: 3,
};

interface Builder {
  notes: TemplateNote[];
  row: number;
}

function note(
  b: Builder,
  code: TemplateNoteCode,
  detail: string,
  level: TemplateNote['level'] = 'warn',
): void {
  b.notes.push({ code, level, row: b.row, detail });
}

/** A text no longer than the block takes; a cut one is noted once per block. */
function fit(b: Builder, value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  note(b, 'cut', text.slice(0, 40));
  return text.slice(0, max).trim();
}

/** At most `max` of the lines; the rest is noted. */
function few<T>(b: Builder, items: T[], max: number): T[] {
  if (items.length <= max) return items;
  note(b, 'too_many', String(max));
  return items.slice(0, max);
}

function slideBlock(b: Builder, title: string, content: string): AuthoredBlock {
  const bullets: string[] = [];
  const text: string[] = [];
  for (const line of content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)) {
    const bullet = /^[-–—•*]\s*(.+)$/.exec(line);
    if (bullet?.[1]) bullets.push(bullet[1]);
    else text.push(line);
  }
  return {
    id: newBlockId(),
    kind: 'slide',
    title: fit(b, title, 120),
    text: fit(b, text.join('\n'), 1500),
    bullets: few(b, bullets, 12).map((line) => fit(b, line, 200)),
    image: null,
  };
}

function questionBlock(b: Builder, title: string, content: string): AuthoredBlock {
  const options: { text: string; correct: boolean }[] = [];
  const answers: string[] = [];
  for (const line of linesOf(content)) {
    // «Ответ: слово» is the way that is safe to type in Excel, where "=" starts a formula.
    const typed = /^(?:=|(?:ответ|javob|answer)\s*:)\s*(.+)$/i.exec(line);
    if (typed?.[1]) {
      answers.push(typed[1]);
      continue;
    }
    const right = /^[+*✓✔]\s*(.+)$/.exec(line);
    options.push({ text: (right?.[1] ?? line).trim(), correct: right !== null });
  }
  const typedOnly = answers.length > 0 && options.length === 0;
  const kept = few(b, options, 6).map((o) => ({ text: fit(b, o.text, 120), correct: o.correct }));
  return {
    id: newBlockId(),
    kind: 'question',
    text: fit(b, title, 300),
    mode: typedOnly ? 'input' : kept.filter((o) => o.correct).length > 1 ? 'multi' : 'single',
    options: typedOnly ? [] : kept,
    answers: few(b, answers, 10).map((a) => fit(b, a, 60)),
  };
}

/** "left = right": the sign may be "=", a dash between spaces, or an arrow. */
const PAIR = /^(.+?)\s*(?:=|->|→|\s[—–-]\s)\s*(.+)$/;

function taskBlock(b: Builder, type: TaskType, title: string, content: string): AuthoredBlock {
  const prompt = fit(b, title, 200);
  const id = newBlockId();
  switch (type) {
    case 'match': {
      const pairs: { left: string; right: string }[] = [];
      for (const line of linesOf(content)) {
        const m = PAIR.exec(line);
        if (m?.[1] && m[2]) pairs.push({ left: fit(b, m[1], 60), right: fit(b, m[2], 60) });
        else note(b, 'line_skipped', line.slice(0, 60));
      }
      return {
        id,
        kind: 'task',
        prompt,
        task: { type, pairs: few(b, pairs, TASK_LIMITS.pairs) },
      };
    }
    case 'sort': {
      const groups: { name: string; items: string[] }[] = [];
      for (const line of content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)) {
        const at = line.indexOf(':');
        if (at <= 0) {
          note(b, 'line_skipped', line.slice(0, 60));
          continue;
        }
        const items = line
          .slice(at + 1)
          .split(/[,;]/)
          .map((item) => item.trim())
          .filter(Boolean);
        groups.push({
          name: fit(b, line.slice(0, at), 40),
          items: few(b, items, TASK_LIMITS.groupItems).map((item) => fit(b, item, 40)),
        });
      }
      return {
        id,
        kind: 'task',
        prompt,
        task: { type, groups: few(b, groups, TASK_LIMITS.groups) },
      };
    }
    case 'gap': {
      const text: string[] = [];
      let extra: string[] = [];
      for (const line of content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)) {
        const more = /^(?:лишн\S*|ortiqcha\S*|extra)\s*:\s*(.*)$/i.exec(line);
        if (more) {
          extra = (more[1] ?? '')
            .split(/[,;]/)
            .map((word) => word.trim())
            .filter(Boolean);
        } else text.push(line);
      }
      return {
        id,
        kind: 'task',
        prompt,
        task: {
          type,
          text: fit(b, text.join(' '), 600),
          extra: few(b, extra, TASK_LIMITS.extra).map((word) => fit(b, word, 30)),
        },
      };
    }
    case 'order': {
      // "1. Включи" and "2) Открой" are steps without their numbers.
      const steps = linesOf(content).map((line) => line.replace(/^\d+\s*[.)]\s*/, ''));
      return {
        id,
        kind: 'task',
        prompt,
        task: { type, steps: few(b, steps, TASK_LIMITS.steps).map((s) => fit(b, s, 80)) },
      };
    }
    case 'spot': {
      const lines = linesOf(content).map((line) => {
        const marked = /^[!✗✘×]\s*(.+)$/.exec(line);
        const said = /^(.+?)\s*\((?:неверно|ошибка|noto'g'ri|xato|wrong)\)$/i.exec(norm(line))
          ? line.replace(/\s*\([^()]*\)\s*$/, '')
          : null;
        return {
          text: fit(b, marked?.[1] ?? said ?? line, 120),
          wrong: marked !== null || said !== null,
        };
      });
      return { id, kind: 'task', prompt, task: { type, lines: few(b, lines, TASK_LIMITS.lines) } };
    }
  }
}

function blockOf(b: Builder, kind: TemplateBlock, title: string, content: string): AuthoredBlock {
  switch (kind) {
    case 'slide':
      return slideBlock(b, title, content);
    case 'question':
      return questionBlock(b, title, content);
    case 'light':
    case 'mood':
    case 'sentence':
    case 'cloud':
      return {
        id: newBlockId(),
        kind: 'poll',
        mode: kind,
        // The question may stand in either cell.
        text: fit(b, title || (linesOf(content)[0] ?? ''), 200),
      };
    default:
      return taskBlock(b, kind, title, content);
  }
}

/**
 * A block from a title and lines of text, read by the template's rules — for other sources than a
 * table (a slide of a presentation, stage 11, P1). What cannot be read is simply left out.
 */
export function blockFromText(kind: TemplateBlock, title: string, content: string): AuthoredBlock {
  return blockOf({ notes: [], row: 0 }, kind, title, content);
}

/** "left = right", "left — right", "left → right": the two sides of a line, or null. */
export function pairOf(line: string): { left: string; right: string } | null {
  const m = PAIR.exec(line.trim());
  return m?.[1] && m[2] ? { left: m[1].trim(), right: m[2].trim() } : null;
}

/** Why a block is not ready for the class; null when it is. A slide always is. */
export function blockProblem(block: AuthoredBlock): string | null {
  return problemOf(block);
}

/** Why a block is not ready for the class; null when it is. A slide always is. */
function problemOf(block: AuthoredBlock): string | null {
  switch (block.kind) {
    case 'slide':
      return null;
    case 'question':
      return questionProblem(block);
    case 'task':
      return taskProblem(block.task);
    case 'poll':
      return pollProblem(block);
  }
}

// ---------- the table

interface Layout {
  /** The first row of blocks. */
  from: number;
  columns: Record<Column, number>;
  found: boolean;
}

/** Where the columns are: by the heading row, or in the template's order. */
function layoutOf(rows: readonly string[][]): Layout {
  for (let r = 0; r < Math.min(rows.length, 12); r++) {
    const columns: Partial<Record<Column, number>> = {};
    (rows[r] ?? []).forEach((cell, c) => {
      const n = norm(cell);
      if (!n || n.length > 60) return;
      const kind = COLUMNS.find(
        (k) => columns[k] === undefined && COLUMN_WORDS[k].some((w) => n.includes(w)),
      );
      if (kind) columns[kind] = c;
    });
    if (columns.block !== undefined && (columns.content ?? columns.title) !== undefined) {
      return {
        from: r + 1,
        found: true,
        columns: {
          stage: columns.stage ?? -1,
          minutes: columns.minutes ?? -1,
          block: columns.block,
          title: columns.title ?? -1,
          content: columns.content ?? -1,
        },
      };
    }
  }
  return {
    from: 0,
    found: false,
    columns: { stage: 0, minutes: 1, block: 2, title: 3, content: 4 },
  };
}

/** How well a table looks like a lesson template: the one to take when a file has several. */
export function templateScore(rows: readonly string[][]): number {
  const layout = layoutOf(rows);
  const blocks = rows
    .slice(layout.from)
    .filter((row) => wordOf(row[layout.columns.block] ?? '', BLOCK_WORDS) !== null).length;
  return (layout.found ? 1000 : 0) + blocks;
}

/**
 * The lesson of a filled template. `rows` are the table's rows as text, cells' lines kept apart
 * by "\n" (`readTables(..., { lines: true })`).
 */
export function lessonFromRows(rows: readonly string[][]): TemplateResult {
  const notes: TemplateNote[] = [];
  const layout = layoutOf(rows);
  const cell = (row: readonly string[], column: Column): string =>
    (row[layout.columns[column]] ?? '').trim();

  const stages = new Map<StageKey, AuthoredStage & { timed: boolean }>();
  let current: StageKey | null = null;
  let furthest = -1;
  let blocks = 0;
  let ready = 0;

  rows.slice(layout.from).forEach((row, i) => {
    const b: Builder = { notes, row: layout.from + i + 1 };
    const stageText = cell(row, 'stage');
    const blockText = cell(row, 'block');
    const title = cell(row, 'title');
    const content = cell(row, 'content');
    const minutesText = cell(row, 'minutes');
    if (!stageText && !blockText && !title && !content) return;

    if (stageText) {
      const key = stageOf(stageText);
      if (!key) note(b, 'stage_unknown', stageText.slice(0, 60));
      else {
        const at = STAGE_KEYS.indexOf(key);
        if (at < furthest && key !== current) note(b, 'stage_again', stageText.slice(0, 60));
        furthest = Math.max(furthest, at);
        current = key;
        if (!stages.has(key)) {
          stages.set(key, {
            ...defaultStage(key, STAGE_MINUTES[key]),
            title: stageText.slice(0, 40).trim() || defaultStage(key, 1).title,
            timed: false,
          });
        }
      }
    }
    // Blocks before any stage is named belong to the theory.
    current ??= 'theory';
    let stage = stages.get(current);
    if (!stage) {
      stage = { ...defaultStage(current, STAGE_MINUTES[current]), timed: false };
      stages.set(current, stage);
    }

    if (minutesText && !stage.timed) {
      const minutes = Number(minutesText.replace(',', '.').replace(/[^\d.]/g, ''));
      if (Number.isFinite(minutes) && minutes >= 1 && minutes <= MAX_LESSON_MINUTES) {
        stage.minutes = Math.round(minutes);
        stage.timed = true;
      } else note(b, 'minutes_bad', minutesText.slice(0, 20));
    }

    if (!blockText && !title && !content) return;
    let kind: TemplateBlock = 'slide';
    if (blockText) {
      const known = wordOf(blockText, BLOCK_WORDS);
      if (known) kind = known;
      else note(b, 'block_unknown', blockText.slice(0, 60));
    }
    if (stage.blocks.length >= 60) {
      note(b, 'too_many', '60');
      return;
    }
    const block = blockOf(b, kind, title, content);
    const problem = problemOf(block);
    if (problem) note(b, 'not_ready', `${kind}.${problem}`);
    else ready += 1;
    blocks += 1;
    stage.blocks.push(block);
  });

  if (!layout.found && blocks > 0) {
    notes.unshift({ code: 'no_header', level: 'warn', row: null, detail: '' });
  }
  if (stages.size === 0) {
    return {
      doc: null,
      notes: [{ code: 'empty', level: 'error', row: null, detail: '' }],
      blocks: 0,
      ready: 0,
    };
  }

  const ordered = STAGE_KEYS.flatMap((key) => {
    const stage = stages.get(key);
    if (!stage) return [];
    const { timed: _timed, ...rest } = stage;
    return [rest];
  });
  if (ordered.reduce((sum, s) => sum + s.minutes, 0) > MAX_LESSON_MINUTES) {
    notes.push({
      code: 'minutes_over',
      level: 'warn',
      row: null,
      detail: String(MAX_LESSON_MINUTES),
    });
    for (const stage of ordered) stage.minutes = STAGE_MINUTES[stage.key];
  }
  const doc = AuthoredLessonDocSchema.parse({ stages: ordered });
  for (const gap of lessonGaps(doc)) {
    notes.push({ code: 'gap', level: 'info', row: null, detail: gap satisfies LessonGap });
  }
  return { doc, notes, blocks, ready };
}

// ---------- the template itself

export type TemplateLocale = 'ru' | 'uz';

/**
 * The template a teacher downloads (T1): the heading row and a small lesson with a block of every
 * kind — the rows are an example to write over. The last column says how to fill the row; the
 * platform does not read it.
 *
 * The marks are ones that are safe to type in Excel: a cell that begins with "+", "-" or "=" is
 * taken there for a formula. So the template marks with "*" and writes «Ответ:»; the reader takes
 * the other marks too, for tables typed in Word.
 */
export function lessonTemplateRows(locale: TemplateLocale): string[][] {
  if (locale === 'uz') {
    return [
      [
        'Bosqich',
        'Daqiqa',
        'Blok',
        'Sarlavha yoki savol',
        'Mazmun',
        'Qanday to‘ldiriladi (bu ustunni o‘chirish mumkin)',
      ],
      [
        'Maqsad',
        '3',
        'Slayd',
        'Dars maqsadi',
        '* Enter va Shift klavishlari nima uchun kerakligini bilib olamiz\n* Katta harf yozishni o‘rganamiz',
        'Slayd: yulduzcha (*) bilan boshlangan qatorlar ro‘yxat bo‘ladi, qolgani — matn.',
      ],
      [
        'Nazariya',
        '10',
        'Slayd',
        'Enter klavishi',
        'Enter yangi qatorni boshlaydi.\nU o‘ng tomondagi eng katta klavish.',
        'Bosqich va daqiqa bosqichning birinchi qatorida yoziladi; keyingi qatorlarda bo‘sh qoldiring.',
      ],
      [
        '',
        '',
        'Savol',
        'Qaysi klavish yangi qatorni boshlaydi?',
        'Probel\n*Enter\nShift',
        'Savol: javoblar har qatorga bittadan, to‘g‘risi — yulduzcha (*) bilan. So‘z bilan javob uchun: «Javob: so‘z».',
      ],
      [
        'Amaliyot',
        '20',
        'Juftliklar',
        'Klavishni vazifasi bilan bog‘la',
        'Enter = yangi qator\nProbel = so‘zlar orasidagi bo‘sh joy\nShift = katta harf',
        'Juftliklar: chap = o‘ng, har qatorga bitta juftlik (2–6 ta).',
      ],
      [
        '',
        '',
        'Guruhlar',
        'Nima kiritadi, nima chiqaradi?',
        'Kiritish: sichqoncha, klaviatura\nChiqarish: monitor, printer',
        'Guruhlar: guruh nomi, ikki nuqta, kartochkalar vergul bilan (2–4 guruh).',
      ],
      [
        '',
        '',
        'Tushirilgan so‘zlar',
        '',
        'Katta harf [Shift] klavishi bilan yoziladi.\nOrtiqcha: Alt, Tab',
        'Tushirilgan so‘z — [kvadrat qavs]da. «Ortiqcha:» qatori — to‘g‘ri kelmaydigan so‘zlar.',
      ],
      [
        '',
        '',
        'Tartib',
        'So‘z qanday yoziladi',
        'Bloknotni och\nKursorni qo‘y\nSo‘zni yoz',
        'Tartib: qadamlar to‘g‘ri tartibda, har qatorga bittadan. Bolalar aralash holda ko‘radi.',
      ],
      [
        '',
        '',
        'Xatoni top',
        '',
        'Probel bo‘sh joy qo‘yadi\n!Enter harfni o‘chiradi\nShift harfni katta qiladi',
        'Xatoni top: noto‘g‘ri gap undov belgisi bilan boshlanadi.',
      ],
      [
        'Refleksiya',
        '7',
        'Svetofor',
        '',
        '',
        'Refleksiya: Svetofor, Kayfiyat, Gapni tugat, So‘zlar buluti. Savolni yozmasa ham bo‘ladi.',
      ],
      ['', '', 'Gapni tugat', 'Bugun men bilib oldim…', '', 'Gapning boshi — «Sarlavha» ustunida.'],
      ['', '', 'So‘zlar buluti', '', '', ''],
      [
        'Yakun',
        '5',
        'Slayd',
        'Barakalla!',
        'Uyda: ota-onangga Enter klavishi qayerdaligini ko‘rsat.',
        '',
      ],
    ];
  }
  return [
    [
      'Этап',
      'Минуты',
      'Блок',
      'Заголовок или вопрос',
      'Содержание',
      'Как заполнять (эту колонку можно удалить)',
    ],
    [
      'Цель',
      '3',
      'Слайд',
      'Цель урока',
      '* Узнаем, зачем нужны клавиши Enter и Shift\n* Научимся печатать большую букву',
      'Слайд: строки, которые начинаются со звёздочки (*), станут списком, остальное — текстом.',
    ],
    [
      'Теория',
      '10',
      'Слайд',
      'Клавиша Enter',
      'Enter начинает новую строку.\nЭто самая большая клавиша справа.',
      'Этап и минуты пишут в первой строке этапа; в следующих строках их оставляют пустыми.',
    ],
    [
      '',
      '',
      'Вопрос',
      'Какая клавиша начинает новую строку?',
      'Пробел\n*Enter\nShift',
      'Вопрос: варианты по одному в строке, верный — со звёздочкой (*). Для ответа словом: «Ответ: слово».',
    ],
    [
      'Практика',
      '20',
      'Пары',
      'Соедини клавишу и её дело',
      'Enter = новая строка\nПробел = пропуск между словами\nShift = большая буква',
      'Пары: левое = правое, по одной паре в строке (от 2 до 6).',
    ],
    [
      '',
      '',
      'Группы',
      'Что вводит, а что выводит?',
      'Ввод: мышь, клавиатура\nВывод: монитор, принтер',
      'Группы: название, двоеточие, карточки через запятую (от 2 до 4 групп).',
    ],
    [
      '',
      '',
      'Пропуски',
      '',
      'Большую букву пишут с клавишей [Shift].\nЛишние: Alt, Tab',
      'Пропуск — слово в [квадратных скобках]. Строка «Лишние:» — слова, которые не подходят.',
    ],
    [
      '',
      '',
      'Порядок',
      'Как напечатать слово',
      'Открой Блокнот\nПоставь курсор\nНапечатай слово',
      'Порядок: шаги в верном порядке, по одному в строке. Дети увидят их перемешанными.',
    ],
    [
      '',
      '',
      'Найди ошибку',
      '',
      'Пробел ставит пропуск\n!Enter стирает букву\nShift делает букву большой',
      'Найди ошибку: неверное утверждение начинается с восклицательного знака.',
    ],
    [
      'Рефлексия',
      '7',
      'Светофор',
      '',
      '',
      'Рефлексия: Светофор, Настроение, Предложение, Облако слов. Вопрос можно не писать.',
    ],
    ['', '', 'Предложение', 'Сегодня я узнал…', '', 'Начало предложения — в колонке «Заголовок».'],
    ['', '', 'Облако слов', '', '', ''],
    ['Итоги', '5', 'Слайд', 'Молодцы!', 'Дома: покажи родителям, где клавиша Enter.', ''],
  ];
}
