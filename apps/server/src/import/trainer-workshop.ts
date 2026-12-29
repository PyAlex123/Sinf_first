import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { courseUrl, type Lesson, type LessonPrep, type Screen } from '@sinf/shared';
import { z } from 'zod';
import { runIsolated } from './isolated.js';
import {
  escapeHtml,
  listSlide,
  pictureCard,
  planStages,
  timeFacts,
  titleSlide,
  trainerLesson,
  TRAINERS_DIR,
  upperFirst,
  type StagePlan,
  type TrainerCourse,
} from './trainer-lessons.js';
import { bundleWorkshop } from './trainer-pages.js';

/**
 * The author's 22 lessons about hardware (stage 14, ADR-042): their data (`lessons/data/*.js`)
 * already hold the plan of 45 minutes, the tasks and the teacher's notes. A task is a step of the
 * frame; the slides around it are made of the same data, nothing is added to them.
 */

const text = z.string().min(1);
const option = z.union([text, z.looseObject({ text })]);
const optionText = (o: z.infer<typeof option>): string => (typeof o === 'string' ? o : o.text);

const BlockSchema = z.discriminatedUnion('type', [
  z.looseObject({
    type: z.literal('explore'),
    title: text,
    items: z.array(z.looseObject({ t: text, title: text, text })).min(1),
  }),
  z.looseObject({
    type: z.literal('find'),
    title: text,
    items: z.array(z.looseObject({ ask: text, t: text })).min(1),
  }),
  z.looseObject({ type: z.literal('build'), title: text }),
  z.looseObject({ type: z.literal('shop'), title: text }),
  z.looseObject({
    type: z.literal('fault'),
    title: text,
    symptom: text,
    causes: z.array(text).min(1),
  }),
  z.looseObject({
    type: z.literal('drivers'),
    ask: text,
    model: text,
    drivers: z.array(text).min(1),
  }),
  z.looseObject({ type: z.literal('rest') }),
  z.looseObject({
    type: z.literal('choice'),
    ask: text,
    options: z.array(option).min(2),
    right: z.number().int().optional(),
    why: text.optional(),
  }),
  z.looseObject({ type: z.literal('multi'), ask: text, right: z.array(text).min(1) }),
  z.looseObject({
    type: z.literal('text'),
    ask: text,
    fields: z
      .array(
        z.looseObject({
          label: z.string().optional(),
          num: z.number().optional(),
          answer: z.union([text, z.array(text)]).optional(),
          unit: z.string().optional(),
        }),
      )
      .min(1),
  }),
  z.looseObject({ type: z.literal('order'), ask: text, items: z.array(text).min(2) }),
  z.looseObject({
    type: z.literal('match'),
    ask: text,
    pairs: z.array(z.array(z.string()).min(2)).min(2),
  }),
  z.looseObject({
    type: z.literal('sort'),
    ask: text,
    groups: z.array(z.looseObject({ name: text, items: z.array(option).min(1) })).min(2),
  }),
]);
type Block = z.infer<typeof BlockSchema>;
type Task = Exclude<Block, { type: 'rest' }>;

const WorkshopLessonSchema = z.looseObject({
  title: text,
  goal: text,
  outcome: text,
  teacher: z.looseObject({
    /** Seven rows: beginning, theory, work, rest, work, consolidation, end. */
    plan: z.array(z.tuple([z.number().int().positive(), text])).length(7),
    real: text.optional(),
    trouble: text,
  }),
  blocks: z.array(BlockSchema).min(3),
});
export type WorkshopLesson = z.infer<typeof WorkshopLessonSchema>;

const WorkshopSchema = z.object({
  classes: z
    .array(
      z.looseObject({
        id: z.number().int().min(1).max(11),
        about: text,
        lessons: z.array(WorkshopLessonSchema).min(1),
      }),
    )
    .min(1),
  /** What a part is called in the author's answers: "cpu" → "процессор". */
  names: z.record(z.string(), text),
  /** Outline pictures of the parts, 24×24. */
  icons: z.record(z.string(), text),
});
export type Workshop = z.infer<typeof WorkshopSchema>;

