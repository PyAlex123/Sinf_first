<script lang="ts">
  import type { Snippet } from 'svelte';

  /**
   * Two depths of card (ADR-027): the ordinary white one with a line and a soft shadow, and the one
   * card of a screen that matters most — `dark` (the next lesson) or `mint` (the lesson's goal).
   * `accent` marks something going on right now, `muted` a side note.
   */
  let {
    children,
    padded = true,
    accent = false,
    muted = false,
    tone = 'plain',
    label,
  }: {
    children: Snippet;
    padded?: boolean;
    accent?: boolean;
    muted?: boolean;
    tone?: 'plain' | 'dark' | 'mint';
    /** Makes the card a named region (`section`) for screen readers. */
    label?: string;
  } = $props();
</script>

<svelte:element
  this={label ? 'section' : 'div'}
  class="card {tone}"
  class:padded
  class:accent
  class:muted
  aria-label={label}>{@render children()}</svelte:element
>

<style>
  .card {
    background: var(--c-surface);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card);
    border: 1px solid var(--c-line);
    min-width: 0;
  }
  .padded {
    padding: var(--space-5);
  }
  /* The one card that leads the screen. */
  .dark {
    position: relative;
    overflow: hidden;
    background: var(--c-forest);
    border-color: var(--c-forest);
    border-radius: var(--radius-xl);
    color: var(--c-on-forest);
  }
  .dark :global(:is(h1, h2, h3)) {
    color: var(--c-on-forest);
  }
  .mint {
    background: var(--c-accent-soft);
    border-color: var(--c-accent-soft);
    box-shadow: none;
    color: var(--c-dark);
  }
  /* Something going on right now: a running lesson, a request waiting for an answer. */
  .accent {
    border-color: var(--c-accent);
  }
  .muted {
    background: var(--c-bg-2);
    border-color: var(--c-bg-2);
    box-shadow: none;
  }
</style>
