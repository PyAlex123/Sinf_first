<script lang="ts">
  import {
    POLL_CHOICES,
    POLL_SENTENCE_MAX,
    POLL_WORD_MAX,
    POLL_WORDS,
    type PollScreen,
    type PollSummary,
    type PollValue,
  } from '@sinf/shared';
  import { t } from '../../lib/i18n/index.svelte.js';
  import PollFace from '../PollFace.svelte';
  import PollResult from '../PollResult.svelte';

  /**
   * A reflection (stage 11, E2; ADR-034): a traffic light, a mood, a sentence to finish, a cloud of
   * words. One answer; it goes to the teacher. What the class said appears here only when the
   * teacher shows it — as counts and words, without names.
   */
  let {
    screen,
    done = false,
    frozen = false,
    interactive = true,
    shown = null,
    answered = null,
    onAnswer,
  }: {
    screen: PollScreen;
    /** This child has answered (after a reload too). */
    done?: boolean;
    frozen?: boolean;
    /** `false` on the projector and in the teacher's panel: the class answers, not this screen. */
    interactive?: boolean;
    /** The class's answers, when the teacher shows them. */
    shown?: PollSummary | null;
    /** How many answered, for the screens that only show. */
    answered?: { n: number; of: number } | null;
    onAnswer?: (value: PollValue) => void;
  } = $props();

  let sentence = $state('');
  let words = $state<string[]>(Array.from({ length: POLL_WORDS }, () => ''));
  let sent = $state(false);

  const closed = $derived(done || sent);
  const question = $derived(
    screen.text || (screen.mode === 'sentence' ? '' : t(`poll.ask.${screen.mode}`)),
  );
  const cleanWords = $derived(words.map((w) => w.trim().split(/\s+/)[0] ?? '').filter(Boolean));
  const ready = $derived(
    screen.mode === 'sentence' ? sentence.trim().length > 0 : cleanWords.length > 0,
  );

  function send(value: PollValue): void {
    if (closed || frozen || !interactive) return;
    sent = true;
    onAnswer?.(value);
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (!ready) return;
    send(screen.mode === 'sentence' ? sentence.trim() : cleanWords);
  }
</script>

<section class="poll" data-poll={screen.mode} data-answered={closed ? '' : undefined}>
  <h2>{question}</h2>

  {#if shown}
    <PollResult summary={shown} />
  {/if}

  {#if !interactive}
    {#if !shown}<p class="wait">{t('poll.onComputers')}</p>{/if}
    {#if answered}
      <p class="count" data-poll-count>{t('poll.answered', { n: answered.n, of: answered.of })}</p>
    {/if}
  {:else if closed}
    <p class="thanks" role="status">{t('poll.thanks')}</p>
  {:else if screen.mode === 'light'}
    <div class="choices">
      {#each { length: POLL_CHOICES.light } as _, i (i)}
        <button type="button" class="lamp l{i}" disabled={frozen} onclick={() => send(i)}>
          <i aria-hidden="true"></i>
          <span>{t(`poll.light.${i}`)}</span>
        </button>
      {/each}
    </div>
  {:else if screen.mode === 'mood'}
    <div class="choices">
      {#each { length: POLL_CHOICES.mood } as _, i (i)}
        <button type="button" class="mood" disabled={frozen} onclick={() => send(i)}>
          <PollFace mood={i} />
          <span>{t(`poll.mood.${i}`)}</span>
        </button>
      {/each}
    </div>
  {:else}
    <form onsubmit={submit}>
      {#if screen.mode === 'sentence'}
        <input
          class="typed"
          bind:value={sentence}
          maxlength={POLL_SENTENCE_MAX}
          disabled={frozen}
          placeholder={t('poll.sentenceHere')}
          aria-label={question}
          autocomplete="off"
        />
      {:else}
        <p class="hint">{t('poll.oneWord')}</p>
        <div class="words">
          {#each words as _, i (i)}
            <input
              class="typed"
              bind:value={words[i]}
              maxlength={POLL_WORD_MAX}
              disabled={frozen}
              placeholder={t('poll.word', { n: i + 1 })}
              aria-label={t('poll.word', { n: i + 1 })}
              autocomplete="off"
            />
          {/each}
        </div>
      {/if}
      <button type="submit" class="go" disabled={!ready || frozen}>{t('poll.send')}</button>
    </form>
  {/if}
</section>

<style>
  /* The lesson's stage does not scroll: the reflection fills it, centred, and scrolls if it must. */
  .poll {
    position: absolute;
    inset: 0;
    display: grid;
    align-content: safe center;
    gap: var(--space-4);
    width: min(100%, 980px);
    margin: 0 auto;
    padding: var(--space-4);
    overflow-y: auto;
    text-align: center;
  }
  h2 {
    margin: 0;
    font-size: clamp(24px, 3.2vw, 44px);
    line-height: var(--leading-tight);
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-4);
  }
  .lamp,
  .mood {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    width: clamp(120px, 17vw, 200px);
    padding: var(--space-3);
    border: 2px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    font-weight: 700;
    font-size: clamp(16px, 1.7vw, 22px);
    cursor: pointer;
  }
  .lamp:hover:not(:disabled),
  .mood:hover:not(:disabled) {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .lamp:focus-visible,
  .mood:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
  .lamp i {
    width: clamp(64px, 9vw, 110px);
    aspect-ratio: 1;
    border-radius: 50%;
    border: 4px solid var(--c-dark);
  }
  .l0 i {
    background: var(--c-ok);
  }
  .l1 i {
    background: var(--c-sun);
  }
  .l2 i {
    background: var(--c-danger);
  }
  .mood {
    width: clamp(100px, 13vw, 160px);
  }
  .mood :global(svg) {
    width: clamp(56px, 8vw, 96px);
    height: clamp(56px, 8vw, 96px);
  }
  form {
    display: grid;
    gap: var(--space-3);
    justify-items: center;
  }
  .words {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
  }
  .typed {
    width: min(100%, 640px);
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--c-field-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    font: inherit;
    font-size: clamp(20px, 2.4vw, 30px);
    text-align: center;
  }
  .words .typed {
    width: min(100%, 240px);
  }
  .go {
    min-height: var(--tap);
    padding: 0 var(--space-6);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font: inherit;
    font-weight: 800;
    font-size: var(--text-lg);
    cursor: pointer;
  }
  .go:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .hint,
  .wait,
  .count {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-lg);
  }
  .count {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .thanks {
    margin: 0;
    color: var(--c-ok);
    font-size: var(--text-xl);
    font-weight: 800;
  }
</style>
