<script lang="ts">
  import type { Snippet } from 'svelte';

  /**
   * A classroom screen in the simulator: 1366×768 (CLAUDE.md §3.1, the weakest screen of a class),
   * shrunk to the width it gets. What is inside lays itself out at the real size.
   */
  interface Props {
    label: string;
    detail?: string;
    width?: number;
    height?: number;
    testid: string;
    children: Snippet;
  }

  let { label, detail, width = 1366, height = 768, testid, children }: Props = $props();
  let outer = $state(0);
  const scale = $derived(outer > 0 ? outer / width : 0);
</script>

<figure class="monitor" data-testid={testid}>
  <figcaption>
    <strong>{label}</strong>
    {#if detail}<span>{detail}</span>{/if}
  </figcaption>
  <div class="bezel">
    <div class="glass" bind:clientWidth={outer} style:height={`${height * scale}px`}>
      <div
        class="screen"
        style:width={`${width}px`}
        style:height={`${height}px`}
        style:transform={`scale(${scale})`}
      >
        {@render children()}
      </div>
    </div>
  </div>
</figure>

<style>
  .monitor {
    margin: 0;
    min-width: 0;
    display: grid;
    gap: var(--space-2);
  }
  figcaption {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }
  figcaption span {
    color: var(--c-muted);
  }
  .bezel {
    padding: var(--space-2);
    border-radius: var(--radius-lg);
    background: var(--c-dark);
    box-shadow: var(--shadow);
  }
  .glass {
    position: relative;
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: var(--c-bg);
  }
  .screen {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
    overflow: hidden;
    font-family: var(--font);
  }
</style>
