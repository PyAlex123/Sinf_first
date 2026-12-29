import { z } from 'zod';
import { LessonAppSchema, type LessonApp } from './lesson-apps.js';
import { PollModeSchema } from './polls.js';
import { TaskSchema } from './tasks.js';

/**
 * Lesson content format produced by `pnpm import:html` (STAGE1.md S1.2) and read by the server and the player.
 * Text content of lessons stays in Russian (it is the author's content); only the UI goes through i18n.
 */

// ---------- stages

/** Lesson stages in the author's scenarios, in their fixed order. */
export const STAGE_KEYS = [
  'greeting',
  'goal',
  'theory',
  'practice',
  'reflection',
  'summary',
] as const;
export const StageKeySchema = z.enum(STAGE_KEYS);
export type StageKey = z.infer<typeof StageKeySchema>;

/** Part of a stage, e.g. practice "9 + rest 4 + 9" → work 9, rest 4, work 9. */
export const StagePartSchema = z.strictObject({
  kind: z.enum(['work', 'rest']),
  minutes: z.number().int().positive(),
});
export type StagePart = z.infer<typeof StagePartSchema>;

export const StageSchema = z
  .strictObject({
    key: StageKeySchema,
    /** Label from the teacher's timeline, as written by the author ("приветствие", "выставка"). */
    title: z.string().min(1),
    startMin: z.number().int().nonnegative(),
    endMin: z.number().int().positive(),
    /** Where children look: at the projector or at their computer. `null` if the scenario does not say. */
    place: z.enum(['projector', 'computer']).nullable(),
    parts: z.array(StagePartSchema).min(1).optional(),
  })
  .refine((s) => s.endMin > s.startMin, { message: 'endMin must be greater than startMin' })
  .refine(
    (s) => !s.parts || s.parts.reduce((sum, p) => sum + p.minutes, 0) === s.endMin - s.startMin,
    {
      message: 'stage parts must add up to the stage duration',
    },
  );
export type Stage = z.infer<typeof StageSchema>;

// ---------- trainer levels (6 types from the author's file)

const stars = z.number().int().min(1).max(3);
const nonEmpty = z.string().min(1);

/** Fields shared by all level types. Teacher-facing fields (kid, hint, do, cap, tsay) are optional. */
const levelBase = {
  stars,
  /** Task text, read aloud by speech synthesis. */
  say: nonEmpty,
  /** Short task text for the child. */
  kid: nonEmpty.optional(),
  /** Hint for the teacher. */
  hint: nonEmpty.optional(),
  /** Steps the child performs, for the teacher. */
  do: z.array(nonEmpty).optional(),
  /** Caption for the teacher's scenario. */
  cap: nonEmpty.optional(),
  /** Teacher's line. */
  tsay: nonEmpty.optional(),
  /** Message shown in the "Well done!" window. */
  done: nonEmpty.optional(),
  /** PICS key shown in the "Well done!" window. */
  pic: nonEmpty.optional(),
  /** PICS keys shown above the task, with an arrow in direction `dir`. */
  show: z.array(nonEmpty).min(1).optional(),
  /** Draws the `show` pictures large: a screenshot the child has to read. */
  showbig: z.boolean().optional(),
  dir: z.enum(['before', 'after', 'none']).optional(),
  /** A row of cells shown above the task; `rowhl` is the highlighted index. */
  row: z.array(nonEmpty).min(1).optional(),
  rowhl: z.number().int().nonnegative().optional(),
  /** A code table shown above the task: pairs "sign — meaning", in `tcols` columns. */
  table: z
    .array(z.tuple([nonEmpty, nonEmpty]))
    .min(1)
    .optional(),
  tcols: z.number().int().min(1).max(20).optional(),
  /** Values are letters of ABC and are drawn in their colors. */
  abc: z.boolean().optional(),
};

export const StoryLevelSchema = z.strictObject({
  ...levelBase,
  type: z.literal('story'),
  /** PICS keys in the correct order. */
  cards: z.array(nonEmpty).min(2),
});

export const PickOptionSchema = z.union([
  z.tuple([z.literal('pic'), nonEmpty]),
  z.tuple([z.literal('txt'), nonEmpty]),
  /** Index into ABC. */
  z.tuple([z.literal('abc'), z.number().int().nonnegative()]),
]);
export type PickOption = z.infer<typeof PickOptionSchema>;

