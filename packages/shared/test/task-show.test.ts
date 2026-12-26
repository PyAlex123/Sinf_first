import { describe, expect, it } from 'vitest';
import {
  ClientMessageSchema,
  createSessionState,
  reduce,
  SHOW_STATE_MAX,
  type ClientMessage,
  type LessonPlan,
  type ServerMessage,
  type SessionState,
  type Stage,
} from '../src/index.js';

/**
 * STAGE10 S6 (ADR-037): the teacher shows how a task is done. The state of the task travels, the
 * projector and the children draw it; only the teacher may show, and the showing ends with its stage.
 */

const STAGES: Stage[] = [
  { key: 'theory', title: 'теория', startMin: 0, endMin: 10, place: 'projector' },
  { key: 'practice', title: 'практика', startMin: 10, endMin: 30, place: 'computer' },
  { key: 'summary', title: 'итоги', startMin: 30, endMin: 35, place: null },
];
const SCREEN_STAGES = ['theory', 'practice', 'practice', 'practice', 'summary'];
const PLAN: LessonPlan = {
  stages: STAGES,
  screenStages: SCREEN_STAGES,
  stepScreens: [],
  quiz: null,
  requiredTasks: [1, 2],
};
const T0 = 1_000_000;

function inPractice(): SessionState {
  let state = createSessionState({
    id: 's1',
    lessonId: 'g10',
    classId: 'class-1a',
    screenCount: SCREEN_STAGES.length,
    now: T0,
    demoSpeed: 1,
    plan: PLAN,
  });
  state = reduce(
    state,
    {
      kind: 'participant.join',
      participantId: 'p1',
      number: 1,
      studentId: 's-p1',
      name: 'p1',
      now: T0,
    },
    PLAN,
  ).state;
  return teacher(state, { v: 1, type: 'teacher.stage.set', index: 1 }).state;
}

const as =
  (role: 'teacher' | 'student' | 'projector', id: string | null) =>
  (state: SessionState, message: ClientMessage, now = T0) =>
    reduce(state, { kind: 'command', role, participantId: id, message, now }, PLAN);
const teacher = as('teacher', null);
const child = as('student', 'p1');
const projector = as('projector', null);
const sent = (messages: ServerMessage[], type: ServerMessage['type']) =>
  messages.filter((m) => m.type === type);

describe('the teacher shows how a task is done (STAGE10 S6)', () => {
  it('starts on the projector with no state, and every move is told to everybody', () => {
    const started = teacher(inPractice(), {
      v: 1,
      type: 'teacher.show.start',
      index: 2,
      to: 'projector',
    });
    expect(started.state.show).toMatchObject({ index: 2, to: 'projector', state: null });
    expect(sent(started.broadcast, 'show.changed')).toHaveLength(1);

    const move = { won: false, task: { at: [1, -1, 0] } };
    const moved = teacher(started.state, { v: 1, type: 'teacher.show.state', state: move });
    expect(moved.state.show?.state).toEqual(move);
    expect(moved.state.show?.run).toBe(started.state.show?.run);
    expect(sent(moved.broadcast, 'show.changed')).toEqual([
      { v: 1, type: 'show.changed', show: moved.state.show },
    ]);
  });

  it('"У всех" and back change who sees it, not the task', () => {
    let state = teacher(inPractice(), {
      v: 1,
      type: 'teacher.show.start',
      index: 1,
      to: 'projector',
    }).state;
    state = teacher(state, { v: 1, type: 'teacher.show.state', state: { task: 1 } }).state;
    const all = teacher(state, { v: 1, type: 'teacher.show.to', to: 'all' });
    expect(all.state.show).toMatchObject({ index: 1, to: 'all', state: { task: 1 } });
    // The same again is no news.
    expect(teacher(all.state, { v: 1, type: 'teacher.show.to', to: 'all' }).broadcast).toEqual([]);
  });

  it('"Сначала" is a new showing: the screens start the task again', () => {
    const first = teacher(inPractice(), {
      v: 1,
      type: 'teacher.show.start',
      index: 1,
      to: 'all',
    }).state;
    const again = teacher(
      teacher(first, { v: 1, type: 'teacher.show.state', state: { task: 'half' } }).state,
      { v: 1, type: 'teacher.show.start', index: 1, to: 'all' },
      T0 + 5000,
    ).state;
    expect(again.show?.state).toBeNull();
    expect(again.show?.run).not.toBe(first.show?.run);
  });

  it('only the teacher shows: a child and the projector change nothing', () => {
    const state = inPractice();
    const start: ClientMessage = { v: 1, type: 'teacher.show.start', index: 1, to: 'all' };
    expect(child(state, start).state.show).toBeNull();
    expect(projector(state, start).state.show).toBeNull();

    const shown = teacher(state, start).state;
    const forged: ClientMessage = { v: 1, type: 'teacher.show.state', state: { task: 'mine' } };
    expect(child(shown, forged).state.show?.state).toBeNull();
    expect(child(shown, { v: 1, type: 'teacher.show.stop' }).state.show).not.toBeNull();
  });

  it('gives no stars and counts no tries: the teacher is not a participant', () => {
    let state = teacher(inPractice(), {
      v: 1,
      type: 'teacher.show.start',
      index: 1,
      to: 'all',
    }).state;
    const before = state.participants;
    state = teacher(state, {
      v: 1,
      type: 'teacher.show.state',
      state: { won: true, task: {} },
    }).state;
    expect(state.participants).toEqual(before);
    // The child's own place in the practice is where it was.
    expect(state.participants['p1']?.screenIndex).toBe(1);
    expect(state.participants['p1']?.doneScreens).toEqual([]);
  });

  it('ends by the button, and by itself when the stage changes', () => {
    const shown = teacher(inPractice(), {
      v: 1,
      type: 'teacher.show.start',
      index: 1,
      to: 'all',
    }).state;
    const stopped = teacher(shown, { v: 1, type: 'teacher.show.stop' });
    expect(stopped.state.show).toBeNull();
    expect(sent(stopped.broadcast, 'show.changed')).toEqual([
      { v: 1, type: 'show.changed', show: null },
    ]);

    const next = teacher(shown, { v: 1, type: 'teacher.stage.skip' });
    expect(next.state.stage.index).toBe(2);
    expect(next.state.show).toBeNull();
    expect(sent(next.broadcast, 'show.changed')).toHaveLength(1);
  });

  it('a state after the showing is over, or for a screen the lesson has not, is dropped', () => {
    const state = inPractice();
    expect(
      teacher(state, { v: 1, type: 'teacher.show.state', state: { task: 1 } }).state.show,
    ).toBeNull();
    expect(
      teacher(state, { v: 1, type: 'teacher.show.start', index: 99, to: 'all' }).state.show,
    ).toBeNull();
  });

  it('a state is small: one over the limit is not a message at all', () => {
    const ok = { v: 1, type: 'teacher.show.state', state: { task: 'x'.repeat(100) } };
    expect(ClientMessageSchema.safeParse(ok).success).toBe(true);
    const big = { v: 1, type: 'teacher.show.state', state: { task: 'x'.repeat(SHOW_STATE_MAX) } };
    expect(ClientMessageSchema.safeParse(big).success).toBe(false);
  });
});
