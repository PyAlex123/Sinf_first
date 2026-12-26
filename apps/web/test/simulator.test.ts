import { describe, expect, it, vi } from 'vitest';
import type { HostEvent } from '../src/lib/platform.js';
import {
  installSimHost,
  readSimFrame,
  simFrameName,
  type SimEnvelope,
} from '../src/lib/sim-host.js';
import { StudentHost, TeacherHost } from '../src/pages/teacher/simulator/host.svelte.js';

/** A window just enough for `installSimHost`: its name, its parent, its messages. */
function fakeWindow(name: string, parentOrigin = 'https://sinf.example', top = false) {
  const posted: { data: unknown; origin: string }[] = [];
  const listeners: ((event: MessageEvent) => void)[] = [];
  const parent = {
    location: {
      get origin(): string {
        // A page of another site cannot be read.
        if (parentOrigin !== 'https://sinf.example') throw new Error('cross-origin');
        return parentOrigin;
      },
    },
    postMessage: (data: unknown, origin: string) => posted.push({ data, origin }),
  };
  const w: Record<string, unknown> = {
    name,
    location: { origin: 'https://sinf.example' },
    addEventListener: (_type: string, listener: (event: MessageEvent) => void) =>
      listeners.push(listener),
  };
  w['parent'] = top ? w : parent;
  const deliver = (data: unknown, source: unknown = parent, origin = 'https://sinf.example') => {
    for (const listener of listeners) listener({ data, source, origin } as MessageEvent);
  };
  return { w, posted, deliver, parent };
}

const STUDENT = simFrameName({ id: 'student', role: 'student', pcName: 'ПК-05' });

describe('sim-host: the pretend Windows app of the simulator (S2)', () => {
  it('reads only names the simulator gives', () => {
    expect(readSimFrame(STUDENT)).toEqual({ id: 'student', role: 'student', pcName: 'ПК-05' });
    expect(readSimFrame('')).toBeNull();
    expect(readSimFrame('sinf-sim:not json')).toBeNull();
    expect(readSimFrame('sinf-sim:{"id":"x","role":"admin"}')).toBeNull();
    expect(readSimFrame('other:{"id":"x","role":"student"}')).toBeNull();
  });

  it('does nothing in an ordinary tab, a frame of another name or under another site', () => {
    for (const { w } of [
      fakeWindow(STUDENT, 'https://sinf.example', true),
      fakeWindow('preview'),
      fakeWindow(STUDENT, 'https://evil.example'),
    ]) {
      expect(installSimHost(w as unknown as Window)).toBe(false);
      expect(w['sinfHost']).toBeUndefined();
      expect(w['chrome']).toBeUndefined();
    }
  });

  it('in its frame puts the host in place and carries messages both ways', () => {
    const { w, posted, deliver } = fakeWindow(STUDENT);
    expect(installSimHost(w as unknown as Window)).toBe(true);
    expect(w['sinfHost']).toMatchObject({ isDesktop: true, role: 'student', pcName: 'ПК-05' });
    const webview = (
      w['chrome'] as {
        webview: {
          postMessage(m: unknown): void;
          addEventListener(t: 'message', l: (e: { data: unknown }) => void): void;
        };
      }
    ).webview;

    webview.postMessage({ type: 'exit' });
    expect(posted).toEqual([
      {
        data: {
          sinfSim: 'page',
          frame: 'student',
          message: { type: 'exit' },
        } satisfies SimEnvelope,
        origin: 'https://sinf.example',
      },
    ]);

    const heard: unknown[] = [];
    webview.addEventListener('message', (e) => heard.push(e.data));
    deliver({ sinfSim: 'host', frame: 'student', message: { type: 'hand' } });
    // Not for this frame, not from the parent, not from this site: not heard.
    deliver({ sinfSim: 'host', frame: 'teacher', message: { type: 'hand' } });
    deliver({ sinfSim: 'host', frame: 'student', message: { type: 'hand' } }, {});
    deliver(
      { sinfSim: 'host', frame: 'student', message: { type: 'hand' } },
      undefined,
      'https://evil.example',
    );
    expect(heard).toEqual([{ type: 'hand' }]);
  });
});

