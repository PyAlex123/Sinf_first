<script lang="ts">
  import { gapBank, gapParts, type Task } from '@sinf/shared';
  import { t } from '../../lib/i18n/index.svelte.js';
  import Card from './Card.svelte';
  import type { Placing } from './placing.svelte.js';
  import Tray from './Tray.svelte';

  /** Gaps: the text with places where words were left out, and the words to choose from. */
  let { task, placing }: { task: Extract<Task, { type: 'gap' }>; placing: Placing } = $props();

  const parts = $derived(gapParts(task.text).parts);
  const labels = $derived(gapBank(task));
</script>

<p class="text">
  {#each parts as part, i (i)}
    <span class="part">{part}</span>
    {#if i < parts.length - 1}
      {@const card = placing.cardIn(i)}
      <span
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
        {#if card >= 0}<Card {placing} {card} label={labels[card] ?? ''} />{/if}
      </span>
    {/if}
  {/each}
</p>
<Tray {placing} {labels} />

<style>
  .text {
    margin: 0;
    padding: var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    font-size: clamp(19px, 2.2vw, 28px);
    line-height: 2.6;
  }
  .part {
    white-space: pre-wrap;
  }
  .place {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 4em;
    min-height: var(--tap);
    margin: 0 var(--space-1);
    vertical-align: middle;
    border-bottom: 3px solid var(--c-line-strong);
    border-radius: var(--radius);
    background: var(--c-bg-2);
    line-height: var(--leading-tight);
  }
  .place.full {
    min-width: 0;
    background: transparent;
    border-bottom-color: transparent;
  }
  .place:global(.hot) {
    background: var(--c-accent-soft);
    border-bottom-color: var(--c-accent);
  }
  .place.bad {
    background: var(--c-danger-soft);
    border-bottom-color: var(--c-danger);
  }
  .place:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
</style>
