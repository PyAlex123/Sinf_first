<script lang="ts">
  import { t } from '../../../../lib/i18n/index.svelte.js';

  /**
   * "Attention!" on a classroom computer (H4): the page shows its own screen; the app besides turns
   * the keyboard and the mouse off (`InputGuard`). Here a sheet over the monitor takes the clicks,
   * and a small label says why nothing answers.
   */
</script>

<div class="shield" data-sim-locked>
  <span class="label">🔒 {t('sim.lock.label')}</span>
</div>

<style>
  .shield {
    position: absolute;
    inset: 0;
    z-index: 6;
    cursor: not-allowed;
  }
  .label {
    position: absolute;
    right: var(--space-3);
    bottom: var(--space-3);
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-dark);
    color: var(--c-on-forest);
    font-size: var(--text-xs);
    opacity: 0.85;
  }
</style>
