import { describe, expect, it } from 'vitest';
import {
  createSessionState,
  MISSES_TO_PASS,
  pollSummary,
  pollValueFits,
  pollWaiting,
  publicState,
  reduce,
  type ClientMessage,
  type LessonPlan,
  type PollAnswer,
  type ReduceResult,
  type Role,
  type SessionState,
  type Stage,
} from '../src/index.js';

/**
 * Stage 11, E1 (ADR-032): a reflection's answers name the child and carry their words. They go to
 * the teacher only; the class sees a summary without names, and only when the teacher shows it.
 */

const STAGES: Stage[] = [
  { key: 'practice', title: 'практика', startMin: 0, endMin: 20, place: 'computer' },
  { key: 'reflection', title: 'рефлексия', startMin: 20, endMin: 25, place: 'projector' },
];
// 0 a task; 1 a traffic light; 2 a sentence; 3 a cloud; 4 a slide.
const PLAN: LessonPlan = {
  stages: STAGES,
  screenStages: ['practice', 'reflection', 'reflection', 'reflection', 'reflection'],
  stepScreens: [],
  quiz: null,
  screenMaxStars: [1, 0, 0, 0, 0],
  requiredTasks: [0],
  taskScreens: [0],
  pollScreens: { '1': 'light', '2': 'sentence', '3': 'cloud' },
};
const T0 = 1_000_000;

function lesson(): SessionState {
  let state = createSessionState({
    id: 's1',
    lessonId: 'own',
    classId: 'c1',
    screenCount: 5,
    now: T0,
    plan: PLAN,
  });
  for (const [i, id] of ['p1', 'p2', 'p3'].entries()) {
    state = reduce(
      state,
      {
        kind: 'participant.join',
        participantId: id,
        number: i + 1,
        studentId: `s-${id}`,
        name: `Ученик ${i + 1}`,
        now: T0,
      },
      PLAN,
    ).state;
  }
  return state;
}

const send = (
  state: SessionState,
  role: Role,
  participantId: string | null,
  message: Record<string, unknown>,
): ReduceResult =>
  reduce(
    state,
    {
      kind: 'command',
      role,
      participantId,
      message: { v: 1, ...message } as ClientMessage,
      now: T0 + 1,
    },
    PLAN,
  );

const answer = (state: SessionState, who: string, index: number, value: unknown): ReduceResult =>
  send(state, 'student', who, { type: 'student.poll.answer', index, value });

describe('a child answers a reflection', () => {
  it('the answer is kept for the teacher; the class learns only that the child answered', () => {
    const r = answer(lesson(), 'p1', 2, 'как сохранять файл');
    expect(r.state.polls['2']).toEqual([
      { participantId: 'p1', value: 'как сохранять файл', hidden: false, shown: false },
    ]);
    expect(r.state.participants['p1']?.polled).toEqual([2]);
    expect(r.teachers).toEqual([
      { v: 1, type: 'poll.answers', index: 2, answers: r.state.polls['2'] },
    ]);
    // Nothing that goes to every computer carries the words.
    expect(JSON.stringify(r.broadcast)).not.toContain('сохранять');
    expect(JSON.stringify(r.reply)).not.toContain('сохранять');
    expect(r.broadcast.map((m) => m.type)).toEqual(['participant.updated']);
  });

  it('once per screen', () => {
    const first = answer(lesson(), 'p1', 1, 0).state;
    const again = answer(first, 'p1', 1, 2);
    expect(again.state.polls['1']).toHaveLength(1);
    expect(again.teachers).toEqual([]);
  });

  it('only on a reflection, and only with an answer of its kind', () => {
    const state = lesson();
    expect(answer(state, 'p1', 4, 0).state.polls).toEqual({});
    expect(answer(state, 'p1', 1, 'слова на светофор').state.polls).toEqual({});
    expect(answer(state, 'p1', 1, 3).state.polls).toEqual({});
    expect(answer(state, 'p1', 2, 1).state.polls).toEqual({});
    expect(answer(state, 'p1', 3, ['два слова']).state.polls).toEqual({});
    expect(answer(state, 'p1', 3, ['понятно', 'весело']).state.polls['3']).toHaveLength(1);
  });

  it('what a child and the projector receive has no answers in it', () => {
    const state = answer(lesson(), 'p1', 2, 'секрет').state;
    expect(JSON.stringify(publicState(state))).not.toContain('секрет');
    expect(publicState(state).participants['p1']?.polled).toEqual([2]);
    // A lesson without answers is passed on as it is.
    expect(publicState(lesson())).toEqual(lesson());
  });
});

