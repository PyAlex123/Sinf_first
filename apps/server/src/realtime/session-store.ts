import { randomBytes, randomUUID } from 'node:crypto';
import { and, eq, notInArray } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import {
  COUNTDOWN_SEC,
  PRACTICE_STAGE_KEY,
  SCREENSHOT_BEFORE_END_MS,
  createSessionState,
  EMPTY_PLAN,
  PROTOCOL_VERSION,
  realMsUntilPartChange,
  realMsUntilStageEnd,
  reduce,
  SessionStateSchema,
  boardTasks,
  screenMaxStars,
  type ActivityRecord,
  type LessonPlan,
  type Participant,
  type PracticeCheckState,
  type Role,
  type RoomApp,
  type ServerMessage,
  type SessionEvent,
  type SessionState,
  type SessionSummary,
} from '@sinf/shared';
import type { ContentStore } from '../content/index.js';
import { schema, type Db } from '../db/index.js';
import { settingsForClass } from '../services/school-settings.js';
import { ApiHttpError, notFound } from '../errors.js';

/**
 * Active lesson sessions: state in memory (ADR-006), snapshots in `sessions.state_json`, activity in
 * `activity_events`. One store per server process.
 */

/**
 * What the room needs from a socket. A real `ws` socket has all of it; a virtual student (S1.15)
 * brings its own, so it goes through exactly the same handlers as a child at a computer.
 */
export interface RoomSocket {
  readonly readyState: number;
  readonly OPEN: number;
  /** Bytes waiting to go out; a viewer far behind skips broadcast frames (H14). */
  readonly bufferedAmount?: number;
  /** Text for messages; binary for the frames of a screen broadcast (H14). */
  send(data: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
  ping(): void;
  terminate(): void;
}

export interface Connection {
  role: Role;
  participantId: string | null;
  alive: boolean;
}

interface LiveSession {
  state: SessionState;
  /** Stages and screen stages of this lesson; the engine needs them for the timer (S1.8). */
  plan: LessonPlan;
  /** Next scheduled timer step. */
  timer: NodeJS.Timeout | null;
  sockets: Map<RoomSocket, Connection>;
  /** participantToken → participantId. Anonymous participants reconnect with their token. */
  tokens: Map<string, string>;
  saveTimer: NodeJS.Timeout | null;
  /** When each child's last thumbnail was relayed: one in three seconds is the budget (H5). */
  thumbAt: Map<string, number>;
}

/** Thumbnails faster than this are dropped (CLAUDE.md §3.1: no more than one frame in 3 s). */
const THUMB_MIN_INTERVAL_MS = 2500;

/** What is persisted in `state_json` (a type alias, so it is assignable to the column's `Record<string, unknown>`). */
type PersistedState = {
  state: SessionState;
  tokens: Record<string, string>;
};

const SAVE_DEBOUNCE_MS = 2000;

/**
 * After the lesson ends a classroom computer still sends the last saves of its working folder (H15):
 * the lesson tokens keep opening the child's own folder for this long, and nothing else.
 */
export const FILES_AFTER_END_MS = 2 * 60_000;

export class SessionStore {
  private readonly live = new Map<string, LiveSession>();
  /** Tokens of lessons that ended a moment ago, for the last saves only. */
  private readonly closing = new Map<string, { tokens: Map<string, string>; until: number }>();

  /**
   * The classroom's own programs (K8): on the teacher's computer, read from its window's settings
   * when a lesson starts; elsewhere none.
   */
  roomApps: () => readonly RoomApp[] = () => [];

