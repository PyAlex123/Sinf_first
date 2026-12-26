import { describe, expect, it } from 'vitest';
import {
  boardTasks,
  ParticipantSchema,
  practiceBoard,
  type Participant,
  type Screen,
} from '../src/index.js';

/** Stage 9, L4: the practice at a glance. */

const slide = (stage: Screen['stage'] = 'practice'): Screen => ({
  kind: 'slide',
  stage,
  layout: 'text',
  html: '<p>x</p>',
});
const step = (n: number, level: 1 | 2 | 3 | 'free' | null, title = `Шаг ${n}`): Screen => ({
  kind: 'step',
  stage: 'practice',
  step: n,
  level,
  html: `<div class="s-num">Шаг ${n}</div><h2>${title}</h2><p>подсказка</p>`,
});
const type = (n: number): Screen => ({
  kind: 'type',
  stage: 'practice',
  question: `Вопрос ${n}`,
  pic: '<svg></svg>',
  word: 'МЯЧ',
  n,
  of: 2,
});
const game = (n: number, stars: 1 | 2 | 3): Screen => ({
  kind: 'game',
  stage: 'practice',
  n,
  level: {
    type: 'pick',
    stars,
    say: `Задание ${n}`,
    opts: [
      ['txt', 'а'],
      ['txt', 'б'],
    ],
    ok: 0,
  },
});

const child = (id: string, over: Partial<Participant> = {}): Participant =>
  ParticipantSchema.parse({
    id,
    number: 1,
    studentId: id,
    name: id,
    online: true,
    screenIndex: 0,
    stars: 0,
    doneScreens: [],
    steps: [],
    practiceStars: null,
    hand: false,
    hidden: false,
    fullscreen: true,
    escapes: 0,
    virtual: false,
    pc: null,
    check: null,
    lastSeenAt: 1000,
    ...over,
  });

describe('practiceBoard', () => {
  //            0        1           2            3           4                5
  const lesson = [
    slide('theory'),
    step(1, 1),
    step(2, null),
    step(3, 2),
    step(4, 'free'),
    slide('summary'),
  ];
  const range = { from: 1, to: 4 };

  it('takes the tasks of the stage: required, and the harder and free ones apart', () => {
    const tasks = boardTasks(lesson, range);
    expect(tasks.map((t) => [t.screen, t.kind, t.n, t.extra])).toEqual([
      [1, 'step', 1, false],
      [2, 'step', 2, false],
      [3, 'step', 3, true],
      [4, 'step', 4, true],
    ]);
    // Without a range — the whole lesson; slides are never tasks.
    expect(boardTasks(lesson, null)).toHaveLength(4);
    expect(boardTasks([slide(), slide()], null)).toEqual([]);
  });

  it('reads the title of a step from its heading, as plain text', () => {
    const [task] = boardTasks([step(1, 1, 'Открой <b>Paint</b>:&nbsp;щёлк &amp; щёлк')], null);
    expect(task?.title).toBe('Открой Paint: щёлк & щёлк');
    const bare: Screen = {
      kind: 'step',
      stage: 'practice',
      step: 1,
      level: 1,
      html: '<p>без заголовка</p>',
    };
    expect(boardTasks([bare], null)[0]?.title).toBe('');
  });

  it('puts every child at their first task not done yet', () => {
    const board = practiceBoard(lesson, range, [
      child('new'),
      child('one', { steps: [1] }),
      // Out of order: the second is done, the first is not — still at the first.
      child('skipped', { steps: [2] }),
      child('required', { steps: [2, 1] }),
      child('extra', { steps: [1, 2, 3] }),
      child('all', { steps: [1, 2, 3, 4] }),
    ]);
    expect(board.total).toBe(6);
    expect(board.required.map((r) => [r.screen, r.done, r.at])).toEqual([
      [1, 4, ['new', 'skipped']],
      [2, 4, ['one']],
    ]);
    expect(board.extra.map((r) => [r.screen, r.done, r.at])).toEqual([
      [3, 2, ['required']],
      [4, 1, ['extra']],
    ]);
    expect(board.finished).toEqual(['all']);
    expect(board.required.every((r) => r.total === 6)).toBe(true);
  });

  it('counts tasks the lesson checks itself by the stars given', () => {
    const tasks = [type(1), game(1, 1), game(2, 3)];
    const board = practiceBoard(tasks, null, [
      child('a', { doneScreens: [0] }),
      // A step pressed on a screen that is not a step counts for nothing.
      child('b', { doneScreens: [0, 1], steps: [2] }),
      child('c', { doneScreens: [0, 1, 2] }),
    ]);
    expect(board.required.map((r) => [r.kind, r.title, r.done, r.at])).toEqual([
      ['type', 'Вопрос 1', 3, []],
      ['game', 'Задание 1', 2, ['a']],
    ]);
    expect(board.extra.map((r) => [r.done, r.at])).toEqual([[1, ['b']]]);
    expect(board.finished).toEqual(['c']);
  });

  it('waits only for those who are in the lesson now', () => {
    const board = practiceBoard(lesson, range, [
      child('here'),
      child('gone', { online: false, steps: [1] }),
    ]);
    expect(board.total).toBe(1);
    expect(board.required[0]).toMatchObject({ done: 0, total: 1, at: ['here'] });
    // A stage without tasks, or an empty class: nothing to wait for, nobody finished.
    expect(practiceBoard([slide()], null, [child('x')])).toEqual({
      required: [],
      extra: [],
      finished: [],
      total: 1,
    });
    expect(practiceBoard(lesson, range, []).finished).toEqual([]);
  });
});

describe('consolidation tasks of a teacher’s lesson (stage 11, E1)', () => {
  it('are tasks for everybody; a reflection is not a task', () => {
    const screens: Screen[] = [
      slide(),
      {
        kind: 'task',
        stage: 'practice',
        n: 1,
        prompt: 'Расставь по порядку',
        task: { type: 'order', steps: ['а', 'б'] },
      },
      { kind: 'poll', stage: 'practice', mode: 'light', text: '' },
    ];
    expect(boardTasks(screens, null)).toEqual([
      { screen: 1, kind: 'task', n: 1, title: 'Расставь по порядку', extra: false },
    ]);
  });
});
