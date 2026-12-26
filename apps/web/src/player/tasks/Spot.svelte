<script lang="ts">
  import type { Task } from '@sinf/shared';
  import { t } from '../../lib/i18n/index.svelte.js';

  /** "Find the mistake": the child marks the statements that are wrong. */
  let {
    task,
    order,
    marked = $bindable([]),
    locked = false,
  }: {
    task: Extract<Task, { type: 'spot' }>;
    /** The lines in the order this child sees them. */
    order: readonly number[];
    marked?: number[];
    locked?: boolean;
  } = $props();

  function toggle(line: number): void {
    if (locked) return;
    marked = marked.includes(line) ? marked.filter((m) => m !== line) : [...marked, line];
  }
</script>

<div class="lines">
  {#each order as line (line)}
    {@const on = marked.includes(line)}
    <button
      type="button"
      class="line"
      class:on
      aria-pressed={on}
      disabled={locked}
      data-line={line}
      onclick={() => toggle(line)}
    >
      <span class="mark" aria-hidden="true">{on ? '✕' : ''}</span>
      <span class="words">{task.lines[line]?.text ?? ''}</span>
      {#if on}<span class="sr">{t('task.marked')}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .lines {
    display: grid;
    gap: var(--space-2);
  }
  .line {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3);
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--c-field-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    font-size: clamp(18px, 2.1vw, 26px);
    text-align: left;
    cursor: pointer;
  }
  .line:disabled {
    cursor: default;
    color: var(--c-text);
  }
  .line.on {
    border-color: var(--c-danger);
    background: var(--c-danger-soft);
  }
  .line.on .words {
    text-decoration: line-through;
    text-decoration-color: var(--c-danger);
  }
  .mark {
    display: grid;
    place-items: center;
    width: 1.6em;
    height: 1.6em;
    border: 2px solid var(--c-line-strong);
    border-radius: var(--radius);
    color: var(--c-danger);
    font-weight: 800;
  }
  .line.on .mark {
    border-color: var(--c-danger);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
