<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n/index.svelte.js';
  import Icon from './Icon.svelte';
  import type { MenuItem } from './types.js';

  /**
   * The rare actions of a row or a page behind "⋯" (ADR-027), so the usual ones stay visible and
   * few. A button opens a list of menu items; arrows move between them, Esc and a click outside
   * close it, and focus returns to the button.
   */
  let {
    items,
    label,
    button,
    up = false,
    narrow = false,
  }: {
    items: MenuItem[];
    /** What the button is for, for screen readers: "Actions: Aliyev Timur". */
    label: string;
    /** Something other than "⋯" on the button (the profile in the menu). */
    button?: Snippet;
    /** Opens upwards: for the bottom of the side menu. */
    up?: boolean;
    /** The list is as wide as its items (three languages), not a full-width action list. */
    narrow?: boolean;
  } = $props();

  let open = $state(false);
  let root = $state<HTMLElement | null>(null);
  let trigger = $state<HTMLButtonElement | null>(null);

  function entries(): HTMLElement[] {
    return [...(root?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
  }

  function show(): void {
    open = true;
    // A choice opens on what is chosen now; a list of actions on its first one.
    queueMicrotask(() => {
      const list = entries();
      (list.find((el) => el.getAttribute('aria-checked') === 'true') ?? list[0])?.focus();
    });
  }

  function hide(focusBack = true): void {
    open = false;
    if (focusBack) trigger?.focus();
  }

  function keydown(event: KeyboardEvent): void {
    if (!open) return;
    const list = entries();
    const index = list.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      hide();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      list[(index + 1) % list.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      list[(index - 1 + list.length) % list.length]?.focus();
    } else if (event.key === 'Tab') {
      hide(false);
    }
  }

  function outside(event: PointerEvent): void {
    if (open && root && !root.contains(event.target as Node)) hide(false);
  }

  function run(item: MenuItem): void {
    hide(!item.href);
    item.onclick?.();
  }
</script>

<svelte:document onpointerdown={outside} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="more" bind:this={root} onkeydown={keydown}>
  <button
    bind:this={trigger}
    type="button"
    class="trigger"
    class:custom={!!button}
    class:open
    aria-label={button ? undefined : label}
    aria-haspopup="menu"
    aria-expanded={open}
    onclick={() => (open ? hide() : show())}
  >
    {#if button}{@render button()}{:else}<Icon name="more" />{/if}
  </button>
  {#if open}
    <div class="list" class:up class:narrow role="menu" aria-label={label}>
      {#each items as item, i (i)}
        {#if item.danger && i > 0}<div class="sep" role="separator"></div>{/if}
        {#if item.href}
          <a
            role="menuitem"
            class="item"
            class:danger={item.danger}
            href={item.href}
            target={item.newTab ? '_blank' : undefined}
            rel={item.newTab ? 'noopener' : undefined}
            download={item.download ? '' : undefined}
            onclick={() => run(item)}
          >
            {#if item.icon}<Icon name={item.icon} size={18} />{/if}{item.label}
          </a>
        {:else}
          <button
            type="button"
            role={item.selected === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.selected === undefined ? undefined : item.selected}
            class="item"
            class:danger={item.danger}
            class:chosen={item.selected}
            onclick={() => run(item)}
          >
            {#if item.selected !== undefined}
              <span class="tick"
                >{#if item.selected}<Icon name="check" size={18} />{/if}</span
              >
            {/if}
            {#if item.icon}<Icon name={item.icon} size={18} />{/if}{item.label}
          </button>
        {/if}
      {/each}
      <span class="visually-hidden">{t('common.close')}: Esc</span>
    </div>
  {/if}
</div>

<style>
  .more {
    position: relative;
    flex: none;
  }
  .trigger {
    display: grid;
    place-items: center;
    width: var(--control);
    height: var(--control);
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--c-text);
  }
  .trigger.custom {
    display: flex;
    width: 100%;
    height: auto;
    text-align: left;
  }
  .trigger:hover,
  .trigger.open {
    background: var(--c-line-soft);
    color: var(--c-dark);
  }
  .list {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 30;
    min-width: 240px;
    max-width: min(320px, calc(100vw - 2 * var(--space-4)));
    padding: 6px;
    border: 1px solid var(--c-line);
    border-radius: 14px;
    background: var(--c-surface);
    box-shadow: var(--shadow-lg);
    display: flex;
    flex-direction: column;
  }
  .list.up {
    top: auto;
    bottom: calc(100% + 4px);
    left: 0;
    right: auto;
  }
  .list.narrow {
    min-width: 180px;
  }
  .tick {
    display: inline-grid;
    place-items: center;
    width: 18px;
    flex: none;
    color: var(--c-accent);
  }
  .item.chosen {
    color: var(--c-accent-ink);
  }
  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--control);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--c-dark);
    font-weight: 600;
    text-align: left;
    text-decoration: none;
  }
  .item:hover,
  .item:focus-visible {
    background: var(--c-bg);
    color: var(--c-dark);
  }
  .item.danger {
    color: var(--c-danger);
  }
  .sep {
    height: 1px;
    margin: 4px 6px;
    background: var(--c-line-soft);
  }
</style>