describe('the teacher shows a reflection to the class', () => {
  it('counts go to the class and follow new answers', () => {
    let state = answer(lesson(), 'p1', 1, 0).state;
    state = answer(state, 'p2', 1, 2).state;
    const shown = send(state, 'teacher', null, { type: 'teacher.poll.show', index: 1 });
    expect(shown.broadcast).toContainEqual({
      v: 1,
      type: 'poll.shown',
      shown: { index: 1, mode: 'light', answered: 2, counts: [1, 0, 1], texts: [] },
    });
    const later = answer(shown.state, 'p3', 1, 0);
    expect(later.state.pollShown?.counts).toEqual([2, 0, 1]);
    expect(later.broadcast.map((m) => m.type)).toContain('poll.shown');
  });

  it('words go to the class only after the teacher has seen them', () => {
    let state = answer(lesson(), 'p1', 2, 'что такое файл').state;
    state = send(state, 'teacher', null, { type: 'teacher.poll.show', index: 2 }).state;
    expect(state.pollShown?.texts).toEqual([{ text: 'что такое файл', n: 1 }]);
    // A sentence written after "show" waits for the next press.
    const late = answer(state, 'p2', 2, 'плохое слово');
    expect(late.state.pollShown?.texts).toEqual([{ text: 'что такое файл', n: 1 }]);
    expect(late.state.pollShown?.answered).toBe(2);
    expect(JSON.stringify(late.broadcast)).not.toContain('плохое');
    expect(pollWaiting(late.state.polls['2'] ?? [])).toBe(1);
    const again = send(late.state, 'teacher', null, { type: 'teacher.poll.show', index: 2 });
    expect(again.state.pollShown?.texts).toHaveLength(2);
  });

  it('hidden words leave the screens at once and stay out of the next show', () => {
    let state = answer(lesson(), 'p1', 2, 'хорошее').state;
    state = answer(state, 'p2', 2, 'плохое').state;
    state = send(state, 'teacher', null, { type: 'teacher.poll.show', index: 2 }).state;
    const hidden = send(state, 'teacher', null, {
      type: 'teacher.poll.hide',
      index: 2,
      participantId: 'p2',
      hidden: true,
    });
    expect(hidden.state.pollShown?.texts).toEqual([{ text: 'хорошее', n: 1 }]);
    expect(hidden.teachers[0]).toMatchObject({ type: 'poll.answers', index: 2 });
    const again = send(hidden.state, 'teacher', null, { type: 'teacher.poll.show', index: 2 });
    expect(again.state.pollShown?.texts).toEqual([{ text: 'хорошее', n: 1 }]);
  });

  it('is taken off the screens with null', () => {
    let state = answer(lesson(), 'p1', 1, 1).state;
    state = send(state, 'teacher', null, { type: 'teacher.poll.show', index: 1 }).state;
    const off = send(state, 'teacher', null, { type: 'teacher.poll.show', index: null });
    expect(off.state.pollShown).toBeNull();
    expect(off.broadcast).toEqual([{ v: 1, type: 'poll.shown', shown: null }]);
  });

  it('a child can neither show nor hide', () => {
    const state = answer(lesson(), 'p1', 2, 'моё').state;
    for (const message of [
      { type: 'teacher.poll.show', index: 2 },
      { type: 'teacher.poll.hide', index: 2, participantId: 'p1', hidden: true },
    ]) {
      const r = send(state, 'student', 'p2', message);
      expect(r.reply[0]).toMatchObject({ type: 'error', code: 'forbidden' });
      expect(r.state).toBe(state);
    }
    // And the projector cannot answer for a child.
    const r = send(state, 'projector', null, { type: 'student.poll.answer', index: 1, value: 0 });
    expect(r.reply[0]).toMatchObject({ type: 'error', code: 'forbidden' });
  });
});

describe('summaries', () => {
  const said = (participantId: string, value: PollAnswer['value'], shown = true): PollAnswer => ({
    participantId,
    value,
    hidden: false,
    shown,
  });

  it('a cloud puts equal words together, the most frequent first; one child says a word once', () => {
    const summary = pollSummary(3, 'cloud', [
      said('p1', ['Понятно', 'понятно', 'весело']),
      said('p2', ['понятно']),
      said('p3', ['трудно'], false),
    ]);
    expect(summary.texts).toEqual([
      { text: 'понятно', n: 2 },
      { text: 'весело', n: 1 },
    ]);
    expect(summary.answered).toBe(3);
  });

  it('a mood has five counts', () => {
    expect(pollSummary(0, 'mood', [said('p1', 4), said('p2', 4), said('p3', 0)]).counts).toEqual([
      1, 0, 0, 0, 2,
    ]);
    expect(pollValueFits('mood', 4)).toBe(true);
    expect(pollValueFits('light', 3)).toBe(false);
  });
});

describe('a consolidation task gives its star for three tries or fewer', () => {
  const miss = (state: SessionState): SessionState =>
    send(state, 'student', 'p1', { type: 'student.screen.miss', index: 0 }).state;
  const done = (state: SessionState): SessionState =>
    send(state, 'student', 'p1', { type: 'student.screen.done', index: 0, stars: 1 }).state;

  it('two misses — a star', () => {
    expect(done(miss(miss(lesson()))).participants['p1']?.stars).toBe(1);
  });

  it('three misses — done, without a star', () => {
    let state = lesson();
    for (let i = 0; i < MISSES_TO_PASS; i++) state = miss(state);
    const p = done(state).participants['p1'];
    expect(p?.stars).toBe(0);
    expect(p?.doneScreens).toEqual([0]);
  });
});
