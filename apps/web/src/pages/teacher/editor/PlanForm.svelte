<script lang="ts">
  import type { AuthoredPlan, AuthoredStage } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';

  /**
   * The lesson plan (поурочный план, fix_bug F6, ADR-031): the goals, the kind of lesson, what to get
   * ready, and "Ход урока" — the stages of the timeline with what the teacher and the children do.
   * The same words are the Word file and "Подготовка к уроку".
   */
  let {
    plan = $bindable(),
    stages = $bindable(),
  }: {
    plan: AuthoredPlan;
    stages: AuthoredStage[];
  } = $props();

  const TYPES = ['new', 'practice', 'combined', 'review', 'control'] as const;

  const ranges = $derived.by(() => {
    let at = 0;
    return stages.map((s) => {
      const from = at;
      at += Number(s.minutes) || 0;
      return `${from}–${at}`;
    });
  });
</script>

<div class="plan" data-plan-form>
  <p class="about">{t('plan.about')}</p>

  <section class="card">
    <h2>{t('plan.goals')}</h2>
    <label>
      <span>{t('plan.goals.edu')}</span>
      <textarea rows="2" maxlength="600" bind:value={plan.goals.edu} data-plan="edu"></textarea>
    </label>
    <label>
      <span>{t('plan.goals.dev')}</span>
      <textarea rows="2" maxlength="600" bind:value={plan.goals.dev} data-plan="dev"></textarea>
    </label>
    <label>
      <span>{t('plan.goals.upbr')}</span>
      <textarea rows="2" maxlength="600" bind:value={plan.goals.upbr} data-plan="upbr"></textarea>
    </label>
  </section>

  <section class="card two">
    <label>
      <span>{t('plan.lessonType')}</span>
      <input
        maxlength="120"
        list="plan-types"
        bind:value={plan.lessonType}
        placeholder={t('plan.lessonType.hint')}
        data-plan="lessonType"
      />
      <datalist id="plan-types">
        {#each TYPES as type (type)}<option value={t(`plan.type.${type}`)}></option>{/each}
      </datalist>
    </label>
    <label>
      <span>{t('plan.methods')}</span>
      <input
        maxlength="600"
        bind:value={plan.methods}
        placeholder={t('plan.methods.hint')}
        data-plan="methods"
      />
    </label>
    <label class="span">
      <span>{t('plan.equipment')}</span>
      <textarea
        rows="3"
        maxlength="1000"
        bind:value={plan.equipment}
        placeholder={t('plan.equipment.hint')}
        data-plan="equipment"
      ></textarea>
    </label>
  </section>

  <section class="card">
    <h2>{t('plan.course')}</h2>
    <p class="muted small">{t('plan.course.hint')}</p>
    <div class="course" role="table" aria-label={t('plan.course')}>
      <div class="tr head" role="row">
        <span role="columnheader">{t('plan.stage')}</span>
        <span role="columnheader">{t('plan.teacher')}</span>
        <span role="columnheader">{t('plan.students')}</span>
      </div>
      {#each stages as s, i (s.key)}
        <div class="tr" role="row" data-plan-stage={s.key}>
          <span class="name" role="cell">
            <b>{i + 1}. {s.title}</b>
            <small>{t('dash.minutes', { count: Number(s.minutes) || 0 })} · {ranges[i]}</small>
          </span>
          <span role="cell">
            <textarea
              rows="3"
              maxlength="1500"
              aria-label={`${s.title}: ${t('plan.teacher')}`}
              bind:value={s.teacher}
              data-plan="teacher"
            ></textarea>
          </span>
          <span role="cell">
            <textarea
              rows="3"
              maxlength="1500"
              aria-label={`${s.title}: ${t('plan.students')}`}
              bind:value={s.students}
              data-plan="students"
            ></textarea>
          </span>
        </div>
      {/each}
    </div>
  </section>

  <section class="card">
    <label>
      <span>{t('plan.outcomes')}</span>
      <textarea rows="2" maxlength="1000" bind:value={plan.outcomes} data-plan="outcomes"
      ></textarea>
    </label>
    <label>
      <span>{t('plan.grading')}</span>
      <textarea rows="2" maxlength="1000" bind:value={plan.grading} data-plan="grading"></textarea>
    </label>
    <label>
      <span>{t('plan.homework')}</span>
      <textarea rows="2" maxlength="600" bind:value={plan.homework} data-plan="homework"></textarea>
    </label>
  </section>
</div>

<style>
  .plan {
    display: grid;
    gap: var(--space-4);
  }
  .about {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--c-accent-softer);
    color: var(--c-accent-ink);
    font-size: var(--text-sm);
  }
  .card {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .card p {
    margin: 0;
  }
  .two {
    grid-template-columns: 1fr 1fr;
  }
  .span {
    grid-column: 1 / -1;
  }
  textarea {
    resize: vertical;
  }
  .course {
    display: grid;
    gap: var(--space-2);
  }
  .tr {
    display: grid;
    grid-template-columns: 200px 1fr 1fr;
    gap: var(--space-2);
    align-items: start;
  }
  .tr.head {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--c-muted);
  }
  .tr textarea {
    width: 100%;
    box-sizing: border-box;
  }
  .name {
    display: grid;
    gap: 2px;
    padding-top: var(--space-2);
  }
  .name small {
    color: var(--c-muted);
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 900px) {
    .two,
    .tr {
      grid-template-columns: 1fr;
    }
    .tr.head {
      display: none;
    }
  }
</style>
