<script lang="ts">
  import type { FeedbackBrief } from '@sinf/shared';
  import { api } from '../../lib/api.js';
  import { loadLessonBundle, type LessonBundle } from '../../lib/content.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { startLesson } from '../../lib/start-lesson.js';
  import type { PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import FocusBar from '../../lib/ui/FocusBar.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import LessonPlayer from '../../player/LessonPlayer.svelte';

  /**
   * A lesson as the class will see it (STAGE7 R8): the light bar of "Prepare for the lesson" above
   * the player — back to the lessons, "Prepare" and "Start lesson" for the class in the address
   * (`?class=`), else the first one.
   */
  let { params, query }: PageProps = $props();
  const lessonId = $derived(params['id'] ?? '');
  let bundle = $state<LessonBundle | null>(null);
  let error = $state<string | null>(null);
  let startError = $state<string | null>(null);
  let starting = $state(false);
  // `?s=` only seeds the starting screen; later navigation is local state.
  // svelte-ignore state_referenced_locally
  let index = $state(Math.max(0, Number(query.get('s') ?? 1) - 1));

  const classes = $derived(me.value?.classes ?? []);
  const cls = $derived(classes.find((c) => c.id === query.get('class')) ?? classes[0] ?? null);

  $effect(() => {
    me.load().catch(() => undefined);
  });

  $effect(() => {
    const id = lessonId;
    bundle = null;
    error = null;
    loadLessonBundle(id).then(
      (b) => (bundle = b),
      (e: unknown) => (error = e instanceof Error ? e.message : String(e)),
    );
  });

  /** What was said of this lesson: only its author and the platform get an answer (L5). */
  let feedback = $state<FeedbackBrief | null>(null);
  $effect(() => {
    const id = lessonId;
    feedback = null;
    api.lessonFeedbackBrief(id).then(
      (got) => {
        if (id === lessonId) feedback = got;
      },
      () => undefined,
    );
  });

  async function start(): Promise<void> {
    if (!cls) return;
    starting = true;
    startError = null;
    try {
      // Asks first when the lesson's preparation was not read (stage 9, L2).
      if (!(await startLesson(cls.id, lessonId))) starting = false;
    } catch (e) {
      startError = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
      starting = false;
    }
  }

  const title = $derived(
    bundle
      ? bundle.lesson.group === 'own'
        ? bundle.lesson.title
        : `${t('teacher.lesson.number', { num: bundle.lesson.num })}. ${bundle.lesson.title}`
      : '',
  );
</script>

<div class="screen">
  <FocusBar
    back={bundle?.lesson.group === 'own'
      ? '/teacher/lessons/mine'
      : `/teacher/lessons${bundle ? `?course=${bundle.course.id}` : ''}`}
    eyebrow={t('lesson.preview')}
    {title}
    sub={bundle ? t('teacher.lesson.screens', { count: bundle.lesson.screens.length }) : undefined}
  >
    {#if bundle}
      {#if feedback?.visible && feedback.count > 0}
        <!-- For the lesson's author and the platform: what teachers said of it (stage 9, L5). -->
        <Button variant="ghost" href={`/teacher/lesson/${lessonId}/feedback`} data-feedback-link>
          {t('feedback.link', {
            rating: (feedback.rating ?? 0).toFixed(1).replace('.', ','),
            n: feedback.count,
          })}
        </Button>
      {/if}
      {#if bundle.lesson.group === 'own'}
        <Button
          variant="ghost"
          download
          href={api.lessonPlanUrl(lessonId, i18n.locale)}
          data-plan-download
        >
          {t('plan.download')}
        </Button>
      {/if}
      <Button
        variant="secondary"
        href={`/teacher/lesson/${lessonId}/prep${cls ? `?class=${cls.id}` : ''}`}
        data-prep-link
      >
        {t('dash.prepare')}
      </Button>
      <Button disabled={!cls || starting} onclick={() => void start()}>
        <Icon name="play" />
        {cls ? t('lesson.startFor', { name: cls.name }) : t('teacher.lesson.start')}
      </Button>
    {/if}
  </FocusBar>
  {#if startError}<div class="note"><Notice kind="error">{startError}</Notice></div>{/if}
  <div class="body">
    {#if error}
      <div class="note"><Notice kind="error">{error}</Notice></div>
    {:else if bundle}
      <LessonPlayer lesson={bundle.lesson} course={bundle.course} pics={bundle.pics} bind:index />
    {:else}
      <div class="note" aria-busy="true">{t('common.loading')}</div>
    {/if}
  </div>
</div>

<style>
  .screen {
    height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--c-bg);
  }
  .body {
    flex: 1;
    min-height: 0;
  }
  .note {
    padding: var(--space-3) var(--space-5);
  }
</style>
