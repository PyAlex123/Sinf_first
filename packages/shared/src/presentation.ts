import {
  AuthoredLessonDocSchema,
  defaultStage,
  newBlockId,
  type AuthoredBlock,
  type AuthoredLessonDoc,
  type AuthoredStage,
  type ImageAsset,
} from './authored.js';
import { STAGE_KEYS, type StageKey } from './lesson.js';
import { blockFromText, pairOf, STAGE_MINUTES } from './lesson-template.js';
import type { PollMode } from './polls.js';
import { TASK_LIMITS } from './tasks.js';

/**
 * A lesson from a presentation, by rules (stage 11, P1; ADR-036). No AI: the rules look at the
 * words of each slide and at its place, say which stage of the lesson it belongs to and why, and
 * offer to make more of a slide that looks like a question, a list of steps, a list of pairs or a
 * reflection. The teacher confirms: every guess is shown with its reason and can be changed.
 *
 * `planPresentation` guesses; `lessonFromPresentation` makes the lesson of the slides and the
 * teacher's choices. Both are pure: the file is read elsewhere (`readSlides` of the checkers).
 */

/** What the rules know of a slide: its words, nothing of its look. */
export interface SlideFacts {
  title: string;
  /** The paragraphs of its text boxes, in order. */
  paragraphs: string[];
}

/** What more a slide could be than a slide. */
export type SlideProposal = 'question' | 'order' | 'match' | Exclude<PollMode, 'cloud'>;

export type SlideReason =
  /** A word of the title or the text says it: `word` holds it. */
  | 'word'
  /** The first slide of a presentation is its title. */
  | 'first'
  /** The last slide, a title alone, closes the lesson. */
  | 'last'
  /** Nothing says otherwise: it is theory. */
  | 'default';

export interface SlidePlan {
  /** The stage the slide goes to. */
  stage: StageKey;
  reason: SlideReason;
  /** The word that decided it, for `reason: 'word'`; empty otherwise. */
  word: string;
  /**
   * The stage the words alone speak of, when the slide was not put there: a lesson's stages go
   * one way, so "theory" after the practice stays in the practice, and a closing word in the
   * first half of a presentation is not the end of the lesson. Null when `stage` is what was meant.
   */
  meant: StageKey | null;
  proposals: SlideProposal[];
}

