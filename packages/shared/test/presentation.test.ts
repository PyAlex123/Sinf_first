import { describe, expect, it } from 'vitest';
import {
  authoredToLesson,
  defaultChoices,
  lessonFromPresentation,
  lessonGaps,
  LessonSchema,
  planPresentation,
  type PresentationSlide,
  type PresentationWords,
  type SlideFacts,
} from '../src/index.js';

/** Stage 11, P1 (ADR-034): the roles of a presentation's slides, by rules and with reasons. */

const slide = (title: string, ...paragraphs: string[]): SlideFacts => ({ title, paragraphs });

const DECK: SlideFacts[] = [
  slide('Клавиатура', '3 класс'),
  slide('Цель урока', 'Узнаем, зачем нужны клавиши', 'Научимся печатать большую букву'),
  slide('Клавиша Enter', 'Enter начинает новую строку.'),
  slide('Какая клавиша начинает новую строку?', 'Пробел', 'Enter', 'Shift'),
  slide('Клавиши и их дело', 'Enter — новая строка', 'Пробел — пропуск между словами'),
  slide('Практическая работа', '1. Открой Блокнот', '2. Поставь курсор', '3. Напечатай слово'),
  slide('Ещё одна клавиша', 'Shift делает букву большой.'),
  slide('Рефлексия', 'Сегодня я узнал…'),
  slide('Домашнее задание', 'Покажи родителям клавишу Enter.'),
  slide('Спасибо за внимание!'),
];

const WORDS: PresentationWords = {
  stages: {
    greeting: 'Приветствие',
    goal: 'Цель',
    theory: 'Теория',
    practice: 'Практика',
    reflection: 'Рефлексия',
    summary: 'Итоги',
  },
  goalTitle: 'Цель урока',
  goalLines: ['Узнаем …', 'Научимся …'],
  sentence: 'Сегодня я узнал…',
};

const withImages = (deck: SlideFacts[]): PresentationSlide[] =>
  deck.map((s) => ({ ...s, image: null, page: false }));

