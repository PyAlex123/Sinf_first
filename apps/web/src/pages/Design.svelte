<script lang="ts">
  import { t } from '../lib/i18n/index.svelte.js';
  import type { PageProps } from '../lib/router.svelte.js';
  import { me } from '../lib/stores/me.svelte.js';
  import AppShell from '../lib/ui/AppShell.svelte';
  import Avatar from '../lib/ui/Avatar.svelte';
  import Badge from '../lib/ui/Badge.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Chips from '../lib/ui/Chips.svelte';
  import { dialogs } from '../lib/ui/dialogs.svelte.js';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import Loading from '../lib/ui/Loading.svelte';
  import MoreMenu from '../lib/ui/MoreMenu.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import RowLink from '../lib/ui/RowLink.svelte';
  import Tabs from '../lib/ui/Tabs.svelte';

  /**
   * Every part of the interface on one page (STAGE7 R1, ADR-027): a new look is checked here before
   * the screens change, and a later restyle starts by changing `tokens.css` and looking at this
   * page. Only the superadmin sees it; nothing on it touches data.
   */

  let { params: _params }: PageProps = $props();

  const colors = [
    '--c-bg',
    '--c-surface',
    '--c-surface-2',
    '--c-line',
    '--c-dark',
    '--c-text',
    '--c-muted',
    '--c-accent',
    '--c-accent-strong',
    '--c-accent-soft',
    '--c-forest',
    '--c-forest-2',
    '--c-sun',
    '--c-sun-soft',
    '--c-danger',
    '--c-danger-soft',
    '--c-ok',
    '--c-info',
  ];
  const sizes = ['--text-3xl', '--text-2xl', '--text-xl', '--text-lg', '--text-md', '--text-sm'];

  let grade = $state('all');
  let tab = $state('home');
  let answer = $state('');

  async function confirmSample(): Promise<void> {
    const ok = await dialogs.confirm({
      title: t('design.confirmTitle'),
      text: t('design.confirmText'),
      confirm: t('design.remove'),
      danger: true,
    });
    answer = t('design.answer', { value: ok ? t('common.yes') : t('common.no') });
  }

  async function askSample(): Promise<void> {
    const text = await dialogs.ask({
      title: t('design.askTitle'),
      label: t('design.askLabel'),
      confirm: t('common.save'),
      multiline: true,
    });
    answer = t('design.answer', { value: text ?? '—' });
  }
</script>

