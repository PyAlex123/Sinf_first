<script lang="ts">
  import { registerDate, type FeedbackList } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api } from '../lib/api.js';
  import { t } from '../lib/i18n/index.svelte.js';
  import Card from '../lib/ui/Card.svelte';

  /**
   * What teachers said of the lessons they held (stage 9, L5), for the superadmin: the lessons with
   * feedback, the most talked about first; a lesson opens everything said about it.
   */
  let lessons = $state<FeedbackList['lessons']>([]);
  let error = $state(false);

  onMount(() => {
    api.adminFeedback().then(
      (got) => (lessons = got.lessons),
      () => (error = true),
    );
  });
</script>

<Card>
  <h2>{t('feedback.admin')}</h2>
  {#if error}<p class="muted">{t('common.error')}</p>{/if}
  {#if lessons.length === 0}
    <p class="muted">{t('feedback.admin.none')}</p>
  {:else}
    <ul data-admin-feedback>
      {#each lessons as l (l.lessonId)}
        <li>
          <a href={`/teacher/lesson/${l.lessonId}/feedback`}>{l.lessonTitle}</a>
          <span class="muted">
            {t('feedback.admin.row', {
              rating: l.rating.toFixed(1).replace('.', ','),
              n: l.count,
              date: registerDate(l.lastDate),
            })}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</Card>

<style>
  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-3);
  }
  a {
    color: var(--c-link);
    font-weight: 600;
  }
  .muted {
    margin: 0;
    color: var(--c-muted);
  }
</style>
