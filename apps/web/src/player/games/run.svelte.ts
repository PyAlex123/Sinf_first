import type { GameLevel, PickLevel } from '@sinf/shared';
import { z } from 'zod';
import { shake } from '../lib/drag.js';
import { createGame, drop, type DropGame, type Tile } from '../lib/games.js';
import { showSync } from '../lib/show.svelte.js';
import { beep } from '../lib/sounds.js';

const ShownTile = z.object({ id: z.string().max(16), key: z.string().max(80) });
/** A drag-and-drop level as it travels in a showing (S6): where each tile is, nothing else. */
const ShownDrop = z.object({
  tiles: z.array(ShownTile).max(80),
  filled: z.array(z.array(ShownTile).max(80)).max(80),
  left: z.number().int().nonnegative(),
  done: z.boolean(),
  selected: z.string().max(16).nullable(),
});

/**
 * Reactive runner of a drag-and-drop level shared by story / groups / train / nbr / word components:
 * holds the game state, the tap-selected tile and the drop handling with sounds and shaking.
 */
export class DropRun {
  game = $state<DropGame>() as DropGame;
  selected = $state<string | null>(null);

  constructor(
    level: Exclude<GameLevel, PickLevel>,
    private readonly onDone: () => void,
  ) {
    const created = createGame(level);
    if (created.kind !== 'drop') throw new Error('not a drop level');
    this.game = created;
    // A showing moves only the tiles this level has: a key from elsewhere is not drawn.
    const known = created.tiles.map((tile) => tile.key);
    showSync(
      () => ({
        tiles: this.game.tiles,
        filled: this.game.slots.map((slot) => slot.filled),
        left: this.game.left,
        done: this.game.done,
        selected: this.selected,
      }),
      (state) => {
        const got = ShownDrop.safeParse(state);
        if (!got.success || got.data.filled.length !== this.game.slots.length) return;
        const { tiles, filled, left, done, selected } = got.data;
        if (![...tiles, ...filled.flat()].every((tile) => known.includes(tile.key))) return;
        this.game = {
          ...this.game,
          tiles,
          slots: this.game.slots.map((slot, i) => ({ ...slot, filled: filled[i] ?? [] })),
          left,
          done,
        };
        this.selected = selected;
      },
    );
  }

  get tiles(): Tile[] {
    return this.game.tiles;
  }

  slot(id: string) {
    return this.game.slots.find((s) => s.id === id);
  }

  select(tileId: string): void {
    this.selected = this.selected === tileId ? null : tileId;
  }

  /** Drop from a drag gesture: the slot element carries `data-slot`. */
  dropOn(tileId: string, slotEl: HTMLElement, tileEl?: HTMLElement | null): void {
    const slotId = slotEl.dataset['slot'];
    if (!slotId) return;
    this.tryDrop(tileId, slotId, slotEl, tileEl);
  }

  /** Tap on a slot after a tile was tap-selected. */
  tapSlot(slotId: string, slotEl: HTMLElement): void {
    if (!this.selected) return;
    const tileId = this.selected;
    this.selected = null;
    const tileEl = slotEl
      .closest('.lesson-root')
      ?.querySelector<HTMLElement>(`[data-tile="${tileId}"]`);
    this.tryDrop(tileId, slotId, slotEl, tileEl);
  }

  private tryDrop(
    tileId: string,
    slotId: string,
    slotEl: HTMLElement,
    tileEl?: HTMLElement | null,
  ): void {
    const { result, game } = drop(this.game, tileId, slotId);
    if (result === 'ok') {
      this.game = game;
      this.selected = null;
      beep(true);
      if (game.done) this.onDone();
    } else if (result === 'wrong') {
      beep(false);
      shake(tileEl);
      shake(slotEl);
    }
  }
}

/** Keyboard fallback for tiles and slots: Enter or Space acts like a tap. */
export function isActivate(event: KeyboardEvent): boolean {
  return event.key === 'Enter' || event.key === ' ';
}
