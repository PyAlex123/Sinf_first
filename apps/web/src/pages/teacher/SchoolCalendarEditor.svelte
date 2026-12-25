<script lang="ts">
  import {
    academicYearOf,
    addDays,
    daysBetween,
    defaultCalendar,
    SchoolCalendarSchema,
    type AcademicYear,
    type SchoolCalendar,
  } from '@sinf/shared';
  import { api, ApiError } from '../../lib/api.js';
  import { i18n, localeTag, t } from '../../lib/i18n/index.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Chips from '../../lib/ui/Chips.svelte';
  import Notice from '../../lib/ui/Notice.svelte';

  /**
   * The school year's calendar (stage 11, Y1; ADR-033): four quarters and the days without lessons.
   * A school's is set by its administrator and read by its teachers; without `schoolId` it is the
   * teacher's own, for classes that have no school. The dates of a year's plan are counted from it.
   */
  let {
    schoolId = null,
    onsaved,
  }: { schoolId?: string | null; onsaved?: (calendar: SchoolCalendar) => void } = $props();

  const ROMAN = ['I', 'II', 'III', 'IV'] as const;
  const thisYear = academicYearOf(new Date().toISOString().slice(0, 10));
  const nextYear: AcademicYear = `${Number(thisYear.slice(0, 4)) + 1}-${Number(thisYear.slice(0, 4)) + 2}`;

  let year = $state<AcademicYear>(thisYear);
  let draft = $state<SchoolCalendar | null>(null);
  /** Somebody has saved this year's calendar; until then the usual dates are shown. */
  let stored = $state(false);
  let editable = $state(false);
  let busy = $state(false);
  let done = $state(false);
  let error = $state<string | null>(null);

  const years = $derived([thisYear, nextYear].map((y) => ({ id: y, label: y.replace('-', '–') })));
  const check = $derived(draft ? SchoolCalendarSchema.safeParse(draft) : null);
  const problem = $derived(
    check && !check.success
      ? t(
          check.error.issues[0]?.path[0] === 'daysOff'
            ? 'schoolCal.problem.daysOff'
            : 'schoolCal.problem.quarters',
        )
      : null,
  );
  const weeks = $derived(
    draft
      ? Math.round(
          draft.quarters.reduce((sum, q) => sum + Math.max(0, daysBetween(q.from, q.to) + 1), 0) /
            7,
        )
      : 0,
  );

  const dayFormat = $derived(
    new Intl.DateTimeFormat(localeTag(i18n.locale), {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }),
  );
  const showDay = (date: string): string => dayFormat.format(new Date(`${date}T00:00:00Z`));

  /** The holidays between two quarters: the days neither of them covers. */
  function holidays(i: number): { from: string; to: string; days: number } | null {
    const end = draft?.quarters[i]?.to;
    const start = draft?.quarters[i + 1]?.from;
    if (!end || !start) return null;
    const from = addDays(end, 1);
    const to = addDays(start, -1);
    return from <= to ? { from, to, days: daysBetween(from, to) + 1 } : null;
  }

  async function load(y: AcademicYear): Promise<void> {
    error = null;
    done = false;
    draft = null;
    try {
      const res = schoolId ? await api.schoolCalendar(schoolId, y) : await api.ownCalendar(y);
      if (y !== year) return;
      editable = res.editable;
      stored = res.calendar !== null;
      draft = res.calendar ?? defaultCalendar(y, (key) => t(`schoolCal.holiday.${key}`));
    } catch {
      error = t('common.error');
    }
  }

  $effect(() => {
    void load(year);
  });

  function addDayOff(): void {
    if (!draft) return;
    const date = draft.quarters[0]?.from ?? `${year.slice(0, 4)}-09-02`;
    draft.daysOff = [...draft.daysOff, { from: date, to: date, name: '' }];
    done = false;
  }

  function removeDayOff(i: number): void {
    if (!draft) return;
    draft.daysOff = draft.daysOff.filter((_, at) => at !== i);
    done = false;
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!draft || !check?.success) return;
    busy = true;
    done = false;
    error = null;
    try {
      const res = schoolId
        ? await api.saveSchoolCalendar(schoolId, check.data)
        : await api.saveOwnCalendar(check.data);
      stored = true;
      done = true;
      if (res.calendar) {
        draft = res.calendar;
        onsaved?.(res.calendar);
      }
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'edit_on_platform'
          ? t('schoolCal.onPlatform')
          : t('common.error');
    } finally {
      busy = false;
    }
  }
