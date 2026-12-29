import {
  LessonSchema,
  type Lesson,
  type LessonPrep,
  type LessonPrepStage,
  type Screen,
  type Stage,
  type StageKey,
} from '@sinf/shared';
import { cleanMarkup } from './import-course.js';

/** What the lessons of both simulators share (stage 14): the slides around the frame, the course. */

/** Pages every lesson of a simulator opens: one copy for all the courses (ADR-042). */
export const TRAINERS_DIR = 'trenazhyory';

export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A picture of a lesson as the author's courses have it: 200×150, a drawing on a coloured field. */
export function pictureCard(drawing: string, field: string): string {
  return cleanMarkup(
    `<svg viewBox="0 0 200 150" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="150" fill="${field}"></rect>${drawing}</svg>`,
  );
}

const figure = (pictures: readonly string[]): string =>
  pictures.length === 0
    ? ''
    : `<div class="s-fig"><div class="pp">${pictures.map((svg) => `<div class="pcard">${svg}</div>`).join('')}</div></div>`;

export function titleSlide(
  stage: StageKey,
  text: { kicker: string; title: string; sub?: string },
  picture?: string,
): Screen {
  const sub = text.sub ? `<p>${escapeHtml(text.sub)}</p>` : '';
  return {
    kind: 'slide',
    stage,
    layout: 'title',
    html:
      `<div class="s-title"><div class="s-kicker">${escapeHtml(text.kicker)}</div>` +
      `<h1 class="h5">${escapeHtml(text.title)}</h1>${sub}</div>` +
      (picture ? `<div class="s-fig"><div class="pcard">${picture}</div></div>` : ''),
  };
}

/** A slide with a heading and a list; `items` are HTML. */
export function listSlide(
  stage: StageKey,
  text: { label: string; kicker?: string; title: string; items: readonly string[] },
  pictures: readonly string[] = [],
): Screen {
  const kicker = text.kicker ? `<div class="s-num">${escapeHtml(text.kicker)}</div>` : '';
  const list = text.items.map((item) => `<li>${item}</li>`).join('');
  return {
    kind: 'slide',
    stage,
    layout: pictures.length > 0 ? 'text' : 'text wide',
    html:
      `<div class="s-text"><div class="s-stage">${escapeHtml(text.label)}</div>${kicker}` +
      `<h2>${escapeHtml(text.title)}</h2>${list ? `<ul class="s-list">${list}</ul>` : ''}</div>` +
      figure(pictures),
  };
}

export interface TrainerCourse {
  id: string;
  title: string;
  lessons: Lesson[];
  /** Scenarios by lesson id. */
  preps: Map<string, LessonPrep>;
}

export interface StagePlan {
  key: StageKey;
  title: string;
  place: Stage['place'];
  /** Minutes of the parts: work, rest, work — or of the whole stage. */
  minutes: readonly number[];
  /** What the teacher reads about the stage: HTML. */
  html: string;
}

const NAMES: Readonly<Record<StageKey, string>> = {
  greeting: 'Начало урока',
  goal: 'Постановка цели',
  theory: 'Теоретическая часть',
  practice: 'Практическая часть',
  reflection: 'Закрепление',
  summary: 'Итог',
};

/** The stages of a lesson and of its scenario, one after another from minute zero. */
export function planStages(plan: readonly StagePlan[]): {
  stages: Stage[];
  prep: LessonPrepStage[];
} {
  let at = 0;
  const stages: Stage[] = [];
  const prep: LessonPrepStage[] = [];
  for (const [i, part] of plan.entries()) {
    const total = part.minutes.reduce((sum, m) => sum + m, 0);
    const range = { startMin: at, endMin: at + total };
    at += total;
    stages.push({
      key: part.key,
      title: part.title,
      ...range,
      place: part.place,
      ...(part.minutes.length > 1 && {
        parts: part.minutes.map((minutes, n) => ({
          kind: n % 2 === 0 ? ('work' as const) : ('rest' as const),
          minutes,
        })),
      }),
    });
    prep.push({
      n: i + 1,
      title: NAMES[part.key],
      minutes: total,
      range: `${range.startMin}–${range.endMin}`,
      place: part.place,
      html: part.html,
    });
  }
  return { stages, prep };
}

/** Facts of every scenario: how long the lesson is, and how much of it at the computer. */
export function timeFacts(plan: readonly StagePlan[]): LessonPrep['facts'] {
  const total = plan.flatMap((p) => p.minutes).reduce((sum, m) => sum + m, 0);
  const work = (plan.find((p) => p.key === 'practice')?.minutes ?? []).filter(
    (_, n) => n % 2 === 0,
  );
  return [
    { label: 'Длительность', value: `${total} минут` },
    {
      label: 'За компьютером',
      value: `${work.reduce((sum, m) => sum + m, 0)} минут: ${work.join(' + ')}`,
    },
  ];
}

/** What each course fills in itself; the rest of the lesson is the same for both simulators. */
export function trainerLesson(
  own: Pick<
    Lesson,
    'id' | 'group' | 'num' | 'title' | 'sub' | 'icon' | 'stages' | 'screens' | 'frame'
  >,
  prepUrl: string,
): Lesson {
  return LessonSchema.parse({
    ...own,
    teacherScenario: null,
    teacherPrep: prepUrl,
    media: [],
    apps: [],
  });
}
