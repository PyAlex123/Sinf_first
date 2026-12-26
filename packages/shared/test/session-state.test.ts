import { describe, expect, it } from 'vitest';
import {
  createSessionState,
  lockedForPc,
  lockFor,
  nextParticipantNumber,
  reduce,
  SessionStateSchema,
  type ClientMessage,
  type SessionState,
} from '../src/index.js';

const base = (): SessionState =>
  createSessionState({
    id: 's1',
    lessonId: 'g10',
    classId: 'class-1a',
    screenCount: 5,
    now: 1000,
  });

const teacher = (state: SessionState, message: ClientMessage, now = 1000) =>
  reduce(state, { kind: 'command', role: 'teacher', participantId: null, message, now });

const student = (state: SessionState, participantId: string, message: ClientMessage, now = 1000) =>
  reduce(state, { kind: 'command', role: 'student', participantId, message, now });

const joined = (state: SessionState, participantId: string, number: number) =>
  reduce(state, {
    kind: 'participant.join',
    participantId,
    number,
    studentId: null,
    name: null,
    now: 1,
  });

describe('session reducer', () => {
  it('starts in presentation mode on the first screen', () => {
    const s = base();
    expect(s.mode).toBe('presentation');
    expect(s.screenIndex).toBe(0);
    expect(nextParticipantNumber(s)).toBe(1);
  });

  it('adds participants, numbers them and marks them offline on leave', () => {
    let r = joined(base(), 'p1', 1);
    r = joined(r.state, 'p2', nextParticipantNumber(r.state));
    expect(Object.keys(r.state.participants)).toEqual(['p1', 'p2']);
    expect(r.state.participants['p2']?.number).toBe(2);
    expect(r.broadcast).toEqual([
      expect.objectContaining({ type: 'participant.updated' }) as unknown,
    ]);
    expect(r.activity).toEqual([{ type: 'join', participantId: 'p2' }]);

    r = reduce(r.state, { kind: 'participant.leave', participantId: 'p1', now: 5 });
    expect(r.state.participants['p1']).toMatchObject({ online: false, lastSeenAt: 5 });
    // leaving twice changes nothing
    expect(
      reduce(r.state, { kind: 'participant.leave', participantId: 'p1', now: 6 }).broadcast,
    ).toEqual([]);
    // rejoining keeps the number
    r = joined(r.state, 'p1', 99);
    expect(r.state.participants['p1']).toMatchObject({ online: true, number: 1 });
  });

  it('lets the teacher change the screen within bounds and broadcasts the change', () => {
    let r = teacher(base(), { v: 1, type: 'teacher.screen.set', index: 3 });
    expect(r.state.screenIndex).toBe(3);
    expect(r.broadcast).toEqual([{ v: 1, type: 'screen.changed', index: 3 }]);
    r = teacher(r.state, { v: 1, type: 'teacher.screen.set', index: 99 });
    expect(r.state.screenIndex).toBe(4);
    expect(teacher(r.state, { v: 1, type: 'teacher.screen.set', index: 4 }).broadcast).toEqual([]);
  });

  it('switches mode', () => {
    const r = teacher(base(), { v: 1, type: 'teacher.mode.set', mode: 'free' });
    expect(r.state.mode).toBe('free');
    expect(r.broadcast).toEqual([{ v: 1, type: 'mode.changed', mode: 'free' }]);
  });

  it('locks everybody, some participants, and unlocks', () => {
    let r = joined(base(), 'p1', 1);
    r = joined(r.state, 'p2', 2);
    r = teacher(r.state, { v: 1, type: 'teacher.lock', targets: ['p2'], text: 'Смотри на доску' });
    expect(lockFor(r.state, 'p1')).toBeNull();
    expect(lockFor(r.state, 'p2')).toEqual({ text: 'Смотри на доску' });
    r = teacher(r.state, { v: 1, type: 'teacher.lock', targets: 'all' });
    expect(lockFor(r.state, 'p1')).toEqual({ text: '' });
    expect(r.broadcast.at(-1)?.type).toBe('lock.changed');
    r = teacher(r.state, { v: 1, type: 'teacher.unlock', targets: ['p2'] });
    expect(lockFor(r.state, 'p2')).toEqual({ text: '' }); // still locked by "all"
    r = teacher(r.state, { v: 1, type: 'teacher.unlock', targets: 'all' });
    expect(r.state.lock).toEqual({ all: null, byParticipant: {} });
    expect(r.activity.map((a) => a.type)).toEqual(['unlock']);
  });

  it('counts stars once per screen and tracks hand and visibility', () => {
    let r = joined(base(), 'p1', 1);
    r = student(r.state, 'p1', { v: 1, type: 'student.screen.done', index: 2, stars: 2 });
    r = student(r.state, 'p1', { v: 1, type: 'student.screen.done', index: 2, stars: 3 });
    expect(r.state.participants['p1']).toMatchObject({ stars: 2, doneScreens: [2] });
    expect(r.broadcast).toEqual([]);

    r = student(r.state, 'p1', { v: 1, type: 'student.hand', up: true });
    expect(r.state.participants['p1']?.hand).toBe(true);
    expect(r.activity).toEqual([{ type: 'hand_raise', participantId: 'p1' }]);

    r = student(r.state, 'p1', {
      v: 1,
      type: 'student.visibility',
      hidden: true,
      fullscreen: false,
    });
    expect(r.activity).toEqual([{ type: 'tab_hidden', participantId: 'p1' }]);
    // In presentation mode the teacher drives the screen, so a student's request is ignored (S1.9).
    r = student(r.state, 'p1', { v: 1, type: 'student.screen.set', index: 7 });
    expect(r.state.participants['p1']?.screenIndex).toBe(0);
    // In free mode without a lesson plan the screen is clamped to the lesson.
    r = teacher(r.state, { v: 1, type: 'teacher.mode.set', mode: 'free' });
    r = student(r.state, 'p1', { v: 1, type: 'student.screen.set', index: 7 });
    expect(r.state.participants['p1']?.screenIndex).toBe(4);
  });

  it('rejects commands from the wrong role or an unknown participant', () => {
    const asStudent = student(base(), 'ghost', { v: 1, type: 'teacher.screen.set', index: 1 });
    expect(asStudent.reply).toEqual([
      expect.objectContaining({ type: 'error', code: 'forbidden' }),
    ]);
    const unknown = student(base(), 'ghost', { v: 1, type: 'student.hand', up: true });
    expect(unknown.reply[0]).toMatchObject({ code: 'unknown_participant' });
    const projector = reduce(base(), {
      kind: 'command',
      role: 'projector',
      participantId: null,
      message: { v: 1, type: 'student.hand', up: true },
      now: 1,
    });
    expect(projector.reply[0]).toMatchObject({ code: 'forbidden' });
  });

  it('counts how many times a student left the lesson (S1.10)', () => {
    let r = joined(base(), 'p1', 1);
    expect(r.state.participants['p1']?.escapes).toBe(0);

    // Tab hidden, then back: one escape.
    r = student(r.state, 'p1', {
      v: 1,
      type: 'student.visibility',
      hidden: true,
      fullscreen: true,
    });
    expect(r.state.participants['p1']?.escapes).toBe(1);
    expect(r.activity).toEqual([{ type: 'tab_hidden', participantId: 'p1' }]);
    r = student(r.state, 'p1', {
      v: 1,
      type: 'student.visibility',
      hidden: false,
      fullscreen: true,
    });
    expect(r.state.participants['p1']?.escapes).toBe(1);

    // Leaving full screen counts too.
    r = student(r.state, 'p1', {
      v: 1,
      type: 'student.visibility',
      hidden: false,
      fullscreen: false,
    });
    expect(r.state.participants['p1']?.escapes).toBe(2);
    expect(r.activity).toEqual([{ type: 'fullscreen_exit', participantId: 'p1' }]);

    // The same state reported again changes nothing.
    r = student(r.state, 'p1', {
      v: 1,
      type: 'student.visibility',
      hidden: false,
      fullscreen: false,
    });
    expect(r.state.participants['p1']?.escapes).toBe(2);
    expect(r.activity).toEqual([]);
  });

  it('lets the teacher put a raised hand down (S1.10)', () => {
    let r = joined(base(), 'p1', 1);
    r = student(r.state, 'p1', { v: 1, type: 'student.hand', up: true });
    expect(r.state.participants['p1']?.hand).toBe(true);

    r = teacher(r.state, { v: 1, type: 'teacher.hand.clear', participantId: 'p1' });
    expect(r.state.participants['p1']?.hand).toBe(false);
    expect(r.broadcast.at(-1)).toMatchObject({ type: 'participant.updated' });
    expect(r.activity).toEqual([
      { type: 'hand_raise', participantId: 'p1', data: { up: false, by: 'teacher' } },
    ]);

    // Nothing to do when the hand is already down, and an unknown participant is ignored.
    expect(
      teacher(r.state, { v: 1, type: 'teacher.hand.clear', participantId: 'p1' }).broadcast,
    ).toEqual([]);
    expect(
      teacher(r.state, { v: 1, type: 'teacher.hand.clear', participantId: 'nobody' }).broadcast,
    ).toEqual([]);
  });

  it('reads a snapshot written before `escapes` existed', () => {
    // Sessions are restored from `sessions.state_json`; an older snapshot must still parse.
    const s = joined(base(), 'p1', 1).state;
    const old = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    const participants = old['participants'] as Record<string, Record<string, unknown>>;
    delete participants['p1']?.['escapes'];
    const parsed = SessionStateSchema.parse(old);
    expect(parsed.participants['p1']?.escapes).toBe(0);
  });

  it('answers ping and ends the session', () => {
    const pong = teacher(base(), { v: 1, type: 'ping' }, 4242);
    expect(pong.reply).toEqual([{ v: 1, type: 'pong', serverNow: 4242 }]);
    let r = teacher(base(), { v: 1, type: 'teacher.session.end' });
    expect(r.state.status).toBe('ended');
    expect(r.broadcast).toEqual([{ v: 1, type: 'session.ended' }]);
    r = teacher(r.state, { v: 1, type: 'teacher.screen.set', index: 1 });
    expect(r.reply[0]).toMatchObject({ code: 'session_ended' });
    expect(r.state.screenIndex).toBe(0);
  });
});

