<script lang="ts">
  import type { Pics } from '@sinf/shared';
  import { t } from '../i18n/index.svelte.js';

  /**
   * The child's own code (CLAUDE.md §4.1): the cells filled so far, then big buttons — pictures for
   * the little ones, digits for the others — and "Стереть". The same pad on a classroom computer,
   * in a browser and at home. Every button is at least 64 px: a first grader presses with a finger.
   */
  let {
    kind,
    choices,
    pics = {},
    entered,
    length,
    busy = false,
    mask = false,
    onpress,
    onclear,
  }: {
    kind: 'pics' | 'digits';
    choices: readonly string[];
    pics?: Pics;
    entered: readonly string[];
    length: number;
    busy?: boolean;
    /** At home the digits are hidden as they are typed: a phone may be looked over. */
    mask?: boolean;
    onpress: (key: string) => void;
    onclear: () => void;
  } = $props();
</script>

<div class="pad" class:digits={kind === 'digits'}>
  <div class="slots" aria-live="polite">
    {#each Array.from({ length }) as _, i (i)}
      <div class="slot" class:filled={!!entered[i]}>
        {#if entered[i]}
          {#if kind === 'digits'}
            <b>{mask ? '•' : entered[i]}</b>
          {:else}
            {@html pics[entered[i] ?? ''] ?? ''}
          {/if}
        {/if}
      </div>
    {/each}
  </div>
  <div class="choices">
    {#each choices as key, i (key)}
      <button
        type="button"
        class="choice"
        class:digit={kind === 'digits'}
        class:alt={i % 2 === 1}
        disabled={busy}
        onclick={() => onpress(key)}
      >
        {#if kind === 'digits'}<b>{key}</b>{:else}{@html pics[key] ?? ''}{/if}
      </button>
    {/each}
  </div>
  <button type="button" class="clear" disabled={entered.length === 0 || busy} onclick={onclear}>
    {t('join.clear')}
  </button>
</div>

<style>
  .pad {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
  }
  .slots {
    display: flex;
    gap: var(--space-2);
  }
  .slot {
    width: 72px;
    height: 64px;
    border: 2px dashed var(--c-line-strong);
    border-radius: var(--radius);
    background: var(--c-surface);
    display: grid;
    place-items: center;
    overflow: hidden;
  }
  .digits .slot {
    width: 56px;
  }
  .slot.filled {
    border: 2px solid var(--c-accent);
  }
  .slot :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }
  .slot b {
    font-size: var(--text-2xl);
    color: var(--c-dark);
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
    width: min(100%, 420px);
  }
  .digits .choices {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    width: min(100%, 440px);
  }
  .choice {
    aspect-ratio: 5 / 4;
    min-height: 64px;
    padding: var(--space-1);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-sun-softer);
    box-shadow: 0 4px 0 var(--c-line);
    overflow: hidden;
    cursor: pointer;
  }
  .choice.alt {
    background: var(--c-accent-softer);
  }
  .digit {
    aspect-ratio: 1;
    background: var(--c-surface);
  }
  .digit.alt {
    background: var(--c-surface);
  }
  .choice:hover {
    border-color: var(--c-accent);
  }
  .choice:active {
    transform: translateY(3px);
    box-shadow: 0 1px 0 var(--c-line);
    background: var(--c-accent-soft);
  }
  .choice:disabled {
    cursor: default;
    opacity: 0.6;
  }
  .choice :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
    border-radius: var(--radius);
  }
  .choice b {
    font-size: var(--text-2xl);
    color: var(--c-dark);
  }
  .clear {
    min-height: var(--control-lg);
    padding: 0 var(--space-5);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: 0 3px 0 var(--c-line);
    color: var(--c-dark);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .clear:disabled {
    cursor: default;
    color: var(--c-muted);
    box-shadow: none;
  }
</style>
