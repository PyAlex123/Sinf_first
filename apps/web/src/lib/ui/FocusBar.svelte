<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n/index.svelte.js';
  import Icon from './Icon.svelte';

  /**
   * The light bar of a page without the menu (ADR-027, STAGE7 R4, R8): "Prepare for the lesson" and
   * the lesson preview — "‹ Back", what this is, the lesson's title and the actions on the right.
   * The page sets `--edge` to line the bar up with its own column.
   */
  let {
    back,
    title,
    eyebrow,
    sub,
    children,
  }: {
    back: string;
    title: string;
    eyebrow?: string | undefined;
    sub?: string | undefined;
    children?: Snippet;
  } = $props();
</script>

<header class="bar">
  <a class="back" href={back}><Icon name="back" size={18} />{t('common.back')}</a>
  <div class="what">
    {#if eyebrow}<p class="eyebrow">{eyebrow}</p>{/if}
    <h1>{title}</h1>
    {#if sub}<p class="sub">{sub}</p>{/if}
  </div>
  {#if children}<div class="go">{@render children()}</div>{/if}
</header>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-3) var(--edge, var(--space-5));
    border-bottom: 1px solid var(--c-line);
    background: var(--c-surface);
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: var(--control);
    font-weight: 600;
    color: var(--c-text);
    text-decoration: none;
  }
  .what {
    flex: 1;
    min-width: 0;
  }
  .eyebrow {
    margin: 0;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--c-accent-ink);
  }
  h1 {
    margin: 2px 0 0;
    font-size: var(--text-xl);
    line-height: var(--leading-tight);
  }
  .sub {
    margin: 2px 0 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .go {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  @media (max-width: 900px) {
    .bar {
      flex-wrap: wrap;
      padding: var(--space-3) var(--space-4);
    }
    .what {
      flex-basis: 100%;
      order: 2;
    }
    .go {
      order: 1;
      margin-left: auto;
    }
  }
</style>
