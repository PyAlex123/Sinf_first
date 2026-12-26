import type { AppId, RoomAppId } from '@sinf/shared';
import type { ClickerKey } from './keys.js';
/**
 * Adapter between the web code and the desktop host (CLAUDE.md §5.5). The desktop app injects
 * `window.sinfHost` before the page runs; in the browser it is absent and every desktop-only capability
 * stays off. Web code reads this module, never `window.sinfHost` directly.
 *
 * Two hosts exist (ADR-014): the teacher's window, which runs the lesson server, and a student's
 * window, which opens the lesson on the teacher's computer.
 */

export interface Platform {
  readonly isDesktop: boolean;
  readonly role: 'teacher' | 'student' | null;
  /** Desktop app version, e.g. `0.1.0.0`. */
  readonly version: string | null;
  /** Address student devices type to join (teacher's window only, when on a network). */
  readonly lanUrl: string | null;
  /** What the school calls this student computer, e.g. `ПК-05` (student's window only). */
  readonly pcName: string | null;
  /**
   * Which window of the teacher's app this page is in: the panel, or the projector's own window
   * (K1). The projector page in the panel's window is a mistake to put right, never to show.
   */
  readonly window: 'main' | 'projector' | null;
}

interface SinfHost {
  isDesktop?: unknown;
  role?: unknown;
  version?: unknown;
  lanUrl?: unknown;
  pcName?: unknown;
  window?: unknown;
}

const BROWSER: Platform = {
  isDesktop: false,
  role: null,
  version: null,
  lanUrl: null,
  pcName: null,
  window: null,
};

/** Reads what the host injected; anything malformed reads as "not there". */
export function readPlatform(host: unknown): Platform {
  if (!host || typeof host !== 'object') return BROWSER;
  const h = host as SinfHost;
  if (h.isDesktop !== true) return BROWSER;
  return {
    isDesktop: true,
    role: h.role === 'teacher' || h.role === 'student' ? h.role : null,
    version: typeof h.version === 'string' ? h.version : null,
    lanUrl: typeof h.lanUrl === 'string' && h.lanUrl.startsWith('http') ? h.lanUrl : null,
    pcName:
      typeof h.pcName === 'string' && h.pcName.trim().length > 0
        ? h.pcName.trim().slice(0, 20)
        : null,
    window: h.window === 'main' || h.window === 'projector' ? h.window : null,
  };
}

// ---------- messages between the page and the classroom app (stage 3)

/** What the page asks the classroom app to do. */

export type HostCommand =
  /** "Attention!": keyboard and mouse of this computer stop working until unlocked (H4). */
  | { type: 'lock'; on: boolean }
  /** A teacher's panel is open: send a thumbnail every 3 s when the screen changed (H5). */
  | { type: 'thumbs'; on: boolean }
  /** Photograph the screen now and hand the picture back (H5). */
  | { type: 'screenshot'; reason: 'manual' | 'before_end' | 'stage_end' }
  /**
   * Which programs does this computer have? The app answers with `installed` (H15). `room` — the
   * classroom's own programs of this lesson (K8): the app looks for each file under Program Files.
   */
  | { type: 'hello'; room?: { id: RoomAppId; exe: string }[] }
  /**
   * Open a lesson program, or bring it back to the front (H6, H15): an id of the app's own list,
   * never a path; a file only by its name in the lesson's working folder.
   */
  | { type: 'launch'; app: AppId; file?: string }
  /**
   * Close the lesson's programs, asking to save first: all of them (the practice is over, H6), or
   * those not in `keep` (the teacher changed the tiles, H15).
   */
  | { type: 'closeApps'; keep?: AppId[] }
  /** The stage's time left, for the strip over a program (H15); null when paused or untimed. */
  | { type: 'timer'; inMs: number | null }
  /**
   * The lesson's working folder (H15): with the child's lesson token the app brings their files
   * from the teacher's computer and sends every save back; off — the last changes go, the folder
   * is wiped.
   */
  | { type: 'folder'; on: boolean; sessionId: string; token?: string }
  /**
   * Film this screen for the class, or stop (H14). The teacher's app needs only the lesson; a
   * child's app also the child's lesson token, which lets it be the source of the broadcast.
   */
  | { type: 'share'; on: boolean; sessionId: string; token?: string }
  /**
   * The projector (§4.4, the presenter's mode): the teacher's app opens the lesson's projector page in
   * a window of its own — on the second screen when there is one, else over the whole screen with a
   * small panel — or closes it. The panel stays where it was (K1).
   */
  | { type: 'projector'; on: boolean; sessionId: string }
  /** A key or a button of the projector window, handed to the lesson panel; `close` ends the show. */
  | { type: 'key'; key: ClickerKey | 'close' }
  /** Whether the class is under "Attention!" — for the teacher's small panel over programs (K5). */
  | { type: 'attention'; on: boolean }
  /**
   * "Мой экран в окне" while a program is open (H14): the lesson window becomes a small picture in
   * a corner, over the program; off brings it back to full screen.
   */
  | { type: 'pip'; on: boolean }
  /**
   * "Выход (пароль учителя)" on the waiting screen (CLAUDE.md §8): the app asks for the room's
   * password, the same as for the administrator's key combination. The page itself frees nothing.
   */
  | { type: 'exit' };

