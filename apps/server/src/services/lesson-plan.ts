import {
  emptyAuthoredPlan,
  type AuthoredLessonDoc,
  type AuthoredPlanLabels,
  type Locale,
} from '@sinf/shared';
import { buildDocx, type DocxBlock } from './docx.js';

/**
 * The lesson plan of a teacher's lesson (fix_bug F6, ADR-031): as a Word file to print or hand in,
 * and the words "Подготовка к уроку" lays it out with. An empty field is a line to write on by hand.
 */

interface Words extends AuthoredPlanLabels {
  title: string;
  topic: string;
  grade: string;
  date: string;
  author: string;
  goalsHeading: string;
  equipment: string;
  course: string;
  n: string;
  stage: string;
  minutes: string;
  grading: string;
  file: string;
}

const WORDS: Record<Locale, Words> = {
  ru: {
    title: 'Поурочный план',
    topic: 'Тема урока',
    grade: 'Класс',
    date: 'Дата',
    author: 'Учитель',
    goalsHeading: 'Цели урока',
    goals: { edu: 'Образовательная', dev: 'Развивающая', upbr: 'Воспитательная' },
    lessonType: 'Тип урока',
    methods: 'Методы и формы работы',
    equipment: 'Оборудование',
    course: 'Ход урока',
    n: '№',
    stage: 'Этап',
    minutes: 'Мин',
    teacher: 'Деятельность учителя',
    students: 'Деятельность учеников',
    outcomes: 'Планируемые результаты',
    grading: 'Оценивание',
    homework: 'Домашнее задание',
    file: 'Поурочный план',
  },
  uz: {
    title: 'Dars ishlanmasi',
    topic: 'Dars mavzusi',
    grade: 'Sinf',
    date: 'Sana',
    author: 'O‘qituvchi',
    goalsHeading: 'Dars maqsadlari',
    goals: { edu: 'Ta’limiy', dev: 'Rivojlantiruvchi', upbr: 'Tarbiyaviy' },
    lessonType: 'Dars turi',
    methods: 'Usul va shakllar',
    equipment: 'Jihozlar',
    course: 'Darsning borishi',
    n: '№',
    stage: 'Bosqich',
    minutes: 'Daq',
    teacher: 'O‘qituvchi faoliyati',
    students: 'O‘quvchilar faoliyati',
    outcomes: 'Kutilayotgan natijalar',
    grading: 'Baholash',
    homework: 'Uyga vazifa',
    file: 'Dars ishlanmasi',
  },
  en: {
    title: 'Lesson plan',
    topic: 'Topic',
    grade: 'Grade',
    date: 'Date',
    author: 'Teacher',
    goalsHeading: 'Lesson goals',
    goals: { edu: 'Learning', dev: 'Developmental', upbr: 'Character' },
    lessonType: 'Lesson type',
    methods: 'Methods and forms of work',
    equipment: 'Equipment',
    course: 'Lesson stages',
    n: 'No.',
    stage: 'Stage',
    minutes: 'Min',
    teacher: 'Teacher',
    students: 'Students',
    outcomes: 'Expected outcomes',
    grading: 'Grading',
    homework: 'Homework',
    file: 'Lesson plan',
  },
};

export function planLabels(locale: Locale): AuthoredPlanLabels {
  return WORDS[locale];
}

/** "Поурочный план — Мышь.docx": the lesson's title, without what a file name may not hold. */
export function lessonPlanFileName(title: string, locale: Locale): string {
  const clean = title
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${WORDS[locale].file}${clean ? ` — ${clean}` : ''}.docx`;
}

const BLANK = '____________________________';

export interface PlanLesson {
  title: string;
  topic: string;
  grade: number;
  ownerName: string;
  doc: AuthoredLessonDoc;
}

/** The blocks of the plan, in the order a school's form has them. */
export function lessonPlanBlocks(lesson: PlanLesson, locale: Locale): DocxBlock[] {
  const w = WORDS[locale];
  const plan = lesson.doc.plan ?? emptyAuthoredPlan();
  const line = (label: string, value: string): DocxBlock => ({
    kind: 'p',
    runs: [{ text: `${label}: `, bold: true }, { text: value.trim() || BLANK }],
  });
  const section = (heading: string, value: string): DocxBlock[] => [
    { kind: 'p', style: 'heading', runs: [{ text: heading }] },
    { kind: 'p', runs: [{ text: value.trim() || BLANK }] },
  ];
  const equipment = plan.equipment
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-•*–]\s*/, '').trim())
    .filter(Boolean);
  let at = 0;
  const stages = lesson.doc.stages.map((s, i) => {
    const from = at;
    at += s.minutes;
    return [
      String(i + 1),
      s.title,
      `${s.minutes} (${from}–${at})`,
      s.teacher?.trim() ?? '',
      s.students?.trim() ?? '',
    ];
  });
  return [
    { kind: 'p', style: 'title', runs: [{ text: w.title }] },
    line(w.topic, lesson.topic.trim() ? `${lesson.title} — ${lesson.topic}` : lesson.title),
    line(w.grade, String(lesson.grade)),
    line(w.date, ''),
    line(w.author, lesson.ownerName),
    { kind: 'p', style: 'heading', runs: [{ text: w.goalsHeading }] },
    line(w.goals.edu, plan.goals.edu),
    line(w.goals.dev, plan.goals.dev),
    line(w.goals.upbr, plan.goals.upbr),
    line(w.lessonType, plan.lessonType),
    line(w.methods, plan.methods),
    line(w.equipment, equipment.join('; ')),
    { kind: 'p', style: 'heading', runs: [{ text: w.course }] },
    {
      kind: 'table',
      widths: [500, 1900, 1100, 2970, 2970],
      rows: [[w.n, w.stage, w.minutes, w.teacher, w.students], ...stages],
    },
    ...section(w.outcomes, plan.outcomes),
    ...section(w.grading, plan.grading),
    ...section(w.homework, plan.homework),
  ];
}

export function lessonPlanDocx(lesson: PlanLesson, locale: Locale): Uint8Array {
  return buildDocx(lessonPlanBlocks(lesson, locale));
}
