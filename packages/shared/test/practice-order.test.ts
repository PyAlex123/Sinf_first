import { describe, expect, it } from 'vitest';
import {
  createSessionState,
  MISSES_TO_PASS,
  practiceReach,
  reduce,
  type ClientMessage,
  type LessonPlan,
  type SessionState,
  type Stage,
} from '../src/index.js';

/**
 * STAGE10 S5 (author, 2026-12-18): the practice's required tasks go in order — "Дальше" opens when
 * the task is done or tried three times; extra tasks may be skipped; the teacher may let a child go.
 */

const STAGES: Stage[] = [
  { key: 'theory', title: 'теория', startMin: 0, endMin: 10, place: 'projector' },
  { key: 'practice', title: 'практика', startMin: 10, endMin: 30, place: 'computer' },
  { key: 'reflection', title: 'рефлексия', startMin: 30, endMin: 35, place: null },
];
// Theory 0–1; practice 2–6: 2 and 3 required, 4 extra, 5 required, 6 a slide; reflection 7.
const SCREEN_STAGES = [
  'theory',
  'theory',
  'practice',
  'practice',
  'practice',
  'practice',
  'practice',
  'reflection',
];
const PLAN: LessonPlan = {
  stages: STAGES,
  screenStages: SCREEN_STAGES,
  stepScreens: [],
  quiz: null,
  requiredTasks: [2, 3, 5],
};
const T0 = 1_000_000;

function inPractice(plan: LessonPlan = PLAN): SessionState {
  let state = createSessionState({
    id: 's1',
    lessonId: 'g10',
    classId: 'class-1a',
    screenCount: SCREEN_STAGES.length,
    now: T0,
    demoSpeed: 1,
    plan,
  });
  for (const id of ['p1', 'p2']) {
    state = reduce(
      state,
      {
        kind: 'participant.join',
        participantId: id,
        number: id === 'p1' ? 1 : 2,
        studentId: `s-${id}`,
        name: id,
        now: T0,
      },
      plan,
    ).state;
  }
  // "Next stage" into the practice: free mode, everybody on its first screen.
  return teacher(state, { v: 1, type: 'teacher.stage.set', index: 1 }, plan);
}

const teacher = (state: SessionState, message: ClientMessage, plan: LessonPlan = PLAN) =>
  reduce(state, { kind: 'command', role: 'teacher', participantId: null, message, now: T0 }, plan)
    .state;
const child = (state: SessionState, message: ClientMessage, id = 'p1', plan: LessonPlan = PLAN) =>
  reduce(state, { kind: 'command', role: 'student', participantId: id, message, now: T0 }, plan)
    .state;
const goTo = (state: SessionState, index: number, id = 'p1') =>
  child(state, { v: 1, type: 'student.screen.set', index }, id);
const done = (state: SessionState, index: number, id = 'p1') =>
  child(state, { v: 1, type: 'student.screen.done', index, stars: 3 }, id);
const miss = (state: SessionState, index: number, id = 'p1') =>
  child(state, { v: 1, type: 'student.screen.miss', index }, id);
const at = (state: SessionState, id = 'p1') => state.participants[id]?.screenIndex;

describe('practice in order (STAGE10 S5)', () => {
  it('a child cannot go past a required task not done', () => {
    let state = inPractice();
    expect(state.mode).toBe('free');
    expect(at(state)).toBe(2);
    state = goTo(state, 3);
    expect(at(state)).toBe(2);
    state = goTo(state, 6);
    expect(at(state)).toBe(2);
  });

  it('a done task opens the way to the next required one, and the extra one may be skipped', () => {
    let state = done(inPractice(), 2);
    state = goTo(state, 6);
    expect(at(state)).toBe(3); // stops at the next required task
    state = done(state, 3);
    state = goTo(state, 6);
    expect(at(state)).toBe(5); // 4 is extra: it does not hold the child back
    state = done(state, 5);
    state = goTo(state, 6);
    expect(at(state)).toBe(6);
  });

  it('three wrong tries let the child go on without the task', () => {
    let state = inPractice();
    for (let i = 0; i < MISSES_TO_PASS - 1; i++) state = miss(state, 2);
    expect(at(goTo(state, 3))).toBe(2);
    state = miss(state, 2);
    expect(state.participants['p1']?.misses['2']).toBe(MISSES_TO_PASS);
    expect(at(goTo(state, 3))).toBe(3);
    // More misses are not counted, and a miss outside the stage is ignored.
    expect(miss(state, 2).participants['p1']?.misses['2']).toBe(MISSES_TO_PASS);
    expect(miss(state, 0).participants['p1']?.misses['0']).toBeUndefined();
  });

  it('going back is always allowed', () => {
    let state = done(inPractice(), 2);
    state = goTo(state, 3);
    state = goTo(state, 2);
    expect(at(state)).toBe(2);
  });

  it('"Пустить дальше" frees one child for this practice, or everybody', () => {
    let state = teacher(inPractice(), { v: 1, type: 'teacher.release', targets: ['p1'] });
    expect(at(goTo(state, 6))).toBe(6);
    expect(at(goTo(state, 6, 'p2'), 'p2')).toBe(2);
    state = teacher(state, { v: 1, type: 'teacher.release', targets: 'all' });
    expect(at(goTo(state, 6, 'p2'), 'p2')).toBe(6);
    expect(state.participants['p2']?.released).toBe('practice');
  });

  it('the teacher moving everybody forward is not undone by the rule', () => {
    let state = teacher(inPractice(), { v: 1, type: 'teacher.screen.everyone', index: 5 });
    expect(at(state)).toBe(5);
    state = goTo(state, 3);
    expect(at(state)).toBe(3);
    state = goTo(state, 5);
    expect(at(state)).toBe(3); // back past the open task: the order holds again from here
  });

  it('a student cannot release themselves', () => {
    const state = child(inPractice(), { v: 1, type: 'teacher.release', targets: 'all' });
    expect(state.participants['p1']?.released).toBeNull();
  });

  it('a lesson without the list walks freely, as before', () => {
    const { requiredTasks: _none, ...plan } = PLAN;
    let state = inPractice(plan);
    state = child(state, { v: 1, type: 'student.screen.set', index: 6 }, 'p1', plan);
    expect(at(state)).toBe(6);
    const p = state.participants['p1'];
    expect(p && practiceReach(state, plan, p)).toBe(6);
  });
});
