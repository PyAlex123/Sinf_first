import { courseUrl, type Lesson, type LessonPrep, type Screen } from '@sinf/shared';
import { parseFragment } from 'parse5';
import { z } from 'zod';
import { textContent } from './dom.js';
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
  type StagePlan,
  type TrainerCourse,
} from './trainer-lessons.js';
import { readWindowsCode } from './trainer-pages.js';

/**
 * The author's training Windows (stage 14, ADR-042): twelve topics, each two pages of theory with a
 * question and four or five tasks the simulator checks itself. A topic is a lesson.
 */

const text = z.string().min(1);

const TopicSchema = z.object({
  id: z.string().regex(/^[a-z]+$/),
  name: text,
  about: text,
  /** Where the topic belongs: lessons of the state programme and of the club. */
  gos: z.array(text),
  kr: z.array(text),
  th: z.array(z.object({ h: text, q: text, answer: text })).min(1),
  tasks: z.array(z.object({ t: text, d: text, h: z.array(text) })).min(1),
});
export type Topic = z.infer<typeof TopicSchema>;

const WindowsSchema = z.object({
  topics: z.array(TopicSchema).min(1),
  /** The simulator's own drawings: a folder, a memory stick, a bin… */
  pictures: z.record(z.string(), z.string().startsWith('<svg')),
});
export type TrainingWindows = z.infer<typeof WindowsSchema>;

/** The scripts are run until they look for something in the page; by then the topics are there. */
const READER = String.raw`
const vm = require('node:vm');
const code = require('node:fs').readFileSync(0, 'utf8');
const page = vm.createContext(Object.create(null));
vm.runInContext('globalThis.window = globalThis.parent = globalThis; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {} };', page);
let failed = '';
try { vm.runInContext(code, page, { timeout: 20000 }); } catch (error) { failed = String(error && error.message); }
if (!/querySelector/.test(failed)) throw new Error('The scripts did not stop at the page: ' + failed);
process.stdout.write(vm.runInContext('(' + collect + ')()', page));
function collect() {
  return JSON.stringify({
    topics: MODS.map(({ id, name, about, gos, kr, th, tasks }) => ({
      id, name, about, gos, kr,
      th: th.map(({ h, q }) => ({ h, q: q.t, answer: q.o[q.ok] })),
      tasks: tasks.map(({ t, d, h }) => ({ t, d, h })),
    })),
    pictures: {
      okna: SVG.pc, papki: SVG.folder(1, ''), put: SVG.disk, perenos: SVG.usb, korzina: SVG.bin,
      imena: SVG.notepad, tipy: SVG.file('#2b5fb3', 'W'), zip: SVG.zip, yarlyk: SVG.lnk,
      nastroyka: SVG.set, terminal: SVG.term, poryadok: SVG.folder(0, ''),
    },
  });
}
`;

export async function readWindows(sourceDir: string): Promise<TrainingWindows> {
  const code = await readWindowsCode(sourceDir);
  return WindowsSchema.parse(JSON.parse(await runIsolated(READER, code)));
}

export const WINDOWS_COURSE = 'uchebnaya-windows';

/**
 * The author gives no time for a topic: a beginning, two pages of theory, tasks with the break of
 * every practice, an end.
 */
const MINUTES = { greeting: 2, theory: 8, practice: [9, 4, 9], summary: 3 };

const GRADING =
  '<p>Верный ответ на вопрос теории — одна звезда. За задание — три; каждая подсказка снимает одну, ' +
  'но не меньше одной звезды остаётся.</p>';

const plain = (html: string): string => escapeHtml(textContent(parseFragment(html)).trim());

export function windowsCourse({ topics, pictures }: TrainingWindows): TrainerCourse {
  const preps = new Map<string, LessonPrep>();
  const lessons = topics.map((topic, i): Lesson => {
    const id = `win-${topic.id}`;
    const drawing = pictures[topic.id] ?? pictures['okna'] ?? '';
    const icon = pictureCard(
      drawing.replace('<svg ', '<svg x="45" y="20" width="110" height="110" '),
      '#d9ecff',
    );
    const plan = planOf(topic);
    const { stages, prep } = planStages(plan);
    preps.set(id, {
      lead: escapeHtml(topic.about),
      facts: [
        ...timeFacts(plan),
        ...(topic.gos.length > 0
          ? [{ label: 'По программе', value: escapeHtml(topic.gos.join('; ')) }]
          : []),
        ...(topic.kr.length > 0
          ? [{ label: 'В кружке', value: escapeHtml(topic.kr.join('; ')) }]
          : []),
      ],
      goal: `<p>${escapeHtml(topic.about)}</p>`,
      words: [],
      before: [
        'Тренажёр готовит к работе в настоящей Windows: после него повторите те же действия на компьютере.',
      ],
      stages: prep,
      grading: GRADING,
      mistakes: '',
    });
    return trainerLesson(
      {
        id,
        group: 'krujok',
        num: i + 1,
        title: topic.name,
        sub: topic.about,
        icon,
        stages,
        screens: screensOf(topic, i + 1, icon),
        frame: `${courseUrl(TRAINERS_DIR, 'frames/windows.html')}#${topic.id}`,
      },
      courseUrl(WINDOWS_COURSE, `scenarios/${id}.json`),
    );
  });
  return { id: WINDOWS_COURSE, title: 'Учебная Windows', lessons, preps };
}

function screensOf(topic: Topic, number: number, icon: string): Screen[] {
  const step = (
    stage: 'theory' | 'practice',
    index: number,
    title: string,
    stars: number,
  ): Screen => ({
    kind: 'frame',
    stage,
    step: index,
    n: index + 1,
    extra: false,
    title,
    stars,
  });
  return [
    titleSlide(
      'greeting',
      { kicker: `Учебная Windows · Тема ${number}`, title: topic.name, sub: topic.about },
      icon,
    ),
    ...topic.th.map((page, i) => step('theory', i, page.h, 1)),
    ...topic.tasks.map((task, i) => step('practice', topic.th.length + i, task.t, 3)),
    listSlide(
      'summary',
      { label: 'Итог', title: topic.name, items: topic.tasks.map((task) => escapeHtml(task.t)) },
      [icon],
    ),
  ];
}

function planOf(topic: Topic): StagePlan[] {
  const theory = topic.th.map(
    (page) => `<li><b>${plain(page.h)}</b><br>${plain(page.q)} — ${plain(page.answer)}</li>`,
  );
  const tasks = topic.tasks.map(
    (task) =>
      `<li><b>${plain(task.t)}</b><br>${plain(task.d)}${task.h.length > 0 ? `<br>Подсказки: ${task.h.map(plain).join(' ')}` : ''}</li>`,
  );
  return [
    {
      key: 'greeting',
      title: 'начало',
      place: null,
      minutes: [MINUTES.greeting],
      html: `<p>${plain(topic.about)}</p>`,
    },
    {
      key: 'theory',
      title: 'теория',
      place: 'projector',
      minutes: [MINUTES.theory],
      html: `<h4>Вопросы и ответы</h4><ol>${theory.join('')}</ol>`,
    },
    {
      key: 'practice',
      title: 'практика',
      place: 'computer',
      minutes: MINUTES.practice,
      html: `<h4>Задания</h4><ol>${tasks.join('')}</ol>`,
    },
    {
      key: 'summary',
      title: 'итог',
      place: null,
      minutes: [MINUTES.summary],
      html: '<p>Повторяем, что делали в заданиях, и показываем то же на настоящем компьютере.</p>',
    },
  ];
}
