<script lang="ts">
  import type { NativeMenuItem } from './types.js';

  /**
   * The ⚙ Кабинет menu of the teacher's window (stage 10, S3): `MainForm.cs`, `roomMenu`. A plain
   * list, a line between groups, a greyed line for what only shows a value.
   */
  interface Props {
    items: NativeMenuItem[];
    onpick: (id: string) => void;
  }

  let { items, onpick }: Props = $props();
</script>

<ul class="menu" role="menu">
  {#each items as item (item.id)}
    {#if item.divider}<li class="line" role="separator"></li>{/if}
    <li role="none">
      <button
        role="menuitem"
        disabled={item.disabled}
        data-menu={item.id}
        onclick={() => onpick(item.id)}
      >
        {item.label}
      </button>
    </li>
  {/each}
</ul>

<style>
  .menu {
    list-style: none;
    margin: 0;
    padding: var(--space-1);
    min-width: 280px;
    background: var(--c-surface);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
  }
  button {
    display: block;
    width: 100%;
    text-align: left;
    padding: var(--space-2) var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    font: inherit;
    font-size: var(--text-sm);
    color: var(--c-text);
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    background: var(--c-accent-softer);
  }
  button:disabled {
    color: var(--c-muted);
    cursor: default;
  }
  .line {
    height: 1px;
    margin: var(--space-1) var(--space-2);
    background: var(--c-line-soft);
  }
</style>
