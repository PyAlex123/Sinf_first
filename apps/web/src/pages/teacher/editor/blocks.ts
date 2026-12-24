import {
  emptyTask,
  newBlockId,
  type AuthoredBlock,
  type PollMode,
  type StageKey,
  type TaskType,
} from '@sinf/shared';

/**
 * The blocks a teacher can add to a stage (stage 11, E3): what the gallery offers, and a fresh
 * block of each kind.
 */

export type BlockChoice =
  | { kind: 'slide' }
  | { kind: 'goal' }
  | { kind: 'question' }
  | { kind: 'task'; type: TaskType }
  | { kind: 'poll'; mode: PollMode };

export type GalleryGroup = 'theory' | 'practice' | 'reflection';

export const GALLERY: Record<GalleryGroup, BlockChoice[]> = {
  theory: [{ kind: 'slide' }, { kind: 'goal' }],
  practice: [
    { kind: 'question' },
    { kind: 'task', type: 'match' },
    { kind: 'task', type: 'sort' },
    { kind: 'task', type: 'gap' },
    { kind: 'task', type: 'order' },
    { kind: 'task', type: 'spot' },
  ],
  reflection: [
    { kind: 'poll', mode: 'light' },
    { kind: 'poll', mode: 'mood' },
    { kind: 'poll', mode: 'sentence' },
    { kind: 'poll', mode: 'cloud' },
  ],
};

/** The groups in the order that suits a stage: its own first. */
export function galleryOrder(stage: StageKey): GalleryGroup[] {
  if (stage === 'practice') return ['practice', 'theory', 'reflection'];
  if (stage === 'reflection' || stage === 'summary') return ['reflection', 'practice', 'theory'];
  return ['theory', 'practice', 'reflection'];
}

/** The name of a choice in the message files: `gallery.<key>` and `gallery.<key>.about`. */
export function choiceKey(choice: BlockChoice): string {
  if (choice.kind === 'task') return choice.type;
  if (choice.kind === 'poll') return choice.mode;
  return choice.kind;
}

/** A fresh block. `words` gives the ready lines of a goal slide in the teacher's language. */
export function freshBlock(
  choice: BlockChoice,
  words: { goalTitle: string; goalLines: string[]; sentence: string },
): AuthoredBlock {
  const id = newBlockId();
  switch (choice.kind) {
    case 'slide':
      return { id, kind: 'slide', title: '', text: '', bullets: [], image: null };
    case 'goal':
      return {
        id,
        kind: 'slide',
        title: words.goalTitle,
        text: '',
        bullets: words.goalLines,
        image: null,
      };
    case 'question':
      return {
        id,
        kind: 'question',
        text: '',
        mode: 'single',
        options: [
          { text: '', correct: true },
          { text: '', correct: false },
          { text: '', correct: false },
        ],
        answers: [],
      };
    case 'task':
      return { id, kind: 'task', prompt: '', task: emptyTask(choice.type) };
    case 'poll':
      return {
        id,
        kind: 'poll',
        mode: choice.mode,
        text: choice.mode === 'sentence' ? words.sentence : '',
      };
  }
}
