import { z } from 'zod';

/**
 * Consolidation tasks of a teacher's lesson (stage 11, E1; ADR-032): pairs, groups, gaps, an order,
 * "find the mistake". A task is data; whether an answer is right is decided here, by the same code
 * in the browser, on the classroom computer and in the tests.
 *
 * Two forms of every task:
 * - a **draft** is what the teacher is typing in the constructor: empty lines are allowed and saved;
 * - a **ready task** is what a screen carries: trimmed, with no empty lines, enough of everything.
 * `readyTask` makes the second from the first, or says with `taskProblem` what is missing.
 *
 * An answer is a list of numbers that point into the task as the teacher wrote it, so the order the
 * child sees (`shuffled`) never matters to the check.
 */

export const TASK_TYPES = ['match', 'sort', 'gap', 'order', 'spot'] as const;
export const TaskTypeSchema = z.enum(TASK_TYPES);
export type TaskType = z.infer<typeof TaskTypeSchema>;

export const TASK_LIMITS = {
  pairs: 6,
  groups: 4,
  groupItems: 8,
  sortItems: 12,
  gaps: 8,
  extra: 6,
  steps: 8,
  lines: 6,
} as const;

const draft = (max: number) => z.string().max(max);
const ready = (max: number) => z.string().trim().min(1).max(max);

function shapes(s: (max: number) => z.ZodString) {
  const few = (n: number) => (s === ready ? n : 0);
  return z.discriminatedUnion('type', [
    /** Join each thing on the left with its match on the right. */
    z.strictObject({
      type: z.literal('match'),
      pairs: z
        .array(z.strictObject({ left: s(60), right: s(60) }))
        .min(few(2))
        .max(TASK_LIMITS.pairs),
    }),
    /** Put every card into its group. */
    z.strictObject({
      type: z.literal('sort'),
      groups: z
        .array(
          z.strictObject({
            name: s(40),
            items: z.array(s(40)).min(few(1)).max(TASK_LIMITS.groupItems),
          }),
        )
        .min(few(2))
        .max(TASK_LIMITS.groups),
    }),
    /** A text with words left out: the teacher writes them in [square brackets]. */
    z.strictObject({
      type: z.literal('gap'),
      text: s(600),
      /** Words that fit nowhere, to choose from. */
      extra: z.array(s(30)).max(TASK_LIMITS.extra),
    }),
    /** Put the steps in the right order: the teacher writes them in it. */
    z.strictObject({
      type: z.literal('order'),
      steps: z.array(s(80)).min(few(2)).max(TASK_LIMITS.steps),
    }),
    /** Find what is wrong among the statements. */
    z.strictObject({
      type: z.literal('spot'),
      lines: z
        .array(z.strictObject({ text: s(120), wrong: z.boolean().default(false) }))
        .min(few(2))
        .max(TASK_LIMITS.lines),
    }),
  ]);
}

export const TaskDraftSchema = shapes(draft);
export type TaskDraft = z.infer<typeof TaskDraftSchema>;

export type TaskProblem =
  'pairs' | 'groups' | 'items' | 'gaps' | 'steps' | 'lines' | 'wrong' | 'same' | 'many';

const key = (value: string): string => value.trim().toLowerCase().replace(/ё/g, 'е');
const unique = (values: readonly string[]): boolean =>
  new Set(values.map(key)).size === values.length;

/** The words left out of a text and what stands between them. `parts` is one longer than `words`. */
export function gapParts(text: string): { parts: string[]; words: string[] } {
  const parts: string[] = [];
  const words: string[] = [];
  let at = 0;
  for (const m of text.matchAll(/\[([^[\]]*)\]/g)) {
    const word = (m[1] ?? '').trim();
    // Empty brackets are text, not a gap: there is nothing to put there.
    if (!word) continue;
    parts.push(text.slice(at, m.index));
    words.push(word);
    at = m.index + m[0].length;
  }
  parts.push(text.slice(at));
  return { parts, words };
}

