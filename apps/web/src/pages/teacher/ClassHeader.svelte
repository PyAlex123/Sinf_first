<script lang="ts">
  import type { ClassSummary } from '@sinf/shared';
  import type { Snippet } from 'svelte';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import MoreMenu from '../../lib/ui/MoreMenu.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import Tabs from '../../lib/ui/Tabs.svelte';

  /**
   * The top of every page of one class (STAGE7 R3): the way back to "My classes", the class, and
   * its tabs — Students · Seating · Journal · Programme · Report, each an address of its own. The
   * seating tab is only on the classroom's teacher computer, where the seating lives (H8). Printing
   * the cards and collecting the works are rare, so they wait behind "⋯".
   */
  let {
    classId,
    tab,
    cls = null,
    title,
    subtitle,
    actions: pageActions,
    filters: pageFilters,
  }: {
    classId: string;
    tab: 'students' | 'seats' | 'journal' | 'program' | 'report';
    /** The page's own fresh copy (after adding students); else the one the menu already has. */
    cls?: ClassSummary | null;
    /** The page's own title ("Journal 1A"); "Class 1A" without it. */
    title?: string | undefined;
    subtitle?: string | undefined;
    actions?: Snippet;
    filters?: Snippet;
  } = $props();

  const known = $derived(cls ?? me.value?.classes.find((c) => c.id === classId) ?? null);
  const name = $derived(known?.name ?? '…');
  const base = $derived(`/teacher/class/${encodeURIComponent(classId)}`);
  const tabs = $derived([
    {
      id: 'students',
      label: t('class.tab.students'),
      href: base,
      ...(known ? { count: known.studentCount } : {}),
    },
    ...(me.value?.classroom
      ? [{ id: 'seats', label: t('class.tab.seats'), href: `${base}/seats` }]
      : []),
    {
      id: 'journal',
      label: t('class.tab.journal'),
      href: `/teacher/journal/${encodeURIComponent(classId)}`,
    },
    { id: 'program', label: t('class.tab.program'), href: `${base}/program` },
    { id: 'report', label: t('class.tab.report'), href: `${base}/report` },
  ]);
</script>

<PageHeader
  crumbs={[{ href: '/teacher/classes', label: t('classes.title') }, { label: name }]}
  title={title ?? t('teacher.class', { name })}
  subtitle={subtitle ??
    (known
      ? `${t('teacher.students', { count: known.studentCount })} · ${
          known.schoolName ?? t('class.personal')
        }`
      : undefined)}
>
  {#snippet actions()}
    {#if pageActions}{@render pageActions()}{/if}
    <MoreMenu
      label={t('class.more', { name })}
      items={[
        { label: t('teacher.cards'), icon: 'print', href: `${base}/cards` },
        // "Собрать работы" (H12): every child's folder in one ZIP, a folder per child.
        {
          label: t('files.collect'),
          icon: 'download',
          href: `/api/classes/${encodeURIComponent(classId)}/works.zip`,
          download: true,
        },
      ]}
    />
  {/snippet}
  {#snippet filters()}
    <div class="tabs"><Tabs label={t('class.tabs', { name })} selected={tab} {tabs} /></div>
    {#if pageFilters}{@render pageFilters()}{/if}
  {/snippet}
</PageHeader>

<style>
  /* The tabs take the whole line under the title; a page's own filters follow below them. */
  .tabs {
    flex: 1 1 100%;
    min-width: 0;
  }
</style>
