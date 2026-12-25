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
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import Icon from '../../lib/ui/Icon.svelte';
  import Modal from '../../lib/ui/Modal.svelte';

  /**
   * "Как прошёл урок?" on the results page (stage 9, L5): how the children answered when the lesson
   * ended, and the teacher's own word — a mark from 1 to 5, what got in the way, a few lines. The
   * word is optional; it goes to the lesson's author and to the platform, without the teacher's name.
   *
   * The page keeps one line: the children's answers and the teacher's mark. The form itself is a
   * window (fix_bug F1): it opens by itself once, for the teacher who held the lesson and has not
   * rated it yet, closes when the word is saved, and opens again only from "Оценить урок".
   */
  let { sessionId }: { sessionId: string } = $props();

  let data = $state<SessionFeedback | null>(null);
  let open = $state(false);
  let rating = $state(0);
  let tags = $state<FeedbackTag[]>([]);
  let comment = $state('');
  let saving = $state<'idle' | 'saving' | 'error'>('idle');

  /** The window asks by itself once per lesson in this browser; "Позже" is an answer too. */
  const askedKey = $derived(`sinf.feedback.asked.${sessionId}`);

  function asked(): boolean {
    try {
      return localStorage.getItem(askedKey) !== null;
    } catch {
      return false;
    }
  }

  function markAsked(): void {
    try {
      localStorage.setItem(askedKey, '1');
    } catch {
      // Private mode: the window may ask again next time, nothing worse.
    }
  }

  function openForm(): void {
    const mine = data?.feedback;
    rating = mine?.rating ?? 0;
    tags = mine ? [...mine.tags] : [];
    comment = mine?.comment ?? '';
    saving = 'idle';
    open = true;
  }

  async function load(first: boolean): Promise<void> {
    try {
      // Only the counts change while the window is open: what the teacher types is not touched.
      data = await api.sessionFeedback(sessionId);
      if (first && data.canWrite && !data.feedback && !asked()) {
        markAsked();
        openForm();
      }
    } catch {
      // The results are there without it.
    }
  }

  async function save(): Promise<void> {
    if (rating < 1) return;
    saving = 'saving';
    try {
      data = await api.setSessionFeedback(sessionId, { rating, tags, comment });
      saving = 'idle';
      open = false;
      dialogs.toast(t('feedback.saved'), 'ok');
    } catch {
      saving = 'error';
    }
  }

  function toggle(tag: FeedbackTag): void {
    tags = tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag];
    saving = 'idle';
  }

  onMount(() => {
    void load(true);
    // The children answer in the minute after the lesson: the counts catch up by themselves.
    const timer = setInterval(() => void load(false), 10_000);
    const stop = setTimeout(() => clearInterval(timer), 3 * 60_000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  });

  const answered = $derived(data ? data.moods.liked + data.moods.ok + data.moods.hard : 0);
</script>

{#if data}
  <section class="strip" data-feedback-card>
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

    {#if data.canWrite}
      <div class="mine">
        {#if data.feedback}
          <span class="label">{t('feedback.yours')}</span>
          <span
            class="given"
            data-feedback-mine={data.feedback.rating}
            aria-label={t('feedback.rating.n', { n: data.feedback.rating })}
          >
            {#each [1, 2, 3, 4, 5] as n (n)}
              <span class:on={n <= data.feedback.rating}><Icon name="star" size={18} /></span>
            {/each}
          </span>
          <Button variant="ghost" size="sm" data-feedback-open onclick={openForm}
            >{t('feedback.change')}</Button
          >
        {:else}
          <Button variant="secondary" size="sm" data-feedback-open onclick={openForm}
            >{t('feedback.rate')}</Button
          >
        {/if}
      </div>
    {:else if data.feedback}
      <p class="soft">
        {t('feedback.given', { n: data.feedback.rating })}
        {#if data.feedback.comment}· {data.feedback.comment}{/if}
      </p>
    {/if}
  </section>
  {#if data.moods.hardBy.length > 0}
    <p class="soft hard" data-feedback-hard>
      {t('feedback.hardBy', { names: data.moods.hardBy.join(', ') })}
    </p>
  {/if}

  {#if data.canWrite}
    <Modal bind:open title={t('feedback.title')} width={560} class="feedback-window">
      <div class="form" data-feedback-form>
        <div class="row">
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
                <Icon name="star" size={30} />
              </button>
            {/each}
          </div>
        </div>
        <div class="row">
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
          rows="3"
          maxlength={FEEDBACK_COMMENT_MAX}
          placeholder={t('feedback.comment')}
          aria-label={t('feedback.comment')}
          bind:value={comment}
          oninput={() => (saving = 'idle')}
        ></textarea>
        <p class="soft" class:bad={saving === 'error'} role="status" data-feedback-state={saving}>
          {saving === 'error' ? t('common.error') : t('feedback.hint')}
        </p>
        <div class="actions">
          <Button variant="ghost" data-feedback-later onclick={() => (open = false)}
            >{t('feedback.later')}</Button
          >
          <Button disabled={rating < 1 || saving === 'saving'} onclick={() => void save()}
            >{t('feedback.save')}</Button
          >
        </div>
      </div>
    </Modal>
  {/if}
{/if}

<style>
  .strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .moods,
  .mine,
  .row {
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
  .hard {
    padding: 0 var(--space-4);
  }
  .given {
    display: inline-flex;
    color: var(--c-line-strong);
  }
  .given .on {
    color: var(--c-sun-strong);
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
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
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