describe('program tiles (H15)', () => {
  it('are the lesson’s own until the teacher sets them, for everybody or chosen children', () => {
    const plan = {
      stages: [
        {
          key: 'theory' as const,
          title: 'Теория',
          startMin: 0,
          endMin: 10,
          place: 'projector' as const,
        },
        {
          key: 'practice' as const,
          title: 'Практика',
          startMin: 10,
          endMin: 35,
          place: 'computer' as const,
        },
      ],
      screenStages: [],
      stepScreens: [],
      quiz: null,
    };
    let r = joined(base(), 'a', 1);
    r = joined(r.state, 'b', 2);
    expect(r.state.apps).toEqual({ all: null, byParticipant: {}, allowed: null, room: [] });
    const set = (state: SessionState, message: ClientMessage) =>
      reduce(
        state,
        { kind: 'command', role: 'teacher', participantId: null, message, now: 1000 },
        plan,
      );

    r = set(r.state, { v: 1, type: 'teacher.apps.set', targets: 'all', apps: ['word'] });
    expect(r.state.apps).toEqual({ all: ['word'], byParticipant: {}, allowed: null, room: [] });
    expect(r.broadcast).toEqual([
      {
        v: 1,
        type: 'apps.changed',
        apps: { all: ['word'], byParticipant: {}, allowed: null, room: [] },
      },
    ]);
    r = set(r.state, {
      v: 1,
      type: 'teacher.apps.set',
      targets: ['a', 'nobody'],
      apps: ['paint', 'notepad'],
    });
    expect(r.state.apps).toEqual({
      all: ['word'],
      byParticipant: { a: ['paint', 'notepad'] },
      allowed: null,
      room: [],
    });
    r = set(r.state, { v: 1, type: 'teacher.apps.set', targets: ['a'], apps: null });
    expect(r.state.apps.byParticipant).toEqual({});
    r = set(r.state, { v: 1, type: 'teacher.apps.set', targets: ['b'], apps: [] });
    // A student may not change it.
    expect(
      student(r.state, 'a', { v: 1, type: 'teacher.apps.set', targets: 'all', apps: null }).state
        .apps,
    ).toEqual(r.state.apps);
    // The next stage brings the lesson's own back.
    r = set(r.state, { v: 1, type: 'teacher.stage.skip' });
    expect(r.state.apps).toEqual({ all: null, byParticipant: {}, allowed: null, room: [] });
    expect(r.broadcast.some((m) => m.type === 'apps.changed')).toBe(true);
  });

  it('never go beyond what the school allows (stage 5, A3)', () => {
    const school = createSessionState({
      id: 's1',
      lessonId: 'g10',
      classId: 'class-1a',
      screenCount: 5,
      now: 1000,
      allowedApps: ['paint', 'word'],
    });
    let r = joined(school, 'a', 1);
    r = teacher(r.state, {
      v: 1,
      type: 'teacher.apps.set',
      targets: 'all',
      apps: ['word', 'excel'],
    });
    expect(r.state.apps).toEqual({
      all: ['word'],
      byParticipant: {},
      allowed: ['paint', 'word'],
      room: [],
    });
    r = teacher(r.state, {
      v: 1,
      type: 'teacher.apps.set',
      targets: ['a'],
      apps: ['powerpoint'],
    });
    expect(r.state.apps.byParticipant).toEqual({ a: [] });
    // A new stage keeps the school's list.
    r = teacher(r.state, { v: 1, type: 'teacher.stage.skip' });
    expect(r.state.apps.allowed).toEqual(['paint', 'word']);
    // A lesson saved before stage 5 has no list: every program.
    const old = JSON.parse(JSON.stringify(base())) as { apps: Record<string, unknown> };
    delete old.apps['allowed'];
    expect(SessionStateSchema.parse(old).apps.allowed).toBeNull();
  });

  it("show the classroom's own programs the lesson started with (K8)", () => {
    const room = createSessionState({
      id: 's1',
      lessonId: 'g10',
      classId: 'class-1a',
      screenCount: 5,
      now: 1000,
      allowedApps: ['paint'],
      roomApps: [{ id: 'room-1', name: 'Кумир', exe: 'kumir2.exe' }],
    });
    let r = joined(room, 'a', 1);
    r = teacher(r.state, {
      v: 1,
      type: 'teacher.apps.set',
      targets: 'all',
      // room-2 is not this classroom's; the school's list does not cover room programs.
      apps: ['room-1', 'room-2', 'word', 'paint', 'room-1'],
    });
    expect(r.state.apps.all).toEqual(['room-1', 'paint']);
    expect(r.state.apps.room).toEqual([{ id: 'room-1', name: 'Кумир', exe: 'kumir2.exe' }]);
    r = teacher(r.state, { v: 1, type: 'teacher.apps.set', targets: ['a'], apps: ['room-1'] });
    expect(r.state.apps.byParticipant).toEqual({ a: ['room-1'] });
    // A new stage keeps the classroom's list.
    r = teacher(r.state, { v: 1, type: 'teacher.stage.skip' });
    expect(r.state.apps.room).toHaveLength(1);
    // A lesson saved before K8 has none.
    const old = JSON.parse(JSON.stringify(base())) as { apps: Record<string, unknown> };
    delete old.apps['room'];
    expect(SessionStateSchema.parse(old).apps.room).toEqual([]);
  });
});

