import type { SessionStore } from '../stores/session.svelte.js';
import { placeAt, type PointerAt } from './pointer.js';

/** Smooth to the eye, and about 25 tiny messages a second. */
const SEND_EVERY_MS = 40;

/**
 * The teacher's side of the pointer (S1.17, ADR-040), for the lesson's slide and for the window of
 * a shown task. While it is on, the mouse over the lesson's stage draws a fading trail here, on the
 * projector and on the children's screens, over the very thing that is under the mouse. It never
 * takes the mouse from what it points at.
 */
export class Pointing {
  on = $state(false);
  at = $state<PointerAt | null>(null);
  private sentAt = 0;

  constructor(private readonly store: () => SessionStore | null) {}

  move(event: PointerEvent & { currentTarget: HTMLElement }): void {
    if (!this.on) return;
    const stage = event.currentTarget.querySelector('.stage');
    const place = stage && placeAt(stage, event.clientX, event.clientY);
    if (!place) return;
    this.at = { ...place, on: true, at: Date.now() };
    const now = performance.now();
    if (now - this.sentAt < SEND_EVERY_MS) return;
    this.sentAt = now;
    this.store()?.movePointer(place, true);
  }

  /** Off every screen: the mouse left the slide, or the teacher switched the pointer off. */
  away(): void {
    if (!this.at) return;
    this.at = null;
    this.store()?.movePointer({ path: [], x: 0, y: 0 }, false);
  }

  toggle(): void {
    this.on = !this.on;
    if (!this.on) this.away();
  }
}
