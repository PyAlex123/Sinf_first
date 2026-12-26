<script lang="ts">
  import { gapParts, TASK_LIMITS, taskProblem, type TaskBlock } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';

  /**
   * A consolidation task in the constructor (stage 11, E3): the teacher types plain lines, the
   * children get cards. What is missing is said beside the block; until then the class sees a slide.
   */
  let { block = $bindable() }: { block: TaskBlock } = $props();

  const task = $derived(block.task);
  const problem = $derived(taskProblem(block.task));
  let gapArea = $state<HTMLTextAreaElement | null>(null);

  const lines = (value: string, max: number, length: number): string[] =>
    value
      .split('\n')
      .slice(0, max)
      .map((l) => l.slice(0, length));

  /** The selected words become a gap: brackets go around them. */
  function makeGap(): void {
    if (task.type !== 'gap' || !gapArea) return;
    const { selectionStart: from, selectionEnd: to } = gapArea;
    const picked = task.text.slice(from, to);
    if (!picked.trim() || /[[\]]/.test(picked)) return;
    const lead = picked.length - picked.trimStart().length;
    const tail = picked.length - picked.trimEnd().length;
    task.text = task.text.slice(0, from + lead) + `[${picked.trim()}]` + task.text.slice(to - tail);
    gapArea.focus();
  }

  const gapSeen = $derived.by(() => {
    if (task.type !== 'gap') return '';
    const { parts } = gapParts(task.text);
    return parts.join(' ____ ');
  });
</script>

<h2>{t('editor.task.title', { type: t(`task.type.${task.type}`) })}</h2>
<label>
  <span>{t('editor.task.prompt')}</span>
  <input
    bind:value={block.prompt}
    maxlength="200"
    placeholder={t(`task.do.${task.type}`)}
    data-field="task-prompt"
  />
</label>

{#if task.type === 'match'}
  {#each task.pairs as pair, i (i)}
    <div class="pair">
      <input
        bind:value={pair.left}
        maxlength="60"
        placeholder={t('editor.task.left')}
        aria-label={t('editor.task.left')}
        data-pair-left={i}
      />
      <span aria-hidden="true">—</span>
      <input
        bind:value={pair.right}
        maxlength="60"
        placeholder={t('editor.task.right')}
        aria-label={t('editor.task.right')}
        data-pair-right={i}
      />
      <button
        type="button"
        class="x"
        aria-label={t('editor.task.remove')}
        onclick={() => (task.pairs = task.pairs.filter((_, j) => j !== i))}>×</button
      >
    </div>
  {/each}
  {#if task.pairs.length < TASK_LIMITS.pairs}
    <Button
      size="sm"
      variant="secondary"
      onclick={() => (task.pairs = [...task.pairs, { left: '', right: '' }])}
      >+ {t('editor.task.addPair')}</Button
    >
  {/if}
{:else if task.type === 'sort'}
  <div class="groups">
    {#each task.groups as group, g (g)}
      <div class="group">
        <div class="ghead">
          <input
            bind:value={group.name}
            maxlength="40"
            placeholder={t('editor.task.groupName', { n: g + 1 })}
            aria-label={t('editor.task.groupName', { n: g + 1 })}
            data-group-name={g}
          />
          <button
            type="button"
            class="x"
            aria-label={t('editor.task.remove')}
            disabled={task.groups.length <= 2}
            onclick={() => (task.groups = task.groups.filter((_, j) => j !== g))}>×</button
          >
        </div>
        <textarea
          value={group.items.join('\n')}
          oninput={(e) => (group.items = lines(e.currentTarget.value, TASK_LIMITS.groupItems, 40))}
          rows="4"
          placeholder={t('editor.task.groupItems')}
          aria-label={t('editor.task.groupItems')}
          data-group-items={g}
        ></textarea>
      </div>
    {/each}
  </div>
  {#if task.groups.length < TASK_LIMITS.groups}
    <Button
      size="sm"
      variant="secondary"
      onclick={() => (task.groups = [...task.groups, { name: '', items: [] }])}
      >+ {t('editor.task.addGroup')}</Button
    >
  {/if}
{:else if task.type === 'gap'}
  <label>
    <span>{t('editor.task.gapText')}</span>
    <textarea
      bind:this={gapArea}
      bind:value={task.text}
      maxlength="600"
      rows="4"
      data-field="gap-text"
    ></textarea>
  </label>
  <Button size="sm" variant="secondary" onclick={makeGap} data-gap-make
    >[ ] {t('editor.task.gapMake')}</Button
  >
  {#if gapSeen.includes('____')}
    <p class="seen"><b>{t('editor.task.gapSee')}</b> {gapSeen}</p>
  {/if}
  <label>
    <span>{t('editor.task.gapExtra')}</span>
    <textarea
      value={task.extra.join('\n')}
      oninput={(e) => (task.extra = lines(e.currentTarget.value, TASK_LIMITS.extra, 30))}
      rows="2"
      data-field="gap-extra"
    ></textarea>
  </label>
{:else if task.type === 'order'}
  <label>
    <span>{t('editor.task.steps')}</span>
    <textarea
      value={task.steps.join('\n')}
      oninput={(e) => (task.steps = lines(e.currentTarget.value, TASK_LIMITS.steps, 80))}
      rows="6"
      data-field="order-steps"
    ></textarea>
  </label>
{:else}
  <p class="muted small">{t('editor.task.spotHint')}</p>
  {#each task.lines as line, i (i)}
    <div class="spot">
      <label class="tick">
        <input type="checkbox" bind:checked={line.wrong} data-spot-wrong={i} />
        {t('editor.task.spotWrong')}
      </label>
      <input
        bind:value={line.text}
        maxlength="120"
        placeholder={t('editor.task.spotLine', { n: i + 1 })}
        aria-label={t('editor.task.spotLine', { n: i + 1 })}
        data-spot-text={i}
      />
      <button
        type="button"
        class="x"
        aria-label={t('editor.task.remove')}
        onclick={() => (task.lines = task.lines.filter((_, j) => j !== i))}>×</button
      >
    </div>
  {/each}
  {#if task.lines.length < TASK_LIMITS.lines}
    <Button
      size="sm"
      variant="secondary"
      onclick={() => (task.lines = [...task.lines, { text: '', wrong: false }])}
      >+ {t('editor.task.addLine')}</Button
    >
  {/if}
{/if}

{#if problem}
  <p class="warn" data-problem={problem}>
    {t(`editor.task.problem.${problem}`)}
    {t('editor.task.draft')}
  </p>
{/if}
<p class="muted small">{t('gallery.taskNote')}</p>

<style>
  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  label {
    display: grid;
    gap: var(--space-1);
  }
  label > span {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--c-muted);
  }
  input:not([type]),
  textarea {
    width: 100%;
    min-height: var(--control);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    font: inherit;
  }
  textarea {
    resize: vertical;
  }
  .pair,
  .spot,
  .ghead {
    display: grid;
    align-items: center;
    gap: var(--space-2);
  }
  .pair {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto;
  }
  .spot {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
  .ghead {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: var(--space-3);
  }
  .group {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
    background: var(--c-surface-2);
  }
  .tick {
    display: flex;
    grid-auto-flow: column;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
    white-space: nowrap;
  }
  .x {
    width: var(--control-sm);
    height: var(--control-sm);
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--c-muted);
    font-size: var(--text-lg);
    cursor: pointer;
  }
  .x:hover:not(:disabled) {
    background: var(--c-danger-soft);
    color: var(--c-danger);
  }
  .x:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .seen {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    background: var(--c-accent-softer);
    overflow-wrap: anywhere;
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
