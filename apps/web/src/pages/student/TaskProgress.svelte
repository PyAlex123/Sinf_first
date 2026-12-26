<script lang="ts">
  import { t } from '../../lib/i18n/index.svelte.js';
  import Icon from '../../lib/ui/Icon.svelte';

  /**
   * The child's own progress through the tasks of the stage (stage 9, L4): one piece for every
   * task, filled when it is done — the required ones first, the harder and free ones after them,
   * paler. No motion: a piece simply becomes filled.
   */
  let {
    required,
    extra,
    here,
  }: {
    /** For each task, in the lesson's order: its screen and whether the child did it. */
    required: { screen: number; done: boolean }[];
    extra: { screen: number; done: boolean }[];
    /** The screen the child is on, to mark the piece of the task in front of them. */
    here: number;
  } = $props();

  const done = $derived(required.filter((p) => p.done).length);
  const all = $derived(required.length > 0 && done === required.length);
  const moreDone = $derived(extra.filter((p) => p.done).length);
</script>

<div class="progress" data-task-progress data-done={done} data-total={required.length}>
  <span class="words" class:all>
    {#if all}
      <Icon name="check" size={18} />
      {extra.length > 0 && moreDone < extra.length
        ? t('progress.allMore', { n: moreDone, total: extra.length })
        : t('progress.all')}
    {:else}
      {t('progress.done', { n: done, total: required.length })}
    {/if}
  </span>
  <span class="pieces" aria-hidden="true">
    {#each required as piece (piece.screen)}
      <i class:on={piece.done} class:here={piece.screen === here}></i>
    {/each}
    {#each extra as piece (piece.screen)}
      <i class="more" class:on={piece.done} class:here={piece.screen === here}></i>
    {/each}
  </span>
</div>

<style>
  .progress {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-5);
    background: var(--c-surface);
    border-top: 1px solid var(--c-line);
  }
  .words {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    flex: none;
    color: var(--c-dark);
    font-weight: 700;
  }
  .words.all {
    color: var(--c-accent-strong);
  }
  .pieces {
    display: flex;
    flex: 1;
    gap: var(--space-1);
    min-width: 0;
  }
  .pieces i {
    flex: 1;
    max-width: 72px;
    height: 12px;
    border-radius: var(--radius-sm);
    background: var(--c-line);
  }
  .pieces i.more {
    background: var(--c-line-soft);
    border: 1px dashed var(--c-line-strong);
  }
  .pieces i.on {
    background: var(--c-accent);
    border-color: var(--c-accent);
  }
  .pieces i.here {
    outline: 2px solid var(--c-sun-strong);
    outline-offset: 1px;
  }
</style>
