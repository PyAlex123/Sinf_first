import {
  lockFor,
  type AppId,
  type LockTargets,
  type Participant,
  type PollValue,
  type ScreenshotReason,
  type Role,
  type ServerMessage,
  type SessionState,
  type You,
} from '@sinf/shared';
import { z } from 'zod';
import type { PointerAt, PointerPlace } from '../ui/pointer.js';
import { SessionSocket, type ConnectionStatus } from '../ws.js';

const JsonSchema = z.json();

/**
 * Reactive mirror of the server's session state for one page (teacher panel, student screen, projector).
 * Applies snapshot and delta messages; exposes commands.
 */

export const TOKEN_KEY = (sessionId: string): string => `sinf.participant.${sessionId}`;

/** Token saved by the join page; the student screen reads it to open the socket. */
export function readParticipantToken(sessionId: string): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY(sessionId));
  } catch {
    return null;
  }
}

export function saveParticipantToken(sessionId: string, token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY(sessionId), token);
  } catch {
    // private mode: the student will have to log in again after a reload
  }
}

export class SessionStore {
  state = $state<SessionState | null>(null);
  you = $state<You | null>(null);
  status = $state<ConnectionStatus>('connecting');
  lastError = $state<{ code: string; message: string } | null>(null);
  /** The same student logged in from another device (S1.7). */
  kicked = $state(false);
  /** The teacher put the lesson aside to go on later (stage 9, L1). */
  postponed = $state(false);
  /** Teacher: the latest screen thumbnail of each classroom computer, as data URLs (H5). */
  thumbs = $state<Record<string, string>>({});
  /** Student: a teacher's panel is open, so thumbnails are wanted (H5, CLAUDE.md §3.1). */
  thumbsWanted = $state(false);
  /** Student: the latest screenshot request that names this child (H5); `n` makes each one new. */
  screenshotAsked = $state<{ n: number; reason: ScreenshotReason } | null>(null);
  /** Teacher: children who logged in on a second computer, newest last, until dismissed (H8). */
  moves = $state<{ n: number; participantId: string; from: string | null; to: string | null }[]>(
    [],
  );
  private moveCount = 0;
  /** Student: the teacher's latest message to this child (W6), until they close it. */
  message = $state<{ id: number; text: string; url: string | null } | null>(null);
  /** Student: "open this screen" from the teacher in free mode (W6); `n` makes each one new. */
  goto = $state<{ n: number; index: number } | null>(null);
  /**
   * Who draws the frames of a screen broadcast (H14): the screen view, while it is open. Not state:
   * nothing on the page depends on who listens.
   */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  private readonly frameListeners = new Set<(frame: Uint8Array) => void>();