/** The words a child chooses from, for a text with gaps: the right ones, then the extra ones. */
export function gapBank(task: Extract<TaskDraft, { type: 'gap' }>): string[] {
  return [...gapParts(task.text).words, ...task.extra];
}

/** A draft without its empty lines, every text trimmed: what would be shown to a child. */
function cleaned(task: TaskDraft): TaskDraft {
  const t = (value: string) => value.trim();
  switch (task.type) {
    case 'match':
      return {
        type: 'match',
        pairs: task.pairs
          .map((p) => ({ left: t(p.left), right: t(p.right) }))
          .filter((p) => p.left && p.right),
      };
    case 'sort':
      return {
        type: 'sort',
        groups: task.groups
          .map((g) => ({ name: t(g.name), items: g.items.map(t).filter(Boolean) }))
          .filter((g) => g.name && g.items.length > 0),
      };
    case 'gap':
      return { type: 'gap', text: t(task.text), extra: task.extra.map(t).filter(Boolean) };
    case 'order':
      return { type: 'order', steps: task.steps.map(t).filter(Boolean) };
    case 'spot':
      return {
        type: 'spot',
        lines: task.lines.map((l) => ({ text: t(l.text), wrong: l.wrong })).filter((l) => l.text),
      };
  }
}

function problemOf(task: TaskDraft): TaskProblem | null {
  switch (task.type) {
    case 'match':
      if (task.pairs.length < 2) return 'pairs';
      // Two equal things on the left with different matches cannot be told apart.
      return unique(task.pairs.map((p) => p.left)) ? null : 'same';
    case 'sort': {
      if (task.groups.length < 2) return 'groups';
      const items = task.groups.flatMap((g) => g.items);
      if (items.length > TASK_LIMITS.sortItems) return 'many';
      if (!unique(task.groups.map((g) => g.name))) return 'same';
      return unique(items) ? null : 'same';
    }
    case 'gap': {
      const gaps = gapParts(task.text).words.length;
      if (gaps === 0) return 'gaps';
      return gaps > TASK_LIMITS.gaps ? 'many' : null;
    }
    case 'order':
      if (task.steps.length < 2) return 'steps';
      // Steps that are all the same are in order whatever the child does.
      return new Set(task.steps.map(key)).size < 2 ? 'same' : null;
    case 'spot':
      if (task.lines.length < 2) return 'lines';
      return task.lines.some((l) => l.wrong) ? null : 'wrong';
  }
}

/** Why a draft cannot be given to the class yet; null when it can. */
export function taskProblem(task: TaskDraft): TaskProblem | null {
  return problemOf(cleaned(task));
}

/** A task as a screen carries it: nothing empty, nothing missing. */
export const TaskSchema = shapes(ready).refine((task) => problemOf(task) === null, {
  message: 'a task needs its parts',
});
export type Task = z.infer<typeof TaskSchema>;

/** The task a draft makes, or null while something is missing. */
export function readyTask(task: TaskDraft): Task | null {
  const clean = cleaned(task);
  return problemOf(clean) === null ? clean : null;
}

/** An empty draft of each type, with room for the least a task needs. */
export function emptyTask(type: TaskType): TaskDraft {
  switch (type) {
    case 'match':
      return {
        type,
        pairs: [
          { left: '', right: '' },
          { left: '', right: '' },
          { left: '', right: '' },
        ],
      };
    case 'sort':
      return {
        type,
        groups: [
          { name: '', items: ['', ''] },
          { name: '', items: ['', ''] },
        ],
      };
    case 'gap':
      return { type, text: '', extra: [] };
    case 'order':
      return { type, steps: ['', '', ''] };
    case 'spot':
      return {
        type,
        lines: [
          { text: '', wrong: false },
          { text: '', wrong: false },
          { text: '', wrong: false },
        ],
      };
  }
}

