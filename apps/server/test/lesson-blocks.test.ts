import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  AuthoredLessonSchema,
  JoinResponseSchema,
  LessonSchema,
  SessionPollsSchema,
  SessionResponseSchema,
  type AuthoredLesson,
  type ClientMessage,
} from '@sinf/shared';
import { schema } from '../src/db/index.js';
import { rawDataToString } from '../src/realtime/ws.js';
import { buildLessonBundle } from '../src/sync/outbox.js';
import { loginTeacher, registerTeacher, testApp, type TestApp } from './helpers.js';

/**
 * Stage 11, E1 (ADR-034): consolidation tasks and reflections in a teacher's lesson, over real
 * sockets. The point checked hardest: what a child writes reaches the teacher's screen and nobody
 * else's, until the teacher shows it.
 */

let t: TestApp;
let baseUrl: string;
let cookie: string;

/** A socket that keeps every message as the text that came over the wire. */
class Wire {
  readonly raw: string[] = [];
  readonly socket: WebSocket;
  readonly open: Promise<void>;

  constructor(url: string, headers: Record<string, string> = {}) {
    this.socket = new WebSocket(url, { headers });
    this.socket.on('message', (data) => this.raw.push(rawDataToString(data)));
    this.open = new Promise((resolve, reject) => {
      this.socket.on('open', () => resolve());
      this.socket.on('error', reject);
    });
  }

  send(message: ClientMessage): void {
    this.socket.send(JSON.stringify(message));
  }

  /** Waits until a message of this type has come, and returns the last one. */
  async until(type: string): Promise<Record<string, unknown>> {
    for (let i = 0; i < 100; i++) {
      const found = this.raw
        .map((text) => JSON.parse(text) as Record<string, unknown>)
        .filter((m) => m['type'] === type)
        .at(-1);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`no ${type} message`);
  }

  get text(): string {
    return this.raw.join('\n');
  }
}

const wsUrl = (session: string, role: string, participant?: string): string =>
  `${baseUrl.replace('http', 'ws')}/ws?session=${session}&role=${role}${participant ? `&participant=${participant}` : ''}`;

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

async function lessonWithBlocks(): Promise<AuthoredLesson> {
  const created = await t.app.inject({
    method: 'POST',
    url: '/api/authored-lessons',
    headers: { cookie },
    payload: { title: 'Блоки', grade: 3 },
  });
  const lesson = AuthoredLessonSchema.parse(created.json());
  const doc = structuredClone(lesson.doc);
  const stage = (key: string) => {
    const found = doc.stages.find((s) => s.key === key);
    if (!found) throw new Error(`no stage ${key}`);
    return found;
  };
  stage('practice').blocks = [
    {
      id: 'order',
      kind: 'task',
      prompt: 'Расставь по порядку',
      task: { type: 'order', steps: ['Включи', 'Открой', 'Нарисуй'] },
    },
    // Not finished: the class sees a slide, not half a task.
    { id: 'draft', kind: 'task', prompt: 'Потом допишу', task: { type: 'match', pairs: [] } },
  ];
  stage('reflection').blocks = [
    { id: 'light', kind: 'poll', mode: 'light', text: '' },
    { id: 'sentence', kind: 'poll', mode: 'sentence', text: 'Сегодня я узнал…' },
    { id: 'empty', kind: 'poll', mode: 'sentence', text: '' },
  ];
  const saved = await t.app.inject({
    method: 'PUT',
    url: `/api/authored-lessons/${lesson.id}`,
    headers: { cookie },
    payload: {
      title: lesson.title,
      grade: lesson.grade,
      topic: lesson.topic,
      visibility: lesson.visibility,
      doc,
      version: lesson.version,
    },
  });
  expect(saved.statusCode).toBe(200);
  return AuthoredLessonSchema.parse(saved.json());
}

async function join(sessionId: string, studentId: string): Promise<string> {
  const row = t.database.db
    .select()
    .from(schema.students)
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
  for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
  await t.close();
});

