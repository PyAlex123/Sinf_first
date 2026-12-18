<script lang="ts">
  import { t } from '../../lib/i18n/index.svelte.js';
  import type { PageProps } from '../../lib/router.svelte.js';
  import { router } from '../../lib/router.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import type { IconName } from '../../lib/ui/types.js';
  import Icon from '../../lib/ui/Icon.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';

  /**
   * "Help" (STAGE7 R2, ADR-027): a few short answers per section of the cabinet, in the teacher's
   * language, each with the way to the section itself. The texts are ours; the author corrects them.
   */
  let { params: _params }: PageProps = $props();

  const sections: { id: string; icon: IconName; tips: number; href: string }[] = [
    { id: 'start', icon: 'home', tips: 3, href: '/teacher' },
    { id: 'classes', icon: 'classes', tips: 4, href: '/teacher/classes' },
    { id: 'lesson', icon: 'play', tips: 4, href: '/teacher/lessons' },
    { id: 'journal', icon: 'journal', tips: 3, href: '/teacher/classes' },
    { id: 'programs', icon: 'programs', tips: 3, href: '/teacher/programs' },
    { id: 'room', icon: 'pc', tips: 3, href: '/teacher' },
    { id: 'sim', icon: 'screen', tips: 2, href: '/teacher/simulator' },
  ];
</script>

<AppShell>
  <PageHeader title={t('nav.help')} subtitle={t('help.subtitle')} />

  <div class="grid">
    {#each sections as section (section.id)}
      <Card label={t(`help.${section.id}.title`)}>
        <div class="head">
          <span class="tile" aria-hidden="true"><Icon name={section.icon} /></span>
          <h2>{t(`help.${section.id}.title`)}</h2>
        </div>
        <ul>
          {#each Array.from({ length: section.tips }, (_, i) => i + 1) as n (n)}
            <li>{t(`help.${section.id}.${n}`)}</li>
          {/each}
        </ul>
        {#if router.knows(section.href)}
          <a class="go" href={section.href}>{t(`help.${section.id}.go`)} ›</a>
        {/if}
      </Card>
    {/each}
  </div>

  <p class="muted">{t('help.more')}</p>
</AppShell>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: var(--space-4);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
  }
  .tile {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: var(--radius);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    display: grid;
    place-items: center;
  }
  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  ul {
    margin: 0 0 var(--space-3);
    padding-left: 1.2em;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .go {
    font-weight: 700;
    text-decoration: none;
  }
</style>