describe('a classroom computer kept locked (review 2026-11-25)', () => {
  const at = (state: SessionState, participantId: string, number: number, pc: string) =>
    reduce(state, {
      kind: 'participant.join',
      participantId,
      number,
      studentId: null,
      name: null,
      pc,
      now: 1,
    });

  it('follows "Attention!" for all, for the child at it, and the teacher\'s full screen', () => {
    let r = at(base(), 'p1', 1, 'ПК-01');
    r = at(r.state, 'p2', 2, 'ПК-02');
    expect(lockedForPc(r.state, 'ПК-01')).toBe(false);

    r = teacher(r.state, { v: 1, type: 'teacher.lock', targets: ['p2'] });
    expect(lockedForPc(r.state, 'ПК-01')).toBe(false);
    expect(lockedForPc(r.state, 'ПК-02')).toBe(true);

    r = teacher(r.state, { v: 1, type: 'teacher.lock', targets: 'all' });
    // Every computer that asks, a child's or an empty one, and one without a name.
    expect(lockedForPc(r.state, 'ПК-01')).toBe(true);
    expect(lockedForPc(r.state, 'ПК-09')).toBe(true);
    expect(lockedForPc(r.state, null)).toBe(true);

    r = teacher(r.state, { v: 1, type: 'teacher.unlock', targets: 'all' });
    expect(lockedForPc(r.state, 'ПК-02')).toBe(false);

    r = teacher(r.state, { v: 1, type: 'teacher.demo.start', mode: 'fullscreen', source: 'p1' });
    expect(lockedForPc(r.state, 'ПК-02')).toBe(true);
    // The computer being shown is not frozen by its own picture.
    expect(lockedForPc(r.state, 'ПК-01')).toBe(false);
    r = teacher(r.state, { v: 1, type: 'teacher.demo.stop' });
    r = teacher(r.state, { v: 1, type: 'teacher.demo.start', mode: 'window', source: 'teacher' });
    expect(lockedForPc(r.state, 'ПК-02')).toBe(false);
  });
});

