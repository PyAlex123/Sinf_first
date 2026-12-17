/**
 * The simulator (stage 10, S2): inside one of its frames the page believes it is in the Windows
 * app. It finds `window.sinfHost` and `chrome.webview` as the real app would put them there, and
 * what it sends goes to the simulator page around it, which answers as the app does.
 *
 * Nothing happens anywhere else: only in a frame named by the simulator, whose parent is a page of
 * this same site. Must run before `platform.ts` reads the host — `main.ts` imports it first.
 */

/** The frame's name carries its part: `sinf-sim:{"role":"student","pcName":"ПК-05"}`. */
export const SIM_PREFIX = 'sinf-sim:';

export interface SimFrame {
  /** Which frame this is, for the simulator to tell them apart. */
  id: string;
  role: 'student' | 'teacher';
  pcName?: string;
  lanUrl?: string;
  window?: 'main' | 'projector';
}

/** What a frame says to the simulator, and what the simulator says back. */
export interface SimEnvelope {
  sinfSim: 'page' | 'host';
  frame: string;
  message: unknown;
}

export function readSimFrame(name: string): SimFrame | null {
  if (!name.startsWith(SIM_PREFIX)) return null;
  try {
    const raw: unknown = JSON.parse(name.slice(SIM_PREFIX.length));
    if (!raw || typeof raw !== 'object') return null;
    const f = raw as Record<string, unknown>;
    if (typeof f['id'] !== 'string' || (f['role'] !== 'student' && f['role'] !== 'teacher')) {
      return null;
    }
    return {
      id: f['id'],
      role: f['role'],
      ...(typeof f['pcName'] === 'string' ? { pcName: f['pcName'] } : {}),
      ...(typeof f['lanUrl'] === 'string' ? { lanUrl: f['lanUrl'] } : {}),
      ...(f['window'] === 'main' || f['window'] === 'projector' ? { window: f['window'] } : {}),
    };
  } catch {
    return null;
  }
}

export function simFrameName(frame: SimFrame): string {
  return SIM_PREFIX + JSON.stringify(frame);
}

type Listener = (event: { data: unknown }) => void;

/** Puts the pretend app in place; returns whether it did. */
export function installSimHost(w: Window = window): boolean {
  if (w.parent === w) return false;
  const frame = readSimFrame(w.name);
  if (!frame) return false;
  let sameSite: boolean;
  try {
    // A page of another site cannot be read: then this is no simulator of ours.
    sameSite = w.parent.location.origin === w.location.origin;
  } catch {
    sameSite = false;
  }
  if (!sameSite) return false;

  const listeners: Listener[] = [];
  const target = w as unknown as {
    sinfHost?: unknown;
    chrome?: { webview?: unknown };
  };
  target.sinfHost = {
    isDesktop: true,
    role: frame.role,
    version: 'sim',
    ...(frame.pcName ? { pcName: frame.pcName } : {}),
    ...(frame.lanUrl ? { lanUrl: frame.lanUrl } : {}),
    ...(frame.window ? { window: frame.window } : {}),
  };
  target.chrome ??= {};
  target.chrome.webview = {
    postMessage(message: unknown): void {
      const envelope: SimEnvelope = { sinfSim: 'page', frame: frame.id, message };
      w.parent.postMessage(envelope, w.location.origin);
    },
    addEventListener(_type: 'message', listener: Listener): void {
      listeners.push(listener);
    },
    removeEventListener(_type: 'message', listener: Listener): void {
      const at = listeners.indexOf(listener);
      if (at >= 0) listeners.splice(at, 1);
    },
  };
  w.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== w.parent || event.origin !== w.location.origin) return;
    const data = event.data as Partial<SimEnvelope> | null;
    if (data?.sinfSim !== 'host' || data.frame !== frame.id) return;
    for (const listener of [...listeners]) listener({ data: data.message });
  });
  return true;
}

if (typeof window !== 'undefined') installSimHost();
