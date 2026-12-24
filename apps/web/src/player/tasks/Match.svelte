<script lang="ts">
  import type { Task } from '@sinf/shared';
  import Card from './Card.svelte';
  import type { Placing } from './placing.svelte.js';
  import Tray from './Tray.svelte';

  /** Pairs: each thing on the left has a place for its match. */
  let { task, placing }: { task: Extract<Task, { type: 'match' }>; placing: Placing } = $props();

  const labels = $derived(task.pairs.map((p) => p.right));
</script>

<div class="pairs">
  {#each task.pairs as pair, i (i)}
    {@const card = placing.cardIn(i)}
    <div class="left">{pair.left}</div>
    <div
      class="place"
      class:bad={placing.wrong.includes(i)}
      class:full={card >= 0}
      data-slot={i}
      role="button"
      tabindex={placing.locked ? -1 : 0}
      aria-label={pair.left}
      onclick={() => placing.tapPlace(i)}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && placing.tapPlace(i)}
    >
      {#if card >= 0}<Card {placing} {card} label={labels[card] ?? ''} />{/if}
    </div>
  {/each}
</div>
<Tray {placing} {labels} />

<style>
  .pairs {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-2) var(--space-3);
    align-items: stretch;
  }
  .left {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--c-accent-softer);
    font-weight: 700;
    font-size: clamp(17px, 1.9vw, 24px);
    overflow-wrap: anywhere;
  }
  .place {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: calc(var(--tap) + var(--space-2));
    padding: var(--space-1);
    border: 2px dashed var(--c-line-strong);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .place.full {
    border-style: solid;
    border-color: transparent;
  }
  .place:global(.hot) {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
  }
  .place.bad {
    border-style: solid;
    border-color: var(--c-danger);
    background: var(--c-danger-soft);
  }
  .place:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
</style>
