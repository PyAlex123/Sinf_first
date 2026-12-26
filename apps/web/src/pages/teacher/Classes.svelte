<script lang="ts">
  import { compareClassNames, parallelOf, type ClassOverview } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import type { PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Chips from '../../lib/ui/Chips.svelte';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Loading from '../../lib/ui/Loading.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import ClassRows from './ClassRows.svelte';
  import CreateClass from './CreateClass.svelte';

  /**
   * "My classes" (STAGE7 R2, ADR-027): every class the teacher sees, by grade — its programme, next
   * lesson, progress, average and eMaktab deadline. A row opens the class.
   *
   * fix_bug F7 (ADR-032): the classes stand in groups by parallel, "2А" before "10А"; names without
   * a number ("Кружок") last, under "Другие".
   */
  let { params: _params }: PageProps = $props();

  let classes = $state<ClassOverview[] | null>(null);
  let error = $state<string | null>(null);
  let grade = $state('all');
  let creating = $state(false);

  const year = $derived(me.value?.classes[0]?.academicYear ?? null);
  const pupils = $derived((classes ?? []).reduce((sum, c) => sum + c.studentCount, 0));
  const grades = $derived.by(() => {
    // A temporary tally built inside a derived; not reactive state itself.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const counts = new Map<number, number>();
    for (const c of classes ?? []) counts.set(c.grade, (counts.get(c.grade) ?? 0) + 1);
    return [...counts.entries()].sort(([a], [b]) => a - b);
  });
  const shown = $derived(
    grade === 'all' ? (classes ?? []) : (classes ?? []).filter((c) => String(c.grade) === grade),
  );
  /** The parallels in order, then "Другие"; within a group, classes in their natural order. */
  const groups = $derived.by(() => {
    const sorted = [...shown].sort((a, b) => compareClassNames(a.name, b.name));
    const out: { key: string; title: string; classes: ClassOverview[] }[] = [];
    for (const g of [...new Set(sorted.map((c) => c.grade))].sort((a, b) => a - b)) {
      const list = sorted.filter((c) => c.grade === g && parallelOf(c.name) !== null);
      if (list.length > 0)
        out.push({ key: String(g), title: t('classes.parallel', { grade: g }), classes: list });
    }
    const other = sorted.filter((c) => parallelOf(c.name) === null);
    if (other.length > 0) out.push({ key: 'other', title: t('classes.other'), classes: other });
    return out;
  });

  async function load(): Promise<void> {
    error = null;
    try {
      classes = (await api.classesOverview()).classes;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      error = e instanceof Error ? e.message : t('common.error');
    }
  }

  onMount(() => {
    void me.load().catch(() => {});
    void load();
  });
</script>

<AppShell>
  <PageHeader
    eyebrow={year ? t('classes.year', { year }) : undefined}
    title={t('classes.title')}
    subtitle={classes
      ? `${t('classes.count', { count: classes.length })} · ${t('teacher.students', { count: pupils })}`
      : undefined}
  >
    {#snippet actions()}
      {#if !me.value?.classroom}
        <Button variant="secondary" href="/teacher/classes/import" data-students-import-link
          >{t('import.open')}</Button
        >
      {/if}
      <Button onclick={() => (creating = true)}><Icon name="plus" />{t('class.create.open')}</Button
      >
    {/snippet}
    {#snippet filters()}
      {#if grades.length > 1}
        <Chips
          label={t('class.create.grade')}
          selected={grade}
          onselect={(id: string) => (grade = id)}
          items={[
            { id: 'all', label: t('classes.all'), count: classes?.length ?? 0 },
            ...grades.map(([g, n]) => ({
              id: String(g),
              label: t('classes.grade', { grade: g }),
              count: n,
            })),
          ]}
        />
      {/if}
    {/snippet}
  </PageHeader>

  {#if error || !classes}
    <Loading {error} onretry={load} />
  {:else if classes.length === 0}
    <Card>
      <EmptyState icon="student" title={t('teacher.noClasses')} text={t('dash.noClasses.hint')} />
    </Card>
  {:else}
    <div class="groups">
      {#each groups as group (group.key)}
        <section data-parallel={group.key}>
          {#if groups.length > 1}<h2>{group.title}</h2>{/if}
          <Card>
            <ClassRows classes={group.classes} full />
          </Card>
        </section>
      {/each}
    </div>
  {/if}
</AppShell>

<CreateClass
  bind:open={creating}
  grade={grade === 'all' ? 1 : Number(grade)}
  oncreated={() => void load()}
/>

<style>
  .groups {
    display: grid;
    gap: var(--space-5);
  }
  .groups h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-lg);
    color: var(--c-muted);
  }
</style>
