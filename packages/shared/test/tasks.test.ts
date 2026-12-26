import { describe, expect, it } from 'vitest';
import {
  checkTask,
  emptyTask,
  gapBank,
  gapParts,
  readyTask,
  shuffled,
  TASK_TYPES,
  taskPlaces,
  taskProblem,
  TaskSchema,
  taskSolution,
  taskWrong,
  type Task,
  type TaskDraft,
} from '../src/index.js';

/** Stage 11, E1: consolidation tasks — what is ready, and what answer is right. */

const ready = (draft: TaskDraft): Task => {
  const task = readyTask(draft);
  if (!task) throw new Error(`not ready: ${taskProblem(draft)}`);
  return task;
};

describe('match — join the pairs', () => {
  const task = ready({
    type: 'match',
    pairs: [
      { left: 'Мышь', right: 'указывает' },
      { left: 'Клавиатура', right: 'печатает' },
      { left: 'Монитор', right: 'показывает' },
      { left: '', right: '' },
    ],
  });

  it('drops the empty line and has a place per pair', () => {
    expect(task.type === 'match' && task.pairs).toHaveLength(3);
    expect(taskPlaces(task)).toBe(3);
  });

  it('is right only when every left has its own right', () => {
    expect(checkTask(task, [0, 1, 2])).toBe(true);
    expect(taskWrong(task, [1, 0, 2])).toEqual([0, 1]);
    expect(taskWrong(task, [0, -1, 2])).toEqual([1]);
    expect(taskWrong(task, [])).toEqual([0, 1, 2]);
  });

  it('takes equal texts on the right as the same thing', () => {
    const animals = ready({
      type: 'match',
      pairs: [
        { left: 'Кошка', right: 'животное' },
        { left: 'Собака', right: 'животное' },
        { left: 'Берёза', right: 'дерево' },
      ],
    });
    expect(checkTask(animals, [1, 0, 2])).toBe(true);
    expect(checkTask(animals, [2, 0, 2])).toBe(false);
  });

  it('is not ready with one pair, nor with two equal lefts', () => {
    expect(taskProblem({ type: 'match', pairs: [{ left: 'а', right: 'б' }] })).toBe('pairs');
    expect(
      taskProblem({
        type: 'match',
        pairs: [
          { left: 'Мышь', right: 'а' },
          { left: ' мышь ', right: 'б' },
        ],
      }),
    ).toBe('same');
  });
});

describe('sort — every card into its group', () => {
  const task = ready({
    type: 'sort',
    groups: [
      { name: 'Ввод', items: ['мышь', 'клавиатура'] },
      { name: 'Вывод', items: ['монитор', 'принтер', ''] },
      { name: '', items: ['забыли назвать'] },
    ],
  });

  it('keeps named groups with cards; cards are counted one after another', () => {
    expect(task.type === 'sort' && task.groups.map((g) => g.name)).toEqual(['Ввод', 'Вывод']);
    expect(taskPlaces(task)).toBe(4);
  });

  it('checks each card against its group', () => {
    expect(checkTask(task, [0, 0, 1, 1])).toBe(true);
    expect(taskWrong(task, [0, 1, 1, 0])).toEqual([1, 3]);
  });

  it('is not ready with one group, the same card twice, or too many cards', () => {
    expect(taskProblem({ type: 'sort', groups: [{ name: 'а', items: ['б'] }] })).toBe('groups');
    expect(
      taskProblem({
        type: 'sort',
        groups: [
          { name: 'а', items: ['мышь'] },
          { name: 'б', items: ['Мышь'] },
        ],
      }),
    ).toBe('same');
    const many = Array.from({ length: 7 }, (_, i) => `к${i}`);
    expect(
      taskProblem({
        type: 'sort',
        groups: [
          { name: 'а', items: many },
          { name: 'б', items: many.map((m) => `${m}!`) },
        ],
      }),
    ).toBe('many');
  });
});