export const PickLevelSchema = z
  .strictObject({
    ...levelBase,
    type: z.literal('pick'),
    opts: z.array(PickOptionSchema).min(2),
    /** Index of the correct option. */
    ok: z.number().int().nonnegative(),
  })
  .refine((l) => l.ok < l.opts.length, { message: 'ok must point to an option' });

export const TrainLevelSchema = z
  .strictObject({
    ...levelBase,
    type: z.literal('train'),
    /** Wagons; a value starting with "?" is a gap the child fills. */
    seq: z.array(nonEmpty).min(2),
    /** Distractor tiles. */
    extra: z.array(nonEmpty),
  })
  .refine((l) => l.seq.some((v) => v.startsWith('?') && v.length > 1), {
    message: 'train needs at least one gap',
  });

export const NbrLevelSchema = z.strictObject({
  ...levelBase,
  type: z.literal('nbr'),
  mid: nonEmpty,
  before: nonEmpty,
  after: nonEmpty,
  extra: z.array(nonEmpty),
  /** Labels of the two gaps, default "перед" / "после". */
  labs: z.tuple([nonEmpty, nonEmpty]).optional(),
});

export const WordLevelSchema = z
  .strictObject({
    ...levelBase,
    type: z.literal('word'),
    letters: z.array(nonEmpty).min(1),
    word: nonEmpty,
    /** The coded word: what stands above each gap, one sign per letter. */
    code: z.array(nonEmpty).min(1).optional(),
  })
  .refine((l) => !l.code || l.code.length === l.word.length, {
    message: 'code must have a sign for every letter of word',
  })
  .refine((l) => [...l.word].sort().join('') === [...l.letters].sort().join(''), {
    message: 'letters must be an anagram of word',
  });

export const GroupsLevelSchema = z.strictObject({
  ...levelBase,
  type: z.literal('groups'),
  groups: z
    .array(
      z.strictObject({
        lab: nonEmpty,
        color: nonEmpty,
        keys: z.array(nonEmpty).min(1),
      }),
    )
    .min(2),
});

export type StoryLevel = z.infer<typeof StoryLevelSchema>;
export type PickLevel = z.infer<typeof PickLevelSchema>;
export type TrainLevel = z.infer<typeof TrainLevelSchema>;
export type NbrLevel = z.infer<typeof NbrLevelSchema>;
export type WordLevel = z.infer<typeof WordLevelSchema>;
export type GroupsLevel = z.infer<typeof GroupsLevelSchema>;

export const GAME_TYPES = ['story', 'pick', 'train', 'nbr', 'word', 'groups'] as const;
export type GameType = (typeof GAME_TYPES)[number];

export const GameLevelSchema = z.discriminatedUnion('type', [
  StoryLevelSchema,
  PickLevelSchema,
  TrainLevelSchema,
  NbrLevelSchema,
  WordLevelSchema,
  GroupsLevelSchema,
]);
export type GameLevel = z.infer<typeof GameLevelSchema>;

// ---------- screens

/** Sanitized HTML of a slide (author's markup and CSS classes, inline SVG, images as /content/… URLs). */
const html = z.string().min(1);
/** Sanitized inline SVG markup. */
const svg = z.string().startsWith('<svg');

export const SlideScreenSchema = z.strictObject({
  kind: z.literal('slide'),
  stage: StageKeySchema,
  /** CSS class of the author's slide: `title`, `text` or `text wide`. */
  layout: z.enum(['title', 'text', 'text wide']),
  html,
});

/** A step of the practice in a real program (`Lesson.apps`; without it — Paint, as in the clubs). */
export const StepScreenSchema = z.strictObject({
  kind: z.literal('step'),
  stage: StageKeySchema,
  /** The author's other look of a step: a numbered list beside a sample (grade 5). */
  layout: z.literal('prac').optional(),
  /** Step number from "Шаг N", `null` if the slide has none. */
  step: z.number().int().positive().nullable(),
  /** Difficulty in stars, `free` for a free task, `null` if not marked. */
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal('free')]).nullable(),
  html,
});

