<script lang="ts">
  import {
    MAX_STUDENTS_PER_CLASS,
    parseRoster,
    type ClassSummary,
    type Pics,
    type Student,
  } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { api, ApiError } from '../../lib/api.js';
  import { loadPics } from '../../lib/content.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Modal from '../../lib/ui/Modal.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import StudentList from '../../lib/ui/StudentList.svelte';
  import ClassHeader from './ClassHeader.svelte';

  /**
   * The "Students" tab of a class (S2.2; STAGE7 R3): the children as rows, codes behind an eye,
   * the rare actions behind "⋯", and pasting a list from Excel in a window.
   */

  let { params }: PageProps = $props();
  const classId = $derived(params['id'] ?? '');

  let cls = $state<ClassSummary | null>(null);
  let students = $state<Student[]>([]);
  let pics = $state<Pics>({});
  let error = $state<string | null>(null);
  /** Attendance and average for the school year so far, by child. */
  const stats = new SvelteMap<
    string,
    { present: number; lessons: number; average: number | null }
  >();
  let statsReady = $state(false);
  let showCodes = $state(false);

  // The "Add students" window.
  let adding = $state(false);
  let busy = $state(false);
  let pasted = $state('');
  let addError = $state<string | null>(null);

  /** What the paste holds, shown before anything is sent. */
  const preview = $derived(pasted.trim() ? parseRoster(pasted) : null);
  const room = $derived(MAX_STUDENTS_PER_CLASS - students.length);
  /** Other classes of the same school: where a child can be moved. */
  const targets = $derived(
    cls
      ? (me.value?.classes ?? []).filter((c) => c.id !== cls?.id && c.schoolId === cls?.schoolId)
      : [],
  );

  async function load(): Promise<void> {
    try {
      const [details, p] = await Promise.all([api.classDetails(classId), loadPics()]);
      cls = details.class;
      students = details.students;
      pics = p;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.navigate('/teacher/login', { replace: true });
        return;
      }
      error = e instanceof ApiError && e.status === 404 ? t('class.notFound') : t('common.error');
      return;
    }
    // The numbers beside the names are a courtesy: the list stands without them.
    api.classReport(classId, {}).then(
      (report) => {
        stats.clear();
        for (const s of report.students) stats.set(s.id, s);
        statsReady = true;
      },
      () => undefined,
    );
  }

  function openAdd(): void {
    addError = null;
    adding = true;
  }

  async function addStudents(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!preview || preview.students.length === 0) return;
    busy = true;
    addError = null;
    try {
      const res = await api.addStudents(classId, { students: preview.students });
      students = res.students;
      cls = res.class;
      pasted = '';
      adding = false;
      const added = t('class.add.added', { count: res.added });
      dialogs.toast(
        res.skipped.length > 0
          ? `${added} · ${t('class.add.skipped', { names: res.skipped.join(', ') })}`
          : added,
      );
    } catch (e) {
      addError =
        e instanceof ApiError && e.code === 'class_full'
          ? t('class.full', { limit: MAX_STUDENTS_PER_CLASS })
          : t('common.error');
    } finally {
      busy = false;
    }
  }

  async function rename(student: Student, lastName: string, firstName: string): Promise<void> {
    const details = await api.updateStudent(student.id, { lastName, firstName });
    students = details.students;
    cls = details.class;
  }

  async function remove(student: Student): Promise<void> {
    const details = await api.removeStudent(student.id);
    students = details.students;
    cls = details.class;
    dialogs.toast(t('class.removed', { name: `${student.lastName} ${student.firstName}` }));
  }

  async function move(student: Student, to: string): Promise<void> {
    const res = await api.moveStudent(student.id, to);
    students = res.students;
    cls = res.class;
    const name = `${student.lastName} ${student.firstName}`;
    const where = targets.find((c) => c.id === to)?.name ?? '';
    dialogs.toast(
      res.codeChanged
        ? t('class.move.doneNewCode', { name, class: where })
        : t('class.move.done', { name, class: where }),
    );
    // Both classes changed size: the menu's class list asks again.
    void me.load(true);
  }

  onMount(() => void load());
</script>

<AppShell>
  {#if error && !cls}
    <Notice kind="error">{error}</Notice>
  {:else if !cls}
    <p aria-busy="true" class="muted">{t('common.loading')}</p>
  {:else}
    <ClassHeader {classId} {cls} tab="students" onchanged={() => void load()}>
      {#snippet actions()}
        <Button onclick={openAdd}><Icon name="plus" />{t('class.add.title')}</Button>
      {/snippet}
    </ClassHeader>

    {#if students.length === 0}
      <EmptyState icon="student" title={t('class.noStudents')} text={t('class.noStudents.hint')}>
        <Button variant="secondary" onclick={openAdd}>{t('class.add.title')}</Button>
      </EmptyState>
    {:else}
      <div class="bar">
        <p class="muted small">{t('class.codes.hint')}</p>
        <Button
          variant="secondary"
          size="sm"
          aria-pressed={showCodes}
          data-show-codes
          onclick={() => (showCodes = !showCodes)}
        >
          <Icon name={showCodes ? 'eye-off' : 'eye'} size={18} />
          {showCodes ? t('class.codes.hideAll') : t('class.codes.showAll')}
        </Button>
      </div>
      <StudentList
        {students}
        {pics}
        stats={statsReady ? stats : null}
        {showCodes}
        {targets}
        onChange={(u: Student) => (students = students.map((s) => (s.id === u.id ? u : s)))}
        onRename={rename}
        onRemove={remove}
        onMove={move}
      />
    {/if}
  {/if}
</AppShell>

<Modal bind:open={adding} title={t('class.add.title')} width={560}>
  <form class="add" onsubmit={addStudents}>
    <p class="muted small">{t('class.add.hint')}</p>
    <!-- svelte-ignore a11y_autofocus -->
    <textarea
      class="paste"
      bind:value={pasted}
      rows="8"
      placeholder={t('class.add.placeholder')}
      aria-label={t('class.add.title')}
      autofocus
    ></textarea>
    {#if preview}
      <p class="count">
        <Icon name="check" size={16} />
        {t('class.add.found', { count: preview.students.length })}
      </p>
      {#if room < preview.students.length}
        <Notice kind="warn">{t('class.add.tooMany', { room })}</Notice>
      {/if}
      {#if preview.problems.length > 0}
        <ul class="problems">
          {#each preview.problems as p (p.line)}
            <li>
              <b>{t('class.add.line', { line: p.line })}</b>
              «{p.text}» — {t(`class.add.problem.${p.reason}`)}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
    {#if addError}<Notice kind="error">{addError}</Notice>{/if}
    <div class="actions">
      <Button variant="ghost" onclick={() => (adding = false)}>{t('common.cancel')}</Button>
      <Button type="submit" disabled={busy || !preview || preview.students.length === 0}>
        {t('class.add.submit')}
      </Button>
    </div>
  </form>
</Modal>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
  }
  .bar p {
    margin: 0;
  }
  .add {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .add p {
    margin: 0;
  }
  .paste {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    font: inherit;
    line-height: var(--leading-normal);
    resize: vertical;
  }
  .count {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: 600;
    color: var(--c-ok);
  }
  .problems {
    margin: 0;
    padding-left: var(--space-4);
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
