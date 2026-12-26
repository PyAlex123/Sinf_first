<script lang="ts">
  import { parallelOf, type ClassSummary } from '@sinf/shared';
  import type { Snippet } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { router } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import Field from '../../lib/ui/Field.svelte';
  import Modal from '../../lib/ui/Modal.svelte';
  import MoreMenu from '../../lib/ui/MoreMenu.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import Tabs from '../../lib/ui/Tabs.svelte';

  /**
   * The top of every page of one class (STAGE7 R3): the way back to "My classes", the class, and
   * its tabs — Students · Seating · Journal · Programme · Report, each an address of its own. The
   * seating tab is only on the classroom's teacher computer, where the seating lives (H8). Printing
   * the cards and collecting the works are rare, so they wait behind "⋯" — and so do renaming and
   * deleting the class (fix_bug F7, ADR-032), which only the website does: a school computer's
   * classes come from it.
   */
  let {
    classId,
    tab,
    cls = null,
    title,
    subtitle,
    actions: pageActions,
    filters: pageFilters,
    onchanged,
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
    /** After a rename: the page reloads its own copy of the class. */
    onchanged?: () => void;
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

  let editing = $state(false);
  let newName = $state('');
  let newGrade = $state(1);
  let busy = $state(false);
  let editError = $state<string | null>(null);

  function openEdit(): void {
    newName = known?.name ?? '';
    newGrade = known?.grade ?? 1;
    editError = null;
    editing = true;
  }

  /** A new name that starts with a parallel moves the class to it: "5А" → "6А" is grade 6. */
  function nameInput(): void {
    const g = parallelOf(newName);
    if (g) newGrade = g;
  }

  async function saveEdit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!newName.trim()) return;
    busy = true;
    editError = null;
    try {
      await api.updateClass(classId, { name: newName.trim(), grade: newGrade });
      await me.load(true);
      editing = false;
      dialogs.toast(t('class.edit.saved'), 'ok');
      onchanged?.();
    } catch (e) {
      editError =
        e instanceof ApiError && e.code === 'class_exists'
          ? t('class.edit.exists')
          : e instanceof Error
            ? e.message
            : t('common.error');
    } finally {
      busy = false;
    }
  }

  async function remove(): Promise<void> {
    const sure = await dialogs.confirm({
      title: t('class.delete.title', { name }),
      text: t('class.delete.text'),
      confirm: t('class.delete.confirm'),
      danger: true,
    });
    if (!sure) return;
    try {
      await api.deleteClass(classId);
      await me.load(true);
      dialogs.toast(t('class.delete.done', { name }), 'ok');
      router.navigate('/teacher/classes');
    } catch (e) {
      dialogs.toast(
        e instanceof ApiError && e.code === 'class_in_lesson'
          ? t('class.delete.inLesson')
          : e instanceof Error
            ? e.message
            : t('common.error'),
        'error',
      );
    }
  }

  const editable = $derived(!!known && !me.value?.classroom);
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
        ...(editable
          ? [
              { label: t('class.edit.open'), onclick: openEdit },
              { label: t('class.delete.open'), onclick: () => void remove(), danger: true },
            ]
          : []),
      ]}
    />
  {/snippet}
  {#snippet filters()}
    <div class="tabs"><Tabs label={t('class.tabs', { name })} selected={tab} {tabs} /></div>
    {#if pageFilters}{@render pageFilters()}{/if}
  {/snippet}
</PageHeader>

<Modal bind:open={editing} title={t('class.edit.title', { name })}>
  <form class="form" onsubmit={saveEdit} data-class-edit>
    <Field label={t('class.create.name')}>
      <input bind:value={newName} oninput={nameInput} required maxlength="20" />
    </Field>
    <Field label={t('class.create.grade')}>
      <select bind:value={newGrade}>
        {#each Array.from({ length: 11 }, (_, i) => i + 1) as g (g)}
          <option value={g}>{g}</option>
        {/each}
      </select>
    </Field>
    {#if editError}<Notice kind="error">{editError}</Notice>{/if}
    <div class="actions">
      <Button variant="ghost" onclick={() => (editing = false)}>{t('common.cancel')}</Button>
      <Button type="submit" disabled={busy}>{t('class.edit.save')}</Button>
    </div>
  </form>
</Modal>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  /* The tabs take the whole line under the title; a page's own filters follow below them. */
  .tabs {
    flex: 1 1 100%;
    min-width: 0;
  }
</style>
