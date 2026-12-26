<script lang="ts">
  import type { Snippet } from 'svelte';

  /**
   * The top of a page: where am I, what is this, what can I do here. Every section uses the same
   * one, so the answer is always in the same place (ADR-027): a small line above (the date, the
   * year or the way back), the title, a count under it, the page's actions on the right and its
   * filters below.
   */
  let {
    title,
    subtitle,
    eyebrow,
    crumbs,
    actions,
    filters,
  }: {
    title: string;
    /** The count under the title: "8 classes · 186 students". */
    subtitle?: string | undefined;
    eyebrow?: string | undefined;
    /** The way back instead of the eyebrow: "My classes › 1A". The last one is this page. */
    crumbs?: { href?: string; label: string }[];
    actions?: Snippet;
    filters?: Snippet;
  } = $props();
</script>

<div class="head">
  <div class="top">
    <div class="text">
      {#if crumbs && crumbs.length > 0}
        <p class="eyebrow">
          <span class="mark" aria-hidden="true"></span>
          {#each crumbs as crumb, i (i)}
            {#if i > 0}<span aria-hidden="true">›</span>{/if}
            {#if crumb.href}<a href={crumb.href}>{crumb.label}</a>{:else}<span>{crumb.label}</span
              >{/if}
          {/each}
        </p>
      {:else if eyebrow}
        <p class="eyebrow"><span class="mark" aria-hidden="true"></span>{eyebrow}</p>
      {/if}
      <h1>{title}</h1>
      {#if subtitle}<p class="sub">{subtitle}</p>{/if}
    </div>
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
  </div>
  {#if filters}<div class="filters">{@render filters()}</div>{/if}
</div>

<style>
  .head {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3) var(--space-5);
    flex-wrap: wrap;
  }
  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .eyebrow {
    margin-bottom: var(--space-1);
  }
  .eyebrow a {
    color: inherit;
  }
  /* The star of the logo, small: the same mark opens every page. */
  .mark {
    width: 9px;
    height: 9px;
    flex: none;
    background: currentColor;
    clip-path: polygon(
      50% 0,
      65% 15%,
      85% 15%,
      85% 35%,
      100% 50%,
      85% 65%,
      85% 85%,
      65% 85%,
      50% 100%,
      35% 85%,
      15% 85%,
      15% 65%,
      0 50%,
      15% 35%,
      15% 15%,
      35% 15%
    );
  }
  h1 {
    margin: 0;
  }
  .sub {
    margin: 0;
    color: var(--c-muted);
  }
  .actions {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
  }
</style>