describe('the stage of each slide, and why', () => {
  const plan = planPresentation(DECK);

  it('follows the words of the titles and the place of the slide', () => {
    expect(plan.map((p) => [p.stage, p.reason, p.word])).toEqual([
      ['greeting', 'first', ''],
      ['goal', 'word', 'цель'],
      ['theory', 'default', ''],
      ['theory', 'default', ''],
      ['theory', 'default', ''],
      ['practice', 'word', 'практическая'],
      ['practice', 'default', ''],
      ['reflection', 'word', 'рефлексия'],
      ['summary', 'word', 'домашнее'],
      ['summary', 'word', 'спасибо'],
    ]);
  });

  it('keeps the order: theory after the practice goes on with the practice, and says nothing was meant', () => {
    expect(plan[6]).toMatchObject({ stage: 'practice', reason: 'default', meant: null });
  });

  it('offers more only where the slide looks like it', () => {
    expect(plan.map((p) => p.proposals)).toEqual([
      [],
      [],
      [],
      ['question'],
      ['match'],
      ['order'],
      [],
      ['sentence', 'light'],
      [],
      [],
    ]);
  });

  it('does not take a closing word in the first half for the end of the lesson', () => {
    const early = planPresentation([
      slide('Тема: мышь'),
      slide('Итоги прошлого урока', 'Что мы помним?'),
      slide('Мышь', 'Мышь двигает указатель.'),
      slide('Кнопки мыши', 'Левая и правая.'),
      slide('Задание', 'Щёлкни по значку.'),
      slide('Итоги урока', 'Что узнали?'),
    ]);
    expect(early.map((p) => p.stage)).toEqual([
      'greeting',
      'theory',
      'theory',
      'theory',
      'practice',
      'summary',
    ]);
    expect(early[1]).toMatchObject({ reason: 'word', word: 'итоги', meant: 'summary' });
  });

  it('a goal named after the practice is not the lesson’s beginning', () => {
    const late = planPresentation([
      slide('Мышь'),
      slide('Мышь двигает указатель'),
      slide('Задание', 'Щёлкни.'),
      slide('Цель следующего урока', 'Клавиатура'),
    ]);
    expect(late[3]).toMatchObject({ stage: 'practice', meant: 'goal' });
  });

  it('reads Uzbek slides', () => {
    const uz = planPresentation([
      slide('Klaviatura', '3-sinf'),
      slide('Darsning maqsadi', 'Enter klavishini bilib olamiz'),
      slide('Enter klavishi', 'Yangi qatorni boshlaydi.'),
      slide('Amaliy ish', '1. Bloknotni och', '2. Kursorni qo‘y', '3. So‘zni yoz'),
      slide('Kayfiyatingiz qanday?'),
      slide('Uyga vazifa', 'Enter klavishini ko‘rsat.'),
    ]);
    expect(uz.map((p) => p.stage)).toEqual([
      'greeting',
      'goal',
      'theory',
      'practice',
      'reflection',
      'summary',
    ]);
    expect(uz[4]?.proposals).toEqual(['mood', 'light']);
    expect(uz[3]?.proposals).toEqual(['order']);
  });

  it('the last slide closes the lesson only when it is a title alone', () => {
    const bare = planPresentation([slide('Мышь'), slide('Кнопки', 'Левая'), slide('Вопросы?')]);
    expect(bare[2]).toMatchObject({ stage: 'summary', reason: 'last' });
    const full = planPresentation([
      slide('Мышь'),
      slide('Кнопки', 'Левая'),
      slide('Колесо', 'Крутит'),
    ]);
    expect(full[2]).toMatchObject({ stage: 'theory', reason: 'default' });
  });

  it('a slide alone, or two, are not given roles by their place', () => {
    expect(planPresentation([slide('Мышь')]).map((p) => p.stage)).toEqual(['theory']);
    expect(planPresentation([slide('Мышь'), slide('Клавиатура')]).map((p) => p.stage)).toEqual([
      'greeting',
      'theory',
    ]);
  });

  it('lettered answers are a question even without a question mark', () => {
    const [plan1] = planPresentation([slide('Выбери устройство ввода', 'А) монитор', 'Б) мышь')]);
    // "Выбери" is not "выполни": no stage word, so it is theory — but it looks like a question.
    expect(plan1?.proposals).toEqual(['question']);
  });
});