<AppShell>
  {#if !me.value}
    <Loading />
  {:else if !me.value.isSuperadmin}
    <PageHeader title={t('design.title')} />
    <Notice kind="warn">{t('design.forbidden')}</Notice>
  {:else}
    <PageHeader
      title={t('design.title')}
      eyebrow={t('design.eyebrow')}
      subtitle={t('design.subtitle')}
    >
      {#snippet actions()}
        <Button>{t('nav.lessons')}</Button>
      {/snippet}
    </PageHeader>

    <div class="sections">
      <section aria-labelledby="d-colors">
        <h2 id="d-colors">{t('design.colors')}</h2>
        <ul class="swatches">
          {#each colors as name (name)}
            <li><span class="swatch" style:background="var({name})"></span><code>{name}</code></li>
          {/each}
        </ul>
      </section>

      <section aria-labelledby="d-type">
        <h2 id="d-type">{t('design.type')}</h2>
        {#each sizes as size (size)}
          <p class="type" style:font-size="var({size})"><code>{size}</code> {t('design.sample')}</p>
        {/each}
        <p class="eyebrow">{t('design.eyebrow')}</p>
        <p class="muted">{t('design.subtitle')}</p>
      </section>

      <section aria-labelledby="d-buttons">
        <h2 id="d-buttons">{t('design.buttons')}</h2>
        <div class="row">
          <Button>{t('common.save')}</Button>
          <Button variant="secondary">{t('common.cancel')}</Button>
          <Button variant="ghost">{t('common.back')}</Button>
          <Button variant="danger">{t('design.remove')}</Button>
          <Button variant="danger-ghost">{t('design.remove')}</Button>
          <Button size="sm">{t('common.save')}</Button>
          <Button size="lg">{t('common.save')}</Button>
          <Button disabled>{t('common.save')}</Button>
        </div>
      </section>

      <section aria-labelledby="d-badges">
        <h2 id="d-badges">{t('design.badges')}</h2>
        <div class="row">
          <Badge>{t('nav.home')}</Badge>
          <Badge tone="accent">{t('nav.classes')}</Badge>
          <Badge tone="ok">{t('common.yes')}</Badge>
          <Badge tone="warn">{t('nav.journal')}</Badge>
          <Badge tone="danger">{t('common.no')}</Badge>
          <Badge tone="info">{t('nav.help')}</Badge>
          <Badge tone="sun">{t('nav.calendar')}</Badge>
        </div>
        <div class="stack">
          <Notice>{t('design.cardMint')}</Notice>
          <Notice kind="ok">{t('design.toastText')}</Notice>
          <Notice kind="warn">{t('nav.waiting', { count: 3 })}</Notice>
          <Notice kind="error">{t('common.error')}</Notice>
        </div>
      </section>

      <section aria-labelledby="d-cards">
        <h2 id="d-cards">{t('design.cards')}</h2>
        <div class="cards">
          <Card><p>{t('design.cardPlain')}</p></Card>
          <Card tone="dark">
            <h3>{t('design.sample')}</h3>
            <p class="on-dark">{t('design.cardDark')}</p>
            <div class="row">
              <Button variant="sun">{t('nav.lessons')}</Button>
              <Button variant="on-dark">{t('common.back')}</Button>
            </div>
          </Card>
          <Card tone="mint"><p>{t('design.cardMint')}</p></Card>
        </div>
      </section>

      <section aria-labelledby="d-nav">
        <h2 id="d-nav">{t('design.navigation')}</h2>
        <Chips
          label={t('nav.classes')}
          selected={grade}
          onselect={(id: string) => (grade = id)}
          items={[
            { id: 'all', label: t('design.allClasses'), count: 6 },
            { id: '5', label: '5', count: 2 },
            { id: '6', label: '6', count: 1 },
            { id: '8', label: '8', count: 3 },
          ]}
        />
        <Tabs
          label={t('nav.label')}
          selected={tab}
          onselect={(id: string) => (tab = id)}
          tabs={[
            { id: 'home', label: t('nav.home') },
            { id: 'journal', label: t('nav.journal'), count: 3 },
            { id: 'ktp', label: t('nav.ktp') },
          ]}
        />
        <Tabs
          label={t('nav.label')}
          variant="segment"
          selected={tab}
          onselect={(id: string) => (tab = id)}
          tabs={[
            { id: 'home', label: t('nav.home') },
            { id: 'journal', label: t('nav.journal') },
            { id: 'ktp', label: t('nav.ktp') },
          ]}
        />
        <Card padded={false}>
          <RowLink href="/design" title="8А" sub={t('design.rowSub')}>
            {#snippet lead()}<Avatar name="8 А" />{/snippet}
            {#snippet trail()}<Badge tone="sun">3</Badge>{/snippet}
          </RowLink>
          <RowLink href="/design" title="6Б" sub={t('design.rowSub')}>
            {#snippet lead()}<Avatar name="6 Б" />{/snippet}
          </RowLink>
        </Card>
        <div class="row">
          <MoreMenu
            label={t('common.actions')}
            items={[
              { label: t('common.save'), icon: 'check' },
              { label: t('nav.help'), icon: 'help', href: '/design' },
              { label: t('design.remove'), icon: 'trash', danger: true },
            ]}
          />
        </div>
      </section>

      <section aria-labelledby="d-dialogs">
        <h2 id="d-dialogs">{t('design.dialogs')}</h2>
        <div class="row">
          <Button variant="secondary" onclick={confirmSample}>{t('design.confirm')}</Button>
          <Button variant="secondary" onclick={askSample}>{t('design.ask')}</Button>
          <Button variant="secondary" onclick={() => dialogs.toast(t('design.toastText'))}
            >{t('design.toast')}</Button
          >
          <Button variant="secondary" onclick={() => dialogs.toast(t('common.error'), 'error')}
            >{t('common.error')}</Button
          >
        </div>
        {#if answer}<p aria-live="polite">{answer}</p>{/if}
      </section>

      <section aria-labelledby="d-states">
        <h2 id="d-states">{t('design.states')}</h2>
        <div class="cards">
          <Card><Loading /></Card>
          <Card
            ><Loading
              error={t('common.error')}
              onretry={() => dialogs.toast(t('common.retry'))}
            /></Card
          >
          <Card
            ><EmptyState
              icon="student"
              title={t('design.allClasses')}
              text={t('design.cardMint')}
            /></Card
          >
        </div>
      </section>
    </div>
  {/if}
</AppShell>

<style>
  .sections {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  .swatches {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: var(--space-3);
  }
  .swatches li {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .swatch {
    height: 56px;
    border-radius: var(--radius);
    border: 1px solid var(--c-line);
  }
  code {
    font-size: var(--text-xs);
    color: var(--c-muted);
  }
  .type {
    margin: 0;
    line-height: 1.25;
    color: var(--c-dark);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: var(--space-4);
  }
  .on-dark {
    color: var(--c-on-forest-2);
  }
</style>