describe('a lesson put aside to go on later (stage 9, L1)', () => {
  it('stops the clock, ends the broadcast and "Attention!", and keeps what the children did', () => {
    let r = joined(base(), 'a', 1);
    r = teacher(r.state, { v: 1, type: 'teacher.lock', targets: 'all', text: 'Смотрите' });
    r = teacher(r.state, { v: 1, type: 'teacher.screen.set', index: 3 });
    r = teacher(r.state, {
      v: 1,
      type: 'teacher.demo.start',
      mode: 'fullscreen',
      source: 'teacher',
    });
    expect(r.state.lock.all).not.toBeNull();
    const before = r.state;

    r = reduce(before, { kind: 'session.postpone', now: 5000 });
    expect(r.broadcast).toEqual([{ v: 1, type: 'session.postponed' }]);
    expect(r.activity).toEqual([{ type: 'session_postpone', participantId: null }]);
    expect(r.state.status).toBe('active');
    expect(r.state.stage.pausedAt).toBe(5000);
    expect(r.state.demo).toBeNull();
    expect(r.state.lock).toEqual({ all: null, byParticipant: {} });
    expect(r.state.screenIndex).toBe(3);
    expect(r.state.participants['a']).toMatchObject({ online: false, hand: false });
    expect(SessionStateSchema.safeParse(r.state).success).toBe(true);

    // A clock that was paused already keeps its own moment.
    const paused = teacher(before, { v: 1, type: 'teacher.stage.pause' }).state;
    const at = paused.stage.pausedAt;
    expect(reduce(paused, { kind: 'session.postpone', now: 9000 }).state.stage.pausedAt).toBe(at);
  });
});

