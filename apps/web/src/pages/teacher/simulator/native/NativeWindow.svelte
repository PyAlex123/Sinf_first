<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../../../../lib/i18n/index.svelte.js';

  /**
   * A Windows window (stage 10, S3): a title bar with the program's mark and name and the three
   * buttons on the right, a body below. `dialog` — a small window over the app, as WinForms' forms
   * (`PasswordDialogs.cs`, `RoomWizard.cs`, `RoomAppsDialog.cs`, `RoomComputersDialog.cs`); only ✕
   * there, as in those forms.
   */
  interface Props {
    title: string;
    /** The letter or sign in the corner, where the program's icon is. */
    mark?: string;
    dialog?: boolean;
    width?: number;
    onclose?: () => void;
    children: Snippet;
    testid?: string;
  }

  let { title, mark = 'S', dialog = false, width, onclose, children, testid }: Props = $props();
</script>

<section
  class="win"
  class:dialog
  style:width={width ? `${width}px` : undefined}
  role={dialog ? 'dialog' : undefined}
  aria-label={title}
  data-testid={testid}
>
  <header class="bar">
    <span class="mark" aria-hidden="true">{mark}</span>
    <span class="title">{title}</span>
    <span class="buttons">
      {#if !dialog}
        <span class="glyph" aria-hidden="true">—</span>
        <span class="glyph" aria-hidden="true">▢</span>
      {/if}
      <button class="glyph close" aria-label={t('sim.win.close')} onclick={() => onclose?.()}>
        ✕
      </button>
    </span>
  </header>
  <div class="body">{@render children()}</div>
</section>

<style>
  .win {
    display: flex;
    flex-direction: column;
    background: var(--c-surface);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
    overflow: hidden;
    color: var(--c-text);
    font-size: var(--text-sm);
  }
  .win:not(.dialog) {
    height: 100%;
    border-radius: 0;
    box-shadow: none;
    border: 0;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: 34px;
    padding-left: var(--space-3);
    background: var(--c-bg-2);
    border-bottom: 1px solid var(--c-line-soft);
    flex: none;
  }
  .mark {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: var(--radius-sm);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-size: var(--text-xs);
    font-weight: 700;
  }
  .title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .buttons {
    display: flex;
    height: 100%;
  }
  .glyph {
    display: grid;
    place-items: center;
    width: 46px;
    height: 100%;
    color: var(--c-muted);
    font: inherit;
    font-size: var(--text-xs);
    background: none;
    border: 0;
  }
  .close {
    cursor: pointer;
  }
  .close:hover {
    background: var(--c-danger);
    color: var(--c-on-accent);
  }
  .body {
    flex: 1;
    min-height: 0;
    padding: var(--space-5);
    overflow: auto;
  }
  .win:not(.dialog) .body {
    padding: 0;
  }
</style>