/** What the classroom app tells the page. */
export type HostEvent =
  /** A screen thumbnail: base64 JPEG, 320 px (H5). */
  | { type: 'thumb'; jpeg: string }
  /** The practice program opened or closed (H6). */
  | { type: 'app'; running: boolean }
  /** The programs this computer has, of the app's list (H15). */
  | { type: 'installed'; apps: string[] }
  /** A file of the working folder was saved and sent to the teacher's computer (H15). */
  | { type: 'saved'; name: string }
  /** "Помогите" pressed on the panel over the program (H6). */
  | { type: 'hand' }
  /** The teacher's app opened or closed the projector window (K1). */
  | { type: 'projector'; open: boolean }
  /** A clicker key pressed while the projector window had the focus (K1). */
  | { type: 'key'; key: ClickerKey }
  /** "Стоп показ" on the teacher's small panel over programs (K5): "Мой экран" ends. */
  | { type: 'stopShare' }
  /** The room's student computers the teacher's app hears (K6): on the line, and all it knows. */
  | { type: 'computers'; online: number; known: number }
  /** A screenshot asked for: base64 JPEG up to 1920 px (H5). */
  | {
      type: 'screenshot';
      jpeg: string;
      width: number;
      height: number;
      reason: 'manual' | 'before_end' | 'stage_end';
    };

interface WebViewChannel {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}

function channel(): WebViewChannel | null {
  if (typeof window === 'undefined') return null;
  const chrome = (window as unknown as { chrome?: { webview?: WebViewChannel } }).chrome;
  return chrome?.webview ?? null;
}

/**
 * What the teacher's app takes from its pages: its screen for the class (H14), the projector (K1) and
 * the state of "Attention!" for its small panel over programs (K5).
 */
const TEACHER_COMMANDS: ReadonlySet<HostCommand['type']> = new Set([
  'share',
  'projector',
  'key',
  'attention',
]);

/** Sends a command to the classroom app; in a browser there is nobody to hear it. */
export function hostSend(command: HostCommand): void {
  if (
    platform.role === 'student' ||
    (platform.role === 'teacher' && TEACHER_COMMANDS.has(command.type))
  ) {
    channel()?.postMessage(command);
  }
}

/** Listens to the classroom app; returns the way to stop listening. */
export function onHostEvent(listener: (event: HostEvent) => void): () => void {
  const webview = platform.isDesktop ? channel() : null;
  if (!webview) return () => undefined;
  const handler = (event: { data: unknown }): void => {
    const data = event.data;
    if (data && typeof data === 'object' && typeof (data as { type?: unknown }).type === 'string') {
      listener(data as HostEvent);
    }
  };
  webview.addEventListener('message', handler);
  return () => webview.removeEventListener('message', handler);
}

/**
 * Pages a classroom kiosk may show (stage 3, H3): the way into the lesson and the lesson itself.
 * The Windows app filters real navigations; this covers the app's own links, which never leave the
 * page and so never reach that filter. The same list lives in C# (`StudentNavigation`).
 */
export function allowedInKiosk(path: string): boolean {
  const clean = path.split('?')[0] ?? '';
  return clean === '/join' || clean === '/join/' || /^\/s\/[^/]+\/?$/.test(clean);
}

export const platform: Platform = readPlatform(
  typeof window === 'undefined'
    ? undefined
    : (window as unknown as { sinfHost?: unknown }).sinfHost,
);
