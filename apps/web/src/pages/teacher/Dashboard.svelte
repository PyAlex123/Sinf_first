<script lang="ts">
  import type { ClassOverview, EmaktabReminder, PrepListResponse } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { address, longDay, partOfDay, roman, sameDay, shortDay } from '../../lib/format.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { hostSend, platform } from '../../lib/platform.js';
  import { prepMark } from '../../lib/prep-mark.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { endPostponed, resumeLesson, startLesson } from '../../lib/start-lesson.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Loading from '../../lib/ui/Loading.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import SyncBox from '../../lib/ui/SyncBox.svelte';
  import ClassRows from './ClassRows.svelte';
  import CreateClass from './CreateClass.svelte';

  /**
   * The teacher's main page (STAGE7 R2, ADR-027): what to do now. One dark card — the next lesson
   * of the class taught last, with "Start lesson" — then what is waiting ("To do") and the classes.
   * Everything else lives in the menu: lessons, programmes, the plan, the school.
   */
  let { params: _params }: PageProps = $props();

  let overview = $state<ClassOverview[] | null>(null);
  let reminders = $state<EmaktabReminder[]>([]);
  let loadError = $state<string | null>(null);
  /** An action failed (a lesson not started): said on top, the page stays (review 2026-11-25). */
  let actionError = $state<string | null>(null);
  let busy = $state(false);
  let creating = $state(false);
  let chosenId = $state<string | null>(null);

  const teacher = $derived(me.value?.teacher ?? null);
  const school = $derived(me.value?.schools[0] ?? null);

  /** The class of the last lesson held: most likely the next one taught. */
  const lastTaught = $derived.by(() => {
    const list = overview ?? [];
    const taught = list
      .filter((c) => c.lastLessonAt)
      .sort((a, b) => (b.lastLessonAt ?? '').localeCompare(a.lastLessonAt ?? ''));
    return taught[0] ?? list.find((c) => c.next) ?? list[0] ?? null;
  });
  const cls = $derived(overview?.find((c) => c.id === chosenId) ?? lastTaught);
  const running = $derived((overview ?? []).filter((c) => c.open && sameDay(c.open.startedAt)));
  /** What this teacher has read of the lessons' preparation (stage 9, L2). */
  let prepStates = $state<PrepListResponse['lessons'] | null>(null);
  const nextPrep = $derived(cls?.next ? prepMark(prepStates, cls.next.lessonId) : null);
  /** Lessons put aside to go on later (stage 9, L1), of every class. */
  const postponed = $derived(
    (overview ?? []).flatMap((c) => c.postponed.map((p) => ({ ...p, className: c.name }))),
  );

  interface Todo {
    key: string;
    kind: 'emaktab' | 'finish' | 'school';
    title: string;
    sub: string;
    href: string;
    hours?: number;
  }
  const todo = $derived.by((): Todo[] => {
    const items: Todo[] = reminders.slice(0, 4).map((r, i) => ({
      key: `e-${i}`,
      kind: 'emaktab',
      title: t('dash.todo.emaktab'),
      sub: `${r.className} · ${r.lessonTitle} · ${t('dash.todo.for', { date: shortDay(r.date, i18n.locale) })}`,
      href: `/teacher/journal/${r.classId}`,
      hours: r.hoursLeft,
    }));
    for (const c of overview ?? []) {
      if (c.open && !sameDay(c.open.startedAt)) {
        items.push({
          key: `f-${c.open.sessionId}`,
          kind: 'finish',
          title: t('dash.todo.finish'),
          sub: `${c.name} · ${shortDay(c.open.startedAt, i18n.locale)} · ${c.open.lessonTitle}`,
          href: `/teacher/session/${c.open.sessionId}`,
        });
      }
    }
    const pending = me.value?.pendingSchool;
    if (pending && (me.value?.schools.length ?? 0) === 0) {
      items.push({
        key: 'school',
        kind: 'school',
        title: t('dash.todo.school'),
        sub: t('schools.pending', { name: pending.name }),
        href: '/teacher/schools',
      });
    }
    return items;
  });

  function meta(c: ClassOverview): string {
    const parts: string[] = [];
    // A plan of the year the teacher built goes before the programme (stage 11, Y4).
    if (c.plan) parts.push(c.plan.title);
    else if (c.program) parts.push(c.program.title);
    else if (c.source === 'state') parts.push(c.courseTitle ?? t('teacher.group.gos'));
    if (c.next?.quarter) parts.push(t('dash.quarter', { quarter: roman(c.next.quarter) }));
    if (c.next) parts.push(t('teacher.lesson.screens', { count: c.next.screens }));
    if (c.next?.questions) parts.push(t('dash.questions', { count: c.next.questions }));
    return parts.join(' · ');
  }

  async function load(): Promise<void> {
    loadError = null;
    try {
      await me.load();
      const [o, r, p] = await Promise.all([
        api.classesOverview(),
        api.emaktabReminders().catch(() => ({ reminders: [] })),
        api.prepStates().catch(() => null),
      ]);
      overview = o.classes;
      reminders = r.reminders;
      prepStates = p?.lessons ?? null;
    } catch (e) {
      // The menu sends a signed-out visitor to sign in.
      if (e instanceof ApiError && e.status === 401) return;
      loadError = e instanceof Error ? e.message : t('common.error');
    }
  }

  async function start(lessonId: string): Promise<void> {
    if (!cls) return;
    busy = true;
    actionError = null;
    try {
      // Asks first when the lesson's preparation was not read (stage 9, L2).
      if (!(await startLesson(cls.id, lessonId))) busy = false;
    } catch (e) {
      actionError = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
      busy = false;
    }
  }

  onMount(() => void load());
