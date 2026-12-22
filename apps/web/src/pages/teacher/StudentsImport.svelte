<script lang="ts">
  import {
    classKey,
    compareClassNames,
    parseStudentTable,
    MAX_IMPORT_STUDENTS,
    MAX_STUDENTS_PER_CLASS,
    type ParsedTables,
    type StudentImportResult,
  } from '@sinf/shared';
  import { api, ApiError } from '../../lib/api.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import Field from '../../lib/ui/Field.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';

  /**
   * Students from Excel (fix_bug F8, ADR-032): a table with the class, the surname and the first
   * name — the whole school at once. The page shows what it understood, class by class, the new
   * classes marked, and the rows it could not read; one button adds them all.
   */
  let { params: _params }: PageProps = $props();

  let tables = $state<ParsedTables['tables']>([]);
  let tableIndex = $state(0);
  let schoolId = $state<string | null>(null);
  let reading = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const schools = $derived(me.value?.schools ?? []);
  $effect(() => {
    if (schoolId === null && schools[0]) schoolId = schools[0].id;
  });

  const parsed = $derived<StudentImportResult>(parseStudentTable(tables[tableIndex]?.rows ?? []));
  /** The classes there now, of the chosen school or the personal ones. */
  const existing = $derived(
    new Map(
      (me.value?.classes ?? [])
        .filter((c) => (schools.length > 0 ? c.schoolId === schoolId : c.schoolId === null))
        .map((c) => [classKey(c.name), c]),
    ),
  );
  const groups = $derived.by(() => {
    const out: { key: string; name: string; count: number; isNew: boolean; full: boolean }[] = [];
    for (const row of parsed.rows) {
      const key = classKey(row.className);
      let group = out.find((g) => g.key === key);
      if (!group) {
        const there = existing.get(key);
        group = { key, name: there?.name ?? row.className, count: 0, isNew: !there, full: false };
        out.push(group);
      }
      group.count += 1;
      group.full = (existing.get(key)?.studentCount ?? 0) + group.count > MAX_STUDENTS_PER_CLASS;
    }
    return out.sort((a, b) => compareClassNames(a.name, b.name));
  });
  const tooMany = $derived(parsed.rows.length > MAX_IMPORT_STUDENTS);

  async function read(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = null;
    tables = [];
    if (!/\.(xlsx|docx)$/i.test(file.name)) {
      error = t('import.error.type');
      return;
    }
    reading = true;
    try {
      const result = await api.parseTables(file, file.name);
      if (result.tables.length === 0) {
        error = t('import.error.noTable');
        return;
      }
      tables = result.tables;
      tableIndex = tables.reduce(
        (best, table, i) => (table.rows.length > (tables[best]?.rows.length ?? 0) ? i : best),
        0,
      );
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'file_old_or_protected'
          ? t('ktp.error.old')
          : t('import.error.unreadable');
    } finally {
      reading = false;
    }
  }

  async function submit(): Promise<void> {
    if (parsed.rows.length === 0 || tooMany) return;
    busy = true;
    error = null;
    try {
      const done = await api.importStudents({
        rows: parsed.rows.map(({ className, lastName, firstName }) => ({
          className,
          lastName,
          firstName,
        })),
        ...(schools.length > 1 && schoolId ? { schoolId } : {}),
      });
      await me.load(true);
      dialogs.toast(
        t('import.done', { count: done.added, classes: done.createdClasses.length }),
        'ok',
      );
      if (done.skipped.length > 0) {
        dialogs.toast(t('import.skipped', { count: done.skipped.length }), 'info');
      }
      router.navigate('/teacher/classes');
    } catch (e) {
      error =
        licenseError(e) ??
        (e instanceof ApiError && e.code === 'class_full'
          ? t('import.error.full', {
              name: String(e.details?.['name'] ?? ''),
              limit: MAX_STUDENTS_PER_CLASS,
            })
          : e instanceof Error
            ? e.message
            : t('common.error'));
    } finally {
      busy = false;
    }
  }
