import { STAGE_KEYS, type Stage, type StageKey, type StagePart } from '@sinf/shared';
import { findAll, hasClass, textContent, type ParentNode } from './dom.js';

/** Stage names on children's slides (`.s-stage`) and in trainer levels (`stage`). */
const SCREEN_STAGE_NAMES: Record<string, StageKey> = {
  приветствие: 'greeting',
  'постановка цели': 'goal',
  'теоретическая часть': 'theory',
  'практическая часть': 'practice',
  рефлексия: 'reflection',
  заключение: 'summary',
  // Grades 5–9 name what the children do instead of the stage; all of it is the practice.
  разминка: 'practice',
  'проверь себя': 'practice',
  'проверь себя · цепочка': 'practice',
  'ответь своими словами': 'practice',
  контрольная: 'practice',
  'редактор в детском файле': 'practice',
};

/** A step in a named program ("Microsoft Word, Microsoft Excel") or of the editor ("Практика · шаг 2"). */
const PRACTICE_STAGE = [
  /^практика · шаг \d+$/,
  /^(microsoft (word|excel|access|powerpoint)|проводник windows|блокнот и chrome|pencil2d)\b/,
];

/** The control sheet: the lesson has the theory's minutes for it, unless it has theory as well. */
const CONTROL_STAGE = 'контрольная работа';
/** "Without a mark": the screen belongs to whatever stage it stands in. */
const UNMARKED_STAGE = 'без отметки';

/** Stage labels in the teacher's timeline ("0–2 приветствие · 2–5 цель · …"). */
const TIMELINE_STAGE_NAMES: Record<string, StageKey> = {
  приветствие: 'greeting',
  привет: 'greeting',
  цель: 'goal',
  теория: 'theory',
  контрольная: 'theory',
  практика: 'practice',
  рефлексия: 'reflection',
  выставка: 'reflection',
  итог: 'summary',
  заключение: 'summary',
};

const normalize = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

export function screenStageKey(name: string): StageKey {
  const label = normalize(name);
  const key =
    SCREEN_STAGE_NAMES[label] ??
    (PRACTICE_STAGE.some((pattern) => pattern.test(label)) ? 'practice' : undefined);
  if (!key) {
    throw new Error(`Unknown screen stage "${name}"`);
  }
  return key;
}

/**
 * Stages of a lesson's screens from the names the author wrote on them (`null` — none). The result is
 * what the player relies on: each stage is one run of screens, in the order of the lesson.
 */
export function screenStages(names: readonly (string | null)[]): {
  stages: StageKey[];
  /** The children solve the control sheet in the theory's minutes, each at their own computer. */
  controlInTheory: boolean;
} {
  const labels = names.map((name) => (name === null ? null : normalize(name)));
  const controlInTheory =
    labels.includes(CONTROL_STAGE) &&
    !labels.some((label) => label !== null && SCREEN_STAGE_NAMES[label] === 'theory');
  const known = labels.map((label): StageKey | null => {
    if (label === null || label === UNMARKED_STAGE) return null;
    if (label === CONTROL_STAGE) return controlInTheory ? 'theory' : 'practice';
    return screenStageKey(label);
  });
  // An unmarked screen goes with the one before it; other nameless ones, with the one after.
  labels.forEach((label, i) => {
    if (label === UNMARKED_STAGE) known[i] = known[i - 1] ?? null;
  });
  const stages = fillMissingStages(known);
  let last = -1;
  stages.forEach((stage, i) => {
    const place = STAGE_KEYS.indexOf(stage);
    if (place < last) {
      throw new Error(`Screen ${i + 1}: stage "${stage}" comes back after a later one`);
    }
    last = place;
  });
  return { stages, controlInTheory };
}

/**
 * Some screens carry no stage (title slides, "type the word" tasks). They take the stage of the next screen
 * that has one: the title opens the greeting, typing tasks sit right before the practice trainer.
 * Screens at the very end take the stage of the previous screen.
 */
export function fillMissingStages(stages: readonly (StageKey | null)[]): StageKey[] {
  const result: (StageKey | null)[] = [...stages];
  for (let i = result.length - 2; i >= 0; i--) {
    result[i] ??= result[i + 1] ?? null;
  }
  for (let i = 1; i < result.length; i++) {
    result[i] ??= result[i - 1] ?? null;
  }
  return result.map((key, i) => {
    if (!key) {
      throw new Error(`Screen ${i + 1}: no stage found in the whole lesson`);
    }
    return key;
  });
}

/**
 * Parses the timeline of a teacher scenario:
 * `<div class="timeline"><div class="seg pc"><b>15–37</b><span>практика: 9 + отдых 4 + 9</span></div>…</div>`.
 * Segment classes: `show` — projector, `pc` — at the computer.
 */
export function parseTimeline(root: ParentNode): Stage[] {
  const timeline = findAll(root, (el) => hasClass(el, 'timeline'))[0];
  if (!timeline) {
    throw new Error('Timeline (.timeline) not found');
  }
  const segments = findAll(timeline, (el) => hasClass(el, 'seg'));
  if (segments.length === 0) {
    throw new Error('Timeline has no segments');
  }
  const stages = segments.map((seg) => {
    const range = findAll(seg, (el) => el.tagName === 'b')[0];
    const label = findAll(seg, (el) => el.tagName === 'span')[0];
    if (!range || !label) {
      throw new Error('Timeline segment must contain <b>range</b> and <span>label</span>');
    }
    const place = hasClass(seg, 'show') ? 'projector' : hasClass(seg, 'pc') ? 'computer' : null;
    return parseTimelineSegment(textContent(range), textContent(label), place);
  });
  stages.forEach((stage, i) => {
    const prev = stages[i - 1];
    if (prev ? prev.endMin !== stage.startMin : stage.startMin !== 0) {
      throw new Error(`Timeline is not continuous at "${stage.title}"`);
    }
  });
  return stages;
}

export function parseTimelineSegment(range: string, label: string, place: Stage['place']): Stage {
  const minutes = /^\s*(\d+)\s*[–—-]\s*(\d+)\s*$/.exec(range);
  if (!minutes?.[1] || !minutes[2]) {
    throw new Error(`Bad timeline range "${range}"`);
  }
  const startMin = Number(minutes[1]);
  const endMin = Number(minutes[2]);
  const [namePart = '', partsPart] = label.split(':');
  const name = normalize(namePart);
  const key = TIMELINE_STAGE_NAMES[name];
  if (!key) {
    throw new Error(`Unknown timeline stage "${label}"`);
  }
  // The author's short word for a narrow strip; the platform has room for the whole one.
  const title = name === 'привет' ? 'приветствие' : name;
  const stage: Stage = { key, title, startMin, endMin, place };
  if (partsPart !== undefined) {
    const parts = parseParts(partsPart);
    const total = parts.reduce((sum, p) => sum + p.minutes, 0);
    if (total !== endMin - startMin) {
      throw new Error(
        `Stage "${label}": parts add up to ${total} min, stage lasts ${endMin - startMin} min`,
      );
    }
    stage.parts = parts;
  }
  return stage;
}

/** "9 + отдых 4 + 9" → work 9, rest 4, work 9. */
function parseParts(text: string): StagePart[] {
  return text.split('+').map((chunk) => {
    const match = /^\s*(отдых\s+)?(\d+)\s*(?:мин\.?)?\s*$/i.exec(chunk);
    if (!match?.[2]) {
      throw new Error(`Bad stage part "${chunk.trim()}"`);
    }
    return { kind: match[1] ? 'rest' : 'work', minutes: Number(match[2]) };
  });
}
