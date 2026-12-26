<script lang="ts">
  import type { Snippet } from 'svelte';

  /** A short message about what just happened: a tinted box, the tint carries the meaning. */
  let { kind = 'info', children }: { kind?: 'info' | 'ok' | 'warn' | 'error'; children: Snippet } =
    $props();
</script>

<div class="notice {kind}" role={kind === 'error' ? 'alert' : 'status'}>{@render children()}</div>

<style>
  .notice {
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius);
    background: var(--c-bg-2);
    color: var(--c-dark);
  }
  .info {
    background: var(--c-info-soft);
  }
  .ok {
    background: var(--c-ok-soft);
  }
  .warn {
    background: var(--c-warn-soft);
    color: var(--c-warn);
  }
  .error {
    background: var(--c-danger-soft);
    color: var(--c-danger-strong);
  }
</style>
