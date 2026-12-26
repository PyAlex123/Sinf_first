/**
 * The child's screen from a browser (S1.14, ADR-039): the browser asks the child itself which screen
 * to show, and this takes still pictures of it — a small one for the teacher's tile, a large one for
 * the gallery. No video leaves the computer, and nothing is taken before the child agrees.
 */

export interface Picture {
  /** Base64 JPEG, without the `data:` prefix. */
  jpeg: string;
  width: number;
  height: number;
}

/** CLAUDE.md §3.1, as base64 characters (four for three bytes). */
export const THUMB = { width: 320, chars: 40_000 } as const;
export const SHOT = { width: 1920, chars: 533_000 } as const;

/** Only on https:// or localhost, and only where the browser can: phones and tablets cannot. */
export function canShareScreen(
  secure: boolean = globalThis.isSecureContext,
  media: { getDisplayMedia?: unknown } | undefined = globalThis.navigator?.mediaDevices,
): boolean {
  return secure && typeof media?.getDisplayMedia === 'function';
}

/** The size of a picture no wider than `limit`; a small screen is not enlarged. */
export function fitWidth(
  width: number,
  height: number,
  limit: number,
): { width: number; height: number } {
  const scale = Math.min(1, limit / width);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Whether two samples of a screen differ enough to send a new thumbnail: a blinking caret does not. */
export function changed(
  before: Uint8ClampedArray | null,
  after: Uint8ClampedArray,
  share = 0.002,
): boolean {
  if (!before || before.length !== after.length) return true;
  let different = 0;
  for (let i = 0; i < after.length; i += 4) {
    const delta =
      Math.abs((after[i] ?? 0) - (before[i] ?? 0)) +
      Math.abs((after[i + 1] ?? 0) - (before[i + 1] ?? 0)) +
      Math.abs((after[i + 2] ?? 0) - (before[i + 2] ?? 0));
    if (delta > 24) different += 1;
  }
  return different > (after.length / 4) * share;
}

export class ScreenShare {
  private readonly canvas = document.createElement('canvas');
  private last: Uint8ClampedArray | null = null;

  private constructor(
    private readonly stream: MediaStream,
    private readonly video: HTMLVideoElement,
  ) {}

  /** Must be called from the child's press. Rejects when they say no; `onEnd` — the browser's own "Stop". */
  static async start(onEnd: () => void): Promise<ScreenShare> {
    const options: DisplayMediaStreamOptions & Record<string, unknown> = {
      // Paint is a program, not a tab: the whole screen is offered first, this page not at all.
      video: { displaySurface: 'monitor', frameRate: { max: 5 } },
      audio: false,
      monitorTypeSurfaces: 'include',
      selfBrowserSurface: 'exclude',
    };
    const stream = await navigator.mediaDevices.getDisplayMedia(options);
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      throw error;
    }
    stream.getVideoTracks()[0]?.addEventListener('ended', onEnd);
    return new ScreenShare(stream, video);
  }

  stop(): void {
    for (const track of this.stream.getTracks()) track.stop();
    this.video.srcObject = null;
  }

  /** A small picture, or null while the screen has not changed since the last one. */
  thumb(): Picture | null {
    const context = this.draw(THUMB.width);
    if (!context) return null;
    const { width, height } = this.canvas;
    const sample = context.getImageData(0, 0, width, height).data;
    if (!changed(this.last, sample)) return null;
    this.last = sample;
    return this.encode(THUMB.chars);
  }

  /** The next thumbnail is sent whatever it shows: another teacher's page has just been opened. */
  forget(): void {
    this.last = null;
  }

  shot(): Picture | null {
    return this.draw(SHOT.width) ? this.encode(SHOT.chars) : null;
  }

  private draw(limit: number): CanvasRenderingContext2D | null {
    const { videoWidth, videoHeight } = this.video;
    if (!videoWidth || !videoHeight) return null;
    Object.assign(this.canvas, fitWidth(videoWidth, videoHeight, limit));
    const context = this.canvas.getContext('2d', { willReadFrequently: true });
    context?.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
    return context;
  }

  /** As good as fits: a busy screen gets a coarser JPEG rather than none. */
  private encode(chars: number): Picture | null {
    const { width, height } = this.canvas;
    for (const quality of [0.8, 0.65, 0.5, 0.35, 0.2]) {
      const jpeg = this.canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
      if (jpeg && jpeg.length <= chars) return { jpeg, width, height };
    }
    return null;
  }
}