describe('the simulator answers as the Windows app does (S2)', () => {
  const student = () => {
    const sent: HostEvent[] = [];
    const host = new StudentHost(
      'ПК-05',
      (e) => sent.push(e),
      () => 'JPEG',
    );
    return { host, sent };
  };

  it('names the programs this computer has, room programs only when the lesson brings them', () => {
    const { host, sent } = student();
    host.installed = ['paint', 'word', 'room-1'];
    host.handle({ type: 'hello' });
    host.handle({ type: 'hello', room: [{ id: 'room-1', exe: 'kumir.exe' }] });
    expect(sent).toEqual([
      { type: 'installed', apps: ['paint', 'word'] },
      { type: 'installed', apps: ['paint', 'word', 'room-1'] },
    ]);
  });

  it('opens only a program it has, not under «Attention!», and closes the ones taken away', () => {
    const { host, sent } = student();
    host.handle({ type: 'launch', app: 'excel' });
    expect(host.program).toBeNull();
    host.handle({ type: 'lock', on: true });
    host.handle({ type: 'launch', app: 'paint' });
    expect(host.program).toBeNull();
    host.handle({ type: 'lock', on: false });
    host.handle({ type: 'launch', app: 'paint', file: 'task.png' });
    expect(host.program).toEqual({ app: 'paint', file: 'task.png' });
    expect(host.programFront).toBe(true);
    host.handle({ type: 'closeApps', keep: ['paint'] });
    expect(host.program).not.toBeNull();
    // «Attention!» brings the lesson to the front, over the program.
    host.handle({ type: 'lock', on: true });
    expect(host.programFront).toBe(false);
    host.handle({ type: 'closeApps', keep: ['word'] });
    expect(host.program).toBeNull();
    expect(sent).toEqual([
      { type: 'app', running: true },
      { type: 'app', running: false },
    ]);
  });

  it('keeps the stage clock, the corner picture and «Помогите»', () => {
    const { host, sent } = student();
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    host.handle({ type: 'timer', inMs: 60_000 });
    expect(host.stageEndsAt).toBe(1_060_000);
    host.handle({ type: 'timer', inMs: null });
    expect(host.stageEndsAt).toBeNull();
    host.handle({ type: 'pip', on: true });
    expect(host.pip).toBe(true);
    host.help();
    expect(sent).toEqual([{ type: 'hand' }]);
    vi.useRealTimers();
  });

  it('sends a thumbnail at once and every three seconds while the panel is open', () => {
    vi.useFakeTimers();
    const { host, sent } = student();
    host.handle({ type: 'thumbs', on: true });
    vi.advanceTimersByTime(6500);
    host.handle({ type: 'thumbs', on: false });
    vi.advanceTimersByTime(6000);
    expect(sent).toEqual([
      { type: 'thumb', jpeg: 'JPEG' },
      { type: 'thumb', jpeg: 'JPEG' },
      { type: 'thumb', jpeg: 'JPEG' },
    ]);
    host.handle({ type: 'screenshot', reason: 'manual' });
    expect(sent.at(-1)).toEqual({
      type: 'screenshot',
      jpeg: 'JPEG',
      width: 1366,
      height: 768,
      reason: 'manual',
    });
    vi.useRealTimers();
  });

  it('asks the password only when not locked; the exit closes Sinf and its program', () => {
    const { host, sent } = student();
    host.handle({ type: 'lock', on: true });
    host.handle({ type: 'exit' });
    expect(host.exitAsked).toBe(false);
    host.handle({ type: 'lock', on: false });
    host.handle({ type: 'launch', app: 'word' });
    host.handle({ type: 'exit' });
    expect(host.exitAsked).toBe(true);
    host.exit();
    expect(host.closed).toBe(true);
    expect(host.program).toBeNull();
    expect(sent.at(-1)).toEqual({ type: 'app', running: false });
    host.restart();
    expect(host.closed).toBe(false);
    expect(host.search).toBe('searching');
  });

  it("the teacher's window: projector, its keys, the small panel, the room's computers", () => {
    const sent: HostEvent[] = [];
    const host = new TeacherHost((e) => sent.push(e));
    host.handle({ type: 'projector', on: true, sessionId: 's1' });
    expect(host.projector).toBe('s1');
    host.projectorKey('next');
    host.projectorKey('close');
    expect(host.projector).toBeNull();
    host.handle({ type: 'share', on: true, sessionId: 's1' });
    host.away = true;
    host.handle({ type: 'attention', on: true });
    host.panel('attention');
    host.panel('stop');
    host.handle({ type: 'share', on: false, sessionId: 's1' });
    expect(host.away).toBe(false);
    host.computers(1, 2);
    // Commands of a student's computer mean nothing here.
    host.handle({ type: 'lock', on: true });
    expect(sent).toEqual([
      { type: 'projector', open: true },
      { type: 'key', key: 'next' },
      { type: 'projector', open: false },
      { type: 'key', key: 'attention' },
      { type: 'stopShare' },
      { type: 'computers', online: 1, known: 2 },
    ]);
    expect(host.attention).toBe(true);
  });
});
