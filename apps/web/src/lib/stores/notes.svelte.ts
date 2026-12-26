import { api } from '../api.js';
import { SaveQueue } from '../save-queue.js';

const SAVE_AFTER_MS = 700;

/**
 * A teacher's notes to the screens of one lesson (stage 9, L3). The text on the page is the truth
 * while the teacher types; it goes to the server a moment after the last key, one save at a time,
 * and at once when the page is left.
 */
export class LessonNotes {
  /** Screen number → text; only screens with a note. */
  notes = $state<Record<string, string>>({});
  state = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
  loaded = $state(false);

  private readonly queue = new SaveQueue();
  // Timers of saves still to come; nothing on a page depends on them.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  constructor(readonly lessonId: string) {}

  async load(): Promise<void> {
    try {
      const got = await api.lessonNotes(this.lessonId);
      // What was typed while the answer was on its way stays.
      this.notes = { ...got.notes, ...this.notes };
      this.loaded = true;
    } catch {
      // Without the notes the lesson goes on; writing one will show whether saving works.
      this.loaded = true;
    }
  }

  text(screen: number): string {
    return this.notes[String(screen)] ?? '';
  }

  has(screen: number): boolean {
    return this.text(screen).trim().length > 0;
  }

  set(screen: number, text: string): void {
    this.notes = { ...this.notes, [String(screen)]: text };
    this.state = 'saving';
    clearTimeout(this.timers.get(screen));
    this.timers.set(
      screen,
      setTimeout(() => this.save(screen), SAVE_AFTER_MS),
    );
  }

  /** Everything still waiting goes now: the page is being left. */
  flush(): void {
    for (const [screen, timer] of this.timers) {
      clearTimeout(timer);
      this.save(screen);
    }
  }

  private save(screen: number): void {
    this.timers.delete(screen);
    const text = this.text(screen);
    void this.queue
      .run(() => api.setLessonNote(this.lessonId, screen, text))
      .then(
        () => {
          if (this.timers.size === 0 && this.queue.size <= 1) this.state = 'saved';
        },
        () => {
          this.state = 'error';
        },
      );
  }
}
