import { getContext, setContext, untrack } from 'svelte';

/**
 * A task shown by the teacher (STAGE10 S6; ADR-037). The teacher's screen plays the task and tells
 * its state after every move; the projector and the children's screens draw that state with the
 * very same components. What travels is data — which card lies where, what is typed — never
 * markup, and a screen takes from it only what it can check.
 */
export interface ShowLink {
  /** `lead` plays and tells; `follow` draws what it is told and takes no input. */
  readonly role: 'lead' | 'follow';
  /** For `follow`: the task as the teacher's screen has it; null before the first move comes. */
  state: () => unknown;
  /** For `lead`: the task after a move. */
  send: (state: unknown) => void;
}

const KEY = Symbol('show');

/** The lesson player gives its screens the link, or none in an ordinary lesson. */
export function provideShow(link: () => ShowLink | null): void {
  setContext(KEY, link);
}

/**
 * Called by a screen while it is created: `snapshot` is its state as plain data, `apply` puts a
 * state from the wire on the screen. Outside a showing it does nothing.
 */
export function showSync(snapshot: () => unknown, apply: (state: unknown) => void): void {
  const link = getContext<(() => ShowLink | null) | undefined>(KEY)?.();
  if (!link) return;
  if (link.role === 'lead') {
    // `$state.snapshot` reads the state through, so a card moved inside an array is a change too.
    $effect(() => link.send($state.snapshot(snapshot())));
    return;
  }
  $effect(() => {
    const state = link.state();
    if (state !== null && state !== undefined) untrack(() => apply(state));
  });
}
