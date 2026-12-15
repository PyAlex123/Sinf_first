<script lang="ts">
  /**
   * Tabs of one page (ADR-027). Two kinds, one look:
   * — with `href` each tab is a link to its own address (the class page: students, seats, report),
   *   and the current one says so (`aria-current`);
   * — without, they switch a part of the page in place: a real tab list, arrows and Home/End move
   *   between tabs, as a screen reader expects.
   */
  type Tab = { id: string; label: string; count?: number; href?: string };
  let {
    tabs,
    selected,
    onselect,
    label,
    variant = 'line',
  }: {
    tabs: Tab[];
    selected: string;
    onselect?: (id: string) => void;
    label: string;
    /** `line` under a page title, `segment` — a small switch beside filters (quarters). */
    variant?: 'line' | 'segment';
  } = $props();

  const asLinks = $derived(tabs.every((tab) => tab.href));
  let list = $state<HTMLElement | null>(null);

  function keydown(event: KeyboardEvent): void {
    const index = tabs.findIndex((tab) => tab.id === selected);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const tab = tabs[next];
    if (!tab) return;
    onselect?.(tab.id);
    list?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }
</script>

{#if asLinks}
  <nav class="tabs {variant}" aria-label={label}>
    {#each tabs as tab (tab.id)}
      <a
        href={tab.href}
        data-tab={tab.id}
        class:on={tab.id === selected}
        aria-current={tab.id === selected ? 'page' : undefined}
      >
        {tab.label}
        {#if tab.count !== undefined}<span class="count">{tab.count}</span>{/if}
      </a>
    {/each}
  </nav>
{:else}
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div
    class="tabs {variant}"
    role="tablist"
    aria-label={label}
    bind:this={list}
    onkeydown={keydown}
  >
    {#each tabs as tab (tab.id)}
      <button
        type="button"
        role="tab"
        data-tab={tab.id}
        class:on={tab.id === selected}
        aria-selected={tab.id === selected}
        tabindex={tab.id === selected ? 0 : -1}
        onclick={() => onselect?.(tab.id)}
      >
        {tab.label}
        {#if tab.count !== undefined}<span class="count">{tab.count}</span>{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .tabs > :is(a, button) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 0;
    background: transparent;
    color: var(--c-text);
    font-weight: 600;
    text-decoration: none;
  }
  /* One line, whatever the width: on a phone the tabs scroll inside their strip, not the page. */
  .line {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    border-bottom: 1px solid var(--c-line);
  }
  .line::-webkit-scrollbar {
    display: none;
  }
  .line > :is(a, button) {
    flex: none;
    white-space: nowrap;
    min-height: var(--control);
    padding: 0 14px;
    border-bottom: 3px solid transparent;
    margin-bottom: -1px;
  }
  .line > .on {
    border-bottom-color: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 700;
  }
  .segment {
    padding: 3px;
    border-radius: var(--radius);
    background: var(--c-line-soft);
  }
  .segment > :is(a, button) {
    min-height: 38px;
    padding: 0 14px;
    border-radius: 9px;
  }
  .segment > .on {
    background: var(--c-surface);
    color: var(--c-dark);
    font-weight: 700;
    box-shadow: var(--shadow-sm);
  }
  @media (max-width: 600px) {
    .line > :is(a, button) {
      padding: 0 10px;
    }
  }
  .count {
    padding: 0 7px;
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-size: var(--text-sm);
  }
</style>
