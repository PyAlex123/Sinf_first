<script lang="ts">
  import { followHeading } from './lib/heading.js';
  import { t } from './lib/i18n/index.svelte.js';
  import { router } from './lib/router.svelte.js';
  import Button from './lib/ui/Button.svelte';
  import DialogHost from './lib/ui/DialogHost.svelte';

  const Page = $derived(router.page);
  const match = $derived(router.current);

  // Each new page: name the tab after its h1 and, on a navigation, move focus there (STAGE7 R1).
  $effect(() => {
    if (!match && !router.notFound) return;
    return followHeading(router.opened > 1);
  });
</script>

{#if router.notFound}
  <main class="page center">
    <h1>{t('common.notFound')}</h1>
    <Button href="/">{t('common.home')}</Button>
  </main>
{:else if Page && match}
  <Page params={match.params} query={match.query} />
{:else}
  <main class="page center" aria-busy="true">
    <p>{t('common.loading')}</p>
  </main>
{/if}

<DialogHost />

<style>
  .center {
    text-align: center;
    padding-top: var(--space-6);
  }
</style>