describe('the lesson', () => {
  const plan = planPresentation(DECK);

  it('as the rules said, every slide a slide: stages in order, the lesson plays', () => {
    const doc = lessonFromPresentation(
      withImages(DECK),
      defaultChoices(plan),
      { goal: false, reflection: false },
      WORDS,
    );
    expect(doc.stages.map((s) => [s.key, s.title, s.minutes, s.blocks.length])).toEqual([
      ['greeting', 'Приветствие', 2, 1],
      ['goal', 'Цель', 3, 1],
      ['theory', 'Теория', 10, 3],
      ['practice', 'Практика', 20, 2],
      ['reflection', 'Рефлексия', 7, 1],
      ['summary', 'Итоги', 3, 2],
    ]);
    expect(doc.stages.every((s) => s.blocks.every((b) => b.kind === 'slide'))).toBe(true);
    expect(doc.stages[1]?.blocks[0]).toMatchObject({
      title: 'Цель урока',
      bullets: ['Узнаем, зачем нужны клавиши', 'Научимся печатать большую букву'],
    });
    expect(doc.stages[2]?.blocks[0]).toMatchObject({ text: 'Enter начинает новую строку.' });
    // Slides only: nothing to consolidate with, no reflection.
    expect(lessonGaps(doc)).toEqual(['practice', 'reflection']);
    LessonSchema.parse(authoredToLesson({ id: `u-${'a'.repeat(32)}`, title: 'У', topic: '', doc }));
  });

  it('with the teacher’s choices: a question with its right answer, pairs, steps, a sentence', () => {
    const choices = defaultChoices(plan);
    const set = (i: number, change: Partial<(typeof choices)[number]>): void => {
      choices[i] = {
        ...(choices[i] ?? { take: true, stage: 'theory', as: 'slide', correct: [] }),
        ...change,
      };
    };
    set(0, { take: false });
    set(3, { as: 'question', correct: [1] });
    set(4, { as: 'match', stage: 'practice' });
    set(5, { as: 'order' });
    set(7, { as: 'sentence' });
    const doc = lessonFromPresentation(
      withImages(DECK),
      choices,
      { goal: false, reflection: false },
      WORDS,
    );
    const blocks = doc.stages.flatMap((s) => s.blocks);
    expect(doc.stages.map((s) => s.key)).toEqual([
      'goal',
      'theory',
      'practice',
      'reflection',
      'summary',
    ]);
    expect(blocks.find((b) => b.kind === 'question')).toMatchObject({
      text: 'Какая клавиша начинает новую строку?',
      mode: 'single',
      options: [
        { text: 'Пробел', correct: false },
        { text: 'Enter', correct: true },
        { text: 'Shift', correct: false },
      ],
    });
    // The pairs were moved to the practice and stand there before the steps, as in the deck.
    expect(doc.stages[2]?.blocks.map((b) => (b.kind === 'task' ? b.task.type : b.kind))).toEqual([
      'match',
      'order',
      'slide',
    ]);
    expect(doc.stages[2]?.blocks[1]).toMatchObject({
      prompt: 'Практическая работа',
      task: { steps: ['Открой Блокнот', 'Поставь курсор', 'Напечатай слово'] },
    });
    expect(blocks.find((b) => b.kind === 'poll')).toEqual({
      id: expect.any(String) as string,
      kind: 'poll',
      mode: 'sentence',
      text: 'Сегодня я узнал…',
    });
    expect(lessonGaps(doc)).toEqual([]);
  });

  it('a question whose right answer is not marked is made, and is not ready', () => {
    const choices = defaultChoices(plan);
    choices[3] = { take: true, stage: 'theory', as: 'question', correct: [] };
    const doc = lessonFromPresentation(
      withImages(DECK),
      choices,
      { goal: false, reflection: false },
      WORDS,
    );
    const lesson = authoredToLesson({ id: `u-${'b'.repeat(32)}`, title: 'У', topic: '', doc });
    // Not asked half-made: the class sees a slide in its place.
    expect(lesson.screens.some((s) => s.kind === 'question')).toBe(false);
  });

  it('adds a goal and a reflection when asked', () => {
    const deck = [slide('Мышь'), slide('Мышь двигает указатель'), slide('Кнопки', 'Левая')];
    const doc = lessonFromPresentation(
      withImages(deck),
      defaultChoices(planPresentation(deck)),
      { goal: true, reflection: true },
      WORDS,
    );
    expect(doc.stages.map((s) => [s.key, s.blocks.map((b) => b.kind)])).toEqual([
      ['greeting', ['slide']],
      ['goal', ['slide']],
      ['theory', ['slide', 'slide']],
      ['reflection', ['poll']],
    ]);
    expect(lessonGaps(doc)).toEqual(['practice']);
  });

  it('a slide with its page from the PDF is the picture alone', () => {
    const image = { sha: 'a'.repeat(64), ext: 'webp' as const, width: 1600, height: 900 };
    const deck: PresentationSlide[] = [
      { ...slide('Мышь', 'Двигает указатель'), image, page: true },
      { ...slide('Кнопки', 'Левая'), image, page: false },
    ];
    const doc = lessonFromPresentation(
      deck,
      defaultChoices(planPresentation(deck)),
      { goal: false, reflection: false },
      WORDS,
    );
    const [page, own] = doc.stages.flatMap((s) => s.blocks);
    expect(page).toMatchObject({ title: '', text: '', bullets: [], image });
    expect(own).toMatchObject({ title: 'Кнопки', text: 'Левая', image });
  });

  it('no slide taken is still a lesson', () => {
    const doc = lessonFromPresentation(
      withImages([slide('Мышь')]),
      [{ take: false, stage: 'theory', as: 'slide', correct: [] }],
      { goal: false, reflection: false },
      WORDS,
    );
    expect(doc.stages.map((s) => [s.key, s.blocks.length])).toEqual([['theory', 0]]);
  });
});
