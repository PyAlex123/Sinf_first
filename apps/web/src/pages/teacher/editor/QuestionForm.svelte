<script lang="ts">
  import { questionProblem, type AuthoredBlock } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';

  /**
   * One test question of a stage (stage 4, W4): each child answers it alone, at their own pace —
   * unlike the live quiz, which the class plays together against the clock.
   */
  type Question = Extract<AuthoredBlock, { kind: 'question' }>;
  let {
    block = $bindable(),
    onduplicate,
    onremove,
  }: {
    block: Question;
    onduplicate: () => void;
    onremove: () => void;
  } = $props();

  const answersText = $derived(block.answers.join('\n'));
  const problem = $derived(questionProblem(block));

  /** One right choice in a "single" question: picking one takes the mark from the others. */
  function markCorrect(i: number, on: boolean): void {
    const single = block.mode === 'single';
    block.options = block.options.map((o, j) =>
      j === i ? { ...o, correct: on } : single && on ? { ...o, correct: false } : o,
    );
  }

  function addOption(): void {
    if (block.options.length >= 6) return;
    block.options = [...block.options, { text: '', correct: false }];
  }

  function removeOption(i: number): void {
    block.options = block.options.filter((_, j) => j !== i);
  }

  function setAnswers(value: string): void {
    block.answers = value
      .split('\n')
      .slice(0, 10)
      .map((l) => l.slice(0, 60));
  }
</script>

<h2>{t('editor.question')}</h2>
<p class="muted small">{t('editor.questionAbout')}</p>
<label>
  <span>{t('editor.questionText')}</span>
  <textarea bind:value={block.text} maxlength="300" rows="3" data-field="question-text"></textarea>
</label>
<label>
  <span>{t('editor.questionMode')}</span>
  <select bind:value={block.mode} data-field="question-mode">
    <option value="single">{t('editor.mode.single')}</option>
    <option value="multi">{t('editor.mode.multi')}</option>
    <option value="input">{t('editor.mode.input')}</option>
  </select>
</label>
{#if block.mode === 'input'}
  <label>
    <span>{t('editor.answers')}</span>
    <textarea
      value={answersText}
      oninput={(e) => setAnswers(e.currentTarget.value)}
      rows="3"
      data-field="question-answers"
    ></textarea>
  </label>
  <p class="muted small">{t('editor.answersHint')}</p>
{:else}
  <div class="options">
    <span class="muted small">{t('editor.options')}</span>
    {#each block.options as option, i (i)}
      <div class="option">
        <input
          type={block.mode === 'single' ? 'radio' : 'checkbox'}
          name="correct"
          checked={option.correct}
          onchange={(e) => markCorrect(i, e.currentTarget.checked)}
          aria-label={t('editor.correct')}
          title={t('editor.correct')}
          data-correct={i}
        />
        <input bind:value={option.text} maxlength="120" data-option={i} />
        <button
          type="button"
          class="x"
          aria-label={t('editor.removeOption')}
          onclick={() => removeOption(i)}>×</button
        >
      </div>
    {/each}
    {#if block.options.length < 6}
      <Button size="sm" variant="ghost" onclick={addOption}>+ {t('editor.addOption')}</Button>
    {/if}
  </div>
{/if}
{#if problem}
  <p class="warn" data-problem={problem}>{t(`editor.problem.${problem}`)}</p>
{/if}
<div class="row">
  <Button size="sm" variant="secondary" onclick={onduplicate}>{t('editor.duplicate')}</Button>
  <Button size="sm" variant="ghost" onclick={onremove}>{t('editor.removeQuestion')}</Button>
</div>

<style>
  .options {
    display: grid;
    gap: var(--space-2);
  }
</style>
