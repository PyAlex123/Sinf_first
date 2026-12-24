<script lang="ts">
  import {
    lessonDays,
    splitHours,
    type KtpSubject,
    type SchoolCalendar,
    type WeekSlot,
  } from '@sinf/shared';
  import { i18n, localeTag, t } from '../../../lib/i18n/index.svelte.js';
  import Chips from '../../../lib/ui/Chips.svelte';

  /**
   * What a plan of the year is made from (stage 11, Y2–Y3): the subject, the weekdays the class has
   * it on, and the lessons of the year, quarter by quarter. The calendar says how many lesson days
   * each quarter has, so the teacher types one number — "34 a year" — and corrects the split.
   */
  let {
    subject = $bindable(),
    week = $bindable(),
    hours = $bindable(),
    calendar,
    onchange,
  }: {
    subject: KtpSubject;
    week: WeekSlot[];
    hours: number[];
    calendar: SchoolCalendar | null;
    /** What the teacher changed: `calendar` — the lessons were set back to the calendar's days. */
    onchange?: (what: 'subject' | 'week' | 'hours' | 'calendar') => void;
  } = $props();

  const ROMAN = ['I', 'II', 'III', 'IV'] as const;
  /** Monday to Saturday: schools here have no lessons on Sunday. */
  const WEEKDAYS = [1, 2, 3, 4, 5, 6] as const;

  const dayName = $derived(
    new Intl.DateTimeFormat(localeTag(i18n.locale), { weekday: 'short', timeZone: 'UTC' }),
  );
  /** 2024-01-01 was a Monday. */
  const weekdayLabel = (weekday: number): string =>
    dayName.format(new Date(Date.UTC(2024, 0, weekday)));

  const days = $derived(calendar ? lessonDays(calendar, week).map((d) => d.length) : [0, 0, 0, 0]);
  const total = $derived(hours.reduce((sum, h) => sum + h, 0));
  const subjects = $derived([
    { id: 'gos', label: t('yearPlan.subject.gos') },
    { id: 'krujok', label: t('yearPlan.subject.krujok') },
  ]);

  const lessonsOn = (weekday: number): number =>
    week.find((w) => w.weekday === weekday)?.lessons ?? 0;

  function setWeekday(weekday: number, lessons: number): void {
    const rest = week.filter((w) => w.weekday !== weekday);
    week = (lessons > 0 ? [...rest, { weekday, lessons }] : rest).sort(
      (a, b) => a.weekday - b.weekday,
    );
    onchange?.('week');
  }

  function setTotal(value: number): void {
    hours = splitHours(Math.min(Math.max(0, value || 0), 320), days);
    onchange?.('hours');
  }

  function setQuarter(i: number, value: number): void {
    hours = hours.map((h, at) =>
      at === i ? Math.min(Math.max(0, Math.round(value || 0)), 80) : h,
    );
    onchange?.('hours');
  }

  function asCalendar(): void {
    hours = days.map((d) => Math.min(d, 80));
    onchange?.('calendar');
  }
</script>

<div class="settings" data-year-settings>
  <div class="group">
    <span class="label">{t('yearPlan.subject')}</span>
    <Chips
      items={subjects}
      selected={subject}
      onselect={(id) => {
        subject = id as KtpSubject;
        onchange?.('subject');
      }}
      label={t('yearPlan.subject')}
      size="sm"
    />
  </div>

  <div class="group">
    <span class="label">{t('yearPlan.week')}</span>
    <div class="week">
      {#each WEEKDAYS as weekday (weekday)}
        <label class:on={lessonsOn(weekday) > 0}>
          <span>{weekdayLabel(weekday)}</span>
          <select
            value={lessonsOn(weekday)}
            onchange={(e) => setWeekday(weekday, Number(e.currentTarget.value))}
            data-weekday={weekday}
          >
            <option value={0}>—</option>
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </label>
      {/each}
    </div>
    <span class="hint">{t('yearPlan.weekHint')}</span>
  </div>

  <div class="group">
    <span class="label">{t('yearPlan.hours')}</span>
    <div class="hours">
      <label class="total">
        <span>{t('yearPlan.perYear')}</span>
        <input
          type="number"
          min="0"
          max="320"
          value={total}
          onchange={(e) => setTotal(Number(e.currentTarget.value))}
          data-field="year-total"
        />
      </label>
      {#each hours as h, i (i)}
        <label>
          <span>{ROMAN[i]}</span>
          <input
            type="number"
            min="0"
            max="80"
            value={h}
            onchange={(e) => setQuarter(i, Number(e.currentTarget.value))}
            data-field="quarter-hours"
          />
        </label>
      {/each}
    </div>
    <span class="hint" data-days>
      {t('yearPlan.byCalendar', { days: days.join(' / ') })}
      {#if days.some((d, i) => d !== hours[i]) && days.some((d) => d > 0)}
        <button type="button" class="link" onclick={asCalendar} data-as-calendar>
          {t('yearPlan.asCalendar')}
        </button>
      {/if}
    </span>
  </div>
</div>

<style>
  .settings {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) var(--space-6);
  }
  .group {
    display: grid;
    gap: var(--space-2);
    align-content: start;
  }
  .label {
    font-weight: 700;
    font-size: var(--text-sm);
  }
  .hint {
    color: var(--c-muted);
    font-size: var(--text-xs);
  }
  .week,
  .hours {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  label {
    display: grid;
    gap: 2px;
    justify-items: center;
    font-size: var(--text-xs);
    color: var(--c-muted);
  }
  label.on span {
    color: var(--c-accent-ink);
    font-weight: 700;
  }
  select,
  input {
    min-height: var(--control-sm);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    font-size: var(--text-sm);
    text-align: center;
  }
  select {
    width: 3.4em;
  }
  input {
    width: 4.2em;
  }
  label.on select {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .total {
    margin-right: var(--space-3);
  }
  .total input {
    width: 5em;
    font-weight: 700;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--c-link);
    text-decoration: underline;
    cursor: pointer;
  }
</style>