describe('gap — the words left out', () => {
  const task = ready({
    type: 'gap',
    text: 'Чтобы сохранить файл, нажми [Ctrl] и [S]. Пустые [] — не пропуск.',
    extra: ['Alt', ' '],
  });

  it('finds the gaps and what stands between them', () => {
    if (task.type !== 'gap') throw new Error('gap');
    expect(gapParts(task.text)).toEqual({
      parts: ['Чтобы сохранить файл, нажми ', ' и ', '. Пустые [] — не пропуск.'],
      words: ['Ctrl', 'S'],
    });
    expect(gapBank(task)).toEqual(['Ctrl', 'S', 'Alt']);
    expect(taskPlaces(task)).toBe(2);
  });

  it('is right when each gap has its word, and a word is used once', () => {
    expect(checkTask(task, [0, 1])).toBe(true);
    expect(taskWrong(task, [1, 0])).toEqual([0, 1]);
    expect(taskWrong(task, [0, 2])).toEqual([1]);
    expect(taskWrong(task, [0, 0])).toEqual([1]);
  });

  it('lets equal words stand in either gap', () => {
    const twice = ready({ type: 'gap', text: '[да] и [да], но [нет]', extra: [] });
    expect(checkTask(twice, [1, 0, 2])).toBe(true);
  });

  it('is not ready without a gap or with too many', () => {
    expect(taskProblem({ type: 'gap', text: 'Без пропусков', extra: [] })).toBe('gaps');
    expect(taskProblem({ type: 'gap', text: '[а]'.repeat(9), extra: [] })).toBe('many');
  });
});

describe('order — the steps in their order', () => {
  const task = ready({ type: 'order', steps: ['Включи', 'Открой Paint', '', 'Нарисуй'] });

  it('is right only in the teacher\u2019s order', () => {
    expect(taskPlaces(task)).toBe(3);
    expect(checkTask(task, [0, 1, 2])).toBe(true);
    expect(taskWrong(task, [1, 0, 2])).toEqual([0, 1]);
  });

  it('is not ready with one step or with steps all alike', () => {
    expect(taskProblem({ type: 'order', steps: ['один', ''] })).toBe('steps');
    expect(taskProblem({ type: 'order', steps: ['так', 'Так'] })).toBe('same');
  });
});

describe('spot — find the mistake', () => {
  const task = ready({
    type: 'spot',
    lines: [
      { text: 'Мышь указывает', wrong: false },
      { text: 'Монитор печатает на бумаге', wrong: true },
      { text: 'Клавиатура вводит буквы', wrong: false },
    ],
  });

  it('is right when exactly the wrong lines are marked', () => {
    expect(checkTask(task, [1])).toBe(true);
    expect(taskWrong(task, [])).toEqual([1]);
    expect(taskWrong(task, [0, 1])).toEqual([0]);
  });

  it('is not ready with nothing wrong in it', () => {
    expect(
      taskProblem({
        type: 'spot',
        lines: [
          { text: 'а', wrong: false },
          { text: 'б', wrong: false },
        ],
      }),
    ).toBe('wrong');
  });
});

describe('drafts and screens', () => {
  it('an empty draft of every type is saved, and is not ready', () => {
    for (const type of TASK_TYPES) {
      const draft = emptyTask(type);
      expect(draft.type).toBe(type);
      expect(readyTask(draft)).toBeNull();
      expect(taskProblem(draft)).not.toBeNull();
    }
  });

  it('a screen takes only a ready task', () => {
    expect(TaskSchema.safeParse({ type: 'order', steps: ['а', 'б'] }).success).toBe(true);
    expect(TaskSchema.safeParse({ type: 'order', steps: ['а', ''] }).success).toBe(false);
    expect(TaskSchema.safeParse({ type: 'order', steps: ['а'] }).success).toBe(false);
    expect(TaskSchema.safeParse({ type: 'gap', text: 'нет пропуска', extra: [] }).success).toBe(
      false,
    );
  });
});

describe('the solution', () => {
  it('is a right answer for every type', () => {
    const tasks: TaskDraft[] = [
      {
        type: 'match',
        pairs: [
          { left: 'а', right: '1' },
          { left: 'б', right: '2' },
        ],
      },
      {
        type: 'sort',
        groups: [
          { name: 'А', items: ['а', 'б'] },
          { name: 'Б', items: ['в'] },
        ],
      },
      { type: 'gap', text: '[раз] и [два]', extra: ['три'] },
      { type: 'order', steps: ['первое', 'второе', 'третье'] },
      {
        type: 'spot',
        lines: [
          { text: 'верно', wrong: false },
          { text: 'неверно', wrong: true },
        ],
      },
    ];
    for (const draft of tasks) {
      const task = ready(draft);
      expect(checkTask(task, taskSolution(task))).toBe(true);
    }
  });
});

describe('shuffled', () => {
  it('holds every number once, the same for the same seed', () => {
    for (const n of [1, 2, 3, 6, 12]) {
      const order = shuffled(n, 7);
      expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(shuffled(n, 7)).toEqual(order);
    }
  });

  it('is never the written order: steps in order would be a task already done', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const n of [2, 3, 4]) {
        expect(shuffled(n, seed).every((value, i) => value === i)).toBe(false);
      }
    }
  });

  it('differs between children', () => {
    const orders = new Set(Array.from({ length: 20 }, (_, seed) => shuffled(6, seed).join()));
    expect(orders.size).toBeGreaterThan(10);
  });
});