describe('tasks and reflections of a teacher’s lesson', () => {
  it('become screens of the lesson; an unfinished block is a slide', async () => {
    const lesson = await lessonWithBlocks();
    const res = await t.app.inject({ method: 'GET', url: `/api/lessons/${lesson.id}` });
    expect(res.statusCode).toBe(200);
    const played = LessonSchema.parse(res.json());
    const kinds = played.screens.map((s) => `${s.stage}:${s.kind}`);
    expect(kinds).toEqual([
      'theory:slide',
      'practice:task',
      'practice:slide',
      'reflection:poll',
      'reflection:poll',
      'reflection:slide',
      'summary:slide',
    ]);
    const task = played.screens[1];
    expect(task?.kind === 'task' && task.n).toBe(1);
    expect(task?.kind === 'task' && task.task).toEqual({
      type: 'order',
      steps: ['Включи', 'Открой', 'Нарисуй'],
    });
  });

  it('a child’s words reach the teacher only, until the teacher shows them', async () => {
    const lesson = await lessonWithBlocks();
    const started = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: { cookie },
      payload: { classId: 'class-1a', lessonId: lesson.id },
    });
    const sessionId = SessionResponseSchema.parse(started.json()).session.id;
    const students = t.database.db
      .select()
      .from(schema.students)
      .all()
      .filter((s) => s.classId === 'class-1a')
      .slice(0, 2);
    const [first, second] = students;
    if (!first || !second) throw new Error('two students are needed');

    const teacher = new Wire(wsUrl(sessionId, 'teacher'), { cookie });
    const writer = new Wire(wsUrl(sessionId, 'student', await join(sessionId, first.id)));
    const neighbour = new Wire(wsUrl(sessionId, 'student', await join(sessionId, second.id)));
    const projector = new Wire(wsUrl(sessionId, 'projector'));
    await Promise.all([teacher.open, writer.open, neighbour.open, projector.open]);
    await writer.until('state.snapshot');

    const SECRET = 'это только учителю';
    writer.send({ v: 1, type: 'student.poll.answer', index: 4, value: SECRET });
    writer.send({ v: 1, type: 'student.poll.answer', index: 3, value: 2 });
    const told = await teacher.until('poll.answers');
    await settle();

    expect(teacher.text).toContain(SECRET);
    expect(told['answers']).toHaveLength(1);
    for (const other of [writer, neighbour, projector]) {
      expect(other.text).not.toContain(SECRET);
      expect(other.text).not.toContain('poll.answers');
    }
    // Everybody may know that the child has answered.
    expect(neighbour.text).toContain('"polled":[4,3]');

    // Somebody who comes in later gets the lesson without the answers; a teacher gets them.
    const late = new Wire(wsUrl(sessionId, 'projector'));
    const colleague = new Wire(wsUrl(sessionId, 'teacher'), { cookie });
    await Promise.all([late.open, colleague.open]);
    const lateState = (await late.until('state.snapshot'))['state'] as { polls: object };
    expect(lateState.polls).toEqual({});
    expect(late.text).not.toContain(SECRET);
    expect((await colleague.until('state.snapshot'))['state']).toMatchObject({
      polls: { '4': [{ value: SECRET, hidden: false }] },
    });

    // A child cannot show it; the teacher can — then it is on every screen, without a name.
    neighbour.send({ v: 1, type: 'teacher.poll.show', index: 4 });
    await settle();
    expect(projector.text).not.toContain(SECRET);

    teacher.send({ v: 1, type: 'teacher.poll.show', index: 4 });
    const shown = await projector.until('poll.shown');
    expect(shown['shown']).toEqual({
      index: 4,
      mode: 'sentence',
      answered: 1,
      counts: [],
      texts: [{ text: SECRET, n: 1 }],
    });
    expect(JSON.stringify(shown)).not.toContain(first.id);

    for (const wire of [teacher, writer, neighbour, projector, late, colleague]) {
      wire.socket.close();
    }

    // When the lesson ends the answers are kept with its results, for the teachers of the class.
    t.app.sessions.end(sessionId);
    const kept = t.database.db.select().from(schema.pollAnswers).all();
    expect(kept.map((k) => [k.screen, k.mode, k.value])).toEqual(
      expect.arrayContaining([
        [4, 'sentence', SECRET],
        [3, 'light', 2],
      ]),
    );
    expect(kept.find((k) => k.screen === 4)?.question).toBe('Сегодня я узнал…');

    const anon = await t.app.inject({ method: 'GET', url: `/api/sessions/${sessionId}/polls` });
    expect(anon.statusCode).toBe(401);
    const report = await t.app.inject({
      method: 'GET',
      url: `/api/sessions/${sessionId}/polls`,
      headers: { cookie },
    });
    const { polls } = SessionPollsSchema.parse(report.json());
    expect(polls.map((p) => [p.screen, p.mode, p.answers.length])).toEqual([
      [3, 'light', 1],
      [4, 'sentence', 1],
    ]);
    expect(polls[1]?.answers[0]).toEqual({
      name: `${first.lastName} ${first.firstName}`,
      value: SECRET,
      hidden: false,
    });

    // Another teacher, not of this class, is not shown them.
    const other = await registerTeacher(t.app, 'other-blocks@sinf.local');
    const refused = await t.app.inject({
      method: 'GET',
      url: `/api/sessions/${sessionId}/polls`,
      headers: { cookie: other },
    });
    expect(refused.statusCode).toBeGreaterThanOrEqual(403);

    // The lesson's package for the platform carries them (ADR-030, ADR-034).
    const bundle = buildLessonBundle(t.database.db, sessionId);
    expect(bundle?.polls).toEqual(
      expect.arrayContaining([
        {
          studentId: first.id,
          screen: 4,
          mode: 'sentence',
          question: 'Сегодня я узнал…',
          value: SECRET,
          hidden: false,
        },
      ]),
    );
  });

  it('a task shown by the teacher reaches the projector and the children, move by move (S6)', async () => {
    // One lesson at a time for a class: the one of the test above is over.
    for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
    const lesson = await lessonWithBlocks();
    const started = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: { cookie },
      payload: { classId: 'class-1a', lessonId: lesson.id },
    });
    const sessionId = SessionResponseSchema.parse(started.json()).session.id;
    const student = t.database.db
      .select()
      .from(schema.students)
      .all()
      .find((s) => s.classId === 'class-1a');
    if (!student) throw new Error('a student is needed');

    const teacher = new Wire(wsUrl(sessionId, 'teacher'), { cookie });
    const child = new Wire(wsUrl(sessionId, 'student', await join(sessionId, student.id)));
    const projector = new Wire(wsUrl(sessionId, 'projector'));
    await Promise.all([teacher.open, child.open, projector.open]);
    await child.until('state.snapshot');

    // A child cannot show a task, nor move the teacher's one.
    child.send({ v: 1, type: 'teacher.show.start', index: 1, to: 'all' });
    await settle();
    expect(projector.text).not.toContain('show.changed');

    teacher.send({ v: 1, type: 'teacher.show.start', index: 1, to: 'projector' });
    const opened = (await projector.until('show.changed'))['show'] as { run: number };
    const move = { won: false, task: { at: [2, -1, 0], selected: null } };
    teacher.send({ v: 1, type: 'teacher.show.state', state: move });
    teacher.send({ v: 1, type: 'teacher.show.to', to: 'all' });
    await settle();
    child.send({ v: 1, type: 'teacher.show.state', state: { won: true, task: 'forged' } });
    await settle();

    const shown = { index: 1, to: 'all', run: opened.run, state: move };
    expect((await projector.until('show.changed'))['show']).toEqual(shown);
    expect((await child.until('show.changed'))['show']).toEqual(shown);
    expect(child.text + projector.text).not.toContain('forged');

    // Who comes in the middle of a showing sees it as it stands.
    const late = new Wire(wsUrl(sessionId, 'projector'));
    await late.open;
    const snapshot = (await late.until('state.snapshot'))['state'] as { show: unknown };
    expect(snapshot.show).toEqual(shown);

    teacher.send({ v: 1, type: 'teacher.show.stop' });
    await settle();
    expect((await child.until('show.changed'))['show']).toBeNull();
    // A showing is not a child's work: no star came of it.
    const state = t.app.sessions.getState(sessionId);
    expect(Object.values(state?.participants ?? {}).map((p) => p.stars)).toEqual([0]);
    for (const wire of [teacher, child, projector, late]) wire.socket.close();
  });
});
