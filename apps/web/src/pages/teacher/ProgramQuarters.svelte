<script lang="ts">
  import type { ClassProgram, LessonSummary } from '@sinf/shared';
  import { loadCourses } from '../../lib/content.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import Icon from '../../lib/ui/Icon.svelte';

  /**
   * A class's programme by quarters (STAGE7 R8, the "Program" mock-up): four folds with a line on
   * the left, the quarter with the next lesson open; each lesson with its number, title and the
   * course's caption, a tick once held. Only the next lesson has "Prepare" and "Start lesson" — the
   * teacher goes in order, and the rest is there to look ahead.
   */
  let {
    info,
    classId,
    busyId,
    onStart,
  }: {
    info: ClassProgram;
    classId: string;
    busyId: string | null;
    onStart: (lessonId: string) => void;
  } = $props();

  const ROMAN = ['I', 'II', 'III', 'IV'] as const;

  /** Captions of the author's lessons ("Что было сначала… · 28 экранов"); own lessons have none. */
  let lessons = $state<ReadonlyMap<string, LessonSummary>>(new Map());
  $effect(() => {
    void loadCourses().then(
      (courses) =>
        (lessons = new Map(courses.flatMap((c) => c.lessons.map((l) => [l.id, l] as const)))),
      () => undefined,
    );
  });

  const quarters = $derived.by(() => {
    const numbered = info.items.map((item, i) => ({ ...item, num: i + 1 }));
    return ROMAN.map((roman, i) => {
      const items = numbered.filter((item) => item.quarter === i + 1);
      const done = items.filter((item) => item.done).length;
      const hasNext = !!info.next && items.some((item) => item.lessonId === info.next?.lessonId);
      const state =
        items.length === 0
          ? 'empty'
          : done === items.length
            ? 'done'
            : hasNext
              ? 'now'
              : done > 0
                ? 'part'
                : 'later';
      return { n: i + 1, roman, items, done, state };
    });
  });

  function range(items: { num: number }[]): string {
    const first = items[0]?.num ?? 0;
    const last = items[items.length - 1]?.num ?? 0;
    return first === last
      ? t('programs.quarterOne', { n: first })
      : t('programs.quarterRange', { from: first, to: last });
  }

  function caption(lessonId: string): string {
    const lesson = lessons.get(lessonId);
    if (!lesson) return '';
    const screens = t('teacher.lesson.screens', { count: lesson.screens });
    return lesson.sub ? `${lesson.sub} · ${screens}` : screens;
  }
</script>

<ol class="quarters" data-program-quarters>
  {#each quarters as q (q.n)}
    <li class="quarter {q.state}" data-program-quarter={q.n}>
      <details open={q.state === 'now'}>
        <summary>
          <span class="mark" aria-hidden="true">
            {#if q.state === 'done'}<Icon name="check" size={18} />{:else}{q.roman}{/if}
          </span>
          <span class="what">
            <b>{t('programs.quarter', { n: q.roman })}</b>
            {#if q.state === 'now'}<span class="now">· {t('programs.quarterNow')}</span>{/if}
            <span class="range">
              {q.items.length > 0 ? range(q.items) : t('programs.quarterEmpty')}
            </span>
          </span>
          <span class="state">
            {#if q.state === 'done'}
              {t('programs.quarterDone')}
            {:else if q.state === 'later'}
              {t('programs.quarterLater')}
            {:else if q.state !== 'empty'}
              {t('programs.quarterPart', { done: q.done, total: q.items.length })}
            {/if}
          </span>
          <span class="fold" aria-hidden="true"><Icon name="down" size={18} /></span>
        </summary>
        {#if q.items.length > 0}
          <ul class="lessons">
            {#each q.items as item (item.num)}
              {@const next = info.next?.lessonId === item.lessonId}
              <li
                class="lesson"
                class:next
                class:done={item.done}
                class:missing={item.missing}
                data-next={next ? item.lessonId : undefined}
                data-program-lesson={item.lessonId}
              >
                <span class="num" aria-hidden="true">
                  {#if item.done}<Icon name="check" size={16} />{:else}{item.num}{/if}
                </span>
                <span class="text">
                  <span class="title">
                    <span class="visually-hidden">{item.num}.</span>
                    {item.title}
                    {#if next}<span class="tag">{t('programs.nextMark')}</span>{/if}
                    {#if item.done}<span class="visually-hidden">— {t('programs.doneMark')}</span
                      >{/if}
                  </span>
                  {#if caption(item.lessonId)}<span class="sub">{caption(item.lessonId)}</span>{/if}
                </span>
                {#if next}
                  <span class="go">
                    <Button
                      size="sm"
                      variant="secondary"
                      href={`/teacher/lesson/${item.lessonId}/prep?class=${classId}`}
                    >
                      {t('dash.prepare')}
                    </Button>
                    <Button
                      size="sm"
                      disabled={busyId === item.lessonId}
                      onclick={() => onStart(item.lessonId)}
                    >
                      <Icon name="play" size={16} />
                      {t('teacher.lesson.start')}
                    </Button>
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </details>
    </li>
  {/each}
</ol>

<style>
  .quarters {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  .quarter {
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card);
  }
  .quarter.now {
    border-color: var(--c-accent);
  }
  summary {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    min-height: var(--control);
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  .fold {
    display: grid;
    color: var(--c-muted);
  }
  details[open] > summary .fold {
    transform: rotate(180deg);
  }
  .mark {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-weight: 800;
    background: var(--c-bg-2);
    color: var(--c-dark);
  }
  .done .mark {
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .now .mark {
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--space-2);
  }
  .what b {
    font-size: var(--text-md);
    color: var(--c-dark);
  }
  .now .what .now {
    color: var(--c-link);
    font-weight: 700;
  }
  .range {
    flex-basis: 100%;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .state {
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-weight: 600;
    text-align: right;
  }
  .lessons {
    list-style: none;
    margin: 0;
    padding: 0 var(--space-4) var(--space-3);
    position: relative;
  }
  /* The line that runs down the lesson numbers. */
  .lessons::before {
    content: '';
    position: absolute;
    left: calc(var(--space-4) + 15px);
    top: 0;
    bottom: var(--space-5);
    width: 2px;
    background: var(--c-line);
  }
  .lesson {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
  }
  .num {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: var(--text-sm);
    font-weight: 800;
    background: var(--c-surface);
    border: 2px solid var(--c-line);
    color: var(--c-muted);
  }
  .lesson.done .num {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  .lesson.next {
    margin: var(--space-1) calc(-1 * var(--space-2));
    padding: var(--space-3) var(--space-2);
    border-radius: var(--radius);
    background: var(--c-accent-softer);
  }
  .lesson.next .num {
    border-color: var(--c-accent);
    color: var(--c-accent-ink);
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .title {
    font-weight: 700;
    color: var(--c-dark);
  }
  .lesson.done .title {
    color: var(--c-text);
    font-weight: 600;
  }
  .missing .title {
    color: var(--c-muted);
    text-decoration: line-through;
  }
  .sub {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .tag {
    display: inline-block;
    margin-left: var(--space-2);
    padding: 0 var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--c-sun);
    color: var(--c-on-sun);
    font-size: var(--text-xs);
    font-weight: 800;
    vertical-align: 2px;
  }
  .go {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  @media (max-width: 640px) {
    .lesson.next {
      flex-wrap: wrap;
    }
    .lesson.next .go {
      flex-basis: 100%;
      padding-left: calc(32px + var(--space-3));
    }
    .state {
      display: none;
    }
  }
</style>
