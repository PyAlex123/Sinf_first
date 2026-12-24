<script lang="ts">
  import {
    addDays,
    lessonDate,
    weekStart,
    type CalendarLesson,
    type CalendarPlanned,
  } from '@sinf/shared';
  import { untrack } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { dayRange, schoolTime, weekdayShort } from '../../lib/format.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Chips from '../../lib/ui/Chips.svelte';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Loading from '../../lib/ui/Loading.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';

  /**
   * "Calendar of lessons" (STAGE7 R7, ADR-027): the teacher's week, Monday to Saturday (Sunday too
   * when a lesson fell on it), by the school's clock. A lesson held opens its results; a lesson going
   * on — or left running — opens the lesson itself. The week lives in the address (`?week=`), so
   * "back" and a bookmark keep it.
   */
  let { query }: PageProps = $props();

  const today = lessonDate(new Date().toISOString());
  const thisWeek = weekStart(today);
  const week = $derived.by(() => {
    const asked = query.get('week');
    return asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? weekStart(asked) : thisWeek;
  });

  let lessons = $state<CalendarLesson[] | null>(null);
  /** Lessons of the teacher's plans of the year that are still ahead (stage 11, Y4). */
  let planned = $state<CalendarPlanned[]>([]);
  let error = $state<string | null>(null);
  let cls = $state('all');

  async function load(asked: string): Promise<void> {
    error = null;
    lessons = null;
    try {
      const answer = await api.calendar(asked, addDays(asked, 6));
      // An older week answering late is dropped.
      if (asked === week) {
        lessons = answer.lessons;
        planned = answer.planned;
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.navigate('/teacher/login', { replace: true });
        return;
      }
      error = t('common.error');
    }
  }

  $effect(() => {
    const asked = week;
    untrack(() => void load(asked));
  });

  const go = (to: string): void =>
    router.navigate(to === thisWeek ? '/teacher/calendar' : `/teacher/calendar?week=${to}`);

  /** The class filter: the teacher's classes, and any class a lesson of this week was in. */
  const classes = $derived.by(() => {
    // A temporary list built inside a derived; not reactive state itself.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const known = new Map((me.value?.classes ?? []).map((c) => [c.id, c.name]));
    for (const l of [...(lessons ?? []), ...planned]) {
      if (!known.has(l.classId)) known.set(l.classId, l.className);
    }
    return [...known.entries()];
  });
  const shown = $derived((lessons ?? []).filter((l) => cls === 'all' || l.classId === cls));
  const ahead = $derived(planned.filter((p) => cls === 'all' || p.classId === cls));
  const days = $derived(
    Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter(
      // Sunday only when something happened on it.
      (day, i) => i < 6 || [...shown, ...ahead].some((l) => l.date === day),
    ),
  );
  const byDay = (day: string): CalendarLesson[] => shown.filter((l) => l.date === day);
  const aheadOn = (day: string): CalendarPlanned[] => ahead.filter((p) => p.date === day);

  type State = 'done' | 'live' | 'open' | 'later';
  const stateOf = (l: CalendarLesson): State =>
    l.status === 'ended'
      ? 'done'
      : // Put aside to go on later (stage 9, L1): the lesson's own page offers to continue.
        l.status === 'postponed'
        ? 'later'
        : l.date === today
          ? 'live'
          : 'open';
  const hrefOf = (l: CalendarLesson): string =>
    l.status === 'ended'
      ? `/teacher/session/${encodeURIComponent(l.sessionId)}/results`
      : `/teacher/session/${encodeURIComponent(l.sessionId)}`;
  const timeOf = (l: CalendarLesson): string =>
    l.endedAt
      ? `${schoolTime(l.startedAt, i18n.locale)}–${schoolTime(l.endedAt, i18n.locale)}`
      : schoolTime(l.startedAt, i18n.locale);
</script>