describe('the waiting room (stage 9, L7)', () => {
  const waiting = (): SessionState =>
    createSessionState({
      id: 's1',
      lessonId: 'g10',
      classId: 'class-1a',
      screenCount: 5,
      now: 1000,
      lobby: true,
    });

  it('holds the clock until the teacher starts the lesson', () => {
    const state = waiting();
    expect(state.lobby).toBe(true);
    expect(state.stage.pausedAt).toBe(1000);
    // A lesson started without it goes at once, as before; an old snapshot has no room either.
    expect(base().lobby).toBe(false);
    expect(base().stage.pausedAt).toBeNull();
    const old = JSON.parse(JSON.stringify(base())) as Record<string, unknown>;
    delete old['lobby'];
    expect(SessionStateSchema.parse(old).lobby).toBe(false);

    // The children come in while it waits.
    let r = joined(state, 'a', 1);
    expect(r.state.lobby).toBe(true);
    // Not a child's to start.
    expect(student(r.state, 'a', { v: 1, type: 'teacher.lobby.start' }).state.lobby).toBe(true);

    r = teacher(r.state, { v: 1, type: 'teacher.lobby.start' }, 61_000);
    expect(r.state.lobby).toBe(false);
    // A minute in the waiting room is not a minute of the lesson: the stage starts now.
    expect(r.state.stage).toMatchObject({ pausedAt: null, startedAt: 61_000 });
    expect(r.broadcast.map((m) => m.type)).toEqual(['lobby.changed', 'stage.changed']);
    // Pressed again: nothing.
    expect(teacher(r.state, { v: 1, type: 'teacher.lobby.start' }, 70_000).broadcast).toEqual([]);
  });

  it('takes "Продолжить" at the clock for "Начать урок"', () => {
    const r = teacher(waiting(), { v: 1, type: 'teacher.stage.resume' }, 5000);
    expect(r.state.lobby).toBe(false);
    expect(r.state.stage).toMatchObject({ pausedAt: null, startedAt: 5000 });
  });

  it('opens again for a lesson put aside, and goes on from where its clock stood', () => {
    // Ten seconds of the lesson, then put aside; taken up an hour later.
    const put = reduce(base(), { kind: 'session.postpone', now: 11_000 });
    expect(put.state.lobby).toBe(true);
    const r = teacher(put.state, { v: 1, type: 'teacher.lobby.start' }, 3_611_000);
    expect(r.state.lobby).toBe(false);
    // Still ten seconds in.
    expect(r.state.stage.pausedAt).toBeNull();
    expect(3_611_000 - r.state.stage.startedAt).toBe(10_000);
  });
});
