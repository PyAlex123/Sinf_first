<script lang="ts">
  import {
    quizQuestionProblem,
    type AuthoredLessonDoc,
    type AuthoredQuizQuestion,
  } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';

  /**
   * The live quiz of the lesson (stage 4, W5): it runs in the quiz stage — the question and the
   * timer on the projector and on every screen, coloured buttons, points for speed.
   */
  let { quiz = $bindable() }: { quiz: AuthoredLessonDoc['quiz'] } = $props();

  function add(): void {
    const fresh: AuthoredQuizQuestion = {
      text: '',
      options: ['', '', '', ''],
      correct: 0,
      limitSec: 20,
    };
    quiz = { questions: [...(quiz?.questions ?? []), fresh].slice(0, 20) };
  }

  function remove(i: number): void {
    if (!quiz) return;
    const questions = quiz.questions.filter((_, j) => j !== i);
    quiz = questions.length > 0 ? { questions } : null;
  }

  function setOption(q: AuthoredQuizQuestion, o: number, value: string): void {
    const opts = [...q.options];
    while (opts.length <= o) opts.push('');
    opts[o] = value;
    q.options = opts.slice(0, 4);
  }
</script>

<h2>{t('editor.quiz.title')}</h2>
<p class="muted small">{t('editor.quiz.hint')}</p>
{#each quiz?.questions ?? [] as q, i (i)}
  {@const qp = quizQuestionProblem(q)}
  <div class="quizq" data-quiz={i}>
    <div class="qhead">
      <b>{t('editor.quiz.n', { n: i + 1 })}</b>
      <label class="inline">
        {t('editor.quiz.seconds')}
        <input type="number" min="5" max="120" bind:value={q.limitSec} />
      </label>
      <button type="button" class="x" aria-label={t('editor.quiz.remove')} onclick={() => remove(i)}
        >×</button
      >
    </div>
    <input
      bind:value={q.text}
      maxlength="200"
      placeholder={t('editor.quiz.question')}
      data-field="quiz-text"
    />
    {#each [0, 1, 2, 3] as o (o)}
      <div class="option">
        <input
          type="radio"
          name={`quiz-${i}`}
          checked={q.correct === o}
          onchange={() => (q.correct = o)}
          aria-label={t('editor.correct')}
          data-quiz-correct={o}
        />
        <input
          value={q.options[o] ?? ''}
          oninput={(e) => setOption(q, o, e.currentTarget.value)}
          maxlength="60"
          placeholder={t('editor.quiz.option', { n: o + 1 })}
          data-quiz-option={o}
        />
        <span></span>
      </div>
    {/each}
    {#if qp}<p class="warn">{t(`editor.quiz.problem.${qp}`)}</p>{/if}
  </div>
{/each}
{#if (quiz?.questions.length ?? 0) === 0}
  <p class="muted">{t('editor.quiz.none')}</p>
{/if}
{#if (quiz?.questions.length ?? 0) < 20}
  <div class="row">
    <Button size="sm" variant="secondary" onclick={add}>+ {t('editor.quiz.add')}</Button>
  </div>
{/if}

<style>
  .quizq {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
  }
  .qhead {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    flex-wrap: wrap;
  }
  .qhead .x {
    margin-left: auto;
  }
  .inline {
    display: inline-flex;
    gap: var(--space-2);
    align-items: center;
  }
  .inline input {
    width: 5em;
  }
</style>
