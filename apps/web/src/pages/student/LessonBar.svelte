<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../../lib/i18n/index.svelte.js';
  import Avatar from '../../lib/ui/Avatar.svelte';

  /**
   * The child's strip under the lesson (the canvas, StudentLesson; ADR-027): who, where in the lesson
   * and how much time is left, and the few buttons a child needs. Nothing of it lies over the slide.
   */
  let {
    name,
    stage,
    index,
    count,
    stars,
    score = null,
    reconnecting = false,
    filmed = false,
    timer,
    children,
  }: {
    name: string;
    /** The stage's title, already with a capital letter. */
    stage: string | null;
    /** The screen shown and the number of screens of the lesson. */
    index: number;
    count: number;
    stars: number;
    /** The quiz's points while the quiz is on; the screens' progress otherwise. */
    score?: number | null;
    reconnecting?: boolean;
    /** This child's screen is being shown to the class (H14). */
    filmed?: boolean;
    timer?: Snippet;
    children?: Snippet;
  } = $props();
</script>

<footer class="lbar" data-student-bar>
  <div class="who">
    <Avatar {name} size={44} tone="sun" />
    <b class="name">{name}</b>
  </div>
  <div class="where">
    {#if stage}<span class="stage">{stage}</span>{/if}
    {#if score !== null}
      <span class="score">{t('quiz.score', { points: score })}</span>
    {:else if count > 0}
      <span class="prog" aria-hidden="true"
        ><i style:width="{Math.min(100, ((index + 1) / count) * 100)}%"></i></span
      >
      <span class="count">{t('student.progress', { n: index + 1, total: count })}</span>
    {/if}
    <span class="stars" title={t('student.stars', { count: stars })}>★ {stars}</span>
    {#if timer}<span class="time">{@render timer()}</span>{/if}
    {#if reconnecting}<span class="chip conn">{t('student.reconnecting')}</span>{/if}
    {#if filmed}<span class="chip filmed" role="status">{t('share.yours')}</span>{/if}
  </div>
  <div class="acts">{@render children?.()}</div>
</footer>

<style>
  .lbar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-height: 80px;
    padding: var(--space-3) var(--space-5);
    background: var(--c-forest);
    color: var(--c-on-forest);
  }
  .who {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    flex: 0 1 auto;
  }
  .name {
    font-size: var(--text-lg);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .where {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    min-width: 0;
    color: var(--c-on-forest-2);
    white-space: nowrap;
  }
  .stage {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .prog {
    flex: 0 1 160px;
    min-width: 60px;
    height: 8px;
    border-radius: var(--radius-pill);
    background: var(--c-forest-2);
    overflow: hidden;
  }
  .prog i {
    display: block;
    height: 100%;
    background: var(--c-sun);
  }
  .count,
  .score,
  .stars {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  .score,
  .stars {
    color: var(--c-sun);
  }
  .time {
    display: inline-flex;
    align-items: center;
    min-height: var(--control);
    padding: 0 var(--space-3);
    border-radius: var(--radius);
    background: var(--c-forest-2);
  }
  .time :global(.clock) {
    color: var(--c-on-forest);
    font-size: var(--text-lg);
  }
  .chip {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-danger);
    color: var(--c-on-accent);
    font-weight: 700;
  }
  .acts {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
  }

  /* The child's buttons: 56 px at least, one loud (the sun) at a time. */
  .acts :global(button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    min-height: var(--tap);
    padding: 0 var(--space-4);
    border: 1px solid var(--c-forest-line);
    border-radius: var(--radius-lg);
    background: transparent;
    color: var(--c-on-forest);
    font: inherit;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
  }
  .acts :global(button:hover) {
    background: var(--c-forest-2);
  }
  .acts :global(button.sun) {
    border-color: var(--c-sun);
    background: var(--c-sun);
    color: var(--c-on-sun);
    box-shadow: var(--depth-sun);
  }
  .acts :global(button.sun:hover) {
    background: var(--c-sun-strong);
  }
  .acts :global(button.go) {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
    box-shadow: var(--depth-accent);
  }
  .acts :global(button.go:hover) {
    background: var(--c-accent-strong);
  }
  .acts :global(.note) {
    color: var(--c-on-forest-2);
    font-weight: 600;
    white-space: nowrap;
  }

  /* A laptop: the stage's name goes first, then the bar of screens. */
  @media (max-width: 1180px) {
    .stage {
      display: none;
    }
  }
  /* A tablet or a phone: two rows — who and the time, then the buttons across the width. */
  @media (max-width: 860px) {
    .lbar {
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-3);
      padding: var(--space-2) var(--space-3);
    }
    .where {
      justify-content: flex-end;
    }
    .prog {
      display: none;
    }
    .acts {
      flex: 1 1 100%;
    }
    .acts :global(button) {
      flex: 1 1 0;
      padding: 0 var(--space-3);
    }
  }
  @media (max-width: 480px) {
    .who :global(.avatar) {
      display: none;
    }
    .name {
      font-size: var(--text-md);
    }
    .count,
    .stars {
      display: none;
    }
  }
</style>