/** "Type the word" task. */
export const TypeScreenSchema = z.strictObject({
  kind: z.literal('type'),
  stage: StageKeySchema,
  question: nonEmpty,
  pic: svg,
  word: nonEmpty,
  /** Number of this task among the lesson's typing tasks: `n` of `of`. */
  n: z.number().int().positive(),
  of: z.number().int().positive(),
});

/** Trainer level. */
export const GameScreenSchema = z.strictObject({
  kind: z.literal('game'),
  stage: StageKeySchema,
  /** Task number shown to the child ("Задание n"). */
  n: z.number().int().positive(),
  level: GameLevelSchema,
});

/**
 * A question of a teacher's test (PLAN.md 3.5; stage 4, W4): one answer, several, or typed. The
 * child answers once; a right answer is worth one star, as a typed word is.
 */
export const QuestionScreenSchema = z
  .strictObject({
    kind: z.literal('question'),
    stage: StageKeySchema,
    /** Number of this question among the lesson's: `n` of `of`. */
    n: z.number().int().positive(),
    of: z.number().int().positive(),
    text: z.string().min(1).max(300),
    mode: z.enum(['single', 'multi', 'input']),
    /** The choices, for `single` and `multi`. */
    options: z.array(z.string().min(1).max(120)).max(6),
    /** Indexes of the right choices; for `input`, empty. */
    correct: z.array(z.number().int().nonnegative()).max(6),
    /** Accepted typed answers, for `input`. */
    answers: z.array(z.string().min(1).max(60)).max(10),
  })
  .refine(
    (q) =>
      q.mode === 'input'
        ? q.answers.length > 0
        : q.options.length >= 2 &&
          q.correct.length >= 1 &&
          q.correct.every((i) => i < q.options.length) &&
          (q.mode === 'multi' || q.correct.length === 1),
    { message: 'a question needs its answers' },
  );
export type QuestionScreen = z.infer<typeof QuestionScreenSchema>;

/** A typed answer as it is compared: no case, no extra spaces, ё as е. */
export function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

/** Is this the right answer? Choices must match exactly; a typed one, any accepted form. */
export function isRightAnswer(
  q: Pick<QuestionScreen, 'mode' | 'correct' | 'answers'>,
  answer: { chosen?: readonly number[]; typed?: string },
): boolean {
  if (q.mode === 'input') {
    const typed = normalizeAnswer(answer.typed ?? '');
    return typed.length > 0 && q.answers.some((a) => normalizeAnswer(a) === typed);
  }
  const chosen = [...new Set(answer.chosen ?? [])].sort((a, b) => a - b);
  const right = [...q.correct].sort((a, b) => a - b);
  return chosen.length === right.length && chosen.every((v, i) => v === right[i]);
}

/**
 * A consolidation task of a teacher's lesson (stage 11, E1; `tasks.ts`): pairs, groups, gaps, an
 * order, "find the mistake". The child tries until it is right; a star for three tries or fewer.
 */
export const TaskScreenSchema = z.strictObject({
  kind: z.literal('task'),
  stage: StageKeySchema,
  /** Number of this task among the lesson's: "Задание n". */
  n: z.number().int().positive(),
  /** What to do, in the teacher's words; empty — the task type's own line. */
  prompt: z.string().max(200),
  task: TaskSchema,
});
export type TaskScreen = z.infer<typeof TaskScreenSchema>;

/**
 * A reflection of a teacher's lesson (stage 11, E1; `polls.ts`): the child says how it went. No
 * right answer and no star.
 */
export const PollScreenSchema = z.strictObject({
  kind: z.literal('poll'),
  stage: StageKeySchema,
  mode: PollModeSchema,
  /** The question, or the beginning of the sentence; empty — the mode's own question. */
  text: z.string().max(200),
});
export type PollScreen = z.infer<typeof PollScreenSchema>;

/** The most stars one screen may give: a control sheet gives one for every right answer. */
export const MAX_SCREEN_STARS = 10;

/**
 * A step the author's own engine shows, in an isolated frame (stage 13, ADR-041): a control sheet,
 * a chain of questions, the site editor, the games of grades 1–4. The page of the frame is the
 * lesson's (`Lesson.frame`); the screen only says which step of it to open.
 */
