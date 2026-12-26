<script lang="ts">
  import {
    pollSummary,
    pollWaiting,
    type PollAnswer,
    type PollMode,
    type SessionState,
  } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import type { SessionStore } from '../../../lib/stores/session.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import PollResult from '../../../player/PollResult.svelte';
  import { shortName } from './names.js';

  /**
   * "Ответы класса" under a reflection in the teacher's panel (stage 11, E4; ADR-032): who said
   * what — for the teacher's eyes only — and the button that shows the class a summary without
   * names. A child's words can be taken out before or after.
   */
  let {
    store,
    session,
    screen,
    mode,
  }: { store: SessionStore; session: SessionState; screen: number; mode: PollMode } = $props();

  const answers = $derived<PollAnswer[]>(session.polls[String(screen)] ?? []);
  const here = $derived(Object.values(session.participants).filter((p) => p.online).length);
  const onScreens = $derived(session.pollShown?.index === screen);
  const waiting = $derived(pollWaiting(answers));
  const words = $derived(mode === 'sentence' || mode === 'cloud');
  /** Buttons are counted whole; what the class would see of the words is shown as it would be. */
  const summary = $derived(pollSummary(screen, mode, answers));

  const nameOf = (id: string): string => {
    const p = session.participants[id];
    return p?.name ? shortName(p.name) : `№ ${p?.number ?? '?'}`;
  };
  const textOf = (a: PollAnswer): string =>
    Array.isArray(a.value) ? a.value.join(', ') : String(a.value);
  /** Who pressed each button: the teacher wants to know who found it hard, not only how many. */
  const whoChose = $derived(
    summary.counts.map((_, choice) =>
      answers.filter((a) => a.value === choice).map((a) => nameOf(a.participantId)),
    ),
  );
</script>

<section class="card answers" data-poll-answers={mode}>
  <header>
    <h3>{t('poll.class.title')}</h3>
    <span class="count" data-poll-answered
      >{t('poll.answered', { n: answers.length, of: Math.max(here, answers.length) })}</span
    >
  </header>

  {#if answers.length === 0}
    <p class="soft">{t('poll.noneYet')}</p>
  {:else if words}
    <ul class="list">
      {#each answers as a (a.participantId)}
        <li class:off={a.hidden} data-answer>
          <b class="who">{nameOf(a.participantId)}</b>
          <span class="said">{textOf(a)}</span>
          {#if a.hidden}
            <span class="tag">{t('poll.class.hidden')}</span>
          {:else if onScreens && !a.shown}
            <span class="tag new">{t('poll.class.new')}</span>
          {/if}
          <Button
            size="sm"
            variant="ghost"
            data-answer-hide
            onclick={() => store.pollHide(screen, a.participantId, !a.hidden)}
            >{a.hidden ? t('poll.class.back') : t('poll.class.take')}</Button
          >
        </li>
      {/each}
    </ul>
  {:else}
    <PollResult {summary} />
    <ul class="chosen">
      {#each whoChose as names, i (i)}
        {#if names.length > 0}
          <li><b>{t(`poll.${mode}.${i}`)}:</b> {names.join(', ')}</li>
        {/if}
      {/each}
    </ul>
  {/if}

  <footer>
    {#if onScreens}
      <span class="on" data-poll-on>{t('poll.class.onScreens')}</span>
      {#if words && waiting > 0}
        <Button size="sm" data-poll-show onclick={() => store.pollShow(screen)}
          >{t('poll.class.showNew', { n: waiting })}</Button
        >
      {/if}
      <Button size="sm" variant="secondary" data-poll-off onclick={() => store.pollShow(null)}
        >{t('poll.class.hide')}</Button
      >
    {:else}
      <span class="soft note">{t('poll.class.private')}</span>
      <Button
        size="sm"
        data-poll-show
        disabled={answers.length === 0}
        onclick={() => store.pollShow(screen)}>{t('poll.class.show')}</Button
      >
    {/if}
  </footer>
</section>

<style>
  .answers {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
  }
  header,
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  h3 {
    margin: 0;
    font-size: var(--text-lg);
  }
  .count {
    color: var(--c-muted);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .soft {
    margin: 0;
    color: var(--c-muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .list {
    display: grid;
    gap: var(--space-1);
    max-height: 280px;
    overflow-y: auto;
  }
  .list li {
    display: grid;
    grid-template-columns: 9em minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius);
  }
  .list li:nth-child(odd) {
    background: var(--c-surface-2);
  }
  .who {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .said {
    overflow-wrap: anywhere;
  }
  .off .said {
    color: var(--c-muted);
    text-decoration: line-through;
  }
  .tag {
    padding: 0 var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--c-bg-2);
    color: var(--c-muted);
    font-size: var(--text-xs);
    font-weight: 700;
    white-space: nowrap;
  }
  .tag.new {
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
  }
  .chosen {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }
  footer {
    justify-content: flex-end;
    border-top: 1px solid var(--c-line);
    padding-top: var(--space-3);
  }
  .note {
    flex: 1 1 260px;
    font-size: var(--text-sm);
  }
  .on {
    flex: 1 1 200px;
    color: var(--c-ok);
    font-weight: 700;
  }
</style>
