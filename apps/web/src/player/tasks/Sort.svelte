<script lang="ts">
  import type { Task } from '@sinf/shared';
  import Card from './Card.svelte';
  import type { Placing } from './placing.svelte.js';
  import Tray from './Tray.svelte';

  /** Groups: every card goes into one of the boxes. */
  let { task, placing }: { task: Extract<Task, { type: 'sort' }>; placing: Placing } = $props();

  const labels = $derived(task.groups.flatMap((g) => g.items));
</script>

<Tray {placing} {labels} />
<div class="groups" style="--n:{task.groups.length}">
  {#each task.groups as group, g (g)}
    <div
      class="group"
      data-slot={g}
      role="button"
      tabindex={placing.locked ? -1 : 0}
      aria-label={group.name}
      onclick={() => placing.tapPlace(g)}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && placing.tapPlace(g)}
    >
      <div class="name">{group.name}</div>
      <div class="in">
        {#each placing.inPlace(g) as card (card)}
          <Card {placing} {card} label={labels[card] ?? ''} />
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  .groups {
    display: grid;
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    gap: var(--space-3);
  }
  .group {
    display: grid;
    grid-template-rows: auto 1fr;
    min-height: 180px;
    border: 2px solid var(--c-line-strong);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    overflow: hidden;
  }
  .group:global(.hot) {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .group:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
  .name {
    padding: var(--space-2) var(--space-3);
    background: var(--c-forest);
    color: var(--c-on-forest);
    font-weight: 800;
    font-size: clamp(17px, 1.9vw, 24px);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .in {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-2);
  }
</style>
