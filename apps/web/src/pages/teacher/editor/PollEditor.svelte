<script lang="ts">
  import { POLL_MODES, pollProblem, type PollBlock } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';

  /**
   * A reflection in the constructor (stage 11, E3): its kind and its question. A traffic light, a
   * mood and a cloud have a question of their own; a sentence to finish needs its beginning.
   */
  let { block = $bindable() }: { block: PollBlock } = $props();

  const problem = $derived(pollProblem(block));
  const PRESETS = [1, 2, 3, 4, 5] as const;
</script>

<h2>{t('editor.poll.title')}</h2>
<fieldset>
  <legend>{t('editor.poll.mode')}</legend>
  <div class="modes">
    {#each POLL_MODES as mode (mode)}
      <label class="mode" class:on={block.mode === mode}>
        <input type="radio" name="poll-mode" value={mode} bind:group={block.mode} />
        <b>{t(`poll.mode.${mode}`)}</b>
        <small>{t(`gallery.${mode}.about`)}</small>
      </label>
    {/each}
  </div>
</fieldset>

<label>
  <span>{block.mode === 'sentence' ? t('editor.poll.sentence') : t('editor.poll.question')}</span>
  <input
    bind:value={block.text}
    maxlength="200"
    placeholder={block.mode === 'sentence'
      ? t('editor.poll.preset.1')
      : t(`poll.ask.${block.mode}`)}
    data-field="poll-text"
  />
</label>

{#if block.mode === 'sentence'}
  <div class="presets">
    <span class="muted small">{t('editor.poll.presets')}</span>
    {#each PRESETS as n (n)}
      <button
        type="button"
        class="preset"
        onclick={() => (block.text = t(`editor.poll.preset.${n}`))}
        >{t(`editor.poll.preset.${n}`)}</button
      >
    {/each}
  </div>
{/if}

{#if problem}
  <p class="warn" data-problem="poll">{t('editor.poll.problem')}</p>
{/if}
<p class="muted small">{t('gallery.pollNote')}</p>

<style>
  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend,
  label > span {
    padding: 0;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--c-muted);
  }
  label {
    display: grid;
    gap: var(--space-1);
  }
  .modes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--space-2);
    margin-top: var(--space-1);
  }
  .mode {
    position: relative;
    gap: 2px;
    padding: var(--space-2) var(--space-3);
    border: 2px solid var(--c-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    cursor: pointer;
  }
  .mode.on {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .mode input {
    position: absolute;
    opacity: 0;
  }
  .mode:focus-within {
    box-shadow: var(--focus-ring);
  }
  .mode small {
    color: var(--c-muted);
  }
  input:not([type]) {
    width: 100%;
    min-height: var(--control);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    font: inherit;
  }
  .presets {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .preset {
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-pill);
    background: var(--c-surface);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .preset:hover {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .warn {
    margin: 0;
    color: var(--c-warn);
    font-weight: 600;
  }
  .muted {
    margin: 0;
    color: var(--c-muted);
  }
  .small {
    font-size: var(--text-sm);
  }
</style>