const READER = String.raw`
const vm = require('node:vm');
const page = vm.createContext(Object.create(null));
vm.runInContext(require('node:fs').readFileSync(0, 'utf8'), page, { timeout: 20000 });
process.stdout.write(page.result);
`;

/** An object literal of a module that cannot be loaded here: it draws with three.js as it starts. */
async function literal(file: string, start: string): Promise<string> {
  const code = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
  const from = code.indexOf(start);
  const to = code.indexOf('\n}', from);
  if (from < 0 || to < 0) throw new Error(`${file}: "${start}" was not found`);
  return code.slice(from + start.length, to + 2);
}

export async function readWorkshop(sourceDir: string): Promise<Workshop> {
  const names = await literal(join(sourceDir, 'lessons/scenes.js'), 'export const NAMES = ');
  const icons = await literal(join(sourceDir, 'lessons/devices.js'), 'Object.assign(ICONS, ');
  const code = await bundleWorkshop(
    sourceDir,
    `import { CLASSES } from './lessons/data/index.js';
     import { ICONS } from './js/icons.js';
     globalThis.result = JSON.stringify({
       classes: CLASSES, names: ${names}, icons: { ...ICONS, ...${icons} },
     });`,
  );
  return WorkshopSchema.parse(JSON.parse(await runIsolated(READER, code)));
}

// ---------- pictures

const FIELD = '#ffeccf';
/** Names of targets that have a picture under another name. */
const LIKE: Readonly<Record<string, string>> = {
  unit: 'case',
  cooler: 'fan',
  fans: 'fan',
  flash: 'usb',
  green: 'headphones',
  pink: 'mic',
  video: 'monitor',
  inlet: 'plug',
  socket: 'cpu',
  dimm: 'ram',
  m2: 'ssd',
  pcie: 'gpu',
  button: 'power',
  speakers: 'speaker',
};

const ICON: Readonly<Record<string, readonly string[]>> = {
  4: ['case', 'cable', 'cpu', 'door'],
  5: ['case', 'ram', 'usb', 'mobo'],
  6: ['cpu', 'mobo', 'printer', 'gpu', 'power'],
  9: ['plug', 'case', 'cpu', 'ssd', 'fan', 'door', 'usb', 'power', 'mobo'],
};

function picture(workshop: Workshop, name: string): string {
  const drawing = workshop.icons[LIKE[name] ?? name] ?? workshop.icons['cable'];
  return pictureCard(
    `<g transform="translate(46 21) scale(4.5)" fill="none" stroke="#b5650a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${drawing}</g>`,
    FIELD,
  );
}

// ---------- what the teacher reads

const NAME: Readonly<Partial<Record<Task['type'], string>>> = {
  explore: 'Рассматриваем в 3D',
  drivers: 'Драйверы',
};

function taskTitle(task: Task): string {
  if (task.type === 'fault') return `${task.title}. ${task.symptom}`;
  return 'title' in task && typeof task.title === 'string'
    ? task.title
    : 'ask' in task
      ? String(task.ask)
      : (NAME[task.type] ?? '');
}

/** The right answer in a line, as the author's page for the teacher gives it. */
export function answerOf(task: Task, names: Readonly<Record<string, string>>): string {
  switch (task.type) {
    case 'explore':
      return task.items.map((x) => x.title).join(', ');
    case 'find':
      return task.items.map((x) => `${x.ask.replace(/\?$/, '')}: ${names[x.t] ?? x.t}`).join('; ');
    case 'choice': {
      const right = task.options[task.right ?? 0];
      return right === undefined ? '' : optionText(right);
    }
    case 'multi':
      return task.right.join('; ');
    case 'text':
      return task.fields
        .map((f) => {
          const answer =
            f.num !== undefined ? String(f.num).replace('.', ',') : [f.answer].flat()[0];
          return `${f.label ? `${f.label}: ` : ''}${answer ?? ''}${f.unit ? ` ${f.unit}` : ''}`;
        })
        .join('; ');
    case 'order':
      return task.items.map((t, i) => `${i + 1}) ${t}`).join('; ');
    case 'match':
      return task.pairs.map((p) => `${p[0]} → ${p[1]}`).join('; ');
    case 'sort':
      return task.groups.map((g) => `${g.name}: ${g.items.map(optionText).join(', ')}`).join('. ');
    case 'drivers':
      return `${task.model}: ${task.drivers[0]}`;
    case 'fault':
      return `Причина: ${task.causes[0]?.toLowerCase()}`;
    default:
      return '';
  }
}

