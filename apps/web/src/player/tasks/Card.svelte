<script lang="ts">
  import { draggable } from '../lib/drag.js';
  import type { Placing } from './placing.svelte.js';

  /** One card of a consolidation task: dragged, or pressed and then its place is pressed. */
  let { placing, card, label }: { placing: Placing; card: number; label: string } = $props();

  const placed = $derived((placing.at[card] ?? -1) >= 0);
  const bad = $derived(!placing.single && placing.wrong.includes(card));

  function onKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    placing.tapCard(card);
  }
</script>

<div
  class="card-chip"
  class:sel={placing.selected === card}
  class:placed
  class:bad
  class:locked={placing.locked}
  data-card={card}
  role="button"
  tabindex={placing.locked ? -1 : 0}
  aria-pressed={placing.selected === card}
  use:draggable={{
    onDrop: (slot) => placing.drop(card, slot),
    onSelect: () => placing.tapCard(card),
    disabled: placing.locked,
  }}
  onclick={(event) => event.stopPropagation()}
  onkeydown={onKey}
>
  {label}
</div>

<style>
  .card-chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: var(--tap);
    max-width: 100%;
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--c-line-strong);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-sm);
    font-weight: 700;
    font-size: clamp(17px, 1.9vw, 24px);
    line-height: var(--leading-tight);
    text-align: center;
    overflow-wrap: anywhere;
    cursor: grab;
    user-select: none;
    touch-action: none;
  }
  .card-chip:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
  .card-chip.sel {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
  }
  .card-chip.placed {
    box-shadow: none;
    border-color: var(--c-accent);
  }
  .card-chip.bad {
    border-color: var(--c-danger);
    background: var(--c-danger-soft);
  }
  .card-chip.locked {
    cursor: default;
  }
  /* The copy that follows the pointer (lib/drag.ts puts it into the lesson's root). */
  :global(.card-chip.drag) {
    position: fixed;
    z-index: 50;
    pointer-events: none;
    box-shadow: var(--shadow-lg);
    opacity: 0.95;
  }
</style>