</script>

<AppShell>
  <div class="dash" data-dashboard>
    <PageHeader
      eyebrow={[longDay(new Date(), i18n.locale), school?.name].filter(Boolean).join(' · ')}
      title={teacher
        ? t(`dash.greeting.${partOfDay()}`, { name: address(teacher.fullName) })
        : t('nav.home')}
    />

    {#if actionError}
      <Notice kind="error">
        <span class="action-error" data-dashboard-error>
          {actionError}
          <Button size="sm" variant="ghost" onclick={() => (actionError = null)}
            >{t('common.close')}</Button
          >
        </span>
      </Notice>
    {/if}

    {#if loadError || !overview}
      <Loading error={loadError} onretry={load} />
    {:else if overview.length === 0}
      <Card>
        <EmptyState icon="student" title={t('teacher.noClasses')} text={t('dash.noClasses.hint')} />
        <div class="center">
          <Button onclick={() => (creating = true)}
            ><Icon name="plus" />{t('class.create.open')}</Button
          >
          {#if !school}
            <Button variant="secondary" href="/teacher/schools">{t('nav.findSchool')}</Button>
          {/if}
        </div>
      </Card>
    {:else}
      {#each running as c (c.id)}
        <div class="live" data-live={c.open?.sessionId}>
          <span class="dot" aria-hidden="true"></span>
          <span class="live-text">
            <b>{t('dash.live')}</b> · {c.name} · {c.open?.lessonTitle}
          </span>
          <Button size="sm" href={`/teacher/session/${c.open?.sessionId}`}
            >{t('teacher.session.continue')}</Button
          >
          {#if platform.window === 'main'}
            <!-- In the teacher's app the projector is a window of its own (K1). -->
            <Button
              size="sm"
              variant="secondary"
              data-dash-projector
              onclick={() =>
                c.open && hostSend({ type: 'projector', on: true, sessionId: c.open.sessionId })}
              >{t('session.projector')}</Button
            >
          {:else}
            <Button
              size="sm"
              variant="secondary"
              href={`/present/${c.open?.sessionId}`}
              target="_blank">{t('session.projector')} ↗</Button
            >
          {/if}
        </div>
      {/each}

      {#if postponed.length > 0}
        <!-- Lessons put aside to go on later (stage 9, L1). -->
        <section class="later" data-postponed-list aria-label={t('dash.postponed')}>
          <h2 class="later-title">{t('dash.postponed')}</h2>
          {#each postponed as p (p.sessionId)}
            <div class="later-row" data-postponed={p.sessionId}>
              <span class="live-text">
                <b>{p.lessonTitle}</b> · {p.className} ·
                {shortDay(p.startedAt, i18n.locale)} ·
                {t('dash.postponed.where', {
                  stage: p.stage,
                  stages: p.stages,
                  screen: p.screen,
                  screens: p.screens,
                })}
              </span>
              <Button size="sm" data-resume onclick={() => void resumeLesson(p.sessionId)}
                >{t('teacher.session.continue')}</Button
              >
              <Button
                size="sm"
                variant="ghost"
                data-end-postponed
                onclick={async () => {
                  if (await endPostponed(p.sessionId)) await load();
                }}>{t('dash.postponed.end')}</Button
              >
            </div>
          {/each}
        </section>
      {/if}

      <div class="top">
        {#if cls}
          <Card tone="dark" label={t('dash.next')}>
            <div class="feature">
              <div class="fhead">
                <span class="feyebrow">
                  {t('dash.next')} · {cls.name} · {t('teacher.students', {
                    count: cls.studentCount,
                  })}
                </span>
                {#if overview.length > 1}
                  <label class="pick">
                    <span class="visually-hidden">{t('classes.col.class')}</span>
                    <select
                      value={cls.id}
                      onchange={(e) => (chosenId = e.currentTarget.value)}
                      data-field="dash-class"
                    >
                      {#each overview as c (c.id)}
                        <option value={c.id}>{c.name}</option>
                      {/each}
                    </select>
                  </label>
                {/if}
              </div>

              {#if cls.next}
                <div class="next" data-next={cls.next.lessonId}>
                  <h2>{t('dash.lesson', { number: cls.next.number, title: cls.next.title })}</h2>
                  <p class="fmeta">{meta(cls)}</p>
                  {#if cls.next.stages.length > 0}
                    <div class="stagebar" aria-hidden="true">
                      {#each cls.next.stages as stage, i (i)}
                        <span style:flex-grow={stage.minutes}></span>
                      {/each}
                    </div>
                    <ol class="stages" aria-label={t('dash.stages')}>
                      {#each cls.next.stages as stage, i (i)}
                        <li>
                          <b>{stage.title}</b>
                          <span>{t('dash.minutes', { count: stage.minutes })}</span>
                        </li>
                      {/each}
                    </ol>
                  {/if}
                  <div class="factions">
                    <Button
                      variant="sun"
                      size="lg"
                      disabled={busy}
                      onclick={() => cls?.next && void start(cls.next.lessonId)}
                    >
                      <Icon name="play" />
                      {t('teacher.lesson.start')}
                    </Button>
                    <Button
                      variant="on-dark"
                      size="lg"
                      href={`/teacher/lesson/${cls.next.lessonId}/prep?class=${cls.id}`}
                    >
                      {t('dash.prepare')}
                    </Button>
                  </div>
                  {#if nextPrep}
                    <p class="fmeta" data-prep-mark={nextPrep.done ? 'done' : 'not'}>
                      {#if nextPrep.done}<Icon name="check" size={16} />{/if}
                      {nextPrep.text}
                    </p>
                  {/if}
                </div>
              {:else}
                <h2>{cls.source === 'none' ? t('classes.noProgram') : t('dash.allDone')}</h2>
                <p class="fmeta">
                  {cls.source === 'none' ? t('dash.noProgram.hint') : t('dash.allDone.hint')}
                </p>
                <div class="factions">
                  <Button variant="sun" size="lg" href={`/teacher/class/${cls.id}`}>
                    {t('dash.chooseProgram')}
                  </Button>
                  {#if router.knows('/teacher/lessons')}
                    <Button variant="on-dark" size="lg" href="/teacher/lessons"
                      >{t('dash.allLessons')}</Button
                    >
                  {/if}
                </div>
              {/if}
            </div>
          </Card>
        {/if}

        <Card label={t('dash.todo')}>
          <div class="chead">
            <h2>{t('dash.todo')}</h2>
            {#if todo.length > 0}<span class="count">{todo.length}</span>{/if}
            <!-- The lessons held this week, and the one left open (STAGE7 R7). -->
            {#if router.knows('/teacher/calendar')}
              <a class="all" href="/teacher/calendar" data-dash-calendar>{t('dash.calendar')} ›</a>
            {/if}
          </div>
          {#if todo.length > 0}
            <ul class="todo">
              {#each todo as item (item.key)}
                <li>
                  <a class="titem" href={item.href} data-todo={item.kind}>
                    <span class="tile {item.kind}" aria-hidden="true">
                      <Icon
                        name={item.kind === 'emaktab'
                          ? 'journal'
                          : item.kind === 'finish'
                            ? 'flag'
                            : 'school'}
                        size={18}
                      />
                    </span>
                    <span class="ttext">
                      <b>{item.title}</b>
                      <span class="muted">{item.sub}</span>
                    </span>
                    {#if item.hours}
                      <span class="hours">{t('classes.hours', { count: item.hours })}</span>
                    {/if}
                    <Icon name="forward" size={18} />
                  </a>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="muted">{t('dash.todo.empty')}</p>
          {/if}
        </Card>
      </div>

      <Card label={t('dash.classes')}>
        <div class="chead">
          <h2>{t('dash.classes')}</h2>
          <span class="muted">{t('classes.count', { count: overview.length })}</span>
          {#if router.knows('/teacher/classes')}
            <a class="all" href="/teacher/classes">{t('dash.allClasses')} ›</a>
          {/if}
        </div>
        <ClassRows classes={overview.slice(0, 4)} />
      </Card>
    {/if}

    <SyncBox />

    <p class="muted small">
      {platform.lanUrl
        ? t('teacher.demo.hintDesktop', { url: platform.lanUrl })
        : t('teacher.demo.hint')}
    </p>
  </div>
</AppShell>

<CreateClass bind:open={creating} />

<style>
  .dash {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  .action-error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .center {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
    padding-top: var(--space-4);
    padding-bottom: var(--space-4);
  }

  .live {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .later {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-sun-softer);
  }
  .later-title {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--c-sun-ink);
  }
  .later-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .live-text {
    flex: 1 1 auto;
    min-width: 0;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c-accent);
    flex: none;
  }

  .top {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
    gap: var(--space-5);
    align-items: stretch;
  }

  .feature {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .fhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    flex-wrap: wrap;
  }
  .feyebrow {
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--c-sun);
  }
  .pick select {
    min-height: 36px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-forest-line);
    border-radius: var(--radius);
    background: var(--c-forest-2);
    color: var(--c-on-forest);
    font: inherit;
    font-weight: 700;
  }
  .feature h2 {
    margin: 0;
    font-size: var(--text-xl);
    line-height: 1.2;
  }
  .fmeta {
    margin: 0;
    color: var(--c-on-forest-2);
  }
  .next {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  /* The lesson's stages to scale: one segment per stage, as long as its minutes. */
  .stagebar {
    display: flex;
    gap: 3px;
    height: 8px;
    margin-top: var(--space-1);
  }
  .stagebar span {
    flex-basis: 0;
    min-width: 6px;
    border-radius: 4px;
    background: var(--c-forest-line);
  }
  .stagebar span:nth-child(even) {
    background: var(--c-on-forest-muted);
  }
  .stages {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    column-gap: var(--space-4);
    counter-reset: stage;
  }
  .stages li {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    padding: 6px 0;
    border-bottom: 1px solid var(--c-forest-2);
    color: var(--c-on-forest-2);
    font-size: var(--text-sm);
    counter-increment: stage;
  }
  .stages li::before {
    content: counter(stage);
    min-width: 1.2em;
    color: var(--c-on-forest-muted);
    font-variant-numeric: tabular-nums;
  }
  .stages b {
    flex: 1;
    color: var(--c-on-forest);
    font-weight: 600;
  }
  .stages b::first-letter {
    text-transform: uppercase;
  }
  .factions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  .chead {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .chead h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  .count {
    min-width: 24px;
    padding: 0 7px;
    border-radius: var(--radius-pill);
    background: var(--c-sun);
    color: var(--c-on-sun);
    font-size: var(--text-xs);
    font-weight: 800;
    text-align: center;
    line-height: 22px;
  }
  .all {
    margin-left: auto;
    font-weight: 700;
    text-decoration: none;
  }

  .todo {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .todo li + li {
    border-top: 1px solid var(--c-line-soft);
  }
  .titem {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 60px;
    padding: var(--space-2);
    border-radius: var(--radius);
    color: var(--c-muted);
    text-decoration: none;
  }
  .titem:hover {
    background: var(--c-surface-2);
    color: var(--c-muted);
  }
  .tile {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: var(--radius);
    display: grid;
    place-items: center;
  }
  .tile.emaktab {
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
  }
  .tile.finish {
    border: 1.5px dashed var(--c-danger);
    color: var(--c-danger);
  }
  .tile.school {
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .ttext {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.3;
  }
  .ttext b {
    color: var(--c-dark);
  }
  .ttext .muted {
    font-size: var(--text-sm);
  }
  .hours {
    flex: none;
    padding: 1px 8px;
    border-radius: var(--radius-pill);
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
    font-weight: 700;
    font-size: var(--text-sm);
  }

  @media (max-width: 1100px) {
    .top {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