  constructor(
    private readonly db: Db,
    private readonly content: ContentStore,
    private readonly log: FastifyBaseLogger,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /**
   * Called right after a lesson ends, so the school computer can offer its results to the platform
   * at once instead of waiting for the next tick (S2.6). Nothing on the platform sets it.
   */
  onSessionEnded: ((sessionId: string) => void) | null = null;
  /** A screen broadcast started, changed or stopped (H14); the relay follows it. */
  onDemoChanged: ((sessionId: string, demo: SessionState['demo']) => void) | null = null;
  /** A socket joined a room; during a broadcast it needs a whole picture to start from (H14). */
  onAttached: ((sessionId: string, socket: RoomSocket) => void) | null = null;
  /**
   * The practice's works are handed in (H16; CLAUDE.md §4.8): with the photographs before its end and
   * when it is over, and when the lesson ends. Called before the lesson's rows are closed.
   */
  onHandIn:
    ((sessionId: string, reason: 'before_end' | 'stage_end' | 'session_end') => void) | null = null;

  /** Starts a session for a class; the previous active session of the class is ended. */
  create(input: {
    classId: string;
    lessonId: string;
    teacherId: string;
    demoSpeed?: number | undefined;
    /** Had the teacher read the lesson's preparation (stage 9, L2)? Kept with the lesson. */
    prepared?: boolean | undefined;
    /** Start in the waiting room (stage 9, L7). */
    lobby?: boolean | undefined;
  }): SessionSummary {
    const lesson = this.content.getLesson(input.lessonId);
    if (!lesson) throw notFound(`Lesson "${input.lessonId}" not found`);
    const cls = this.db
      .select({ id: schema.classes.id })
      .from(schema.classes)
      .where(eq(schema.classes.id, input.classId))
      .get();
    if (!cls) throw notFound(`Class "${input.classId}" not found`);

    for (const previous of this.activeRows(input.classId)) {
      this.end(previous.id);
    }
    const id = randomUUID();
    const now = this.now();
    const startedAt = new Date(now).toISOString();
    const plan = this.planOf(input.lessonId);
    const demoSpeed = input.demoSpeed ?? 1;
    const state = createSessionState({
      id,
      lessonId: lesson.id,
      classId: input.classId,
      screenCount: lesson.screens.length,
      now,
      demoSpeed,
      plan,
      // The school's programs (A3): fixed for this lesson.
      allowedApps: settingsForClass(this.db, input.classId).apps,
      roomApps: this.roomApps(),
      lobby: input.lobby ?? false,
    });
    const joinCode = this.freeJoinCode();
    this.db
      .insert(schema.sessions)
      .values({
        id,
        classId: input.classId,
        lessonId: lesson.id,
        teacherId: input.teacherId,
        joinCode,
        status: 'active',
        startedAt,
        demoSpeed,
        prepared: input.prepared ?? null,
        stateJson: { state, tokens: {} } satisfies PersistedState,
      })
      .run();
    const session: LiveSession = {
      state,
      plan,
      timer: null,
      sockets: new Map(),
      tokens: new Map(),
      saveTimer: null,
      thumbAt: new Map(),
    };
    this.live.set(id, session);
    this.schedule(id, session);
    this.log.info(
      { sessionId: id, lessonId: lesson.id, classId: input.classId },
      'session started',
    );
    return this.summary(id) as SessionSummary;
  }

  /** Session summary from the database (works for ended sessions too). */
  summary(id: string): SessionSummary | undefined {
    const row = this.db.select().from(schema.sessions).where(eq(schema.sessions.id, id)).get();
    if (!row) return undefined;
    return {
      id: row.id,
      classId: row.classId,
      lessonId: row.lessonId,
      lessonTitle: this.content.getLesson(row.lessonId)?.title ?? row.lessonId,
      joinCode: row.joinCode,
      status: row.status,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
    };
  }

  /** Current state of an active session, loading it from the snapshot after a server restart. */
  getState(id: string): SessionState | undefined {
    return this.get(id)?.state;
  }

  activeSessionOfClass(classId: string): SessionSummary | undefined {
    const row = this.activeRows(classId)[0];
    return row ? this.summary(row.id) : undefined;
  }

  /**
   * "Продолжить позже" (stage 9, L1): the lesson is put aside where it is. Everybody leaves, the
   * clock stops, nobody is marked absent yet — the lesson is not over. Its snapshot waits in the
   * database until `resume` or `end`.
   */
  postpone(id: string): void {
    const session = this.get(id);
    if (!session) return;
    const result = reduce(
      session.state,
      { kind: 'session.postpone', now: this.now() },
      session.plan,
    );
    session.state = result.state;
    for (const socket of session.sockets.keys()) {
      for (const message of result.broadcast) this.send(socket, message);
    }
    this.onDemoChanged?.(id, null);
    this.recordActivity(id, session, result.activity);
    this.stopTimers(session);
    this.db
      .update(schema.sessions)
      .set({
        status: 'postponed',
        // What happened so far is sent again when the lesson ends (S2.6).
        syncedAt: null,
        stateJson: {
          state: session.state,
          tokens: Object.fromEntries(session.tokens),
        } satisfies PersistedState,
      })
      .where(eq(schema.sessions.id, id))
      .run();
    this.release(id, session, 'session postponed');
    this.log.info({ sessionId: id }, 'session postponed');
  }

  /**
   * A postponed lesson goes on (L1): the same screen and stage, the clock paused until the teacher
   * starts it. One lesson per class at a time; the lesson's code is its own unless another lesson
   * took it meanwhile.
   */
  resume(id: string): void {
    const row = this.db.select().from(schema.sessions).where(eq(schema.sessions.id, id)).get();
    if (!row) throw notFound('Session not found');
    if (row.status === 'active') return;
    if (row.status !== 'postponed')
      throw new ApiHttpError(410, 'session_ended', 'Session has ended');
    if (this.activeRows(row.classId).length > 0) {
      throw new ApiHttpError(409, 'conflict', 'Another lesson of this class is going on');
    }
    const taken = this.db
      .select({ id: schema.sessions.id })
      .from(schema.sessions)
      .where(and(eq(schema.sessions.joinCode, row.joinCode), eq(schema.sessions.status, 'active')))
      .get();
    this.db
      .update(schema.sessions)
      .set({
        status: 'active',
        syncedAt: null,
        ...(taken ? { joinCode: this.freeJoinCode() } : {}),
      })
      .where(eq(schema.sessions.id, id))
      .run();
    this.log.info({ sessionId: id }, 'session resumed');
  }

  end(id: string): void {
    const session = this.get(id, true);
    if (!session) return;
    const result = reduce(
      session.state,
      {
        kind: 'command',
        role: 'teacher',
        participantId: null,
        message: { v: 1, type: 'teacher.session.end' },
        now: this.now(),
      },
      session.plan,
    );
    this.apply(id, session, result, null);
  }

  /**
   * Registers a socket. Students must present a token from `POST /api/join`; the projector and the teacher
   * (checked by the caller) need none.
   */
  attach(
    id: string,
    socket: RoomSocket,
    role: Role,
    participantToken: string | null,
  ): { connection: Connection; participantToken: string | null } {
    const session = this.get(id);
    if (!session) throw notFound('Session not found');
    if (session.state.status !== 'active') {
      throw new ApiHttpError(410, 'session_ended', 'Session has ended');
    }
    let participantId: string | null = null;
    if (role === 'student') {
      const known = participantToken ? session.tokens.get(participantToken) : undefined;
      const participant = known ? session.state.participants[known] : undefined;
      if (!known || !participant) {
        throw new ApiHttpError(401, 'unauthorized', 'Join the lesson with your code first');
      }
      participantId = known;
      const result = reduce(
        session.state,
        {
          kind: 'participant.join',
          participantId,
          number: participant.number,
          studentId: participant.studentId,
          name: participant.name,
          now: this.now(),
        },
        session.plan,
      );
      this.apply(id, session, result, null);
    }
    const connection: Connection = { role, participantId, alive: true };
    const watchedBefore = this.teacherWatching(session);
    session.sockets.set(socket, connection);
    if (role === 'student') {
      // A child who comes in learns at once whether a teacher is watching (H5).
      this.send(socket, { v: PROTOCOL_VERSION, type: 'thumbs.wanted', on: watchedBefore });
    } else if (role === 'teacher' && !watchedBefore) {
      this.tellThumbs(session, true);
    }
    if (session.state.demo) this.onAttached?.(id, socket);
    return { connection, participantToken: role === 'student' ? participantToken : null };
  }

  /**
   * Student login after the code check: creates the participant (id = student id, number = list order),
   * marks attendance, issues a fresh token and kicks the student's other devices (STAGE1 S1.7).
   */
  loginStudent(
    id: string,
    student: {
      id: string;
      firstName: string;
      lastName: string;
      sortOrder: number;
      isVirtual?: boolean;
      /** The classroom computer (stage 3): its "Attention!" is a real lock (H4). */
      pc?: string | null;
    },
  ): { token: string; participantId: string } {
    const session = this.get(id);
    if (!session) throw notFound('Session not found');
    if (session.state.status !== 'active') {
      throw new ApiHttpError(410, 'session_ended', 'Session has ended');
    }
    const participantId = student.id;
    // Other devices of the same student: tell them and close.
    let kicked = false;
    for (const [socket, connection] of session.sockets) {
      if (connection.participantId === participantId) {
        this.send(socket, { v: PROTOCOL_VERSION, type: 'session.kicked' });
        session.sockets.delete(socket);
        socket.close(4001, 'kicked');
        kicked = true;
      }
    }
    // The teacher hears of it when a live lesson really was closed somewhere (§4.1 item 7, H8):
    // a page reloaded on the same device has no socket left by the time it logs in again.
    if (kicked) {
      const moved = {
        v: PROTOCOL_VERSION,
        type: 'student.moved',
        participantId,
        from: session.state.participants[participantId]?.pc ?? null,
        to: student.pc ?? null,
      } as const;
      for (const [socket, connection] of session.sockets) {
        if (connection.role === 'teacher') this.send(socket, moved);
      }
    }
    for (const [token, pid] of [...session.tokens]) {
      if (pid === participantId) session.tokens.delete(token);
    }
    const token = randomBytes(24).toString('base64url');
    session.tokens.set(token, participantId);

    const now = this.now();
    const existing = session.state.participants[participantId];
    const result = reduce(
      session.state,
      {
        kind: 'participant.join',
        participantId,
        number: existing?.number ?? student.sortOrder,
        studentId: student.id,
        name: `${student.lastName} ${student.firstName}`,
        virtual: student.isVirtual ?? false,
        pc: student.pc ?? null,
        now,
      },
      session.plan,
    );
    // Presence is reported on the socket; the login itself only makes the participant known.
    result.state = {
      ...result.state,
      participants: {
        ...result.state.participants,
        [participantId]: {
          ...(result.state.participants[participantId] as Participant),
          online: false,
        },
      },
    };
    this.apply(id, session, result, null);
    this.db
      .insert(schema.attendance)
      .values({
        sessionId: id,
        studentId: student.id,
        status: 'present',
        joinedAt: new Date(now).toISOString(),
      })
      .onConflictDoUpdate({
        target: [schema.attendance.sessionId, schema.attendance.studentId],
        set: { status: 'present' },
      })
      .run();
    return { token, participantId };
  }

  detach(id: string, socket: RoomSocket): void {
    const session = this.live.get(id);
    if (!session) return;
    const connection = session.sockets.get(socket);
    session.sockets.delete(socket);
    if (connection?.role === 'teacher' && !this.teacherWatching(session)) {
      // The last teacher's panel closed: the classroom computers stop photographing (CLAUDE.md §3.1).
      this.tellThumbs(session, false);
    }
    if (!connection?.participantId) return;
    // Still connected from another tab? Then the participant stays online.
    for (const other of session.sockets.values()) {
      if (other.participantId === connection.participantId) return;
    }
    const result = reduce(
      session.state,
      { kind: 'participant.leave', participantId: connection.participantId, now: this.now() },
      session.plan,
    );
    this.apply(id, session, result, null);
  }

  /**
   * Passes a message straight to the rest of the room, without the engine and without the database
   * (S1.17). It is for what is true only at this moment — the teacher's pointer — where going
   * through `reduce` would mean writing the session state to disk every time a mouse moves.
   * Nothing here is remembered: a client that joins later simply never sees the old points.
   */
  relay(id: string, sender: RoomSocket, message: ServerMessage): void {
    const session = this.live.get(id);
    if (!session) return;
    for (const socket of session.sockets.keys()) {
      if (socket !== sender) this.send(socket, message);
    }
  }

  /** Applies a client message and sends replies to the sender, broadcasts to the room. */
  dispatch(id: string, socket: RoomSocket, message: SessionEvent & { kind: 'command' }): void {
    const session = this.live.get(id);
    if (!session) return;
    if (message.message.type === 'student.thumb') {
      this.relayThumb(session, message.participantId, message.message.jpeg);
      return;
    }
    const result = reduce(session.state, message, session.plan);
    this.apply(id, session, result, socket);
  }

  /** The lesson server checked a child's saved practice file (H16): the tile and the check-list follow. */
  practiceChecked(id: string, participantId: string, check: PracticeCheckState): void {
    const session = this.live.get(id);
    if (!session || session.state.status !== 'active') return;
    const result = reduce(
      session.state,
      { kind: 'practice.checked', participantId, check, now: this.now() },
      session.plan,
    );
    this.apply(id, session, result, null);
  }

  /**
   * The participant behind a token from `POST /api/join` — how a classroom computer proves who it is
   * when it uploads a screenshot (H5).
   */
  participantByToken(id: string, token: string): string | undefined {
    const session = this.get(id);
    return session?.state.status === 'active' ? session.tokens.get(token) : undefined;
  }

  /**
   * The child behind a lesson token, for their own files: while the lesson runs, and for
   * `FILES_AFTER_END_MS` after it ended, so the last save of the working folder is not lost (H16).
   */
  studentByToken(id: string, token: string): string | undefined {
    const participantId = this.participantByToken(id, token);
    if (participantId)
      return this.getState(id)?.participants[participantId]?.studentId ?? undefined;
    const closing = this.closing.get(id);
    if (!closing) return undefined;
    if (this.now() > closing.until) {
      this.closing.delete(id);
      return undefined;
    }
    return closing.tokens.get(token);
  }

  private teacherWatching(session: LiveSession): boolean {
    for (const connection of session.sockets.values()) {
      if (connection.role === 'teacher') return true;
    }
    return false;
  }

  private tellThumbs(session: LiveSession, on: boolean): void {
    for (const [socket, connection] of session.sockets) {
      if (connection.role === 'student') {
        this.send(socket, { v: PROTOCOL_VERSION, type: 'thumbs.wanted', on });
      }
    }
  }

  /** A thumbnail goes to the teachers' screens only, at most one per child in three seconds (H5). */
  private relayThumb(session: LiveSession, participantId: string | null, jpeg: string): void {
    const child = participantId ? session.state.participants[participantId] : undefined;
    // A classroom computer, or a browser whose child agreed to show it (S1.14).
    if (!participantId || !child || (!child.pc && !child.sharing)) return;
    const now = this.now();
    const last = session.thumbAt.get(participantId) ?? 0;
    if (now - last < THUMB_MIN_INTERVAL_MS) return;
    session.thumbAt.set(participantId, now);
    for (const [socket, connection] of session.sockets) {
      if (connection.role === 'teacher') {
        this.send(socket, { v: PROTOCOL_VERSION, type: 'thumb', participantId, jpeg });
      }
    }
  }

  connections(id: string): Connection[] {
    return [...(this.live.get(id)?.sockets.values() ?? [])];
  }

  /** Sockets of a session (for heartbeat and shutdown). */
  sockets(id: string): Map<RoomSocket, Connection> {
    return this.live.get(id)?.sockets ?? new Map<RoomSocket, Connection>();
  }

  /** Stages, screens and quiz of a running lesson — what a virtual student plays by (S1.15). */
  planOfSession(id: string): LessonPlan | undefined {
    return this.get(id)?.plan;
  }

  liveSessionIds(): string[] {
    return [...this.live.keys()];
  }

  /** Flushes pending snapshots (shutdown). */
  flush(): void {
    for (const [id, session] of this.live) {
      if (session.saveTimer) {
        clearTimeout(session.saveTimer);
        session.saveTimer = null;
        this.save(id, session);
      }
    }
  }

  // ---------- internals

  /** The lesson in memory; a postponed one is loaded only to be ended (`postponedToo`). */
  private get(id: string, postponedToo = false): LiveSession | undefined {
    const cached = this.live.get(id);
    if (cached) return cached;
    const row = this.db.select().from(schema.sessions).where(eq(schema.sessions.id, id)).get();
    if (!row || !row.stateJson) return undefined;
    if (row.status !== 'active' && !(postponedToo && row.status === 'postponed')) return undefined;
    const persisted = row.stateJson as unknown as PersistedState;
    const parsed = SessionStateSchema.safeParse(persisted.state);
    if (!parsed.success) {
      this.log.error({ sessionId: id, issues: parsed.error.issues }, 'bad session snapshot');
      return undefined;
    }
    // After a restart nobody is connected yet.
    const participants = Object.fromEntries(
      Object.entries(parsed.data.participants).map(([key, p]) => [
        key,
        { ...p, online: false, hand: false },
      ]),
    );
    const session: LiveSession = {
      // After a restart the lesson is paused: the teacher decides when to go on (ADR-006).
      state: {
        ...parsed.data,
        participants,
        stage: { ...parsed.data.stage, pausedAt: parsed.data.stage.pausedAt ?? this.now() },
      },
      plan: this.planOf(parsed.data.lessonId),
      timer: null,
      sockets: new Map(),
      tokens: new Map(Object.entries(persisted.tokens ?? {})),
      saveTimer: null,
      thumbAt: new Map(),
    };
    this.live.set(id, session);
    this.log.info({ sessionId: id }, 'session restored from snapshot (paused)');
    return session;
  }

  private apply(
    id: string,
    session: LiveSession,
    result: ReturnType<typeof reduce>,
    sender: RoomSocket | null,
  ): void {
    session.state = result.state;
    if (sender) {
      for (const message of result.reply) this.send(sender, message);
    }
    // What children wrote goes to the teachers' screens only (stage 11, E1; ADR-034).
    if (result.teachers.length > 0) {
      for (const [socket, connection] of session.sockets) {
        if (connection.role !== 'teacher') continue;
        for (const message of result.teachers) this.send(socket, message);
      }
    }
    if (result.broadcast.length > 0) {
      for (const socket of session.sockets.keys()) {
        for (const message of result.broadcast) this.send(socket, message);
      }
      const demo = result.broadcast.find((m) => m.type === 'demo.changed');
      if (demo) this.onDemoChanged?.(id, result.state.demo);
      // The photographs of the whole class at the practice's end are the moment of handing in.
      for (const m of result.broadcast) {
        if (m.type === 'screenshot.request' && m.targets === 'all' && m.reason !== 'manual') {
          this.onHandIn?.(id, m.reason);
        }
      }
    }
    this.recordActivity(id, session, result.activity);
    if (result.state.status === 'ended') {
      this.finish(id, session);
      return;
    }
    if (result.broadcast.length > 0 || result.teachers.length > 0 || result.activity.length > 0) {
      this.scheduleSave(id, session);
    }
    this.schedule(id, session);
  }

  private send(socket: RoomSocket, message: ServerMessage): void {
    if (socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  private recordActivity(id: string, session: LiveSession, records: ActivityRecord[]): void {
    if (records.length === 0) return;
    const at = new Date(this.now()).toISOString();
    const studentOf = (participantId: string | null): string | null =>
      participantId ? (session.state.participants[participantId]?.studentId ?? null) : null;
    this.db
      .insert(schema.activityEvents)
      .values(
        records.map((r) => ({
          id: randomUUID(),
          sessionId: id,
          studentId: studentOf(r.participantId),
          type: r.type,
          at,
          data: {
            ...(r.data ?? {}),
            ...(r.participantId ? { participantId: r.participantId } : {}),
          },
        })),
      )
      .run();
    // Every quiz answer is a row of its own: the journal needs who answered what and how fast (S1.12).
    for (const r of records) {
      const studentId = studentOf(r.participantId);
      if (r.type !== 'quiz_answer' || !studentId) continue;
      const questionIndex = Number(r.data?.['questionIndex']);
      const optionIndex = Number(r.data?.['optionIndex']);
      const timeMs = Number(r.data?.['timeMs']);
      const points = Number(r.data?.['points']);
      if (!Number.isInteger(questionIndex) || !Number.isInteger(optionIndex)) continue;
      this.db
        .insert(schema.quizAttempts)
        .values({
          id: randomUUID(),
          sessionId: id,
          studentId,
          questionIndex,
          optionIndex,
          correct: r.data?.['correct'] === true,
          timeMs: Math.round(timeMs),
          points: Math.round(points),
          at,
        })
        .run();
    }
    // Stars for the drawing go to practice_results: one row per child per lesson (S1.11).
    for (const r of records) {
      const studentId = studentOf(r.participantId);
      if (r.type !== 'practice_stars' || !studentId) continue;
      const stars = Number(r.data?.['stars']);
      if (!Number.isInteger(stars)) continue;
      const stepsDone = r.participantId
        ? (session.state.participants[r.participantId]?.steps.length ?? 0)
        : 0;
      if (stars === 0) {
        // The teacher took the stars back: the row goes away with them.
        this.db
          .delete(schema.practiceResults)
          .where(
            and(
              eq(schema.practiceResults.sessionId, id),
              eq(schema.practiceResults.studentId, studentId),
            ),
          )
          .run();
        continue;
      }
      this.db
        .insert(schema.practiceResults)
        .values({ sessionId: id, studentId, stars, stepsDone, at })
        .onConflictDoUpdate({
          target: [schema.practiceResults.sessionId, schema.practiceResults.studentId],
          set: { stars, stepsDone, at },
        })
        .run();
    }
    // Stars per screen go to screen_results for logged-in students (STAGE1 S1.7).
    for (const r of records) {
      const studentId = studentOf(r.participantId);
      if (r.type !== 'screen_done' || !studentId) continue;
      const index = Number(r.data?.['index']);
      const stars = Number(r.data?.['stars']);
      if (!Number.isInteger(index) || !Number.isInteger(stars)) continue;
      this.db
        .insert(schema.screenResults)
        .values({
          sessionId: id,
          studentId,
          screenIndex: index,
          stars,
          attempts: 1,
          firstAt: at,
          lastAt: at,
        })
        .onConflictDoNothing()
        .run();
    }
  }

  /**
   * Wakes the engine up when the stage ends, when a rest part starts, or when the countdown should appear —
   * whichever comes first. One timer per session.
   */
  private schedule(id: string, session: LiveSession): void {
    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    if (session.state.status !== 'active') return;
    const now = this.now();
    const untilEnd = realMsUntilStageEnd(session.state, session.plan.stages, now);
    if (untilEnd === null) return; // paused or no stages
    const untilPart = realMsUntilPartChange(session.state, session.plan.stages, now);
    const untilCountdown =
      session.state.stage.countdownUntil === null
        ? untilEnd - Math.ceil((COUNTDOWN_SEC * 1000) / session.state.demoSpeed)
        : null;
    // The practice's screenshots five lesson minutes before its end (H5).
    const stageKey = session.plan.stages[session.state.stage.index]?.key;
    const untilShot =
      stageKey === PRACTICE_STAGE_KEY && !session.state.stage.shotRequested
        ? untilEnd - Math.ceil(SCREENSHOT_BEFORE_END_MS / session.state.demoSpeed)
        : null;
    const candidates = [untilEnd, untilPart, untilCountdown, untilShot].filter(
      (value): value is number => value !== null && value > 0,
    );
    const delay = Math.max(50, Math.min(...candidates, untilEnd));
    session.timer = setTimeout(() => {
      session.timer = null;
      const live = this.live.get(id);
      if (!live) return;
      this.apply(id, live, reduce(live.state, { kind: 'tick', now: this.now() }, live.plan), null);
    }, delay);
    session.timer.unref();
  }

  /** Stages and per-screen stages of a lesson, from the imported content (ADR-005). */
  private planOf(lessonId: string): LessonPlan {
    const lesson = this.content.getLesson(lessonId);
    if (!lesson) return EMPTY_PLAN;
    return {
      stages: lesson.stages,
      screenStages: lesson.screens.map((screen) => screen.stage),
      stepScreens: lesson.screens.flatMap((screen, i) => (screen.kind === 'step' ? [i] : [])),
      quiz: this.content.getQuiz(lessonId) ?? null,
      screenMaxStars: lesson.screens.map(screenMaxStars),
      // The practice's required tasks go one by one (STAGE10 S5).
      requiredTasks: boardTasks(lesson.screens, null)
        .filter((task) => !task.extra)
        .map((task) => task.screen),
      // Consolidation tasks and reflections of a teacher's lesson (stage 11, E1).
      taskScreens: lesson.screens.flatMap((screen, i) => (screen.kind === 'task' ? [i] : [])),
      pollScreens: Object.fromEntries(
        lesson.screens.flatMap((screen, i) =>
          screen.kind === 'poll' ? [[String(i), screen.mode] as const] : [],
        ),
      ),
    };
  }

  private scheduleSave(id: string, session: LiveSession): void {
    if (session.saveTimer) return;
    session.saveTimer = setTimeout(() => {
      session.saveTimer = null;
      this.save(id, session);
    }, SAVE_DEBOUNCE_MS);
    session.saveTimer.unref();
  }

  private save(id: string, session: LiveSession): void {
    const persisted: PersistedState = {
      state: session.state,
      tokens: Object.fromEntries(session.tokens),
    };
    this.db
      .update(schema.sessions)
      .set({ stateJson: persisted })
      .where(eq(schema.sessions.id, id))
      .run();
  }

  private stopTimers(session: LiveSession): void {
    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    if (session.saveTimer) {
      clearTimeout(session.saveTimer);
      session.saveTimer = null;
    }
  }

  /**
   * Everybody out and the lesson out of memory. The children's tokens still open their own working
   * folders for a moment: a classroom computer sends its last saves after the lesson (H15).
   */
  private release(id: string, session: LiveSession, reason: string): void {
    for (const socket of session.sockets.keys()) {
      socket.close(1000, reason);
    }
    session.sockets.clear();
    for (const [key, value] of this.closing) {
      if (this.now() > value.until) this.closing.delete(key);
    }
    this.closing.set(id, {
      tokens: new Map(
        [...session.tokens].flatMap(([token, pid]): [string, string][] => {
          const studentId = session.state.participants[pid]?.studentId;
          return studentId ? [[token, studentId]] : [];
        }),
      ),
      until: this.now() + FILES_AFTER_END_MS,
    });
    this.live.delete(id);
  }

  private finish(id: string, session: LiveSession): void {
    this.onHandIn?.(id, 'session_end');
    this.stopTimers(session);
    this.db
      .update(schema.sessions)
      .set({
        status: 'ended',
        endedAt: new Date(this.now()).toISOString(),
        // A lesson that was postponed may have been sent as it was: the whole of it goes again.
        syncedAt: null,
        stateJson: { state: session.state, tokens: {} } satisfies PersistedState,
      })
      .where(eq(schema.sessions.id, id))
      .run();
    this.markAbsent(id, session.state.classId);
    this.keepPolls(id, session);
    this.release(id, session, 'session ended');
    this.log.info({ sessionId: id }, 'session ended');
    this.onSessionEnded?.(id);
  }

  /**
   * The answers to the lesson's reflections go to their own table when the lesson ends (stage 11,
   * E4; ADR-034): the results page and the platform read them from there. A child without a row in
   * the class (an anonymous participant) is left out.
   */
  private keepPolls(id: string, session: LiveSession): void {
    const lesson = this.content.getLesson(session.state.lessonId);
    const rows = Object.entries(session.state.polls).flatMap(([key, answers]) => {
      const screen = Number(key);
      const mode = session.plan.pollScreens?.[key];
      const shown = lesson?.screens[screen];
      if (!mode) return [];
      return answers.flatMap((a) => {
        const studentId = session.state.participants[a.participantId]?.studentId;
        if (!studentId) return [];
        return [
          {
            sessionId: id,
            studentId,
            screen,
            mode,
            question: shown?.kind === 'poll' ? shown.text : '',
            value: a.value,
            hidden: a.hidden,
          },
        ];
      });
    });
    this.db.delete(schema.pollAnswers).where(eq(schema.pollAnswers.sessionId, id)).run();
    if (rows.length > 0) this.db.insert(schema.pollAnswers).values(rows).run();
  }

  /**
   * Students of the class who never logged in are marked absent (CLAUDE.md §4.1). Virtual students
   * are not: they are only ever in the lessons they were added to (S1.15).
   */
  private markAbsent(id: string, classId: string): void {
    const present = this.db
      .select({ studentId: schema.attendance.studentId })
      .from(schema.attendance)
      .where(eq(schema.attendance.sessionId, id))
      .all()
      .map((r) => r.studentId);
    const missing = this.db
      .select({ id: schema.students.id })
      .from(schema.students)
      .where(
        present.length > 0
          ? and(
              eq(schema.students.classId, classId),
              eq(schema.students.isVirtual, false),
              notInArray(schema.students.id, present),
            )
          : and(eq(schema.students.classId, classId), eq(schema.students.isVirtual, false)),
      )
      .all();
    if (missing.length === 0) return;
    this.db
      .insert(schema.attendance)
      .values(missing.map((m) => ({ sessionId: id, studentId: m.id, status: 'absent' as const })))
      .run();
  }

  private activeRows(classId: string): { id: string }[] {
    return this.db
      .select({ id: schema.sessions.id })
      .from(schema.sessions)
      .where(and(eq(schema.sessions.classId, classId), eq(schema.sessions.status, 'active')))
      .all();
  }

  private freeJoinCode(): string {
    const used = new Set(
      this.db
        .select({ joinCode: schema.sessions.joinCode })
        .from(schema.sessions)
        .where(eq(schema.sessions.status, 'active'))
        .all()
        .map((r) => r.joinCode),
    );
    for (let attempt = 0; attempt < 100; attempt++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!used.has(code)) return code;
    }
    throw new Error('No free join codes');
  }
}
