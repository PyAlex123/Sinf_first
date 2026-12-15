<script lang="ts">
  /**
   * A row of round filters: the class, the grade, the quarter (ADR-027). One is chosen at a time;
   * each is a real button that says whether it is pressed.
   */
  let {
    items,
    selected,
    onselect,
    label,
    size = 'md',
  }: {
    items: { id: string; label: string; count?: number }[];
    selected: string | null;
    onselect: (id: string) => void;
    /** What the row chooses, for screen readers: "Class", "Grade". */
    label: string;
    size?: 'sm' | 'md';
  } = $props();
</script>

<div class="chips {size}" role="group" aria-label={label}>
  {#each items as item (item.id)}
    <button
      type="button"
      class:on={item.id === selected}
      aria-pressed={item.id === selected}
      onclick={() => onselect(item.id)}
    >
      {item.label}
      {#if item.count !== undefined}<span class="count">{item.count}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: var(--control);
    padding: 0 var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-pill);
    background: var(--c-surface);
    color: var(--c-text);
    font-weight: 600;
  }
  .sm button {
    min-height: 40px;
    padding: 0 14px;
  }
  button:hover {
    border-color: var(--c-line-strong);
  }
  .on {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-weight: 700;
  }
  .count {
    color: var(--c-muted);
    font-weight: 500;
  }
  .on .count {
    color: var(--c-text);
  }
</style>
