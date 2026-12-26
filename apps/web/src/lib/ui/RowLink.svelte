<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  /**
   * A row of a list that is a link as a whole, with "›" at the end (ADR-027): instead of a row of
   * underlined words ("Open", "Results") the whole line leads where the teacher looks.
   */
  let {
    href,
    title,
    sub,
    lead,
    trail,
  }: {
    href: string;
    title: string;
    sub?: string;
    /** Something before the text: an icon tile, an avatar, a number. */
    lead?: Snippet;
    /** Something before the "›": a badge, a time. */
    trail?: Snippet;
  } = $props();
</script>

<a class="row" {href}>
  {#if lead}<span class="lead">{@render lead()}</span>{/if}
  <span class="text">
    <span class="title">{title}</span>
    {#if sub}<span class="sub">{sub}</span>{/if}
  </span>
  {#if trail}<span class="trail">{@render trail()}</span>{/if}
  <span class="chev"><Icon name="forward" size={18} /></span>
</a>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 60px;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    color: var(--c-dark);
    text-decoration: none;
  }
  .row:hover {
    background: var(--c-surface-2);
    color: var(--c-dark);
  }
  .lead,
  .trail,
  .chev {
    flex: none;
    display: flex;
    align-items: center;
  }
  .text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.3;
  }
  .title {
    font-weight: 700;
  }
  .sub {
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .chev {
    color: var(--c-muted);
  }
</style>
