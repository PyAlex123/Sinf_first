<script lang="ts">
  import type { Course, LessonSummary, PrepListResponse } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { loadCourses } from '../../lib/content.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { prepMark } from '../../lib/prep-mark.js';
  import { startLesson } from '../../lib/start-lesson.js';
  import type { PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Chips from '../../lib/ui/Chips.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Loading from '../../lib/ui/Loading.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import LessonTabs from './LessonTabs.svelte';
  import OwnLessons from './OwnLessons.svelte';

  /**
   * "Lessons" (STAGE7 R2, R8): the imported courses — the state programme and the club — or, on the
   * "My lessons" tab (`MyLessons.svelte`), the teacher's own, each with "Start lesson" for the class
   * chosen above. The library and the practice tasks are the next tabs.
   */
  let { query, tab = 'course' }: PageProps & { tab?: 'course' | 'mine' } = $props();

  let courses = $state<Course[] | null>(null);
  let error = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let busy = $state<string | null>(null);
  /** The class picked here; until then the one in the address (`?class=`), else the first. */
  let chosen = $state<string | null>(null);

  const classes = $derived(me.value?.classes ?? []);
  const cls = $derived(
    classes.find((c) => c.id === (chosen ?? query.get('class'))) ?? classes[0] ?? null,
  );

  /** Lesson rows as in the author's KTP grid: lesson number → state programme / club lesson. */
  const rows = $derived.by(() => {
    // A temporary index built inside a derived; not reactive state itself.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const byNum = new Map<number, { gos?: LessonSummary; krujok?: LessonSummary }>();
    for (const course of courses ?? []) {
      for (const lesson of course.lessons) {
        if (lesson.group === 'own') continue;
        const row = byNum.get(lesson.num) ?? {};
        row[lesson.group] = lesson;
        byNum.set(lesson.num, row);
      }
    }
    return [...byNum.entries()].sort(([a], [b]) => a - b);
  });

  /** What this teacher has read of the lessons' preparation (stage 9, L2). */
  let prepStates = $state<PrepListResponse['lessons'] | null>(null);

  async function load(): Promise<void> {
    error = null;
    try {
      await me.load();
      courses = tab === 'course' ? await loadCourses() : [];
      prepStates = (await api.prepStates().catch(() => null))?.lessons ?? null;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      error = e instanceof Error ? e.message : t('common.error');
    }
  }

  async function start(lessonId: string): Promise<void> {
    if (!cls) return;
    busy = lessonId;
    actionError = null;
    try {
      // Asks first when the lesson's preparation was not read (stage 9, L2).
      if (!(await startLesson(cls.id, lessonId))) busy = null;
    } catch (e) {
      actionError = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
      busy = null;
    }
  }

  onMount(() => void load());
</script>

<AppShell>
  <PageHeader
    title={t('nav.lessons')}
    subtitle={t(tab === 'mine' ? 'lessons.mineSubtitle' : 'lessons.subtitle')}
  >
    {#snippet filters()}
      <LessonTabs selected={tab} />
      {#if classes.length > 1}
        <div class="for">
          <span class="muted">{t('lessons.forClass')}</span>
          <Chips
            label={t('lessons.forClass')}
            size="sm"
            selected={cls?.id ?? null}
            onselect={(id: string) => (chosen = id)}
            items={classes.map((c) => ({ id: c.id, label: c.name }))}
          />
        </div>
      {/if}
    {/snippet}
  </PageHeader>

  {#if actionError}
    <Notice kind="error">
      <span class="action-error" data-lessons-error>
        {actionError}
        <Button size="sm" variant="ghost" onclick={() => (actionError = null)}
          >{t('common.close')}</Button
        >
      </span>
    </Notice>
  {/if}

  {#if error || !courses}
    <Loading {error} onretry={load} />
  {:else if tab === 'mine'}
    <OwnLessons
      canStart={!!cls}
      busyId={busy}
      onStart={(id: string) => void start(id)}
      defaultGrade={cls?.grade ?? 5}
    />
  {:else}
    <section class="ktp" aria-labelledby="course-lessons">
      <h2 id="course-lessons">{t('lessons.course')}</h2>
      <div class="khead" aria-hidden="true">
        <span></span>
        <div class="kh">{t('teacher.group.gos')}</div>
        <div class="kh kr">{t('teacher.group.krujok')}</div>
      </div>
      {#each rows as [num, row] (num)}
        <div class="krow">
          <div class="knum">
            <small>{t('teacher.lesson.number', { num: '' }).trim()}</small>{num}
          </div>
          {#each [row.gos, row.krujok] as lesson, i (i)}
            {#if lesson}
              <Card padded={false}>
                <div class="lcard" class:kr={lesson.group === 'krujok'}>
                  <div class="icon">{@html lesson.icon}</div>
                  <div class="info">
                    <div class="group">{t(`teacher.group.${lesson.group}`)}</div>
                    <b>{lesson.title}</b>
                    <div class="ls">{lesson.sub}</div>
                    <div class="ls">
                      {t('teacher.lesson.screens', { count: lesson.screens })}
                      {#if prepStates}
                        {@const mark = prepMark(prepStates, lesson.id)}
                        ·
                        <span class:ready={mark?.done} data-prep-mark={lesson.id}>{mark?.text}</span
                        >
                      {/if}
                    </div>
                  </div>
                  <div class="btns">
                    <Button
                      size="sm"
                      disabled={busy === lesson.id || !cls}
                      onclick={() => start(lesson.id)}
                    >
                      <Icon name="play" size={16} />
                      {t('teacher.lesson.start')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      href={`/teacher/lesson/${lesson.id}/prep${cls ? `?class=${cls.id}` : ''}`}
                    >
                      {t('dash.prepare')}
                    </Button>
                    <Button size="sm" variant="ghost" href={`/teacher/lesson/${lesson.id}`}>
                      {t('teacher.lesson.open')}
                    </Button>
                  </div>
                </div>
              </Card>
            {:else}
              <div class="hole"></div>
            {/if}
          {/each}
        </div>
      {/each}
    </section>
  {/if}
</AppShell>

<style>
  .for {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .action-error {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .ktp {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .ktp h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  .khead,
  .krow {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-3);
    align-items: stretch;
  }
  .kh {
    font-size: var(--text-sm);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--c-link);
  }
  .kh.kr {
    color: var(--c-club);
  }
  .knum {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: var(--c-bg-2);
    border-radius: var(--radius-lg);
    font-size: var(--text-lg);
    font-weight: 800;
    color: var(--c-dark);
  }
  .knum small {
    font-size: var(--text-xs);
    text-transform: uppercase;
    color: var(--c-muted);
    font-weight: 700;
  }
  .lcard {
    display: grid;
    grid-template-columns: 72px minmax(0, 1fr);
    gap: var(--space-3);
    padding: var(--space-3);
    height: 100%;
    align-content: start;
  }
  .icon :global(svg) {
    width: 72px;
    height: 54px;
    border-radius: var(--radius);
    display: block;
  }
  .group {
    font-size: var(--text-xs);
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--c-link);
  }
  .kr .group {
    color: var(--c-club);
  }
  .lcard b {
    display: block;
    color: var(--c-dark);
    font-size: var(--text-md);
    line-height: var(--leading-tight);
    margin: var(--space-1) 0;
  }
  .ls {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .ls .ready {
    color: var(--c-accent-strong);
  }
  .btns {
    grid-column: 1 / -1;
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  /* A lesson number with no club lesson: the slot stays, so the rows keep lining up. */
  .hole {
    border: 1px dashed var(--c-line);
    border-radius: var(--radius-lg);
  }
  @media (max-width: 760px) {
    .khead,
    .krow {
      grid-template-columns: 1fr;
    }
    .khead {
      display: none;
    }
    .knum {
      flex-direction: row;
      gap: var(--space-2);
      padding: var(--space-2);
    }
  }
</style>
