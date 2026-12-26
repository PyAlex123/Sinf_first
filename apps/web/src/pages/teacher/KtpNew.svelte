<script lang="ts">
  import {
    academicYearOf,
    calendarBreaks,
    ktpDateText,
    ktpSchedule,
    ktpTopicLines,
    KTP_WEEKDAYS,
    MAX_KTP_ROWS,
    type ClassSummary,
    type CreateKtp,
    type KtpBreak,
    type ProgramLesson,
    type ProgramSummary,
  } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { roman, weekdayShort } from '../../lib/format.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Field from '../../lib/ui/Field.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import Tabs from '../../lib/ui/Tabs.svelte';

  /**
   * A KTP made here, without a file (fix_bug F3, F4): the topics typed or pasted as a list, or the
   * lessons of a programme, already linked; the dates put on the chosen days of the week around the
   * holidays. The teacher sees every row before it is saved, and changes it later on the plan's page.
   */
  let { params: _params, query }: PageProps = $props();

  type Source = 'topics' | 'program';
  let source = $state<Source>('topics');
  let classes = $state<ClassSummary[]>([]);
  let classId = $state('');
  let title = $state('');
  let topicsText = $state('');
  let programs = $state<ProgramSummary[]>([]);
  let programId = $state('');
  let programLessons = $state<ProgramLesson[]>([]);
  /** The class's own programme, read with the class: it may be a colleague's. */
  let classProgram = $state<{ id: string; items: ProgramLesson[] } | null>(null);
  let start = $state(new Date().toISOString().slice(0, 10));
  let weekdays = $state<number[]>([]);
  let hours = $state('1');
  let breaks = $state<KtpBreak[]>([]);
  /**
   * The holidays came from the calendar of the class's school (stage 11, ADR-033) and the teacher
   * has not changed them: another class or year brings its own.
   */
  let breaksFrom = $state<'calendar' | 'hand' | null>(null);

  async function loadBreaks(): Promise<void> {
    if (!classId || breaksFrom === 'hand' || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return;
    try {
      const got = await api.classCalendar(classId, academicYearOf(start));
      // Only a calendar somebody saved: the usual dates are a guess, not this school's holidays.
      if (got.source === 'default') {
        if (breaksFrom === 'calendar') breaks = [];
        breaksFrom = null;
        return;
      }
      breaks = calendarBreaks(got.calendar);
      breaksFrom = 'calendar';
    } catch {
      // Without the calendar the teacher types the holidays, as before.
    }
  }

  $effect(() => {
    // Another class, or a first lesson in another school year: that calendar's holidays.
    void [classId, start.slice(0, 7)];
    void loadBreaks();
  });
  let saving = $state(false);
  let error = $state<string | null>(null);

  /** Monday 14 December 2026, and the days after it: names of the week's days in any language. */
  const dayName = (n: number): string =>
    weekdayShort(`2026-12-${String(13 + n).padStart(2, '0')}`, i18n.locale);

  const topics = $derived(
    source === 'topics'
      ? ktpTopicLines(topicsText).map((topic) => ({ topic, lessonId: null, note: '' }))
      : programLessons.map((l) => ({
          topic: l.title,
          lessonId: l.missing ? null : l.lessonId,
          note: t('programs.quarter', { n: roman(l.quarter) }),
        })),
  );
  const dates = $derived(ktpSchedule(start, weekdays, topics.length, breaks));
  const hoursValue = $derived(
    hours.trim() === '' ? null : Math.min(20, Math.max(0, Number(hours.replace(',', '.')) || 0)),
  );
  const rows = $derived<CreateKtp['rows']>(
    topics.slice(0, MAX_KTP_ROWS).map((item, i) => ({
      number: String(i + 1),
      topic: item.topic,
      hours: hoursValue,
      weekOrDate: dates[i] ? ktpDateText(dates[i]) : '',
      note: item.note,
      lessonId: item.lessonId,
    })),
  );
  /** The last lesson falls after 31 May: the year has fewer lesson days than topics. */
  const late = $derived((dates.at(-1) ?? '') > `${Number(start.slice(0, 4)) + 1}-05-31`);

  function toggleDay(day: number): void {
    weekdays = weekdays.includes(day)
      ? weekdays.filter((d) => d !== day)
      : [...weekdays, day].sort();
  }

  async function loadClassProgram(): Promise<void> {
    classProgram = null;
    if (!classId) return;
    try {
      const got = await api.classProgram(classId);
      if (got.program) classProgram = { id: got.program.id, items: got.items };
    } catch {
      // No programme for this class: the teacher picks one of their own.
    }
    if (classProgram) programId = classProgram.id;
    else if (!programs.some((p) => p.id === programId)) programId = programs[0]?.id ?? '';
    await loadProgram();
  }

  async function loadProgram(): Promise<void> {
    programLessons = [];
    if (!programId) return;
    if (classProgram?.id === programId) {
      programLessons = classProgram.items;
      return;
    }
    try {
      programLessons = (await api.program(programId)).items;
    } catch {
      error = t('common.error');
    }
  }

  async function save(): Promise<void> {
    if (!classId || rows.length === 0) return;
    saving = true;
    error = null;
    try {
      const plan = await api.createKtp({
        classId,
        title: title.trim() || t('ktp.defaultTitle'),
        sourceFile: '',
        rows,
      });
      router.navigate(`/teacher/ktp/${plan.id}`, { replace: true });
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'edit_on_platform'
          ? t('ktp.onPlatform')
          : t('common.error');
    } finally {
      saving = false;
    }
  }

  onMount(async () => {
    try {
      const me = await api.me();
      classes = me.classes;
      if (query.get('from') === 'program') source = 'program';
      const wanted = query.get('class');
      classId = classes.find((c) => c.id === wanted)?.id ?? classes[0]?.id ?? '';
      programs = (await api.programs('mine')).programs;
      await loadClassProgram();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        router.navigate('/teacher/login', { replace: true });
      else error = t('common.error');
    }
  });

  const programChoices = $derived(
    classProgram && !programs.some((p) => p.id === classProgram?.id)
      ? [{ id: classProgram.id, title: t('ktp.new.classProgram') }, ...programs]
      : programs,
  );
</script>

<AppShell>
  <PageHeader
    crumbs={[{ href: '/teacher/ktp', label: t('ktp.title') }, { label: t('ktp.new') }]}
    title={t('ktp.new')}
    subtitle={t('ktp.new.hint')}
  />
  {#if error}<Notice kind="error">{error}</Notice>{/if}

  <Card>
    <div class="grid">
      <Field label={t('ktp.class')}>
        <select
          bind:value={classId}
          onchange={() => void loadClassProgram()}
          data-field="ktp-class"
        >
          {#each classes as c (c.id)}
            <option value={c.id}>{c.name}</option>
          {/each}
        </select>
      </Field>
      <Field label={t('ktp.name')}>
        <input
          bind:value={title}
          maxlength="120"
          placeholder={t('ktp.defaultTitle')}
          data-field="ktp-title"
        />
      </Field>
    </div>
  </Card>

  <Card>
    <h2>{t('ktp.new.topics')}</h2>
    <Tabs
      variant="segment"
      label={t('ktp.new.topics')}
      selected={source}
      onselect={(id) => (source = id as Source)}
      tabs={[
        { id: 'topics', label: t('ktp.new.fromTopics') },
        { id: 'program', label: t('ktp.new.fromProgram') },
      ]}
    />
    {#if source === 'topics'}
      <Field label={t('ktp.new.list')} hint={t('ktp.new.listHint')}>
        <textarea rows="10" bind:value={topicsText} data-field="ktp-topics"></textarea>
      </Field>
    {:else if programChoices.length === 0}
      <Notice>
        {t('ktp.new.noPrograms')}
        <a href="/teacher/lessons">{t('ktp.new.toPrograms')}</a>
      </Notice>
    {:else}
      <Field label={t('ktp.new.program')} hint={t('ktp.new.programHint')}>
        <select bind:value={programId} onchange={() => void loadProgram()} data-field="ktp-program">
          {#each programChoices as p (p.id)}
            <option value={p.id}>{p.title}</option>
          {/each}
        </select>
      </Field>
    {/if}
  </Card>

  <Card>
    <h2>{t('ktp.new.dates')}</h2>
    <div class="grid">
      <Field label={t('ktp.new.start')}>
        <input type="date" bind:value={start} data-field="ktp-start" />
      </Field>
      <Field label={t('ktp.new.hours')}>
        <input bind:value={hours} inputmode="decimal" maxlength="4" class="short" />
      </Field>
    </div>
    <div class="days" role="group" aria-label={t('ktp.new.days')}>
      <span class="label">{t('ktp.new.days')}</span>
      {#each KTP_WEEKDAYS as day (day)}
        <button
          type="button"
          class:on={weekdays.includes(day)}
          aria-pressed={weekdays.includes(day)}
          onclick={() => toggleDay(day)}
          data-day={day}>{dayName(day)}</button
        >
      {/each}
    </div>
    {#if weekdays.length === 0}
      <p class="muted small">{t('ktp.new.noDays')}</p>
    {/if}
    <div class="breaks">
      <span class="label">{t('ktp.new.breaks')}</span>
      {#each breaks as item, i (i)}
        <span class="break" data-break={i}>
          <input
            type="date"
            bind:value={item.from}
            aria-label={t('ktp.new.breakFrom')}
            onchange={() => (breaksFrom = 'hand')}
          />
          —
          <input
            type="date"
            bind:value={item.to}
            aria-label={t('ktp.new.breakTo')}
            onchange={() => (breaksFrom = 'hand')}
          />
          <button
            type="button"
            class="x"
            aria-label={t('own.delete')}
            onclick={() => {
              breaks = breaks.filter((_, j) => j !== i);
              breaksFrom = 'hand';
            }}>×</button
          >
        </span>
      {/each}
      <Button
        size="sm"
        variant="ghost"
        onclick={() => {
          breaks = [...breaks, { from: start, to: start }];
          breaksFrom = 'hand';
        }}
        data-add-break>{t('ktp.new.addBreak')}</Button
      >
      {#if breaksFrom === 'calendar'}
        <p class="muted small" data-breaks-from-calendar>{t('ktpNew.fromCalendar')}</p>
      {/if}
    </div>
  </Card>

  <Card>
    <div class="summary">
      <h2>{t('ktp.preview')}</h2>
      <span class="muted" data-summary>{t('ktp.willSave', { count: rows.length })}</span>
    </div>
    {#if topics.length > MAX_KTP_ROWS}
      <Notice kind="warn">{t('ktp.tooMany', { max: MAX_KTP_ROWS })}</Notice>
    {/if}
    {#if late}
      <Notice kind="warn">{t('ktp.new.late')}</Notice>
    {/if}
    {#if rows.length === 0}
      <p class="muted">{t('ktp.new.empty')}</p>
    {:else}
      <div class="wrap">
        <table>
          <thead>
            <tr>
              <th>{t('ktp.field.number')}</th>
              <th>{t('ktp.field.weekOrDate')}</th>
              <th>{t('ktp.field.topic')}</th>
              <th>{t('ktp.field.note')}</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as row (row.number)}
              <tr data-preview={row.number}>
                <td>{row.number}</td>
                <td class="nowrap">{row.weekOrDate}</td>
                <td>
                  {row.topic}
                  {#if row.lessonId}<span class="linked">· {t('ktp.new.linked')}</span>{/if}
                </td>
                <td class="muted">{row.note}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    <div class="actions">
      <Button onclick={save} disabled={saving || rows.length === 0 || !classId} data-create>
        {t('ktp.new.create', { count: rows.length })}
      </Button>
    </div>
  </Card>
</AppShell>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: var(--space-3);
  }
  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
  }
  textarea {
    width: 100%;
    font: inherit;
    resize: vertical;
  }
  .short {
    max-width: 6em;
  }
  .label {
    font-weight: 600;
    color: var(--c-dark);
    margin-right: var(--space-2);
  }
  .days,
  .breaks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }
  .days button {
    min-width: var(--control);
    height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-pill);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    cursor: pointer;
  }
  .days button.on {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  .break {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
  .x {
    border: 0;
    background: none;
    color: var(--c-muted);
    cursor: pointer;
    font-size: var(--text-lg);
    line-height: 1;
  }
  .summary {
    display: flex;
    gap: var(--space-3);
    align-items: baseline;
    flex-wrap: wrap;
  }
  .wrap {
    overflow-x: auto;
    max-height: 60vh;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }
  th,
  td {
    text-align: left;
    padding: var(--space-1) var(--space-2);
    border-bottom: 1px solid var(--c-line);
    vertical-align: top;
  }
  th {
    position: sticky;
    top: 0;
    background: var(--c-surface);
  }
  .nowrap {
    white-space: nowrap;
  }
  .linked {
    color: var(--c-accent-strong);
  }
  .actions {
    margin-top: var(--space-3);
    display: flex;
    justify-content: flex-end;
  }
  .muted {
    color: var(--c-muted);
  }
  .small {
    font-size: var(--text-sm);
  }
</style>