/**
 * How many places an answer has: one per thing on the left, per card, per gap, per step. For "find
 * the mistake" an answer is the chosen lines themselves, so it has no fixed length.
 */
export function taskPlaces(task: Task): number {
  switch (task.type) {
    case 'match':
      return task.pairs.length;
    case 'sort':
      return task.groups.reduce((sum, g) => sum + g.items.length, 0);
    case 'gap':
      return gapParts(task.text).words.length;
    case 'order':
      return task.steps.length;
    case 'spot':
      return task.lines.length;
  }
}

/**
 * The places of an answer that are wrong; none — the task is done.
 *
 * What an answer's numbers mean:
 * - `match`: for each thing on the left, which pair's right side was joined to it;
 * - `sort`: for each card (groups one after another), the group it was put in;
 * - `gap`: for each gap, the word of `gapBank` put there;
 * - `order`: for each place, which of the teacher's steps stands there;
 * - `spot`: the lines the child marked as wrong (the wrong places are then lines, marked or missed).
 *
 * A place left empty (`-1` or missing) is wrong. Equal texts are the same thing: two cards that
 * read alike may be swapped.
 */
export function taskWrong(task: Task, answer: readonly number[]): number[] {
  const wrong: number[] = [];
  switch (task.type) {
    case 'match':
      task.pairs.forEach((pair, i) => {
        const chosen = task.pairs[answer[i] ?? -1];
        if (!chosen || key(chosen.right) !== key(pair.right)) wrong.push(i);
      });
      return wrong;
    case 'sort': {
      let at = 0;
      task.groups.forEach((group, g) => {
        for (let k = 0; k < group.items.length; k++, at++) {
          if (answer[at] !== g) wrong.push(at);
        }
      });
      return wrong;
    }
    case 'gap': {
      const bank = gapBank(task);
      const used = new Set<number>();
      gapParts(task.text).words.forEach((word, i) => {
        const chosen = answer[i] ?? -1;
        const text = bank[chosen];
        // One word of the bank fills one gap.
        if (text === undefined || used.has(chosen) || key(text) !== key(word)) wrong.push(i);
        used.add(chosen);
      });
      return wrong;
    }
    case 'order':
      task.steps.forEach((step, i) => {
        const chosen = task.steps[answer[i] ?? -1];
        if (chosen === undefined || key(chosen) !== key(step)) wrong.push(i);
      });
      return wrong;
    case 'spot': {
      const marked = new Set(answer);
      task.lines.forEach((line, i) => {
        if (marked.has(i) !== line.wrong) wrong.push(i);
      });
      return wrong;
    }
  }
}

/** An answer that is right: what the screen of a task already done shows. */
export function taskSolution(task: Task): number[] {
  switch (task.type) {
    case 'match':
      return task.pairs.map((_, i) => i);
    case 'sort':
      return task.groups.flatMap((group, g) => group.items.map(() => g));
    case 'gap':
      return gapParts(task.text).words.map((_, i) => i);
    case 'order':
      return task.steps.map((_, i) => i);
    case 'spot':
      return task.lines.flatMap((line, i) => (line.wrong ? [i] : []));
  }
}

/** Is the task done with this answer? */
export function checkTask(task: Task, answer: readonly number[]): boolean {
  return taskWrong(task, answer).length === 0;
}

/**
 * The numbers 0…n-1 in an order that depends only on `seed`: each child sees the cards their own
 * way, and the same way after a reload. Never the order they were written in (for two and more) —
 * steps already in order would be a task already done.
 */
export function shuffled(n: number, seed: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i);
  // mulberry32: small, fast, good enough to mix a dozen cards.
  let a = (seed | 0) + 0x6d2b79f5;
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const held = out[i] as number;
    out[i] = out[j] as number;
    out[j] = held;
  }
  if (n > 1 && out.every((value, i) => value === i)) out.push(out.shift() as number);
  return out;
}
