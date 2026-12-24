<script lang="ts">
  import { pollSummary, type PollAnswer, type SessionPolls } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import PollResult from '../../player/PollResult.svelte';
  import { shortName } from './session/names.js';

  /**
   * "Рефлексия" on the results page (stage 11, E4; ADR-032): each reflection of the lesson held —
   * the counts, and who said what. Shown only when the lesson had reflections with answers.
   */
  let { sessionId }: { sessionId: string } = $props();

  let polls = $state<SessionPolls['polls']>([]);

  onMount(() => {
    void (async () => {
      try {
        polls = (await api.sessionPolls(sessionId)).polls;
      } catch {
        // The results are there without it.
      }
    })();
  });

  type Poll = SessionPolls['polls'][number];
  /** The counts of a reflection with buttons: every answer counted. */
  const summaryOf = (poll: Poll) =>
    pollSummary(
      poll.screen,
      poll.mode,
      poll.answers.map((a, i): PollAnswer => ({
        participantId: String(i),
        value: a.value,
        hidden: a.hidden,
        shown: true,
      })),
    );
  const textOf = (value: Poll['answers'][number]['value']): string =>
    Array.isArray(value) ? value.join(', ') : String(value);
  const chose = (poll: Poll, choice: number): string =>
    poll.answers
      .filter((a) => a.value === choice)
      .map((a) => shortName(a.name))
      .join(', ');
</script>

{#if polls.length > 0}
  <section class="card report" data-poll-report>
    <header>
      <h2>{t('poll.report.title')}</h2>
      <span class="soft">{t('poll.report.note')}</span>
    </header>
    {#each polls as poll (poll.screen)}
      {@const words = poll.mode === 'sentence' || poll.mode === 'cloud'}
      <article data-poll-screen={poll.screen}>
        <h3>
          {poll.question || (poll.mode === 'sentence' ? '' : t(`poll.ask.${poll.mode}`))}
          <span class="soft">
            · {t(`poll.mode.${poll.mode}`)} · {t('poll.report.count', { n: poll.answers.length })}
          </span>
        </h3>
        {#if words}
          <ul class="said">
            {#each poll.answers as a, i (i)}
              <li class:off={a.hidden}>
                <b>{shortName(a.name)}</b>
                <span>{textOf(a.value)}</span>
                {#if a.hidden}<em>{t('poll.class.hidden')}</em>{/if}
              </li>
            {/each}
          </ul>
        {:else}
          {@const summary = summaryOf(poll)}
          <PollResult {summary} />
          <ul class="who">
            {#each summary.counts as n, i (i)}
              {#if n > 0}
                <li><b>{t(`poll.${poll.mode}.${i}`)}:</b> {chose(poll, i)}</li>
              {/if}
            {/each}
          </ul>
        {/if}
      </article>
    {/each}
  </section>
{/if}

<style>
  .report {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2) var(--space-3);
  }
  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-md);
  }
  .soft {
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }
  article {
    padding-top: var(--space-3);
    border-top: 1px solid var(--c-line-soft);
    font-size: var(--text-md);
  }
  /* The summary is drawn for a projector; on a page of results it is a small table. */
  article :global([data-poll-result]) {
    font-size: var(--text-md);
    max-width: 560px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .said {
    display: grid;
    gap: var(--space-1);
  }
  .said li {
    display: grid;
    grid-template-columns: 10em minmax(0, 1fr) auto;
    gap: var(--space-2);
  }
  .said .off span {
    color: var(--c-muted);
    text-decoration: line-through;
  }
  .said em {
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-style: normal;
  }
  .who {
    display: grid;
    gap: var(--space-1);
    margin-top: var(--space-2);
    font-size: var(--text-sm);
  }
</style>
