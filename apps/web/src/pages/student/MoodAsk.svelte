<script lang="ts">
  import { LESSON_MOODS, type LessonMood } from '@sinf/shared';
  import { api } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';

  /**
   * "Как тебе урок?" on the child's last screen (stage 9, L5): three big buttons with a face and a
   * word, no typing — a first-grader answers with one press. The answer may be changed while the
   * screen is there; a failure is not the child's worry, the lesson is over either way.
   */
  let {
    sessionId,
    token,
    onAnswer,
  }: {
    sessionId: string;
    token: string;
    /** The child pressed a button: the classroom app may go back to waiting sooner. */
    onAnswer?: () => void;
  } = $props();

  const FACES: Record<LessonMood, string> = { liked: '😀', ok: '🙂', hard: '😕' };
  let chosen = $state<LessonMood | null>(null);

  function choose(mood: LessonMood): void {
    chosen = mood;
    onAnswer?.();
    void api.setMood(sessionId, token, mood).catch(() => undefined);
  }
</script>

<div class="ask" data-mood-ask>
  <p class="q">{chosen ? t('mood.thanks') : t('mood.ask')}</p>
  <div class="row">
    {#each LESSON_MOODS as mood (mood)}
      <button
        type="button"
        class:on={chosen === mood}
        aria-pressed={chosen === mood}
        data-mood={mood}
        onclick={() => choose(mood)}
      >
        <span class="face" aria-hidden="true">{FACES[mood]}</span>
        {t(`mood.${mood}`)}
      </button>
    {/each}
  </div>
</div>

<style>
  .ask {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
  }
  .q {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: 700;
    color: var(--c-dark);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-3);
  }
  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-1);
    min-width: 132px;
    padding: var(--space-3) var(--space-4);
    border: 2px solid var(--c-line-strong);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--c-accent);
  }
  button.on {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .face {
    font-size: 44px;
    line-height: 1.1;
  }
</style>
