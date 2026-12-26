import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  ClassesOverviewResponseSchema,
  JoinClassesResponseSchema,
  JoinResponseSchema,
  parseServerMessage,
  SessionResponseSchema,
  type ClientMessage,
  type ServerMessage,
} from '@sinf/shared';
import { schema as schemaRef } from '../src/db/index.js';
import { rawDataToString } from '../src/realtime/ws.js';
import { loginTeacher, registerTeacher, testApp, type TestApp } from './helpers.js';

let t: TestApp;
let baseUrl: string;
let cookie: string;

/** WebSocket client that queues incoming protocol messages. */
class Client {
  readonly messages: ServerMessage[] = [];
  private waiters: ((m: ServerMessage) => void)[] = [];
  readonly socket: WebSocket;
  readonly closed: Promise<number>;

  constructor(url: string, headers: Record<string, string> = {}) {
    this.socket = new WebSocket(url, { headers });
    this.socket.on('message', (data) => {
      const text = rawDataToString(data);
      const message = parseServerMessage(JSON.parse(text));
      if (!message) throw new Error(`Unknown server message: ${text}`);
      const waiter = this.waiters.shift();
      if (waiter) waiter(message);
      else this.messages.push(message);
    });
    this.closed = new Promise((resolve) => this.socket.on('close', (code) => resolve(code)));
  }

  next(timeoutMs = 2000): Promise<ServerMessage> {
    const queued = this.messages.shift();
    if (queued) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('timed out waiting for a message')),
        timeoutMs,
      );
      this.waiters.push((m) => {
        clearTimeout(timer);
        resolve(m);
      });
    });
  }

  /** Waits for an update of one participant, skipping other messages. */
  async untilParticipant(
    id: string,
  ): Promise<Extract<ServerMessage, { type: 'participant.updated' }>> {
    for (let i = 0; i < 30; i++) {
      const m = await this.next();
      if (m.type === 'participant.updated' && m.participant.id === id) return m;
    }
    throw new Error(`no participant.updated for ${id}`);
  }

  /** Waits for a message of the given type, skipping others. */
  async until<T extends ServerMessage['type']>(
    type: T,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    for (let i = 0; i < 20; i++) {
      const m = await this.next();
      if (m.type === type) return m as Extract<ServerMessage, { type: T }>;
    }
    throw new Error(`no ${type} message`);
  }

  send(message: ClientMessage): void {
    this.socket.send(JSON.stringify(message));
  }

  close(): void {
    this.socket.close();
  }
}

const wsUrl = (session: string, role: string, participant?: string): string =>
  `${baseUrl.replace('http', 'ws')}/ws?session=${session}&role=${role}${participant ? `&participant=${participant}` : ''}`;

/** Logs a student in with their seeded picture code and returns the participant token. */
async function joinStudent(sessionId: string, studentId: string): Promise<string> {
  const row = t.database.db
    .select()
    .from(schemaRef.students)
    .all()
    .find((s) => s.id === studentId);
  if (!row) throw new Error('no such student');
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/join',
    payload: { sessionId, studentId, code: row.codePublic.split('+') },
  });
  if (res.statusCode !== 200) throw new Error(`join failed: ${res.statusCode} ${res.body}`);
  return JoinResponseSchema.parse(res.json()).token;
}

beforeAll(async () => {
  t = await testApp();
  await t.app.listen({ port: 0, host: '127.0.0.1' });
  const address = t.app.server.address();
  if (!address || typeof address === 'string') throw new Error('no address');
  baseUrl = `http://127.0.0.1:${address.port}`;
  cookie = await loginTeacher(t.app);
});

afterAll(async () => {
  await t.close();
});

async function startSession(lessonId = 'g10'): Promise<string> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/sessions',
    headers: { cookie },
    payload: { classId: 'class-1a', lessonId },
  });
  expect(res.statusCode).toBe(200);
  return SessionResponseSchema.parse(res.json()).session.id;
}

