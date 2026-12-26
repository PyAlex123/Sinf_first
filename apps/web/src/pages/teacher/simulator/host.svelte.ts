import { isRoomAppId, LESSON_APPS } from '@sinf/shared';
import type { ClickerKey } from '../../../lib/keys.js';
import type { HostCommand, HostEvent } from '../../../lib/platform.js';
import type { MiniPanelAction } from './native/types.js';

/**
 * The pretend Windows app of the simulator (stage 10, S2): what `StudentForm` and `MainForm` do with
 * the page's commands, done to the simulator's own state instead of the computer. The page cannot
 * tell the difference: it gets the same answers (`HostEvent`) at the same moments.
 */

export interface LogLine {
  n: number;
  at: number;
  frame: string;
  dir: 'in' | 'out';
  text: string;
}

/** The bridge's traffic, newest last, for the panel under the monitors. */
export class BridgeLog {
  lines = $state<LogLine[]>([]);
  private n = 0;

  add(frame: string, dir: LogLine['dir'], message: unknown): void {
    const text = JSON.stringify(message, (key, value: unknown) =>
      // A picture is a long run of letters nobody reads.
      key === 'jpeg' && typeof value === 'string' ? `${value.length} байт` : value,
    );
    this.lines = [...this.lines.slice(-199), { n: ++this.n, at: Date.now(), frame, dir, text }];
  }

  clear(): void {
    this.lines = [];
  }
}

/** Where the pretend student computer is in finding its teacher (`SearchPanel`). */
export type SearchState = 'searching' | 'help' | 'offline' | 'found' | 'lesson';

/** A program the pretend computer "opened" (`AppLauncher.Launch`). */
export interface OpenProgram {
  app: string;
  file: string | null;
}

/** The student computer: `StudentForm`'s answers. */
export class StudentHost {
  /** Programs "installed" on this computer: the page shows tiles only for these. */
  installed = $state<string[]>(['paint', 'notepad', 'word']);
  search = $state<SearchState>('searching');
  program = $state<OpenProgram | null>(null);
  /** The program is in front of the lesson window; the strip over it shows. */
  programFront = $state(false);
  locked = $state(false);
  /** When the stage ends, by this browser's clock; null — paused or untimed. */
  stageEndsAt = $state<number | null>(null);
  exitAsked = $state(false);
  /** Sinf was closed with the password: the computer shows its desktop. */
  closed = $state(false);
  thumbs = $state(false);
  folder = $state(false);
  pip = $state(false);
  shareOn = $state(false);
  private thumbTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    readonly pcName: string,
    private readonly send: (event: HostEvent) => void,
    /** A picture of this computer's screen, as the app takes one: base64 JPEG. */
    private readonly picture: (width: number, height: number) => string,
  ) {}

  handle(command: HostCommand): void {
    switch (command.type) {
      case 'hello':
        this.send({
          type: 'installed',
          apps: this.installed.filter(
            (app) => !isRoomAppId(app) || (command.room ?? []).some((room) => room.id === app),
          ),
        });
        return;
      case 'launch':
        if (this.locked || !this.installed.includes(command.app)) return;
        this.program = { app: command.app, file: command.file ?? null };
        this.programFront = true;
        this.send({ type: 'app', running: true });
        return;
      case 'closeApps':
        if (this.program && !(command.keep ?? []).some((app) => app === this.program?.app)) {
          this.closeProgram();
        }
        return;
      case 'lock':
        this.locked = command.on;
        // Under "Attention!" the lesson window comes to the front (`SetLock`).
        if (command.on) this.programFront = false;
        return;
      case 'timer':
        this.stageEndsAt = command.inMs === null ? null : Date.now() + command.inMs;
        return;
      case 'thumbs':
        this.setThumbs(command.on);
        return;
      case 'screenshot':
        this.send({
          type: 'screenshot',
          jpeg: this.picture(1366, 768),
          width: 1366,
          height: 768,
          reason: command.reason,
        });
        return;
      case 'folder':
        this.folder = command.on;
        return;
      case 'share':
        this.shareOn = command.on;
        return;
      case 'pip':
        this.pip = command.on;
        return;
      case 'exit':
        if (!this.locked) this.exitAsked = true;
        return;
      default:
        // The teacher's commands reach no student computer.
        return;
    }
  }

  /** "Вернуться к уроку" on the strip, or a click on the lesson window. */
  backToLesson(): void {
    this.programFront = false;
  }

  /** "Помогите" on the strip over the program (H6). */
  help(): void {
    this.send({ type: 'hand' });
  }

  /** The program's own ✕: it closes, and the page hears of it. */
  closeProgram(): void {
    if (!this.program) return;
    this.program = null;
    this.programFront = false;
    this.send({ type: 'app', running: false });
  }

  /** The exit password was given: Sinf closes; the computer shows its desktop. */
  exit(): void {
    this.exitAsked = false;
    this.closeProgram();
    this.closed = true;
    this.setThumbs(false);
  }

  /** Sinf started again on the same computer: it looks for its teacher first. */
  restart(): void {
    this.closed = false;
    this.search = 'searching';
  }

  dispose(): void {
    this.setThumbs(false);
  }

  private setThumbs(on: boolean): void {
    this.thumbs = on;
    if (this.thumbTimer) clearInterval(this.thumbTimer);
    this.thumbTimer = null;
    if (!on) return;
    // A thumbnail every three seconds, as the real app (CLAUDE.md §3.1).
    const shot = (): void => this.send({ type: 'thumb', jpeg: this.picture(320, 180) });
    shot();
    this.thumbTimer = setInterval(shot, 3000);
  }
}

/** The teacher's computer: `MainForm`'s answers. */
export class TeacherHost {
  projector = $state<string | null>(null);
  attention = $state(false);
  shareOn = $state(false);
  /** The teacher went to another program while "Мой экран" is on: the small panel shows (K5). */
  away = $state(false);

  constructor(private readonly send: (event: HostEvent) => void) {}

  handle(command: HostCommand): void {
    switch (command.type) {
      case 'projector':
        this.projector = command.on ? command.sessionId : null;
        this.send({ type: 'projector', open: command.on });
        return;
      case 'attention':
        this.attention = command.on;
        return;
      case 'share':
        this.shareOn = command.on;
        if (!command.on) this.away = false;
        return;
      default:
        return;
    }
  }

  /** A key or a button of the projector window, handed to the lesson panel (K1). */
  projectorKey(key: ClickerKey | 'close'): void {
    if (key === 'close') {
      this.closeProjector();
      return;
    }
    this.send({ type: 'key', key });
  }

  closeProjector(): void {
    if (this.projector === null) return;
    this.projector = null;
    this.send({ type: 'projector', open: false });
  }

  /** The small panel's buttons (K5). */
  panel(action: MiniPanelAction): void {
    if (action === 'attention') this.send({ type: 'key', key: 'attention' });
    if (action === 'next') this.send({ type: 'key', key: 'next' });
    if (action === 'stop') this.send({ type: 'stopShare' });
    if (action === 'back') this.away = false;
  }

  /** "ПК кабинета на связи" every two seconds (K6), from the pretend room. */
  computers(online: number, known: number): void {
    this.send({ type: 'computers', online, known });
  }
}

/** The programs a pretend computer may have: the eight of Sinf. */
export const SIM_APPS: readonly string[] = LESSON_APPS;
