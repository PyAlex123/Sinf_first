<script lang="ts">
  import { t } from '../../lib/i18n/index.svelte.js';
  import Card from './Card.svelte';
  import type { Placing } from './placing.svelte.js';

  /** The cards not placed yet. A card dropped here, or pressed where it lies, comes back. */
  let { placing, labels }: { placing: Placing; labels: readonly string[] } = $props();
</script>

<div class="task-tray" data-slot="-1" data-tray aria-label={t('task.tray')}>
  {#each placing.tray as card (card)}
    <Card {placing} {card} label={labels[card] ?? ''} />
  {/each}
</div>

<style>
  .task-tray {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    justify-content: center;
    min-height: calc(var(--tap) + var(--space-4));
    align-items: center;
    padding: var(--space-2);
    border-radius: var(--radius-lg);
    background: var(--c-bg-2);
  }
</style>