export const FrameScreenSchema = z.strictObject({
  kind: z.literal('frame'),
  stage: StageKeySchema,
  /** Step of the author's engine, from 0. */
  step: z.number().int().nonnegative(),
  /** Task number shown to the teacher ("Задание n"); `null` — a step to look at, not to solve. */
  n: z.number().int().positive().nullable(),
  /** A task for the quick ones: nobody has to do it to go on. */
  extra: z.boolean().default(false),
  /** What the step is about, for the teacher's lists; the child reads the task in the frame. */
  title: z.string().max(300),
  /** The most stars the step gives. */
  stars: z.number().int().min(0).max(MAX_SCREEN_STARS),
});
export type FrameScreen = z.infer<typeof FrameScreenSchema>;

export const ScreenSchema = z.discriminatedUnion('kind', [
  SlideScreenSchema,
  StepScreenSchema,
  TypeScreenSchema,
  GameScreenSchema,
  QuestionScreenSchema,
  TaskScreenSchema,
  PollScreenSchema,
  FrameScreenSchema,
]);
export type Screen = z.infer<typeof ScreenSchema>;
export type ScreenKind = Screen['kind'];
export const SCREEN_KINDS = [
  'slide',
  'step',
  'type',
  'game',
  'question',
  'task',
  'poll',
  'frame',
] as const satisfies readonly ScreenKind[];

/** The most stars one screen can give: a trainer level and a frame their own; a typed word, a question, a task one. */
export function screenMaxStars(screen: Screen): number {
  if (screen.kind === 'game') return screen.level.stars;
  if (screen.kind === 'frame') return screen.stars;
  if (screen.kind === 'type' || screen.kind === 'question' || screen.kind === 'task') return 1;
  return 0;
}

// ---------- lesson and course

/** The government programme, the club, or a teacher's own lesson (stage 4, ADR-019). */
export const LessonGroupSchema = z.enum(['gos', 'krujok', 'own']);
export type LessonGroup = z.infer<typeof LessonGroupSchema>;

const contentUrl = z.string().startsWith('/content/');

/** One stage of the teacher's scenario: "2 · Постановка цели · 3 мин · 2–5" and what is said and done. */
export const LessonPrepStageSchema = z.strictObject({
  n: z.number().int().positive(),
  title: nonEmpty,
  minutes: z.number().int().nonnegative(),
  /** Minutes of the lesson, "2–5". */
  range: z.string(),
  place: z.enum(['projector', 'computer']).nullable(),
  /** The teacher's lines, the children's part, figures and steps: sanitized HTML. */
  html: z.string(),
});
export type LessonPrepStage = z.infer<typeof LessonPrepStageSchema>;

/**
 * The teacher's scenario as data (STAGE7 R4, ADR-027): what "Подготовка к уроку" shows step by step —
 * an overview, the stages with the teacher's lines, grading and typical mistakes. Written by the
 * import next to the scenario's HTML (`scenarios/<id>.json`); the fragments are sanitized HTML of the
 * author's file, empty when the scenario has no such part.
 */
export const LessonPrepSchema = z.strictObject({
  /** One paragraph under the title: what the lesson is about. */
  lead: z.string(),
  /** "Длительность — 45 минут", "За компьютером — 18 минут: 9 + 9", … */
  facts: z.array(z.strictObject({ label: nonEmpty, value: z.string() })),
  goal: z.string(),
  /** The words of the lesson: "сначала", "потом", … */
  words: z.array(nonEmpty),
  /** "Перед уроком": one item per thing to get ready. */
  before: z.array(z.string()),
  stages: z.array(LessonPrepStageSchema).min(1),
  grading: z.string(),
  mistakes: z.string(),
});
export type LessonPrep = z.infer<typeof LessonPrepSchema>;

/** A file that goes with a lesson: a blank to fill in, a picture, a table (stage 13, L5). */
export const LessonFileSchema = z.strictObject({
  /** Name the file is saved under. */
  name: nonEmpty.max(120),
  url: contentUrl,
  size: z.number().int().nonnegative(),
  /** `teacher` — a finished work or a key: children do not see it. */
  for: z.enum(['all', 'teacher']),
  /** `page` — a site to work in ("Учебная почта"): it opens on the platform and is not downloaded. */
  kind: z.enum(['file', 'page']),
});
export type LessonFile = z.infer<typeof LessonFileSchema>;