const GRADING =
  '<p>За каждое задание — до трёх звёзд: три, если верно с первой попытки не меньше 90 % ответов; ' +
  'две, если не меньше 65 %; одна за выполненное задание. За осмотр деталей и свободную мастерскую ' +
  'звёзд нет.</p>';

/**
 * A row of the author's plan as a slide: "Теория: сокет, тип памяти, мощность" is a heading and a
 * list, "Беседа: что из этого есть дома? Показ на экране" — the question. `lesson` is the heading of
 * a list that is called no more than "Теория". Two things or one are a sentence, and stay one.
 */
export function rowSlide(row: string, lesson: string): { title: string; items: string[] } {
  const [, head, rest] = /^([^:]+): (.+)$/.exec(row) ?? [];
  if (head === undefined || rest === undefined) return { title: row, items: [] };
  const question = /^[^?]+\?/.exec(rest)?.[0];
  if (question) return { title: upperFirst(question), items: [] };
  const items = rest.split(', ').map((item) => escapeHtml(upperFirst(item)));
  if (head !== 'Теория')
    return items.length > 2 ? { title: head, items } : { title: row, items: [] };
  return items.length === 1 ? { title: upperFirst(rest), items: [] } : { title: lesson, items };
}

const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

const FREE = 'Свободная мастерская';

export function workshopCourses(workshop: Workshop): TrainerCourse[] {
  return workshop.classes.map(({ id: grade, about, lessons }) => {
    const courseId = `${grade}-klass-pk`;
    const preps = new Map<string, LessonPrep>();
    return {
      id: courseId,
      title: `${grade} класс · Мастерская ПК`,
      preps,
      lessons: lessons.map((raw, i): Lesson => {
        const num = i + 1;
        const id = `${grade}-pk${num}`;
        const icon = picture(workshop, ICON[grade]?.[i] ?? 'case');
        const { plan, prep } = scenario(workshop, raw, about);
        const { stages, prep: prepStages } = planStages(plan);
        preps.set(id, { ...prep, stages: prepStages });
        return trainerLesson(
          {
            id,
            group: 'krujok',
            num,
            title: raw.title,
            sub: raw.goal,
            icon,
            stages,
            screens: screensOf(workshop, raw, {
              kicker: `${grade} класс · Мастерская ПК · Занятие ${num}`,
              icon,
            }),
            frame: `${courseUrl(TRAINERS_DIR, 'frames/pk.html')}#${grade}-${num}`,
          },
          courseUrl(courseId, `scenarios/${id}.json`),
        );
      }),
    };
  });
}

/** The tasks before the author's break and after it. */
function halves(raw: WorkshopLesson): [Task[], Task[]] {
  const at = raw.blocks.findIndex((b) => b.type === 'rest');
  const tasks = (blocks: Block[]): Task[] => blocks.filter((b): b is Task => b.type !== 'rest');
  return [tasks(raw.blocks.slice(0, at)), tasks(raw.blocks.slice(at))];
}

