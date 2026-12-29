import type { Screen } from './lesson.js';
import type { Participant } from './protocol.js';

/**
 * The practice at a glance (stage 9, L4): the tasks of a stage — steps the child marks done, typing
 * tasks and trainer levels the lesson checks itself — and where each child is among them.
 */

export interface BoardRow {
  /** Screen number in the lesson, from 0. */
  screen: number;
  kind: 'step' | 'type' | 'game' | 'task' | 'frame';
  /** The task's own number among its kind: "Шаг 3", "Задание 5". */
  n: number | null;
  /** What the task says, in plain text; empty when the screen has no words of its own. */
  title: string;
  /** Children who did it, and all of them counted. */
  done: number;
  total: number;
  /** Children whose next task this is, in the order of the class. */
  at: string[];
}

export interface PracticeBoard {
  /** The tasks everybody is to do, in the lesson's order. */
  required: BoardRow[];
  /** Harder and free tasks, for those who finished the rest. */
  extra: BoardRow[];
  /** Children who did every task of the stage. */
  finished: string[];
  /** Children counted: those in the lesson now. */
  total: number;
}

type Task = Pick<BoardRow, 'screen' | 'kind' | 'n' | 'title'> & { extra: boolean };

/** The words of a step's heading, without the markup around them. */
function headingOf(html: string): string {
  const heading = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(html)?.[1] ?? '';
  return heading
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function taskOf(screen: Screen, index: number): Task | null {
  switch (screen.kind) {
    case 'step':
      return {
        screen: index,
        kind: 'step',
        n: screen.step,
        title: headingOf(screen.html),
        // One star, or none marked: for everybody. Two, three and "free" are for the quick ones.
        extra: screen.level !== null && screen.level !== 1,
      };
    case 'type':
      return { screen: index, kind: 'type', n: screen.n, title: screen.question, extra: false };
    case 'game':
      return {
        screen: index,
        kind: 'game',
        n: screen.n,
        title: screen.level.say,
        extra: screen.level.stars > 1,
      };
    case 'task':
      // A consolidation task of a teacher's lesson (stage 11, E1): for everybody.
      return { screen: index, kind: 'task', n: screen.n, title: screen.prompt, extra: false };
    case 'frame':
      // The author's own task (ADR-041); a step only to look at has no number.
      return screen.n === null
        ? null
        : {
            screen: index,
            kind: 'frame',
            n: screen.n,
            title: screen.title,
            extra: screen.extra,
          };
    default:
      return null;
  }
}

/** The tasks among these screens (a stage's, or the whole lesson's when `range` is null). */
export function boardTasks(
  screens: readonly Screen[],
  range: { from: number; to: number } | null,
): Task[] {
  const from = range?.from ?? 0;
  const to = range?.to ?? screens.length - 1;
  const tasks: Task[] = [];
  for (let i = from; i <= to && i < screens.length; i++) {
    const screen = screens[i];
    const task = screen ? taskOf(screen, i) : null;
    if (task) tasks.push(task);
  }
  return tasks;
}

const did = (p: Participant, task: Task): boolean =>
  task.kind === 'step' ? p.steps.includes(task.screen) : p.doneScreens.includes(task.screen);

/**
 * Where the class is. A child stands "at" their first task not done yet: a required one, or — with
 * all of those done — an extra one. Only children in the lesson now are counted; the others are
 * the teacher's "not here" list, not somebody to wait for.
 */
export function practiceBoard(
  screens: readonly Screen[],
  range: { from: number; to: number } | null,
  participants: readonly Participant[],
): PracticeBoard {
  const tasks = boardTasks(screens, range);
  const here = participants.filter((p) => p.online);
  const row = (task: Task): BoardRow => ({
    screen: task.screen,
    kind: task.kind,
    n: task.n,
    title: task.title,
    done: here.filter((p) => did(p, task)).length,
    total: here.length,
    at: [],
  });
  const required = tasks.filter((t) => !t.extra);
  const extra = tasks.filter((t) => t.extra);
  const board: PracticeBoard = {
    required: required.map(row),
    extra: extra.map(row),
    finished: [],
    total: here.length,
  };
  if (tasks.length === 0) return board;
  for (const p of here) {
    const next = required.findIndex((t) => !did(p, t));
    if (next >= 0) {
      board.required[next]?.at.push(p.id);
      continue;
    }
    const more = extra.findIndex((t) => !did(p, t));
    if (more >= 0) board.extra[more]?.at.push(p.id);
    else board.finished.push(p.id);
  }
  return board;
}
