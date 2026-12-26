<script lang="ts">
  import { t } from '../i18n/index.svelte.js';
  import Button from './Button.svelte';
  import Notice from './Notice.svelte';

  /**
   * A page that is still loading, or failed to (ADR-027): "Loading…" while it waits, the error and
   * "Retry" when it could not — never a blank page and never a spinner that turns forever.
   */
  let { error = null, onretry }: { error?: string | null; onretry?: () => void } = $props();
</script>

{#if error}
  <div class="failed">
    <Notice kind="error">{error}</Notice>
    {#if onretry}<div>
        <Button variant="secondary" onclick={onretry}>{t('common.retry')}</Button>
      </div>{/if}
  </div>
{:else}
  <p class="muted" aria-busy="true">{t('common.loading')}</p>
{/if}

<style>
  .failed {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
</style>
