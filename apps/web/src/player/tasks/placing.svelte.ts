import { shuffled } from '@sinf/shared';

/**
 * Cards put on places (stage 11, E2): the one way a child works in four of the five consolidation
 * tasks. A card is dragged onto a place, or pressed and then the place is pressed; a card pressed
 * where it lies goes back to the tray.
 *
 * - `single` places hold one card each (a pair's slot, a gap, a step's number): the answer is which
 *   card lies in each place.
 * - otherwise a place is a group and takes any number: the answer is the place of each card.
 */
export class Placing {
  /** Where each card is: a place number, or -1 in the tray. */
  at = $state<number[]>([]);
  /** The card pressed and waiting for its place. */
  selected = $state<number | null>(null);
  /** Places (or, for groups, cards) the last check found wrong; cleared as they are changed. */
  wrong = $state<number[]>([]);
  locked = $state(false);
  /** The cards in the order this child sees them. */
  readonly order: number[];

  constructor(
    readonly cards: number,
    readonly places: number,
    readonly single: boolean,
    seed: number,
  ) {
    this.at = Array.from({ length: cards }, () => -1);
    this.order = shuffled(cards, seed);
  }

  get tray(): number[] {
    return this.order.filter((card) => this.at[card] === -1);
  }

  /** The cards lying in a place, in the child's order. */
  inPlace(place: number): number[] {
    return this.order.filter((card) => this.at[card] === place);
  }

  /** The card of a single place, or -1. */
  cardIn(place: number): number {
    return this.at.indexOf(place);
  }

  get complete(): boolean {
    return this.single
      ? Array.from({ length: this.places }, (_, place) => place).every((p) => this.cardIn(p) >= 0)
      : this.at.every((place) => place >= 0);
  }

  /** The answer as `taskWrong` reads it. */
  get answer(): number[] {
    return this.single
      ? Array.from({ length: this.places }, (_, place) => this.cardIn(place))
      : [...this.at];
  }

  put(card: number, place: number): void {
    if (this.locked || card < 0 || card >= this.cards) return;
    const from = this.at[card] ?? -1;
    if (place < 0 || place >= this.places) {
      this.at[card] = -1;
    } else {
      // A single place gives its card back to the tray when another comes.
      const held = this.single ? this.cardIn(place) : -1;
      if (held >= 0 && held !== card) this.at[held] = -1;
      this.at[card] = place;
    }
    this.selected = null;
    // What was red is being fixed: the mark goes with the first touch.
    const touched = this.single ? [from, place] : [card];
    this.wrong = this.wrong.filter((w) => !touched.includes(w));
  }

  /** A press on a card: chosen in the tray, sent back from a place. */
  tapCard(card: number): void {
    if (this.locked) return;
    if ((this.at[card] ?? -1) >= 0) {
      const chosen = this.selected;
      const place = this.at[card] ?? -1;
      this.put(card, -1);
      // A card was waiting: it takes the freed place.
      if (chosen !== null && chosen !== card && this.single) this.put(chosen, place);
      return;
    }
    this.selected = this.selected === card ? null : card;
  }

  tapPlace(place: number): void {
    if (this.selected !== null) this.put(this.selected, place);
  }

  /** A drop on an element with `data-slot`. */
  drop(card: number, slot: HTMLElement): void {
    this.put(card, Number(slot.dataset['slot'] ?? -1));
  }

  mark(wrong: readonly number[]): void {
    this.wrong = [...wrong];
  }

  /** Shows a right answer and stops: the screen of a task already done. */
  solve(solution: readonly number[]): void {
    if (this.single) {
      this.at = Array.from({ length: this.cards }, (_, card) => solution.indexOf(card));
    } else {
      this.at = [...solution];
    }
    this.selected = null;
    this.wrong = [];
    this.locked = true;
  }
}
