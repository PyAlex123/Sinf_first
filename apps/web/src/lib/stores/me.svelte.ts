import type { MeResponse } from '@sinf/shared';
import { api } from '../api.js';

/**
 * The signed-in teacher, asked once per visit and shared by the menu and the pages (STAGE7 R1):
 * the menu needs the name and the school, the page needs the classes, and neither should wait for a
 * second request. `load(true)` asks again — after creating a class or joining a school.
 */
class MeStore {
  value = $state.raw<MeResponse | null>(null);
  /** Grades still to move to eMaktab: the number on the "Journal" item of the menu. */
  waiting = $state(0);
  private pending: Promise<MeResponse> | null = null;
  private remindersAsked = false;

  load(force = false): Promise<MeResponse> {
    if (this.pending && !force) return this.pending;
    const asked = api.me().then(
      (me) => {
        this.value = me;
        return me;
      },
      (error: unknown) => {
        if (this.pending === asked) this.pending = null;
        throw error;
      },
    );
    this.pending = asked;
    return asked;
  }

  /** The reminder count is a courtesy: the menu stands without it. */
  loadWaiting(): void {
    if (this.remindersAsked) return;
    this.remindersAsked = true;
    api.emaktabReminders().then(
      (r) => (this.waiting = r.reminders.length),
      () => (this.remindersAsked = false),
    );
  }

  clear(): void {
    this.value = null;
    this.pending = null;
    this.waiting = 0;
    this.remindersAsked = false;
  }
}

export const me = new MeStore();
