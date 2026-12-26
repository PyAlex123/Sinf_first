<script lang="ts">
  import type { Task } from '@sinf/shared';
  import { t } from '../../lib/i18n/index.svelte.js';
  import Card from './Card.svelte';
  import type { Placing } from './placing.svelte.js';
  import Tray from './Tray.svelte';

  /** An order: numbered places, one for each step. */
  let { task, placing }: { task: Extract<Task, { type: 'order' }>; placing: Placing } = $props();
</script>

<Tray {placing} labels={task.steps} />
<ol class="steps">
  {#each task.steps as _, i (i)}
    {@const card = placing.cardIn(i)}
    <li>
      <span class="n" aria-hidden="true">{i + 1}</span>
      <div
        class="place"
        class:bad={placing.wrong.includes(i)}
        class:full={card >= 0}
        data-slot={i}
        role="button"
        tabindex={placing.locked ? -1 : 0}
        aria-label={t('task.place', { n: i + 1 })}
        onclick={() => placing.tapPlace(i)}
        onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && placing.tapPlace(i)}
      >
        {#if card >= 0}<Card {placing} {card} label={task.steps[card] ?? ''} />{/if}
      </div>
    </li>
  {/each}
</ol>

<style>
  .steps {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: var(--tap) minmax(0, 1fr);
    gap: var(--space-2);
    align-items: stretch;
  }
  .n {
    display: grid;
    place-items: center;
    border-radius: var(--radius-lg);
    background: var(--c-forest);
    color: var(--c-on-forest);
    font-weight: 800;
    font-size: var(--text-xl);
  }
  .place {
    display: flex;
    align-items: center;
    justify-content: flex-start;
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
