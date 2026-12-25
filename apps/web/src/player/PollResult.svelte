<script lang="ts">
  import type { PollSummary } from '@sinf/shared';
  import { t } from '../lib/i18n/index.svelte.js';
  import PollFace from './PollFace.svelte';

  /**
   * What the class said, without names (stage 11, E2; ADR-034): counts for a traffic light and a
   * mood, a cloud for words, a list for sentences. The same on a child's screen, on the projector
   * and in the teacher's panel. Every count is a number beside its label, never a colour alone.
   */
  let { summary }: { summary: PollSummary } = $props();

  const most = $derived(Math.max(1, ...summary.counts));
  const top = $derived(Math.max(1, ...summary.texts.map((w) => w.n)));
  /** A word said by more children is larger, from 1 to 2.2 times. */
  const size = (n: number): string =>
    `${(1 + (1.2 * (n - 1)) / Math.max(1, top - 1)).toFixed(2)}em`;
</script>

<div class="result" data-poll-result={summary.mode}>
  {#if summary.mode === 'light' || summary.mode === 'mood'}
    <ul class="bars">
      {#each summary.counts as n, i (i)}
        <li>
          <span class="what">
            {#if summary.mode === 'light'}
              <i class="lamp l{i}" aria-hidden="true"></i>
            {:else}
              <PollFace mood={i} />
            {/if}
            {t(`poll.${summary.mode}.${i}`)}
          </span>
          <span class="track"><i class="fill" style="width:{(n / most) * 100}%"></i></span>
          <b class="n">{n}</b>
        </li>
      {/each}
    </ul>
  {:else if summary.texts.length === 0}
    <p class="none">{t('poll.noneYet')}</p>
  {:else if summary.mode === 'cloud'}
    <p class="cloud">
      {#each summary.texts as word, i (word.text)}
        <span class="w w{i % 4}" style="font-size:{size(word.n)}">{word.text}</span>
      {/each}
    </p>
  {:else}
    <ul class="said">
      {#each summary.texts as line (line.text)}
        <li>
          {line.text}{#if line.n > 1}<b class="times"> ×{line.n}</b>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .result {
    font-size: clamp(16px, 1.8vw, 24px);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .bars {
    display: grid;
    gap: var(--space-2);
  }
  .bars li {
    display: grid;
    grid-template-columns: minmax(9em, auto) minmax(0, 1fr) 2.5em;
    align-items: center;
    gap: var(--space-3);
  }
  .what {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: 700;
  }
  .what :global(svg) {
    width: 1.6em;
    height: 1.6em;
  }
  .lamp {
    width: 1.2em;
    height: 1.2em;
    border-radius: 50%;
  }
  .l0 {
    background: var(--c-ok);
  }
  .l1 {
    background: var(--c-sun);
  }
  .l2 {
    background: var(--c-danger);
  }
  .track {
    height: 0.9em;
    border-radius: var(--radius-sm);
    background: var(--c-bg-2);
    overflow: hidden;
  }
  .fill {
    display: block;
    height: 100%;
    min-width: 0;
    border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
    background: var(--c-accent);
  }
  .n {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .none {
    margin: 0;
    color: var(--c-muted);
  }
  .cloud {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    gap: var(--space-2) var(--space-4);
    margin: 0;
    line-height: 1.2;
  }
  .w {
    font-weight: 800;
    overflow-wrap: anywhere;
  }
  .w0 {
    color: var(--c-accent-strong);
  }
  .w1 {
    color: var(--c-forest);
  }
  .w2 {
    color: var(--c-info);
  }
  .w3 {
    color: var(--c-sun-ink);
  }
  .said {
    display: grid;
    gap: var(--space-2);
  }
  .said li {
    padding: var(--space-2) var(--space-4);
    border-left: 4px solid var(--c-accent);
    border-radius: var(--radius);
    background: var(--c-surface);
    overflow-wrap: anywhere;
  }
  .times {
    color: var(--c-muted);
  }
</style>