</script>

<AppShell>
  <PageHeader
    crumbs={[{ href: '/teacher/classes', label: t('classes.title') }, { label: t('import.title') }]}
    title={t('import.title')}
    subtitle={t('import.subtitle')}
  />

  <div class="page" data-students-import>
    <Card>
      <div class="pick">
        {#if schools.length > 1}
          <Field label={t('class.create.school')}>
            <select bind:value={schoolId}>
              {#each schools as school (school.id)}
                <option value={school.id}>{school.name}</option>
              {/each}
            </select>
          </Field>
        {/if}
        <Field label={t('import.file')} hint={t('import.fileHint')}>
          <input
            type="file"
            accept=".xlsx,.docx"
            onchange={read}
            disabled={reading}
            data-field="students-file"
          />
        </Field>
      </div>
      <p class="muted small">
        {t('import.templateHint')}
        <a href={api.studentsTemplateUrl(i18n.locale)} download data-students-template
          >{t('import.template')}</a
        >
      </p>
      {#if tables.length > 1}
        <Field label={t('ktp.table')}>
          <select bind:value={tableIndex}>
            {#each tables as table, i (i)}
              <option value={i}>{table.name} ({t('ktp.rows', { count: table.rows.length })})</option
              >
            {/each}
          </select>
        </Field>
      {/if}
      {#if reading}<p class="muted">{t('common.loading')}</p>{/if}
      {#if error}<Notice kind="error">{error}</Notice>{/if}
    </Card>

    {#if tables.length > 0}
      <Card>
        <h2>{t('import.preview', { count: parsed.rows.length })}</h2>
        {#if groups.length === 0}
          <p class="muted">{t('import.nothing')}</p>
        {:else}
          <ul class="groups">
            {#each groups as g (g.key)}
              <li data-import-class={g.name} class:full={g.full}>
                <b>{g.name}</b>
                <span>{t('teacher.students', { count: g.count })}</span>
                {#if g.isNew}<span class="tag">{t('import.newClass')}</span>{/if}
                {#if g.full}<span class="warn"
                    >{t('import.tooFull', { limit: MAX_STUDENTS_PER_CLASS })}</span
                  >{/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if parsed.problems.length > 0}
          <details class="problems" data-import-problems>
            <summary>{t('import.problems', { count: parsed.problems.length })}</summary>
            <ul>
              {#each parsed.problems as p (p.line)}
                <li>
                  <span class="muted">{t('import.line', { line: p.line })}</span>
                  {p.text} — {t(`import.reason.${p.reason}`)}
                </li>
              {/each}
            </ul>
          </details>
        {/if}
        {#if tooMany}<Notice kind="error"
            >{t('import.tooMany', { limit: MAX_IMPORT_STUDENTS })}</Notice
          >{/if}
        <div class="actions">
          <Button
            disabled={busy || parsed.rows.length === 0 || tooMany || groups.some((g) => g.full)}
            onclick={() => void submit()}
            data-import-submit
          >
            {t('import.submit', { count: parsed.rows.length })}
          </Button>
        </div>
      </Card>
    {/if}
  </div>
</AppShell>

<style>
  .page {
    display: grid;
    gap: var(--space-4);
  }
  .pick {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: var(--space-3);
  }
  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
  }
  .groups {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .groups li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
  }
  .groups li.full {
    border-color: var(--c-danger);
  }
  .tag {
    padding: 2px 10px;
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .warn {
    color: var(--c-danger);
    font-size: var(--text-sm);
  }
  .problems {
    margin-top: var(--space-3);
  }
  .problems summary {
    cursor: pointer;
    font-weight: 600;
  }
  .problems ul {
    margin: var(--space-2) 0 0;
    padding-left: var(--space-4);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    margin-top: var(--space-4);
  }
  .muted {
    color: var(--c-muted);
  }
  .small {
    font-size: var(--text-sm);
  }
</style>
