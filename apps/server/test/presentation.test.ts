import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSlides } from '@sinf/checkers';
import {
  authoredToLesson,
  defaultChoices,
  lessonFromPresentation,
  LessonSchema,
  planPresentation,
} from '@sinf/shared';

/**
 * Stage 11, P1–P3 (ADR-036): a presentation made by another program (python-pptx; `make.py` beside
 * it) read by the checkers and given roles by the rules — the path a teacher's file takes.
 */

const file = new Uint8Array(
  readFileSync(join(import.meta.dirname, 'fixtures/presentation/urok.pptx')),
);

describe('a presentation from PowerPoint', () => {
  const read = readSlides(file);
  const slides = read.map((s) => ({ title: s.title, paragraphs: s.paragraphs }));
  const plan = planPresentation(slides);

  it('is read slide by slide: titles, paragraphs, the picture', () => {
    expect(read).toHaveLength(10);
    expect(read[3]).toMatchObject({
      title: 'Какая клавиша начинает новую строку?',
      paragraphs: ['Пробел', 'Enter', 'Shift'],
      picture: null,
    });
    expect(read[2]?.picture?.ext).toBe('png');
  });

  it('gets its stages and reasons', () => {
    expect(plan.map((p) => `${p.stage}:${p.reason}${p.word ? `:${p.word}` : ''}`)).toEqual([
      'greeting:first',
      'goal:word:цель',
      'theory:default',
      'theory:default',
      'theory:default',
      'practice:word:практическая',
      'practice:default',
      'reflection:word:рефлексия',
      'summary:word:домашнее',
      'summary:word:спасибо',
    ]);
    expect(plan.flatMap((p, i) => p.proposals.map((kind) => `${i + 1}:${kind}`))).toEqual([
      '4:question',
      '5:match',
      '6:order',
      '8:sentence',
      '8:light',
    ]);
  });

  it('becomes a lesson that plays, with the teacher’s choices', () => {
    const choices = defaultChoices(plan).map((choice, i) =>
      i === 3
        ? { ...choice, as: 'question' as const, correct: [1] }
        : i === 5
          ? { ...choice, as: 'order' as const }
          : choice,
    );
    const doc = lessonFromPresentation(
      slides.map((s) => ({ ...s, image: null, page: false })),
      choices,
      { goal: false, reflection: true },
      {
        stages: {
          greeting: 'Приветствие',
          goal: 'Цель',
          theory: 'Теория',
          practice: 'Практика',
          reflection: 'Рефлексия',
          summary: 'Итоги',
        },
        goalTitle: 'Цель урока',
        goalLines: [],
        sentence: 'Сегодня я узнал…',
      },
    );
    const lesson = LessonSchema.parse(
      authoredToLesson({ id: `u-${'c'.repeat(32)}`, title: 'Клавиатура', topic: '', doc }),
    );
    expect(lesson.screens.map((s) => s.kind)).toEqual([
      'slide',
      'slide',
      'slide',
      'question',
      'slide',
      'task',
      'slide',
      'slide',
      'poll',
      'slide',
      'slide',
    ]);
    expect(lesson.stages.at(-1)?.endMin).toBe(45);
  });
});