function screensOf(
  workshop: Workshop,
  raw: WorkshopLesson,
  look: { kicker: string; icon: string },
): Screen[] {
  const [, theory, , , , closing] = raw.teacher.plan.map(([, row]) => row);
  const tasks = halves(raw).flat();
  const screens: Screen[] = [
    titleSlide('greeting', { kicker: look.kicker, title: raw.title, sub: raw.goal }, look.icon),
    listSlide('theory', { label: 'Теория', ...rowSlide(theory ?? raw.goal, raw.title) }, [
      look.icon,
    ]),
  ];
  // What the children are about to look at in 3D, on the projector first.
  for (const task of tasks) {
    if (task.type !== 'explore') continue;
    const parts = chunks(task.items, 3);
    for (const [i, items] of parts.entries()) {
      screens.push(
        listSlide(
          'theory',
          {
            label: 'Теория',
            ...(parts.length > 1 && { kicker: `${i + 1} из ${parts.length}` }),
            title: task.title,
            items: items.map((x) => `<b>${escapeHtml(x.title)}.</b> ${escapeHtml(x.text)}`),
          },
          items.map((x) => picture(workshop, x.t)),
        ),
      );
    }
  }
  let n = 0;
  for (const [step, task] of tasks.entries()) {
    const look = task.type === 'explore';
    if (!look) n += 1;
    screens.push({
      kind: 'frame',
      stage: 'practice',
      step,
      n: look ? null : n,
      extra: false,
      title: taskTitle(task),
      stars: look ? 0 : 3,
    });
  }
  // The game itself, for those who are done: orders, the shop, the exam.
  screens.push({
    kind: 'frame',
    stage: 'practice',
    step: tasks.length,
    n: null,
    extra: true,
    title: FREE,
    stars: 0,
  });
  screens.push(
    listSlide('reflection', { label: 'Закрепление', title: closing ?? raw.goal, items: [] }),
  );
  const answers = tasks.flatMap((task) =>
    task.type === 'choice' && task.why
      ? [
          `<b>${escapeHtml(task.ask)}</b> ${escapeHtml(answerOf(task, {}))}. ${escapeHtml(task.why)}`,
        ]
      : [],
  );
  if (answers.length > 0) {
    screens.push(
      listSlide('reflection', { label: 'Закрепление', title: 'Разбираем ответы', items: answers }),
    );
  }
  screens.push(titleSlide('summary', { kicker: 'Итог', title: raw.outcome }, look.icon));
  return screens;
}

function scenario(
  workshop: Workshop,
  raw: WorkshopLesson,
  about: string,
): { plan: StagePlan[]; prep: Omit<LessonPrep, 'stages'> } {
  const row = (i: number): [number, string] => raw.teacher.plan[i] ?? [0, ''];
  if (!/^Отдых/.test(row(3)[1])) throw new Error(`"${raw.title}": the fourth row is not a rest`);
  const p = (value: string): string => `<p>${escapeHtml(value)}</p>`;
  const { real, trouble } = raw.teacher;
  const [before, after] = halves(raw);
  const answers = (tasks: readonly Task[], start: number): string =>
    `<ol start="${start}">${tasks
      .map((task) => {
        const answer = answerOf(task, workshop.names);
        return `<li><b>${escapeHtml(taskTitle(task))}</b>${answer && `<br>${escapeHtml(answer)}`}</li>`;
      })
      .join('')}</ol>`;
  const part = (i: number): string => {
    const [minutes, title] = row(i);
    return `<h4>${escapeHtml(title)} — ${minutes} мин</h4>`;
  };
  const plan: StagePlan[] = [
    {
      key: 'greeting',
      title: 'приветствие',
      place: null,
      minutes: [row(0)[0]],
      html: p(row(0)[1]),
    },
    {
      key: 'theory',
      title: 'теория',
      place: 'projector',
      minutes: [row(1)[0]],
      html: p(row(1)[1]),
    },
    {
      key: 'practice',
      title: 'практика',
      place: 'computer',
      minutes: [row(2)[0], row(3)[0], row(4)[0]],
      html:
        part(2) +
        answers(before, 1) +
        part(3) +
        part(4) +
        answers(after, before.length + 1) +
        `<p>Кто закончил раньше, открывает следующий экран — «${FREE}»: заказы, магазин, сборка и экзамен.</p>`,
    },
    {
      key: 'reflection',
      title: 'закрепление',
      place: null,
      minutes: [row(5)[0]],
      html: p(row(5)[1]) + (real ? `<h4>На настоящей технике</h4>${p(real)}` : ''),
    },
    {
      key: 'summary',
      title: 'итог',
      place: null,
      minutes: [row(6)[0]],
      html: p(row(6)[1]) + p(raw.outcome),
    },
  ];
  return {
    plan,
    prep: {
      lead: escapeHtml(about),
      facts: [
        ...timeFacts(plan),
        { label: 'Программа', value: 'не нужна: мастерская внутри урока' },
      ],
      goal: p(raw.goal),
      words: [],
      before: [
        'Откройте первое задание практики на самом слабом компьютере класса: мастерская трёхмерная.',
        ...(real ? [`Техника для закрепления. ${escapeHtml(real)}`] : []),
      ],
      grading: GRADING,
      mistakes: p(trouble),
    },
  };
}
