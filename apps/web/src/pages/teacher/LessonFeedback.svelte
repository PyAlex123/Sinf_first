<script lang="ts">
  import { FEEDBACK_TAGS, registerDate, type LessonFeedbackSummary } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import type { PageProps } from '../../lib/router.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';

  /**
   * Everything said about one lesson (stage 9, L5), for its author and for the platform: the mean
   * mark, what got in the way, how the children answered, the teachers' lines — without names.
   */
  let { params }: PageProps = $props();
  const lessonId = $derived(params['id'] ?? '');

  let summary = $state<LessonFeedbackSummary | null>(null);
  let error = $state<string | null>(null);

  onMount(() => {
    api.lessonFeedback(lessonId).then(
      (got) => (summary = got),
      (e: unknown) => {
        error =
          e instanceof ApiError && e.status === 404 ? t('feedback.notYours') : t('common.error');
      },
    );
  });

  const children = $derived(
    summary ? summary.moods.liked + summary.moods.ok + summary.moods.hard : 0,
  );
  const usedTags = $derived(
    summary ? FEEDBACK_TAGS.filter((tag) => (summary?.tags[tag] ?? 0) > 0) : [],
  );
</script>

<AppShell>
  {#if error}
    <Notice kind="error">{error}</Notice>
  {:else if !summary}
    <p aria-busy="true" class="soft">{t('common.loading')}</p>
  {:else}
    <PageHeader
      crumbs={[
        { href: `/teacher/lesson/${lessonId}`, label: summary.lessonTitle },
        { label: t('feedback.page') },
      ]}
      title={t('feedback.page')}
      subtitle={summary.lessonTitle}
    />
    {#if summary.count === 0 && children === 0}
      <EmptyState icon="star" title={t('feedback.none')} text={t('feedback.none.hint')} />
    {:else}
      <ul class="stats" data-feedback-summary>
        <li>
          <b>{summary.rating === null ? '—' : summary.rating.toFixed(1).replace('.', ',')}</b>
          <span>{t('feedback.mean', { n: summary.count })}</span>
        </li>
        <li><b>😀 {summary.moods.liked}</b><span>{t('mood.liked')}</span></li>
        <li><b>🙂 {summary.moods.ok}</b><span>{t('mood.ok')}</span></li>
        <li><b>😕 {summary.moods.hard}</b><span>{t('mood.hard')}</span></li>
      </ul>
      {#if usedTags.length > 0}
        <p class="tags">
          {#each usedTags as tag (tag)}
            <span class="tag">{t(`feedback.tag.${tag}`)} <b>{summary.tags[tag]}</b></span>
          {/each}
        </p>
      {/if}
      <ul class="comments">
        {#each summary.comments as c, i (i)}
          <li data-feedback-comment>
            <span class="meta">
              {registerDate(c.date)} ·
              <span class="rate"><Icon name="star" size={14} />{c.rating}</span>
              {#each c.tags as tag (tag)}· {t(`feedback.tag.${tag}`)}{/each}
            </span>
            {#if c.comment}<p>{c.comment}</p>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</AppShell>

<style>
  .soft {
    color: var(--c-muted);
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
  }
  .stats li {
    display: flex;
    flex-direction: column;
    min-width: 140px;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .stats b {
    font-size: var(--text-xl);
    color: var(--c-dark);
  }
  .stats span {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0 0 var(--space-4);
  }
  .tag {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius);
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
    font-size: var(--text-sm);
  }
  .comments {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .comments li {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .comments p {
    margin: var(--space-1) 0 0;
  }
  .meta {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .rate {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--c-sun-ink);
    font-weight: 700;
  }
</style>
