<script lang="ts">
  import { t } from '../../../../lib/i18n/index.svelte.js';
  import NativeButton from './NativeButton.svelte';
  import NativeMenu from './NativeMenu.svelte';
  import type { NativeMenuItem } from './types.js';

  /**
   * The quiet bar of the teacher's window (K2): the room's name, how many student computers answer,
   * ⚙ Кабинет with its menu. C#: `apps/desktop/MainForm.cs`, `titleLabel`, `statusLabel`,
   * `roomButton`, `roomMenu`.
   */
  interface Props {
    room: string;
    online: number;
    known: number;
    lanUrl: string;
    code: string;
    onpick: (id: string) => void;
  }

  let { room, online, known, lanUrl, code, onpick }: Props = $props();
  let open = $state(false);

  // The same groups and lines as `MainForm.BuildBar` (stage 10, S4).
  const items = $derived<NativeMenuItem[]>([
    { id: 'address', label: t('sim.menu.address', { url: lanUrl }) },
    { id: 'room', label: t('sim.menu.room', { code }) },
    { id: 'computers', label: t('sim.menu.computers'), divider: true },
    { id: 'password', label: t('sim.menu.password') },
    { id: 'apps', label: t('sim.menu.apps') },
    { id: 'school', label: t('sim.menu.school'), divider: true },
    { id: 'update', label: t('sim.menu.update') },
    { id: 'demo', label: t('sim.menu.demo') },
    { id: 'key', label: t('sim.menu.key') },
    { id: 'full', label: t('sim.menu.full'), divider: true },
    { id: 'reload', label: t('sim.menu.reload') },
    { id: 'log', label: t('sim.menu.log') },
  ]);

  function pick(id: string): void {
    open = false;
    onpick(id);
  }
</script>

<header class="bar" data-sim-teacher-bar>
  <span class="title">Sinf · {room}</span>
  <span class="status" class:none={known === 0}>
    <i aria-hidden="true" class:on={online > 0}></i>
    {known === 0 ? t('sim.bar.none') : t('sim.bar.online', { online, known })}
  </span>
  <span class="menu-wrap">
    <NativeButton size="sm" variant="ghost" onclick={() => (open = !open)} data-sim-room-button>
      ⚙ {t('sim.bar.room')}
    </NativeButton>
    {#if open}
      <div class="drop"><NativeMenu {items} onpick={pick} /></div>
    {/if}
  </span>
</header>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    height: 40px;
    padding: 0 var(--space-2) 0 var(--space-4);
    background: var(--c-surface);
    border-bottom: 1px solid var(--c-line);
    font-size: var(--text-sm);
    flex: none;
  }
  .title {
    font-weight: 700;
  }
  .status {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--c-muted);
  }
  .status i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-line-strong);
  }
  .status i.on {
    background: var(--c-ok);
  }
  .menu-wrap {
    position: relative;
    margin-left: auto;
  }
  .drop {
    position: absolute;
    right: 0;
    top: calc(100% + var(--space-1));
    z-index: 8;
  }
</style>
