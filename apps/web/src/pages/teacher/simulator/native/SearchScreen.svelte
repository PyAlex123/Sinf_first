<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t } from '../../../../lib/i18n/index.svelte.js';
  import type { SearchState } from '../host.svelte.js';
  import NativeButton from './NativeButton.svelte';

  /**
   * "Ищем компьютер учителя…" of a student computer (K9), before the lesson page is there. C#:
   * `apps/desktop/SearchPanel.cs`; words: `apps/desktop-core/SearchScreen.cs`, `SearchHelp.cs`.
   */
  interface Props {
    mode: SearchState;
    pcName: string;
    /** The room code's last two digits, or null — installed without a code. */
    roomTail: string | null;
    onexit: () => void;
    onmanual: () => void;
  }

  let { mode, pcName, roomTail, onexit, onmanual }: Props = $props();

  let tick = $state(0);
  const timer = setInterval(() => (tick += 1), 1000);
  onDestroy(() => clearInterval(timer));

  const line = $derived(mode === 'offline' ? 'offline' : mode === 'found' ? 'found' : 'searching');
  const helpLines = $derived(
    mode === 'help' || mode === 'offline'
      ? [
          ...(mode === 'offline' ? [t('sim.search.help.network')] : []),
          t('sim.search.help.teacher'),
          t('sim.search.help.same'),
          roomTail ? t('sim.search.help.room', { tail: roomTail }) : t('sim.search.help.noRoom'),
          t('sim.search.help.manual'),
        ]
      : null,
  );
</script>

<div class="search" data-sim-search={mode}>
  <div class="card">
    <span class="brand">Sinf</span>
    <h1>{mode === 'found' ? t('sim.search.found') : t('sim.search.title')}</h1>
    <p class="lead">{t('sim.search.lead')}</p>
    <p class="dots" aria-hidden="true">
      {#each [0, 1, 2] as i (i)}
        <span class:on={i === tick % 3}></span>
      {/each}
    </p>
    {#if helpLines}
      <div class="help">
        <strong>{t('sim.search.help.title')}</strong>
        <ul>
          {#each helpLines as text (text)}
            <li>{text}</li>
          {/each}
        </ul>
      </div>
    {/if}
    <div class="actions">
      <NativeButton onclick={onmanual}>{t('sim.search.manual')}</NativeButton>
      <NativeButton variant="ghost" onclick={onexit}>{t('sim.search.exit')}</NativeButton>
    </div>
  </div>
  <footer class="bar">
    <span class="chip">{pcName}</span>
    <span class="state {line}">
      <i aria-hidden="true"></i>
      {t(`sim.search.state.${line}`)}
    </span>
    <span class="room">
      {roomTail ? t('sim.search.room', { tail: roomTail }) : t('sim.search.noRoom')}
    </span>
  </footer>
</div>

<style>
  .search {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--c-bg);
  }
  .card {
    margin: auto;
    width: 560px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-7) var(--space-6);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-card);
    text-align: center;
  }
  .brand {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-weight: 700;
  }
  h1 {
    margin: 0;
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
  }
  .lead {
    margin: 0;
    color: var(--c-muted);
  }
  .dots {
    display: flex;
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }
  .dots span {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c-line-strong);
  }
  .dots span.on {
    background: var(--c-accent);
  }
  .help {
    align-self: stretch;
    text-align: left;
    padding: var(--space-4);
    border-radius: var(--radius);
    background: var(--c-sun-softer);
    border: 1px solid var(--c-sun-soft);
    font-size: var(--text-sm);
  }
  .help ul {
    margin: var(--space-2) 0 0;
    padding-left: var(--space-5);
    display: grid;
    gap: var(--space-1);
  }
  .actions {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-5);
    height: 52px;
    padding: 0 var(--space-5);
    background: var(--c-forest);
    color: var(--c-on-forest);
    font-size: var(--text-sm);
  }
  .chip {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-forest-2);
    font-weight: 700;
  }
  .state {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .state i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c-sun);
  }
  .state.offline i {
    background: var(--c-danger);
  }
  .state.found i {
    background: var(--c-ok);
  }
  .room {
    margin-left: auto;
    color: var(--c-on-forest-muted);
  }
</style>
