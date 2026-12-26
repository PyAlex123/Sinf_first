<script lang="ts">
  import {
    academicYearOf,
    lessonDays,
    type AcademicYear,
    type ClassCalendarResponse,
    type KtpPlanSummary,
    type KtpSubject,
    type WeekSlot,
  } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../../lib/api.js';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../../lib/router.svelte.js';
  import { me } from '../../../lib/stores/me.svelte.js';
  import AppShell from '../../../lib/ui/AppShell.svelte';
  import Button from '../../../lib/ui/Button.svelte';
  import Card from '../../../lib/ui/Card.svelte';
  import Chips from '../../../lib/ui/Chips.svelte';
  import Field from '../../../lib/ui/Field.svelte';
  import Notice from '../../../lib/ui/Notice.svelte';
  import PageHeader from '../../../lib/ui/PageHeader.svelte';
  import YearPlanSettings from './YearPlanSettings.svelte';

  /**
   * A new plan of the year (stage 11, Y3): the class, the weekdays, the lessons of the year by
   * quarters — then the board, empty or with the topics of a KTP the teacher imported before.
   */
  let { params: _params }: PageProps = $props();

  const thisYear = academicYearOf(new Date().toISOString().slice(0, 10));
  const nextYear: AcademicYear = `${Number(thisYear.slice(0, 4)) + 1}-${Number(thisYear.slice(0, 4)) + 2}`;

  let classId = $state('');
  let year = $state<AcademicYear>(thisYear);
  let title = $state('');
  let titleTouched = $state(false);
  let subject = $state<KtpSubject>('gos');
  let week = $state<WeekSlot[]>([]);
  let hours = $state<number[]>([0, 0, 0, 0]);
  let hoursTouched = $state(false);
  let from = $state('');
  let calendar = $state<ClassCalendarResponse | null>(null);
  let imported = $state<KtpPlanSummary[]>([]);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const classes = $derived(me.value?.classes ?? []);
  const cls = $derived(classes.find((c) => c.id === classId) ?? null);
  const years = $derived([thisYear, nextYear].map((y) => ({ id: y, label: y.replace('-', '–') })));
  /** Imported KTPs of this class: a plan of the year can start from their topics. */
  const sources = $derived(imported.filter((p) => p.kind === 'file' && p.classId === classId));
  const total = $derived(hours.reduce((sum, h) => sum + h, 0));

  // The title follows the class and the subject until the teacher types their own.
  $effect(() => {
    if (!titleTouched && cls) {
      title = `${t(subject === 'gos' ? 'yearPlan.defaultTitle.gos' : 'yearPlan.defaultTitle.krujok')} · ${cls.name}`;
    }
  });

  // The calendar of the class: the school's, the teacher's own, or the usual dates.
  $effect(() => {
    const id = classId;
    const y = year;
    if (!id) return;
    calendar = null;
    void api
      .classCalendar(id, y)
      .then((res) => {
        if (id === classId && y === year) calendar = res;
      })
      .catch(() => (error = t('common.error')));
  });

  // Until the teacher sets the lessons by hand, they are what the calendar gives.
  $effect(() => {
    if (hoursTouched || !calendar) return;
    hours = lessonDays(calendar.calendar, week).map((d) => Math.min(d.length, 80));
  });

  onMount(() => {
    void (async () => {
      try {
        await me.load();
        classId = me.value?.classes[0]?.id ?? '';
        imported = (await api.ktpList()).plans;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
        } else error = t('common.error');
      }
    })();
  });

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!classId || !title.trim()) return;
    busy = true;
    error = null;
    try {
      const plan = await api.createBuiltKtp({
        classId,
        title: title.trim(),
        subject,
        year,
        hours,
        week,
        fromPlanId: from || null,
      });
      router.navigate(`/teacher/ktp/${plan.id}/build`);
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'edit_on_platform'
          ? t('yearPlan.onPlatform')
          : t('common.error');
    } finally {
      busy = false;
    }
  }
</script>

<AppShell width="mid">
  <PageHeader
    crumbs={[{ href: '/teacher/ktp', label: t('ktp.title') }, { label: t('yearPlan.new') }]}
    title={t('yearPlan.new')}
    subtitle={t('yearPlan.newHint')}
  />
  {#if error}<Notice kind="error">{error}</Notice>{/if}

  {#if classes.length === 0 && me.value}
    <Card><p>{t('yearPlan.noClasses')}</p></Card>
  {:else}
    <Card>
      <form class="form" onsubmit={create} data-year-plan-new>
        <div class="grid">
          <Field label={t('yearPlan.class')}>
            <select bind:value={classId} data-field="class">
              {#each classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
            </select>
          </Field>
          <Field label={t('schoolCal.year')}>
            <Chips
              items={years}
              selected={year}
              onselect={(id) => (year = id as AcademicYear)}
              label={t('schoolCal.year')}
              size="sm"
            />
          </Field>
        </div>

        <YearPlanSettings
          bind:subject
          bind:week
          bind:hours
          calendar={calendar?.calendar ?? null}
          onchange={(what) => {
            if (what === 'hours') hoursTouched = true;
            if (what === 'calendar') hoursTouched = false;
          }}
        />
        {#if week.length === 0}
          <p class="muted small">{t('yearPlan.pickWeekdays')}</p>
        {/if}
        {#if calendar?.source === 'default'}
          <Notice kind="info">
            {t(
              calendar.schoolId
                ? 'yearPlan.calendar.defaultSchool'
                : 'yearPlan.calendar.defaultOwn',
            )}
          </Notice>
        {/if}

        <Field label={t('yearPlan.title')}>
          <input
            bind:value={title}
            maxlength="120"
            required
            oninput={() => (titleTouched = true)}
            data-field="title"
          />
        </Field>

        <Field label={t('yearPlan.start')} hint={t('yearPlan.startHint')}>
          <select bind:value={from} data-field="from">
            <option value="">{t('yearPlan.start.empty')}</option>
            {#each sources as plan (plan.id)}
              <option value={plan.id}>
                {t('yearPlan.start.plan', { title: plan.title, rows: plan.rows })}
              </option>
            {/each}
          </select>
        </Field>

        <div class="row">
          <Button type="submit" disabled={busy || !classId || !title.trim()} data-create>
            {t('yearPlan.create')}
          </Button>
          <span class="muted small">{t('yearPlan.total', { n: total })}</span>
        </div>
      </form>
    </Card>
  {/if}
</AppShell>

<style>
  .form {
    display: grid;
    gap: var(--space-5);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: var(--space-4);
  }
  select,
  input {
    min-height: var(--control);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }
  .muted {
    color: var(--c-muted);
  }
  .small {
    font-size: var(--text-sm);
    margin: 0;
  }
</style>