const norm = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[‘’ʻʼ`´]/g, "'")
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();

/** Words of a slide that speak of a stage; tried in this order, the first stage that matches wins. */
const ROLE_WORDS: [StageKey, string[]][] = [
  [
    'goal',
    ['цель', 'цели', 'задачи урока', 'план урока', 'сегодня на уроке', 'узнаем', 'научимся'].concat(
      ['maqsad', 'vazifalari', 'dars rejasi', 'bilib olamiz', 'goal', 'objective'],
    ),
  ],
  [
    'reflection',
    ['рефлекс', 'что нового', 'что узнали', 'чему научились', 'понравил', 'настроени'].concat([
      'оцени себя',
      'оцени урок',
      'refleks',
      'kayfiyat',
      'nimani bildik',
      'reflection',
    ]),
  ],
  [
    'summary',
    ['итог', 'вывод', 'домашн', 'спасибо', 'подведем', 'запомни'].concat([
      'xulosa',
      'yakun',
      'uyga vazifa',
      'rahmat',
      "e'tiboringiz",
      'summary',
      'homework',
      'thank',
    ]),
  ],
  [
    'practice',
    ['задани', 'практи', 'упражнен', 'выполни', 'сделай', 'работаем', 'попробуй'].concat([
      'topshiriq',
      'amaliy',
      'mashq',
      'bajar',
      'practice',
      'exercise',
      'task',
    ]),
  ],
  [
    'greeting',
    ['здравствуй', 'добрый день', 'доброе утро', 'привет', 'salom', 'assalomu', 'hello'],
  ],
];

const MOOD_WORDS = ['настроени', 'kayfiyat', 'mood'];
const SENTENCE_WORDS = ['законч', 'продолж', 'предложени', 'сегодня я', 'tugat', 'davom ettir'];
const ORDER_WORDS = ['порядок', 'порядк', 'алгоритм', 'шаги', 'последовательн', 'tartib', 'qadam'];

/** The whole word a stem was found in, as the teacher wrote it. */
function wordAround(text: string, stem: string): string {
  const n = norm(text);
  const at = n.indexOf(stem);
  if (at < 0) return '';
  const letter = /[\p{L}\p{N}']/u;
  let from = at;
  let to = at + stem.length;
  while (from > 0 && letter.test(n[from - 1] ?? '')) from--;
  while (to < n.length && letter.test(n[to] ?? '')) to++;
  return n.slice(from, to);
}

function roleOf(slide: SlideFacts): { stage: StageKey; word: string } | null {
  // The title speaks loudest; the text of a slide with few words may speak too.
  const text = slide.paragraphs.join(' ');
  const sources = text.length <= 200 ? [slide.title, text] : [slide.title];
  for (const source of sources) {
    const n = norm(source);
    if (!n) continue;
    for (const [stage, stems] of ROLE_WORDS) {
      const stem = stems.find((s) => n.includes(s));
      if (stem) return { stage, word: wordAround(source, stem) };
    }
  }
  return null;
}

const has = (text: string, stems: readonly string[]): boolean => {
  const n = norm(text);
  return stems.some((s) => n.includes(s));
};

/** "А) мышь", "1. мышь", "- мышь": an option or a step without its mark. */
const unmarked = (line: string): string =>
  line.replace(/^\s*(?:[а-гa-d]\s*[).]|\d+\s*[.)]|шаг\s*\d+\s*[:.)]?|[-–—•*])\s*/i, '').trim();

function proposalsOf(slide: SlideFacts, role: StageKey | null): SlideProposal[] {
  const out: SlideProposal[] = [];
  const lines = slide.paragraphs.map((p) => p.trim()).filter(Boolean);
  const short = (max: number): boolean => lines.every((l) => l.length <= max);
  const all = `${slide.title} ${lines.join(' ')}`;

  if (role === 'reflection') {
    if (has(all, MOOD_WORDS)) out.push('mood');
    if (has(all, SENTENCE_WORDS) || lines.some((l) => /(…|\.\.\.)\s*$/.test(l))) {
      out.push('sentence');
    }
    out.push('light');
    return out;
  }
  // A question and a few short lines under it: the lines are its answers.
  const lettered = lines.filter((l) => /^\s*[а-гa-d]\s*[).]/i.test(l)).length;
  if (
    lines.length >= 2 &&
    lines.length <= 6 &&
    short(120) &&
    (slide.title.trim().endsWith('?') || lettered >= 2)
  ) {
    out.push('question');
  }
  // Lines of "a — b": things and their matches.
  const pairs = lines.map(pairOf).filter((p) => p !== null);
  if (
    lines.length >= 2 &&
    lines.length <= TASK_LIMITS.pairs &&
    pairs.length === lines.length &&
    pairs.every((p) => p.left.length <= 60 && p.right.length <= 60)
  ) {
    out.push('match');
  }
  // Numbered lines, or a title that speaks of an order: steps.
  const numbered = lines.filter((l) => /^\s*(?:\d+\s*[.)]|шаг\s*\d+)/i.test(l)).length;
  if (
    lines.length >= 3 &&
    lines.length <= TASK_LIMITS.steps &&
    short(80) &&
    !out.includes('match') &&
    (numbered >= lines.length - 1 || has(slide.title, ORDER_WORDS))
  ) {
    out.push('order');
  }
  return out;
}

/** The stage of every slide, the reason for it, and what more the slide could be. */
export function planPresentation(slides: readonly SlideFacts[]): SlidePlan[] {
  const n = slides.length;
  let at = -1;
  return slides.map((slide, i): SlidePlan => {
    const role = roleOf(slide);
    const words = `${slide.title} ${slide.paragraphs.join(' ')}`.trim().split(/\s+/).length;
    let wanted: StageKey = 'theory';
    let reason: SlideReason = 'default';
    let word = '';
    if (role) {
      wanted = role.stage;
      reason = 'word';
      word = role.word;
    } else if (i === 0 && n > 1) {
      wanted = 'greeting';
      reason = 'first';
    } else if (i === n - 1 && n > 2 && slide.paragraphs.length === 0 && words <= 8) {
      wanted = 'summary';
      reason = 'last';
    }
    // A closing word in the first half is not the end of the lesson; a goal in the second half
    // is not its beginning.
    const closing = wanted === 'reflection' || wanted === 'summary';
    const early = closing && i < n / 2 && i !== n - 1;
    const lateGoal = (wanted === 'goal' || wanted === 'greeting') && i >= n / 2 && i > 0;
    const index = STAGE_KEYS.indexOf(wanted);
    // Stages go one way: a slide cannot go back to a stage the lesson has left.
    const fits = !early && !lateGoal && index >= at;
    if (fits) at = index;
    else if (at < STAGE_KEYS.indexOf('theory')) at = STAGE_KEYS.indexOf('theory');
    const stage = fits ? wanted : (STAGE_KEYS[at] ?? 'theory');
    return {
      stage,
      reason,
      word,
      // A slide nothing was said about simply goes on with the stage the lesson is in.
      meant: fits || stage === wanted || reason === 'default' ? null : wanted,
      proposals: proposalsOf(slide, role?.stage ?? null),
    };
  });
}

// ---------- the lesson

/** What the teacher decided about a slide. */
export interface SlideChoice {
  /** Leave the slide out of the lesson. */
  take: boolean;
  stage: StageKey;
  /** A slide, or one of the things the rules offered. */
  as: 'slide' | SlideProposal;
  /** For a question: the answers that are right, by their place among the slide's lines. */
  correct: number[];
}

export interface PresentationSlide extends SlideFacts {
  /**
   * The slide's picture, once it is on the server: its own first picture, or — `page` — the whole
   * slide as it looked in PowerPoint, from the same presentation saved as PDF.
   */
  image: ImageAsset | null;
  page: boolean;
}

/** The teacher's first choices: what the rules said, every slide taken as a slide. */
export function defaultChoices(plan: readonly SlidePlan[]): SlideChoice[] {
  return plan.map((p) => ({ take: true, stage: p.stage, as: 'slide', correct: [] }));
}

export interface PresentationWords {
  /** The names of the stages, in the teacher's language. */
  stages: Record<StageKey, string>;
  goalTitle: string;
  goalLines: string[];
  /** The beginning of a sentence to finish, when the slide has none of its own. */
  sentence: string;
}

const clip = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

/** A slide of the lesson: one paragraph is its text, several are its points. */
function slideBlock(slide: PresentationSlide): AuthoredBlock {
  const id = newBlockId();
  // The slide as it looked in PowerPoint: the picture is the whole of it.
  if (slide.page && slide.image) {
    return { id, kind: 'slide', title: '', text: '', bullets: [], image: slide.image };
  }
  const lines = slide.paragraphs.map((p) => p.trim()).filter(Boolean);
  const many = lines.length > 1;
  return {
    id,
    kind: 'slide',
    title: clip(slide.title.trim(), 120),
    text: clip(many ? lines.slice(12).join('\n') : (lines[0] ?? ''), 1500),
    bullets: many ? lines.slice(0, 12).map((l) => clip(l, 200)) : [],
    image: slide.image,
  };
}

function blockOf(
  slide: PresentationSlide,
  choice: SlideChoice,
  words: PresentationWords,
): AuthoredBlock {
  const title = slide.title.trim();
  const lines = slide.paragraphs.map(unmarked).filter(Boolean);
  switch (choice.as) {
    case 'slide':
      return slideBlock(slide);
    case 'question': {
      const block = blockFromText('question', title, lines.join('\n'));
      if (block.kind !== 'question') return block;
      const right = new Set(choice.correct);
      return {
        ...block,
        mode: right.size > 1 ? 'multi' : 'single',
        options: block.options.map((o, i) => ({ text: o.text, correct: right.has(i) })),
      };
    }
    case 'order':
    case 'match':
      return blockFromText(choice.as, title, lines.join('\n'));
    case 'sentence': {
      // "Сегодня я узнал…" on the slide is the beginning to finish.
      const begun = [title, ...lines].find((l) => /(…|\.\.\.)\s*$/.test(l));
      return {
        id: newBlockId(),
        kind: 'poll',
        mode: 'sentence',
        text: clip((begun ?? words.sentence).replace(/\.\.\.\s*$/, '…'), 200),
      };
    }
    case 'light':
    case 'mood':
      return {
        id: newBlockId(),
        kind: 'poll',
        mode: choice.as,
        // A title that asks is the question; "Рефлексия" is not one.
        text: title.endsWith('?') ? clip(title, 200) : '',
      };
  }
}

/**
 * The lesson of a presentation: the slides the teacher took, as what they chose, in the stages
 * they chose and in the presentation's order inside each; a goal and a reflection added when asked.
 */
export function lessonFromPresentation(
  slides: readonly PresentationSlide[],
  choices: readonly SlideChoice[],
  extras: { goal: boolean; reflection: boolean },
  words: PresentationWords,
): AuthoredLessonDoc {
  const stages = new Map<StageKey, AuthoredStage>();
  const stageOf = (key: StageKey): AuthoredStage => {
    let stage = stages.get(key);
    if (!stage) {
      stage = { ...defaultStage(key, STAGE_MINUTES[key]), title: words.stages[key] };
      stages.set(key, stage);
    }
    return stage;
  };
  if (extras.goal) {
    stageOf('goal').blocks.push({
      id: newBlockId(),
      kind: 'slide',
      title: words.goalTitle,
      text: '',
      bullets: words.goalLines,
      image: null,
    });
  }
  slides.forEach((slide, i) => {
    const choice = choices[i];
    if (!choice?.take) return;
    const stage = stageOf(choice.stage);
    if (stage.blocks.length < 60) stage.blocks.push(blockOf(slide, choice, words));
  });
  if (extras.reflection) {
    stageOf('reflection').blocks.push({ id: newBlockId(), kind: 'poll', mode: 'light', text: '' });
  }
  // A presentation with no slide taken is still a lesson: one stage with its cover.
  if (stages.size === 0) stageOf('theory');
  return AuthoredLessonDocSchema.parse({
    stages: STAGE_KEYS.flatMap((key) => {
      const stage = stages.get(key);
      return stage ? [stage] : [];
    }),
  });
}
