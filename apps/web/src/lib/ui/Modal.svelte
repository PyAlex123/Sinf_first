<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n/index.svelte.js';
  import Icon from './Icon.svelte';

  /**
   * A window over the page for a short form — "New class" (STAGE7 R2, ADR-027). The browser's own
   * `<dialog>`: focus stays inside, Esc closes it, focus returns where it was. For a plain "Are you
   * sure?" pages use `dialogs.confirm` instead.
   */
  let {
    open = $bindable(false),
    title,
    children,
    width = 460,
    class: kind = '',
  }: {
    open?: boolean;
    title: string;
    children: Snippet;
    width?: number;
    /** A name for the window, for its own styles and for the scenarios (`zoom`). */
    class?: string;
  } = $props();

  let box = $state<HTMLDialogElement | null>(null);

  $effect(() => {
    if (!box) return;
    if (open && !box.open) box.showModal();
    else if (!open && box.open) box.close();
  });
</script>

<dialog
  bind:this={box}
  class="modal {kind}"
  style:--width="{width}px"
  aria-labelledby="modal-title"
  onclose={() => (open = false)}
>
  {#if open}
    <div class="head">
      <h2 id="modal-title">{title}</h2>
      <button type="button" class="x" aria-label={t('common.close')} onclick={() => (open = false)}>
        <Icon name="close" />
      </button>
    </div>
    {@render children()}
  {/if}
</dialog>

<style>
  .modal {
    width: min(var(--width), calc(100vw - 2 * var(--space-4)));
    padding: var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    color: var(--c-text);
    box-shadow: var(--shadow-lg);
  }
  .modal::backdrop {
    background: var(--c-scrim);
  }
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  h2 {
    margin: 0;
    font-size: var(--text-xl);
  }
  .x {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--control);
    height: var(--control);
    margin: -8px -8px 0 0;
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--c-muted);
  }
  .x:hover {
    background: var(--c-bg);
    color: var(--c-dark);
  }
</style>