</script>

<Card>
  <h2>{t('schoolCal.title')}</h2>
  <p class="muted small">{t(schoolId ? 'schoolCal.hint' : 'schoolCal.hintOwn')}</p>
  <Chips
    items={years}
    selected={year}
    onselect={(id) => (year = id as AcademicYear)}
    label={t('schoolCal.year')}
    size="sm"
  />
  {#if error}<Notice kind="error">{error}</Notice>{/if}
  {#if draft}
    {#if !stored}<Notice kind="info">{t('schoolCal.notSaved')}</Notice>{/if}
    {#if !editable}<p class="muted small" data-readonly>{t('schoolCal.readonly')}</p>{/if}
    <form class="form" onsubmit={save} oninput={() => (done = false)} data-school-calendar>
      <fieldset disabled={!editable}>
        <legend>{t('schoolCal.quarters')}</legend>
        {#each draft.quarters as quarter, i (i)}
          <div class="span" data-quarter={i + 1}>
            <strong>{t('programs.quarter', { n: ROMAN[i] ?? i + 1 })}</strong>
            <label>
              <span>{t('schoolCal.from')}</span>
              <input type="date" bind:value={quarter.from} required data-field="from" />
            </label>
            <label>
              <span>{t('schoolCal.to')}</span>
              <input type="date" bind:value={quarter.to} required data-field="to" />
            </label>
          </div>
          {@const rest = holidays(i)}
          {#if rest}
            <p class="rest muted small" data-holidays={i + 1}>
              {t('schoolCal.holidays', {
                from: showDay(rest.from),
                to: showDay(rest.to),
                days: rest.days,
              })}
            </p>
          {/if}
        {/each}
        <p class="small" data-weeks>{t('schoolCal.weeks', { n: weeks })}</p>
      </fieldset>

      <fieldset disabled={!editable}>
        <legend>{t('schoolCal.daysOff')}</legend>
        <p class="muted small">{t('schoolCal.daysOffHint')}</p>
        {#each draft.daysOff as off, i (i)}
          <div class="span off" data-day-off>
            <input
              class="name"
              bind:value={off.name}
              maxlength="60"
              placeholder={t('schoolCal.dayName')}
              aria-label={t('schoolCal.dayName')}
            />
            <label>
              <span>{t('schoolCal.from')}</span>
              <input type="date" bind:value={off.from} required />
            </label>
            <label>
              <span>{t('schoolCal.to')}</span>
              <input type="date" bind:value={off.to} required />
            </label>
            {#if editable}
              <Button variant="ghost" size="sm" onclick={() => removeDayOff(i)}>
                {t('schoolCal.remove')}
              </Button>
            {/if}
          </div>
        {/each}
        {#if editable}
          <div>
            <Button variant="secondary" size="sm" onclick={addDayOff} data-add-day-off>
              {t('schoolCal.add')}
            </Button>
          </div>
        {/if}
      </fieldset>

      {#if problem}<Notice kind="warn">{problem}</Notice>{/if}
      {#if editable}
        <div class="row">
          <Button type="submit" disabled={busy || !!problem}>{t('common.save')}</Button>
          {#if done}<span class="ok" data-saved>✓ {t('schoolCal.saved')}</span>{/if}
        </div>
      {/if}
    </form>
  {/if}
</Card>

<style>
  .form {
    display: grid;
    gap: var(--space-5);
    margin-top: var(--space-3);
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    display: grid;
    gap: var(--space-2);
    min-width: 0;
  }
  legend {
    font-weight: 700;
    margin-bottom: var(--space-2);
  }
  .span {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
  }
  .span strong {
    min-width: 7.5em;
  }
  .span label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  input {
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
  }
  input:disabled {
    background: var(--c-surface-2);
    color: var(--c-muted);
  }
  .name {
    flex: 1 1 14em;
    min-width: 10em;
  }
  .rest {
    margin: 0 0 var(--space-1);
    padding-left: var(--space-4);
    border-left: 3px solid var(--c-sun-soft);
  }
  .row {
    display: flex;
    gap: var(--space-3);
    align-items: center;
  }
  .ok {
    color: var(--c-ok);
    font-weight: 700;
  }
  .muted {
    color: var(--c-muted);
  }
  .small {
    font-size: var(--text-sm);
    margin: 0;
  }
</style>