export const LessonSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    group: LessonGroupSchema,
    /** Lesson number in the curriculum (КТП row). */
    num: z.number().int().positive(),
    title: nonEmpty,
    sub: z.string(),
    icon: svg,
    stages: z.array(StageSchema).min(1),
    screens: z.array(ScreenSchema).min(1),
    /** URL of the sanitized teacher scenario (standalone HTML document); a teacher's own lesson has none. */
    teacherScenario: contentUrl.nullable(),
    /** The same scenario as data for "Подготовка к уроку" (`LessonPrepSchema`, STAGE7 R4). */
    teacherPrep: contentUrl.nullable().default(null),
    /** Every media URL the lesson's screens reference (and nothing else), for preloading and caching. */
    media: z.array(contentUrl),
    /** Page of the author's engine that shows the `frame` screens (ADR-041). */
    frame: contentUrl.nullable().default(null),
    /** Programs of the practice (CLAUDE.md §4.2); left out — Paint, if the lesson has steps. */
    apps: z.array(LessonAppSchema).optional(),
    /** Files the lesson needs, in the order of the lesson. */
    files: z.array(LessonFileSchema).default([]),
  })
  .superRefine((lesson, ctx) => {
    const keys = new Set(lesson.stages.map((s) => s.key));
    lesson.screens.forEach((screen, i) => {
      if (!keys.has(screen.stage)) {
        ctx.addIssue({
          code: 'custom',
          message: `stage "${screen.stage}" is not in lesson stages`,
          path: ['screens', i, 'stage'],
        });
      }
    });
    if (lesson.frame === null && lesson.screens.some((s) => s.kind === 'frame')) {
      ctx.addIssue({ code: 'custom', message: 'frame screens need a frame page', path: ['frame'] });
    }
    lesson.stages.forEach((stage, i) => {
      const prev = lesson.stages[i - 1];
      if (prev && prev.endMin !== stage.startMin) {
        ctx.addIssue({
          code: 'custom',
          message: 'stages must follow each other without gaps',
          path: ['stages', i],
        });
      }
    });
  });
export type Lesson = z.infer<typeof LessonSchema>;

/** The lesson's own programs: those the author named; without them, steps mean Paint (S1.11). */
export function lessonPrograms(lesson: Pick<Lesson, 'apps' | 'screens'>): LessonApp[] {
  if (lesson.apps) return lesson.apps;
  return lesson.screens.some((s) => s.kind === 'step') ? ['paint'] : [];
}

export const LessonSummarySchema = z.strictObject({
  id: LessonSchema.shape.id,
  group: LessonGroupSchema,
  num: z.number().int().positive(),
  title: nonEmpty,
  sub: z.string(),
  icon: svg,
  screens: z.number().int().positive(),
});
export type LessonSummary = z.infer<typeof LessonSummarySchema>;

/** `course.json`: index of an imported course and data shared by all its lessons. */
export const CourseSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: nonEmpty,
    lessons: z.array(LessonSummarySchema).min(1),
    /** Letters used by `abc` levels and their colors (same length). */
    abc: z.array(nonEmpty),
    abcColors: z.array(nonEmpty),
    /** Shared SVG definitions (patterns, gradients, clip paths) referenced by slides via `url(#id)`. */
    svgDefs: z.string(),
    /** URL of the author's lesson stylesheet. */
    styles: contentUrl,
    /** URL of `pics.json`: PICS key → inline SVG. */
    pics: contentUrl,
  })
  .refine((c) => c.abc.length === c.abcColors.length, {
    message: 'abc and abcColors must have the same length',
  });
export type Course = z.infer<typeof CourseSchema>;

/** Pictures are inline SVG; a few of the author's are small HTML mock-ups of a window. */
export const PicsSchema = z.record(
  z.string().regex(/^[A-Za-z0-9_]+$/),
  z.string().regex(/^<(svg|div)\b/),
);
export type Pics = z.infer<typeof PicsSchema>;

/** URL prefix under which the server serves `content/<courseId>/…`. */
export const CONTENT_URL_PREFIX = '/content';

export function courseUrl(courseId: string, path: string): string {
  return `${CONTENT_URL_PREFIX}/${courseId}/${path}`;
}