  /** Listens to broadcast frames; returns the way to stop. */
  onFrame(listener: (frame: Uint8Array) => void): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }
  private socket: SessionSocket | null = null;

  constructor(
    readonly sessionId: string,
    readonly role: Role,
  ) {}

  dismissMove(n: number): void {
    this.moves = this.moves.filter((x) => x.n !== n);
  }

  connect(): void {
    const token = this.role === 'student' ? readParticipantToken(this.sessionId) : null;
    this.socket = new SessionSocket({
      sessionId: this.sessionId,
      role: this.role,
      participantToken: token,
      onMessage: (m) => this.apply(m),
      onBinary: (frame) => {
        for (const listener of this.frameListeners) listener(frame);
      },
      onStatus: (s) => {
        this.status = s;
      },
    });
    this.socket.connect();
  }

  disconnect(): void {
    this.socket?.close();
    this.socket = null;
  }

  get participants(): Participant[] {
    const all = Object.values(this.state?.participants ?? {});
    return all.sort((a, b) => a.number - b.number);
  }

  get me(): Participant | undefined {
    const id = this.you?.participantId;
    return id ? this.state?.participants[id] : undefined;
  }

  /** Lock text for this student, or null when not locked. */
  get myLock(): { text: string } | null {
    const id = this.you?.participantId;
    return this.state && id ? lockFor(this.state, id) : null;
  }

  // ---------- commands

  setScreen(index: number): void {
    if (this.role === 'teacher') {
      // Optimistic: quick repeated presses must count from the new screen, not wait for the echo.
      if (this.state) this.state = { ...this.state, screenIndex: index };
      this.socket?.send({ type: 'teacher.screen.set', index });
    } else {
      this.socket?.send({ type: 'student.screen.set', index });
    }
  }

  setMode(mode: 'presentation' | 'free'): void {
    this.socket?.send({ type: 'teacher.mode.set', mode });
  }

  // ---------- stage controls (S1.8)

  setStage(index: number): void {
    this.socket?.send({ type: 'teacher.stage.set', index });
  }

  skipStage(): void {
    this.socket?.send({ type: 'teacher.stage.skip' });
  }

  backStage(): void {
    this.socket?.send({ type: 'teacher.stage.back' });
  }

  /** "Начать урок" in the waiting room (stage 9, L7). */
  startLesson(): void {
    this.socket?.send({ type: 'teacher.lobby.start' });
  }

  pauseStage(): void {
    this.socket?.send({ type: 'teacher.stage.pause' });
  }

  resumeStage(): void {
    this.socket?.send({ type: 'teacher.stage.resume' });
  }

  extendStage(minutes: number): void {
    this.socket?.send({ type: 'teacher.stage.extend', minutes });
  }

  setDemoSpeed(speed: number): void {
    this.socket?.send({ type: 'teacher.demoSpeed.set', speed });
  }
  /** "Мой экран" or a child's screen to the class (H14). */
  demoStart(mode: 'fullscreen' | 'window', source: string): void {
    this.socket?.send({ type: 'teacher.demo.start', mode, source });
  }

  demoStop(): void {
    this.socket?.send({ type: 'teacher.demo.stop' });
  }

  /** "Показать, как выполнять" (S6): the teacher does a task for the class to see. */
  showStart(index: number, to: 'projector' | 'all'): void {
    this.socket?.send({ type: 'teacher.show.start', index, to });
  }
  /** The task on the teacher's screen after a move. */
  showState(state: { won: boolean; task: unknown }): void {
    // The state is plain data by now (`$state.snapshot`); what is not JSON never leaves.
    const sent = JsonSchema.safeParse(state);
    if (sent.success) this.socket?.send({ type: 'teacher.show.state', state: sent.data });
  }
  showTo(to: 'projector' | 'all'): void {
    this.socket?.send({ type: 'teacher.show.to', to });
  }
  showStop(): void {
    this.socket?.send({ type: 'teacher.show.stop' });
  }

  /**
   * Where the teacher is pointing right now (S1.17, ADR-040). Not part of the session state: the
   * server passes it straight through, and a screen that joins later simply starts empty.
   */
  pointer = $state.raw<PointerAt | null>(null);

  /** One position of the teacher's pointer; `on: false` puts it away on every screen. */
  movePointer(place: PointerPlace, on: boolean): void {
    this.socket?.send({ type: 'teacher.pointer', ...place, on });
  }

  /** Program tiles for everybody or chosen children; null — the lesson's own (H15). */
  setApps(targets: 'all' | string[], apps: AppId[] | null): void {
    this.socket?.send({ type: 'teacher.apps.set', targets, apps });
  }

  /** Teacher: a message, with a link if given, to everybody or chosen children (W6). */
  sendMessage(targets: LockTargets, text: string, url?: string): void {
    this.socket?.send({ type: 'teacher.message', targets, text, ...(url ? { url } : {}) });
  }

  /** Teacher, free mode: everybody's lesson jumps to this screen (W6). */
  screenEveryone(index: number): void {
    this.socket?.send({ type: 'teacher.screen.everyone', index });
  }

  /** "Пустить дальше" (STAGE10 S5): chosen children, or everybody, skip the order of the tasks. */
  release(targets: LockTargets): void {
    this.socket?.send({ type: 'teacher.release', targets });
  }

  // ---------- screens of classroom computers (H5)

  /** Teacher: photograph these children's screens now, or everybody's. */
  screenshot(targets: LockTargets): void {
    this.socket?.send({ type: 'teacher.screenshot', targets });
  }

  /** Student: this browser shows its screen to the teacher, or no longer (S1.14). */
  share(on: boolean): void {
    this.socket?.send({ type: 'student.share', on });
  }

  /** Student: a thumbnail of this screen, base64 JPEG from the classroom app or the browser. */
  sendThumb(jpeg: string): void {
    this.socket?.send({ type: 'student.thumb', jpeg });
  }

  /** Server time now, by the offset from the last snapshot or pong. */
  now(): number {
    return Date.now() + (this.socket?.serverOffset ?? 0);
  }

  lock(targets: 'all' | string[], text?: string): void {
    this.socket?.send({ type: 'teacher.lock', targets, ...(text ? { text } : {}) });
  }

  unlock(targets: 'all' | string[]): void {
    this.socket?.send({ type: 'teacher.unlock', targets });
  }

  /** The teacher answered the child and puts their raised hand down. */
  /** Stars for the drawing, from the child's tile; 0 takes them back (S1.11). */
  setStars(participantId: string, stars: number): void {
    this.socket?.send({ type: 'teacher.stars.set', participantId, stars });
  }

  clearHand(participantId: string): void {
    this.socket?.send({ type: 'teacher.hand.clear', participantId });
  }

  end(): void {
    this.socket?.send({ type: 'teacher.session.end' });
  }

  screenDone(index: number, stars: number): void {
    this.socket?.send({ type: 'student.screen.done', index, stars });
  }

  /** A wrong try on a task of the practice (STAGE10 S5): three of them open the way on. */
  /** A child's answer to a reflection (stage 11, E2): one per screen. */
  pollAnswer(index: number, value: PollValue): void {
    this.socket?.send({ type: 'student.poll.answer', index, value });
  }

  /** The teacher shows a reflection's summary to the class, or takes it off (null). */
  pollShow(index: number | null): void {
    this.socket?.send({ type: 'teacher.poll.show', index });
  }

  /** The teacher takes a child's words out of what the class sees, or puts them back. */
  pollHide(index: number, participantId: string, hidden: boolean): void {
    this.socket?.send({ type: 'teacher.poll.hide', index, participantId, hidden });
  }

  screenMiss(index: number): void {
    this.socket?.send({ type: 'student.screen.miss', index });
  }

  /** "Я сделал этот шаг" on a step of the Paint practice, and the same button pressed again (S1.11). */
  stepDone(index: number, done: boolean): void {
    this.socket?.send({ type: 'student.step.done', index, done });
  }

  hand(up: boolean): void {
    this.socket?.send({ type: 'student.hand', up });
  }

  // ---------- the live quiz (S1.12)

  startQuiz(): void {
    this.socket?.send({ type: 'teacher.quiz.start' });
  }

  revealQuiz(): void {
    this.socket?.send({ type: 'teacher.quiz.reveal' });
  }

  nextQuiz(): void {
    this.socket?.send({ type: 'teacher.quiz.next' });
  }

  finishQuiz(): void {
    this.socket?.send({ type: 'teacher.quiz.finish' });
  }

  answerQuiz(questionIndex: number, optionIndex: number): void {
    this.socket?.send({ type: 'student.quiz.answer', questionIndex, optionIndex });
  }

  visibility(hidden: boolean, fullscreen: boolean): void {
    this.socket?.send({ type: 'student.visibility', hidden, fullscreen });
  }

  // ---------- state updates

  private apply(m: ServerMessage): void {
    switch (m.type) {
      case 'state.snapshot':
        this.state = m.state;
        this.you = m.you;
        if (m.you.participantToken) {
          try {
            sessionStorage.setItem(TOKEN_KEY(this.sessionId), m.you.participantToken);
          } catch {
            // ignore
          }
        }
        return;
      case 'screen.changed':
        if (this.state) this.state = { ...this.state, screenIndex: m.index };
        return;
      case 'mode.changed':
        if (this.state) this.state = { ...this.state, mode: m.mode };
        return;
      case 'stage.changed':
        if (this.state) this.state = { ...this.state, stage: m.stage };
        return;
      case 'lobby.changed':
        if (this.state) this.state = { ...this.state, lobby: m.lobby };
        return;
      case 'demoSpeed.changed':
        if (this.state) this.state = { ...this.state, demoSpeed: m.speed };
        return;
      case 'lock.changed':
        if (this.state) this.state = { ...this.state, lock: m.lock };
        return;
      case 'quiz.changed':
        if (this.state) this.state = { ...this.state, quiz: m.quiz };
        return;
      case 'participant.updated':
        // The child stopped showing their screen (S1.14): the last picture of it goes too.
        if (this.state?.participants[m.participant.id]?.sharing && !m.participant.sharing) {
          this.thumbs = Object.fromEntries(
            Object.entries(this.thumbs).filter(([id]) => id !== m.participant.id),
          );
        }
        if (this.state) {
          this.state = {
            ...this.state,
            participants: { ...this.state.participants, [m.participant.id]: m.participant },
          };
        }
        return;
      case 'poll.answers':
        // Only a teacher's socket is ever sent this (ADR-034).
        if (this.state) {
          this.state = {
            ...this.state,
            polls: { ...this.state.polls, [String(m.index)]: m.answers },
          };
        }
        return;
      case 'poll.shown':
        if (this.state) this.state = { ...this.state, pollShown: m.shown };
        return;
      case 'session.ended':
        if (this.state) this.state = { ...this.state, status: 'ended' };
        return;
      case 'session.postponed':
        this.postponed = true;
        return;
      case 'session.kicked':
        this.kicked = true;
        return;
      case 'error':
        this.lastError = { code: m.code, message: m.message };
        return;
      case 'pong':
        return;
      case 'thumb':
        this.thumbs = { ...this.thumbs, [m.participantId]: `data:image/jpeg;base64,${m.jpeg}` };
        return;
      case 'apps.changed':
        if (this.state) this.state = { ...this.state, apps: m.apps };
        return;
      case 'demo.changed':
        if (this.state) this.state = { ...this.state, demo: m.demo };
        return;
      case 'pointer.moved':
        this.pointer = { path: m.path, x: m.x, y: m.y, on: m.on, at: Date.now() };
        return;
      case 'show.changed':
        if (this.state) this.state = { ...this.state, show: m.show };
        return;
      case 'student.moved':
        this.moveCount += 1;
        this.moves = [
          ...this.moves.filter((x) => x.participantId !== m.participantId),
          { n: this.moveCount, participantId: m.participantId, from: m.from, to: m.to },
        ];
        return;
      case 'thumbs.wanted':
        this.thumbsWanted = m.on;
        return;
      case 'message': {
        const me = this.you?.participantId;
        if (me && (m.targets === 'all' || m.targets.includes(me))) {
          this.message = { id: m.id, text: m.text, url: m.url };
        }
        return;
      }
      case 'screen.goto':
        this.goto = { n: (this.goto?.n ?? 0) + 1, index: m.index };
        return;
      case 'screenshot.request': {
        const me = this.you?.participantId;
        if (me && (m.targets === 'all' || m.targets.includes(me))) {
          this.screenshotAsked = { n: (this.screenshotAsked?.n ?? 0) + 1, reason: m.reason };
        }
        return;
      }
    }
  }
}