<AppShell>
  <PageHeader
    eyebrow={dayRange(week, addDays(week, 5), i18n.locale)}
    title={t('calendar.title')}
    subtitle={lessons
      ? t('calendar.count', { count: shown.length }) +
        (ahead.length > 0 ? ` · ${t('calendar.ahead', { count: ahead.length })}` : '')
      : undefined}
  >
    {#snippet actions()}
      <div class="nav" role="group" aria-label={t('calendar.weeks')}>
        <Button variant="secondary" onclick={() => go(addDays(week, -7))} data-week="prev">
          <Icon name="back" /><span class="sr">{t('calendar.prev')}</span>
        </Button>
        <Button
          variant="secondary"
          onclick={() => go(thisWeek)}
          disabled={week === thisWeek}
          data-week="today">{t('calendar.today')}</Button
        >
        <Button variant="secondary" onclick={() => go(addDays(week, 7))} data-week="next">
          <span class="sr">{t('calendar.next')}</span><Icon name="forward" />
        </Button>
      </div>
    {/snippet}
    {#snippet filters()}
      {#if classes.length > 1}
        <Chips
          label={t('calendar.classes')}
          selected={cls}
          onselect={(id: string) => (cls = id)}
          items={[
            { id: 'all', label: t('classes.all') },
            ...classes.map(([id, name]) => ({ id, label: name })),
          ]}
        />
      {/if}
    {/snippet}
  </PageHeader>

  {#if error || !lessons}
    <Loading {error} onretry={() => load(week)} />
  {:else if shown.length === 0 && ahead.length === 0}
    <Card>
      <EmptyState icon="calendar" title={t('calendar.empty')} text={t('calendar.emptyHint')}>
        <Button href="/teacher">{t('calendar.toHome')}</Button>
      </EmptyState>
    </Card>
  {:else}
    <ol class="week" style:--days={days.length} data-calendar>
      {#each days as day (day)}
        {@const list = byDay(day)}
        {@const coming = aheadOn(day)}
        <li
          class="day"
          class:today={day === today}
          class:none={list.length === 0 && coming.length === 0}
          data-day={day}
        >
          <h2 class="dayhead">
            <span class="wd">{weekdayShort(day, i18n.locale)}</span>
            <span class="dn">{Number(day.slice(8))}</span>
            {#if day === today}<span class="mark">{t('calendar.todayMark')}</span>{/if}
          </h2>
          {#if list.length === 0 && coming.length === 0}
            <p class="empty">{t('calendar.noLessons')}</p>
          {:else}
            <ul class="lessons">
              {#each list as l (l.sessionId)}
                {@const state = stateOf(l)}
                <li>
                  <a class="lesson {state}" href={hrefOf(l)} data-calendar-lesson={l.sessionId}>
                    <span class="time">{timeOf(l)}</span>
                    <span class="cls">{l.className}</span>
                    <b class="title">{l.lessonTitle}</b>
                    {#if state === 'live'}
                      <span class="tag live">{t('calendar.live')}</span>
                    {:else if state === 'open'}
                      <span class="tag open">{t('calendar.open')}</span>
                    {:else if state === 'later'}
                      <span class="tag later">{t('calendar.postponed')}</span>
                    {/if}
                    {#if l.prepared === false}
                      <span class="tag later" data-unprepared>{t('prep.unprepared')}</span>
                    {/if}
                  </a>
                </li>
              {/each}
              {#each coming as p (p.rowId)}
                <li>
                  <a
                    class="lesson planned"
                    href={p.lessonId
                      ? `/teacher/lesson/${encodeURIComponent(p.lessonId)}`
                      : `/teacher/ktp/${encodeURIComponent(p.planId)}/build`}
                    data-calendar-planned={p.rowId}
                  >
                    <span class="time">{t('calendar.planned')}</span>
                    <span class="cls">{p.className}</span>
                    <b class="title">{p.number}. {p.topic}</b>
                  </a>
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ol>
    <p class="legend muted">{t('calendar.legend')}</p>
  {/if}
</AppShell>

<style>
  .nav {
    display: flex;
    gap: var(--space-2);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .week {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(var(--days), minmax(0, 1fr));
    gap: var(--space-3);
  }
  .day {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-height: 260px;
    padding: var(--space-3);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card);
  }
  .day.today {
    border-color: var(--c-accent);
    box-shadow: inset 0 3px 0 var(--c-accent);
  }
  .dayhead {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-md);
  }
  .wd {
    color: var(--c-muted);
    font-weight: 600;
  }
  .dn {
    font-size: var(--text-xl);
    color: var(--c-dark);
  }
  .mark {
    margin-left: auto;
    color: var(--c-link);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .empty {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .lessons {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .lesson {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-2) var(--space-3);
    min-height: var(--control);
    border: 1.5px solid var(--c-line-strong);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-text);
    text-decoration: none;
  }
  .lesson:hover,
  .lesson:focus-visible {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .lesson.live {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
  }
  .lesson.live .cls {
    background: var(--c-surface);
  }
  .lesson.open {
    border-style: dashed;
  }
  /* A lesson of the plan of the year that is still ahead. */
  .lesson.planned {
    border-style: dotted;
    background: var(--c-surface-2);
  }
  .time {
    font-size: var(--text-sm);
    color: var(--c-muted);
    font-variant-numeric: tabular-nums;
  }
  .cls {
    align-self: flex-start;
    padding: 0 var(--space-2);
    border-radius: 999px;
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-size: var(--text-sm);
    font-weight: 700;
  }
  .title {
    font-size: var(--text-sm);
    line-height: 1.3;
  }
  .tag {
    align-self: flex-start;
    font-size: var(--text-xs);
    font-weight: 700;
  }
  .tag.live {
    color: var(--c-accent-ink);
  }
  .tag.open {
    color: var(--c-danger);
  }
  .tag.later {
    color: var(--c-sun-ink);
  }
  .legend {
    margin: 0;
    font-size: var(--text-sm);
  }
  /* A phone or a narrow window: the days one under another, the empty ones short. */
  @media (max-width: 900px) {
    .week {
      grid-template-columns: 1fr;
    }
    .day {
      min-height: 0;
    }
    .day.none {
      flex-direction: row;
      align-items: baseline;
      justify-content: space-between;
    }
  }
</style>
