<script lang="ts">
  import {
    FEEDBACK_COMMENT_MAX,
    FEEDBACK_TAGS,
    type FeedbackTag,
    type SessionFeedback,
  } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import Icon from '../../lib/ui/Icon.svelte';

  /**
   * "Как прошёл урок?" on the results page (stage 9, L5): how the children answered when the lesson
   * ended, and the teacher's own word — a mark from 1 to 5, what got in the way, a few lines. The
   * word is optional; it goes to the lesson's author and to the platform, without the teacher's name.
   */
  let { sessionId }: { sessionId: string } = $props();

  let data = $state<SessionFeedback | null>(null);
  let rating = $state(0);
  let tags = $state<FeedbackTag[]>([]);
  let comment = $state('');
  let saving = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');

  function take(got: SessionFeedback): void {
    data = got;
    if (got.feedback && saving !== 'saving') {
      rating = got.feedback.rating;
      tags = [...got.feedback.tags];
      comment = got.feedback.comment;
    }
  }

  async function load(): Promise<void> {
    try {
      take(await api.sessionFeedback(sessionId));
    } catch {
      // The results are there without it.
    }
  }

  async function save(): Promise<void> {
    if (rating < 1) return;
    saving = 'saving';
    try {
      const got = await api.setSessionFeedback(sessionId, { rating, tags, comment });
      saving = 'saved';
      take(got);
    } catch {
      saving = 'error';
    }
  }

  function toggle(tag: FeedbackTag): void {
    tags = tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag];
    saving = 'idle';
  }

  onMount(() => {
    void load();
    // The children answer in the minute after the lesson: the counts catch up by themselves.
    const timer = setInterval(() => void load(), 10_000);
    const stop = setTimeout(() => clearInterval(timer), 3 * 60_000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  });

  const answered = $derived(data ? data.moods.liked + data.moods.ok + data.moods.hard : 0);
</script>

{#if data}
  <section class="card" data-feedback-card>
    <h2>{t('feedback.title')}</h2>

    <div class="moods" data-feedback-moods>
      <span class="label">{t('feedback.children')}</span>
      {#if answered === 0}
        <span class="soft">{t('feedback.children.none')}</span>
      {:else}
        <span class="mood">😀 {t('mood.liked')} <b>{data.moods.liked}</b></span>
        <span class="mood">🙂 {t('mood.ok')} <b>{data.moods.ok}</b></span>
        <span class="mood" class:warn={data.moods.hard > 0}
          >😕 {t('mood.hard')} <b>{data.moods.hard}</b></span
        >
        {#if data.moods.silent > 0}
          <span class="soft">{t('feedback.children.silent', { n: data.moods.silent })}</span>
        {/if}
      {/if}
    </div>
    {#if data.moods.hardBy.length > 0}
      <p class="soft" data-feedback-hard>
        {t('feedback.hardBy', { names: data.moods.hardBy.join(', ') })}
      </p>
    {/if}

    {#if data.canWrite}
      <div class="mine">
        <span class="label">{t('feedback.yours')}</span>
        <div class="stars" role="radiogroup" aria-label={t('feedback.rating')}>
          {#each [1, 2, 3, 4, 5] as n (n)}
            <button
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={t('feedback.rating.n', { n })}
              class:on={n <= rating}
              data-rating={n}
              onclick={() => {
                rating = n;
                saving = 'idle';
              }}
            >
              <Icon name="star" size={26} />
            </button>
          {/each}
        </div>
      </div>
      <div class="tags">
        {#each FEEDBACK_TAGS as tag (tag)}
          <button
            type="button"
            class="tag"
            class:on={tags.includes(tag)}
            aria-pressed={tags.includes(tag)}
            data-tag={tag}
            onclick={() => toggle(tag)}>{t(`feedback.tag.${tag}`)}</button
          >
        {/each}
      </div>
      <textarea
        rows="2"
        maxlength={FEEDBACK_COMMENT_MAX}
        placeholder={t('feedback.comment')}
        aria-label={t('feedback.comment')}
        bind:value={comment}
        oninput={() => (saving = 'idle')}
      ></textarea>
      <div class="actions">
        <Button disabled={rating < 1 || saving === 'saving'} onclick={() => void save()}
          >{t('feedback.save')}</Button
        >
        <span
          class="soft"
          class:bad={saving === 'error'}
          role="status"
          data-feedback-state={saving}
        >
          {#if saving === 'saved'}{t('feedback.saved')}{:else if saving === 'error'}{t(
              'common.error',
            )}{:else if rating < 1}{t('feedback.hint')}{/if}
        </span>
      </div>
    {:else if data.feedback}
      <p class="soft">
        {t('feedback.given', { n: data.feedback.rating })}
        {#if data.feedback.comment}· {data.feedback.comment}{/if}
      </p>
    {/if}
  </section>
{/if}

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  h2 {
    margin: 0;
    font-size: var(--text-md);
  }
  .moods,
  .mine,
  .tags,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .label {
    font-weight: 700;
    color: var(--c-dark);
  }
  .mood {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius);
    background: var(--c-surface-2);
  }
  .mood.warn {
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
  }
  .soft {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .soft.bad {
    color: var(--c-danger);
  }
  .stars {
    display: flex;
    gap: 2px;
  }
  .stars button {
    padding: var(--space-1);
    border: 0;
    background: none;
    color: var(--c-line-strong);
    cursor: pointer;
  }
  .stars button.on {
    color: var(--c-sun-strong);
  }
  .tag {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .tag.on {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    resize: vertical;
  }
</style>
