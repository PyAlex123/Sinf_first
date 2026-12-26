<script lang="ts">
  import { backupHealth, type BackupStatus } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api } from '../lib/api.js';
  import { i18n, localeTag, t } from '../lib/i18n/index.svelte.js';
  import Notice from '../lib/ui/Notice.svelte';

  /**
   * When the site's data was last copied (stage 12, Z3; ADR-038): one line over the superadmin's
   * area. A copying that broke in silence is worse than none, so anything but a fresh copy outside
   * the server says what to do.
   */
  let status = $state<BackupStatus | null>(null);
  let loaded = $state(false);
  let now = $state(Date.now());

  onMount(() => {
    void api
      .adminBackup()
      .then((answer) => {
        status = answer.backup;
        now = Date.now();
        loaded = true;
      })
      // The page's own loading says when the server does not answer.
      .catch(() => undefined);
  });

  const health = $derived(backupHealth(status, now));
  const ago = $derived.by(() => {
    if (!status?.lastOkAt) return t('backup.never');
    const minutes = Math.round((Date.parse(status.lastOkAt) - now) / 60_000);
    const words = new Intl.RelativeTimeFormat(localeTag(i18n.locale), { numeric: 'auto' });
    if (minutes > -60) return words.format(Math.min(0, minutes), 'minute');
    if (minutes > -48 * 60) return words.format(Math.round(minutes / 60), 'hour');
    return words.format(Math.round(minutes / 1440), 'day');
  });
</script>

{#if loaded}
  <div data-backup={health}>
    <Notice kind={health === 'ok' ? 'ok' : health === 'failed' ? 'error' : 'warn'}>
      {#if health !== 'none'}<b>{t('backup.last', { ago })}</b>{/if}
      {t(`backup.${health}`)}
      {#if health === 'failed' && status?.error}<code>{status.error}</code>{/if}
    </Notice>
  </div>
{/if}

<style>
  code {
    display: block;
    margin-top: var(--space-1);
    overflow-wrap: anywhere;
    font-size: var(--text-sm);
  }
</style>