describe('sessions API', () => {
  it('requires a teacher and an existing lesson', async () => {
    const anon = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      payload: { classId: 'class-1a', lessonId: 'g10' },
    });
    expect(anon.statusCode).toBe(401);
    const missing = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: { cookie },
      payload: { classId: 'class-1a', lessonId: 'nope' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('starts a session, shows it on /join/classes and ends the previous one of the class', async () => {
    const first = await startSession('g10');
    const second = await startSession('k10');
    const classes = await t.app.inject({ method: 'GET', url: '/api/join/classes' });
    const body = JoinClassesResponseSchema.parse(classes.json());
    expect(body.classes[0]?.activeSession).toMatchObject({ id: second, lessonId: 'k10' });
    const ended = await t.app.inject({ method: 'GET', url: `/api/join/session/${first}` });
    // The class's year comes along, for the warm-up of the waiting room (STAGE10 S8).
    expect(ended.json()).toMatchObject({ status: 'ended', grade: 1 });

    const end = await t.app.inject({
      method: 'POST',
      url: `/api/sessions/${second}/end`,
      headers: { cookie },
    });
    expect(end.statusCode).toBe(200);
    // The public list holds only classes with a lesson going on (ADR-009), so the class drops out.
    const after = JoinClassesResponseSchema.parse(
      (await t.app.inject({ method: 'GET', url: '/api/join/classes' })).json(),
    );
    expect(after.classes).toEqual([]);
  });

  it("lets the simulator in as a student only for the teacher of the lesson's class (S2)", async () => {
    const sessionId = await startSession('g10');
    const simJoin = (payload: unknown, as = cookie) =>
      t.app.inject({
        method: 'POST',
        url: `/api/sessions/${sessionId}/sim-join`,
        headers: as ? { cookie: as } : {},
        payload: payload as Record<string, unknown>,
      });
    expect((await simJoin({ studentId: 'student-02', pc: 'ПК-05' }, '')).statusCode).toBe(401);
    const stranger = await registerTeacher(t.app, 'sim-stranger@example.com');
    expect((await simJoin({ studentId: 'student-02', pc: 'ПК-05' }, stranger)).statusCode).toBe(
      404,
    );
    expect((await simJoin({ studentId: 'nobody', pc: 'ПК-05' })).statusCode).toBe(404);
    expect((await simJoin({ studentId: 'student-02' })).statusCode).toBe(400);

    const ok = await simJoin({ studentId: 'student-02', pc: 'ПК-05' });
    expect(ok.statusCode).toBe(200);
    const body = JoinResponseSchema.parse(ok.json());
    expect(body.session.id).toBe(sessionId);
    // The token opens the lesson as that child, from that computer.
    const student = new Client(wsUrl(sessionId, 'student', body.token));
    const snapshot = await student.until('state.snapshot');
    expect(snapshot.state.participants[body.participantId]).toMatchObject({
      studentId: 'student-02',
      pc: 'ПК-05',
    });
    student.socket.close();
    // Not the seating plan: the simulator's computer is nobody's real seat.
    const seats = t.database.db
      .select()
      .from(schemaRef.seats)
      .all()
      .filter((s) => s.studentId === 'student-02');
    expect(seats).toEqual([]);

    await t.app.inject({
      method: 'POST',
      url: `/api/sessions/${sessionId}/end`,
      headers: { cookie },
    });
    expect((await simJoin({ studentId: 'student-02', pc: 'ПК-05' })).statusCode).toBe(404);
  });
});

describe('websocket room', () => {
  it('syncs the teacher screen, locks, participants and reconnects by token', async () => {
    const sessionId = await startSession('g10');
    const teacher = new Client(wsUrl(sessionId, 'teacher'), { cookie });
    const snapshot = await teacher.until('state.snapshot');
    expect(snapshot.you).toEqual({ role: 'teacher', participantId: null, participantToken: null });
    expect(snapshot.state).toMatchObject({ mode: 'presentation', screenIndex: 0, screenCount: 28 });

    const token1 = await joinStudent(sessionId, 'student-01');
    const s1 = new Client(wsUrl(sessionId, 'student', token1));
    const s1snap = await s1.until('state.snapshot');
    const p1 = s1snap.you.participantId;
    expect(p1).toBe('student-01');
    expect((await teacher.untilParticipant('student-01')).participant).toMatchObject({
      number: 1,
      online: true,
      name: 'Алиев Тимур',
      studentId: 'student-01',
    });

    const token2 = await joinStudent(sessionId, 'student-02');
    const s2 = new Client(wsUrl(sessionId, 'student', token2));
    const s2snap = await s2.until('state.snapshot');
    expect(Object.keys(s2snap.state.participants)).toHaveLength(2);
    expect(s2snap.state.participants[s2snap.you.participantId ?? '']?.number).toBe(2);
    expect((await teacher.untilParticipant('student-02')).participant).toMatchObject({
      number: 2,
      name: 'Каримова Мадина',
    });

    // teacher flips the screen — both students hear it within a second
    const started = Date.now();
    teacher.send({ v: 1, type: 'teacher.screen.set', index: 5 });
    expect(await s1.until('screen.changed')).toMatchObject({ index: 5 });
    expect(await s2.until('screen.changed')).toMatchObject({ index: 5 });
    expect(Date.now() - started).toBeLessThan(1000);
    // Screen 5 is the theory's: the stage follows the teacher's screen and takes the class along.
    expect((await teacher.untilParticipant('student-01')).participant).toMatchObject({
      screenIndex: 5,
    });
    expect((await teacher.untilParticipant('student-02')).participant).toMatchObject({
      screenIndex: 5,
    });

    // a student cannot flip the teacher's screen
    s1.send({ v: 1, type: 'teacher.screen.set', index: 1 });
    expect(await s1.until('error')).toMatchObject({ code: 'forbidden' });

    // stars and hands reach the teacher
    // A three-star trainer level gives three; a slide gives none, whatever the page claims (W4).
    s1.send({ v: 1, type: 'student.screen.done', index: 5, stars: 3 });
    expect((await teacher.untilParticipant('student-01')).participant).toMatchObject({ stars: 0 });
    s1.send({ v: 1, type: 'student.screen.done', index: 22, stars: 3 });
    expect((await teacher.untilParticipant('student-01')).participant).toMatchObject({ stars: 3 });
    s2.send({ v: 1, type: 'student.hand', up: true });
    expect((await teacher.untilParticipant('student-02')).participant).toMatchObject({
      hand: true,
    });

    // lock everybody
    teacher.send({ v: 1, type: 'teacher.lock', targets: 'all', text: 'Смотрите на учителя' });
    expect((await s2.until('lock.changed')).lock.all).toEqual({ text: 'Смотрите на учителя' });

    // student 1 reconnects with the token: same participant, same number, stars kept
    s1.close();
    expect((await teacher.untilParticipant('student-01')).participant).toMatchObject({
      online: false,
    });
    const s1b = new Client(wsUrl(sessionId, 'student', token1));
    const again = await s1b.until('state.snapshot');
    expect(again.you.participantId).toBe(p1);
    expect(again.state.participants[p1 ?? '']).toMatchObject({ number: 1, stars: 3, online: true });

    // teacher state via API matches
    const api = await t.app.inject({
      method: 'GET',
      url: `/api/sessions/${sessionId}`,
      headers: { cookie },
    });
    expect(api.json()).toMatchObject({
      state: { screenIndex: 5, lock: { all: { text: 'Смотрите на учителя' } } },
    });

    // ending closes everybody
    teacher.send({ v: 1, type: 'teacher.session.end' });
    expect(await s2.until('session.ended')).toMatchObject({ type: 'session.ended' });
    expect(await s2.closed).toBe(1000);
    expect(await s1b.closed).toBe(1000);
    expect(await teacher.closed).toBe(1000);

    const late = new Client(wsUrl(sessionId, 'student', token1));
    expect(await late.until('error')).toMatchObject({ code: 'not_found' });
  });

  it('carries the Paint practice: steps from the child, stars from the teacher (S1.11)', async () => {
    // k10 "Радуга": 16 steps of the practice, the first of them is screen 12.
    const sessionId = await startSession('k10');
    const teacher = new Client(wsUrl(sessionId, 'teacher'), { cookie });
    await teacher.until('state.snapshot');
    const token = await joinStudent(sessionId, 'student-01');
    const student = new Client(wsUrl(sessionId, 'student', token));
    await student.until('state.snapshot');
    await teacher.untilParticipant('student-01');

    student.send({ v: 1, type: 'student.step.done', index: 12, done: true });
    student.send({ v: 1, type: 'student.step.done', index: 13, done: true });
    let tile = (await teacher.untilParticipant('student-01')).participant;
    while (tile.steps.length < 2) tile = (await teacher.untilParticipant('student-01')).participant;
    expect(tile.steps).toEqual([12, 13]);

    // A screen that is not a step cannot be marked, however the message looks.
    student.send({ v: 1, type: 'student.step.done', index: 0, done: true });
    student.send({ v: 1, type: 'student.hand', up: true });
    expect((await teacher.untilParticipant('student-01')).participant).toMatchObject({
      hand: true,
      steps: [12, 13],
    });

    const practiceRow = () =>
      t.database.db
        .select()
        .from(schemaRef.practiceResults)
        .all()
        .find((r) => r.sessionId === sessionId && r.studentId === 'student-01');

    expect(practiceRow()).toBeUndefined();
    teacher.send({ v: 1, type: 'teacher.stars.set', participantId: 'student-01', stars: 3 });
    expect((await teacher.untilParticipant('student-01')).participant.practiceStars).toBe(3);
    // The drawing is graded in the database, with the steps the child had marked by then.
    expect(practiceRow()).toMatchObject({ stars: 3, stepsDone: 2 });

    teacher.send({ v: 1, type: 'teacher.stars.set', participantId: 'student-01', stars: 0 });
    expect((await teacher.untilParticipant('student-01')).participant.practiceStars).toBeNull();
    expect(practiceRow()).toBeUndefined();

    teacher.send({ v: 1, type: 'teacher.session.end' });
    await student.closed;
    await teacher.closed;
  });

  it('runs the live quiz and writes every answer down (S1.12)', async () => {
    // g10 has a quiz of six questions; it belongs to the reflection stage, which is stage 4.
    const sessionId = await startSession('g10');
    const teacher = new Client(wsUrl(sessionId, 'teacher'), { cookie });
    await teacher.until('state.snapshot');
    const token = await joinStudent(sessionId, 'student-01');
    const student = new Client(wsUrl(sessionId, 'student', token));
    await student.until('state.snapshot');
    await teacher.untilParticipant('student-01');

    teacher.send({ v: 1, type: 'teacher.stage.set', index: 4 });
    const started = await student.until('quiz.changed');
    expect(started.quiz).toMatchObject({ questionIndex: 0, phase: 'question' });

    // The first question of g10 is "Что появилось после дождя?", and the rainbow is option Б.
    student.send({ v: 1, type: 'student.quiz.answer', questionIndex: 0, optionIndex: 1 });
    // The teacher also heard the quiz start, so wait for the message that carries the answer.
    let answered = await teacher.until('quiz.changed');
    for (let i = 0; i < 5 && !answered.quiz?.answers['student-01']; i++) {
      answered = await teacher.until('quiz.changed');
    }
    expect(answered.quiz?.scores['student-01']).toBeGreaterThan(500);
    // One child is the whole class here, so the answer closes the question at once.
    expect(answered.quiz?.phase).toBe('reveal');

    const rows = t.database.db
      .select()
      .from(schemaRef.quizAttempts)
      .all()
      .filter((r) => r.sessionId === sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      studentId: 'student-01',
      questionIndex: 0,
      optionIndex: 1,
      correct: true,
    });
    expect(rows[0]?.points).toBeGreaterThan(500);

    // A second press on the same question is not a second row.
    student.send({ v: 1, type: 'student.quiz.answer', questionIndex: 0, optionIndex: 0 });
    teacher.send({ v: 1, type: 'teacher.quiz.next' });
    await teacher.until('quiz.changed');
    expect(
      t.database.db
        .select()
        .from(schemaRef.quizAttempts)
        .all()
        .filter((r) => r.sessionId === sessionId),
    ).toHaveLength(1);

    teacher.send({ v: 1, type: 'teacher.session.end' });
    await student.closed;
    await teacher.closed;
  });

  it('passes the teacher pointer to the room without touching the session (S1.17)', async () => {
    const sessionId = await startSession('g10');
    const teacher = new Client(wsUrl(sessionId, 'teacher'), { cookie });
    await teacher.until('state.snapshot');
    const token = await joinStudent(sessionId, 'student-01');
    const student = new Client(wsUrl(sessionId, 'student', token));
    await student.until('state.snapshot');
    await teacher.untilParticipant('student-01');

    teacher.send({ v: 1, type: 'teacher.pointer', path: [0, 2], x: 0.25, y: 0.75, on: true });
    expect(await student.until('pointer.moved')).toEqual({
      v: 1,
      type: 'pointer.moved',
      path: [0, 2],
      x: 0.25,
      y: 0.75,
      on: true,
    });
    teacher.send({ v: 1, type: 'teacher.pointer', path: [], x: 0, y: 0, on: false });
    expect(await student.until('pointer.moved')).toMatchObject({ on: false });

    // A child cannot point on everybody else's screen.
    student.send({ v: 1, type: 'teacher.pointer', path: [], x: 0.5, y: 0.5, on: true });
    teacher.send({ v: 1, type: 'teacher.screen.set', index: 3 });
    // The next thing the teacher hears is the screen change, not a pointer from the class.
    expect(await teacher.until('screen.changed')).toMatchObject({ index: 3 });

    // Nothing of the pointer reached the stored state.
    const api = await t.app.inject({
      method: 'GET',
      url: `/api/sessions/${sessionId}`,
      headers: { cookie },
    });
    expect(api.body).not.toContain('pointer');

    teacher.send({ v: 1, type: 'teacher.session.end' });
    await student.closed;
    await teacher.closed;
  });

  it("refuses another teacher's socket on a lesson of a class they cannot see", async () => {
    const sessionId = await startSession('g11');
    const stranger = await registerTeacher(t.app, 'stranger@example.com');
    const foreign = new Client(wsUrl(sessionId, 'teacher'), { cookie: stranger });
    expect(await foreign.until('error')).toMatchObject({ code: 'not_found' });
    await t.app.inject({
      method: 'POST',
      url: `/api/sessions/${sessionId}/end`,
      headers: { cookie },
    });
  });

  it('refuses a teacher socket without the cookie and a projector on a missing session', async () => {
    const sessionId = await startSession('g11');
    const fake = new Client(wsUrl(sessionId, 'teacher'));
    expect(await fake.until('error')).toMatchObject({ code: 'unauthorized' });
    const projector = new Client(wsUrl('nope', 'projector'));
    expect(await projector.until('error')).toMatchObject({ code: 'not_found' });
    const ok = new Client(wsUrl(sessionId, 'projector'));
    expect((await ok.until('state.snapshot')).you.role).toBe('projector');
    ok.close();
    await t.app.inject({
      method: 'POST',
      url: `/api/sessions/${sessionId}/end`,
      headers: { cookie },
    });
  });

  it('puts a lesson aside and takes it up again from the same place (stage 9, L1)', async () => {
    const post = (url: string, as = cookie) =>
      t.app.inject({ method: 'POST', url, headers: { cookie: as } });
    const sessionId = await startSession('k10');
    const teacher = new Client(wsUrl(sessionId, 'teacher'), { cookie });
    await teacher.until('state.snapshot');
    const token = await joinStudent(sessionId, 'student-01');
    const student = new Client(wsUrl(sessionId, 'student', token));
    await student.until('state.snapshot');
    await teacher.untilParticipant('student-01');
    teacher.send({ v: 1, type: 'teacher.screen.set', index: 12 });
    await student.until('screen.changed');
    student.send({ v: 1, type: 'student.step.done', index: 12, done: true });
    let tile = (await teacher.untilParticipant('student-01')).participant;
    while (tile.steps.length < 1) tile = (await teacher.untilParticipant('student-01')).participant;
    teacher.send({ v: 1, type: 'teacher.lock', targets: 'all', text: 'Смотрите' });
    await student.until('lock.changed');

    // Not another teacher's to put aside.
    const stranger = await registerTeacher(t.app, 'later@example.com');
    expect((await post(`/api/sessions/${sessionId}/postpone`, stranger)).statusCode).toBe(404);

    const postponed = await post(`/api/sessions/${sessionId}/postpone`);
    expect(SessionResponseSchema.parse(postponed.json()).session).toMatchObject({
      status: 'postponed',
      endedAt: null,
    });
    expect((await student.until('session.postponed')).type).toBe('session.postponed');
    await student.closed;
    await teacher.closed;

    // Nobody is marked absent yet, and nobody gets in: by the code, by the class, by a socket.
    const attendance = () =>
      t.database.db
        .select()
        .from(schemaRef.attendance)
        .all()
        .filter((a) => a.sessionId === sessionId);
    expect(attendance().every((a) => a.status === 'present')).toBe(true);
    const classes = JoinClassesResponseSchema.parse(
      (await t.app.inject({ method: 'GET', url: '/api/join/classes' })).json(),
    ).classes;
    // The public list holds only classes with a lesson going on: the class dropped out of it.
    expect(classes.find((c) => c.id === 'class-1a')).toBeUndefined();
    expect(
      (await t.app.inject({ method: 'GET', url: `/api/join/session/${sessionId}` })).json(),
    ).toMatchObject({ status: 'postponed' });
    const late = new Client(wsUrl(sessionId, 'student', token));
    expect((await late.until('error')).code).toBe('not_found');

    // The home page knows where it stopped.
    const overview = ClassesOverviewResponseSchema.parse(
      (
        await t.app.inject({ method: 'GET', url: '/api/classes/overview', headers: { cookie } })
      ).json(),
    );
    expect(overview.classes.find((c) => c.id === 'class-1a')?.postponed).toEqual([
      expect.objectContaining({ sessionId, lessonId: 'k10', screen: 13 }),
    ]);

    // While another lesson of the class is on, the postponed one waits.
    const other = await startSession('g10');
    const busy = await post(`/api/sessions/${sessionId}/resume`);
    expect(busy.statusCode).toBe(409);
    await post(`/api/sessions/${other}/end`);
    expect((await post(`/api/sessions/${sessionId}/resume`, stranger)).statusCode).toBe(404);

    const resumed = await post(`/api/sessions/${sessionId}/resume`);
    expect(SessionResponseSchema.parse(resumed.json()).session.status).toBe('active');
    const again = new Client(wsUrl(sessionId, 'teacher'), { cookie });
    const state = (await again.until('state.snapshot')).state;
    // The same screen, the clock paused, "Attention!" gone, the child's step kept.
    expect(state.screenIndex).toBe(12);
    expect(state.stage.pausedAt).not.toBeNull();
    expect(state.lock.all).toBeNull();
    // Taken up again, it waits in the waiting room for the children (L7).
    expect(state.lobby).toBe(true);
    expect(state.participants['student-01']).toMatchObject({ steps: [12], online: false });
    const back = new Client(wsUrl(sessionId, 'student', token));
    expect((await back.until('state.snapshot')).you.participantId).toBe('student-01');
    // The child cannot start it; the teacher can, and everybody hears.
    back.send({ v: 1, type: 'teacher.lobby.start' });
    expect((await back.until('error')).code).toBe('forbidden');
    again.send({ v: 1, type: 'teacher.lobby.start' });
    expect((await back.until('lobby.changed')).lobby).toBe(false);

    // Put aside once more and ended from the list: now the journal gets it.
    await post(`/api/sessions/${sessionId}/postpone`);
    await back.closed;
    await again.closed;
    const ended = await post(`/api/sessions/${sessionId}/end`);
    expect(SessionResponseSchema.parse(ended.json()).session.status).toBe('ended');
    expect(attendance().some((a) => a.status === 'absent')).toBe(true);
    expect((await post(`/api/sessions/${sessionId}/resume`)).statusCode).toBe(410);
  });
});
