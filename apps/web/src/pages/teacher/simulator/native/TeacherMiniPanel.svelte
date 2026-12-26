<script lang="ts">
  import { t } from '../../../../lib/i18n/index.svelte.js';
  import NativeButton from './NativeButton.svelte';
  import type { MiniPanelAction } from './types.js';

  /**
   * The teacher's small panel over other programs while "Мой экран" is on (K5). C#:
   * `apps/desktop/TeacherPanel.cs`.
   */
  interface Props {
    attention: boolean;
    onaction: (action: MiniPanelAction) => void;
  }

  let { attention, onaction }: Props = $props();
</script>

<div class="panel" data-sim-mini-panel>
  <div class="head">
    <strong>{t('sim.mini.title')}</strong>
    <span>{t('sim.mini.lead')}</span>
  </div>
  <div class="row">
    <NativeButton
      size="sm"
      variant={attention ? 'sun' : 'plain'}
      onclick={() => onaction('attention')}
    >
      {attention ? t('sim.mini.unlock') : t('sim.mini.attention')}
    </NativeButton>
    <NativeButton size="sm" onclick={() => onaction('next')}>{t('sim.mini.next')}</NativeButton>
  </div>
  <div class="row">
    <NativeButton size="sm" variant="danger" onclick={() => onaction('stop')}>
      {t('sim.mini.stop')}
    </NativeButton>
    <NativeButton size="sm" variant="accent" onclick={() => onaction('back')}>
      ← {t('sim.mini.back')}
    </NativeButton>
  </div>
</div>

<style>
  .panel {
    position: absolute;
    right: var(--space-4);
    bottom: var(--space-4);
    z-index: 4;
    display: grid;
    gap: var(--space-2);
    width: 260px;
    padding: var(--space-3);
    background: var(--c-forest);
    color: var(--c-on-forest);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-lg);
    font-size: var(--text-sm);
  }
  .head {
    display: grid;
  }
  .head span {
    color: var(--c-on-forest-muted);
    font-size: var(--text-xs);
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
</style>
