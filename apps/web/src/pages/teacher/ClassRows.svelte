<script lang="ts">
  import type { ClassOverview } from '@sinf/shared';
  import { average } from '../../lib/format.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { sameDay, shortDay } from '../../lib/format.js';
  import Icon from '../../lib/ui/Icon.svelte';

  /**
   * Classes as rows (STAGE7 R2, ADR-027): each row is one link to the class — no row of small
   * buttons. The main page shows four columns; "My classes" adds the pupils, the programme and the
   * eMaktab deadline. Below 720 px the columns fold into lines.
   */
  let { classes, full = false }: { classes: ClassOverview[]; full?: boolean } = $props();

  function nextText(c: ClassOverview): string {
    if (c.next) return t('classes.lesson', { number: c.next.number, title: c.next.title });
    if (c.source === 'none') return t('classes.noProgram');
    return t('classes.allDone');
  }

  function programText(c: ClassOverview): string {
    if (c.plan) return c.plan.title;
    if (c.program) return c.program.title;
    if (c.source === 'state') return t('teacher.group.gos');
    return t('classes.programNone');
  }
</script>

<div class="rows" class:full>
  <div class="head" aria-hidden="true">
    <span>{t('classes.col.class')}</span>
    {#if full}<span class="num">{t('classes.col.students')}</span>{/if}
    {#if full}<span>{t('classes.col.program')}</span>{/if}
    <span>{t('classes.col.next')}</span>
    <span>{t('classes.col.done')}</span>
    <span class="num">{t('classes.col.average')}</span>
    {#if full}<span class="num">{t('classes.col.journal')}</span>{/if}
  </div>
  <ul>
    {#each classes as c (c.id)}
      <li>
        <a class="row" href={`/teacher/class/${c.id}`} data-class-row={c.id}>
          <span class="name">
            <b>{c.name}</b>
            {#if !full}<span class="muted"
                >· {t('teacher.students', { count: c.studentCount })}</span
              >{/if}
          </span>
          {#if full}
            <span class="num cell">
              <span class="label">{t('classes.col.students')}</span>{c.studentCount}
            </span>
            <span class="cell" class:muted={c.source === 'none'}>
              <span class="label">{t('classes.col.program')}</span>{programText(c)}
            </span>
          {/if}
          <span class="cell next">
            <span class="label">{t('classes.col.next')}</span>
            <span class:muted={!c.next}>{nextText(c)}</span>
            {#if c.open}
              {#if sameDay(c.open.startedAt)}
                <span class="state running">{t('classes.running')}</span>
              {:else}
                <span class="state open"
                  >{t('classes.open', { date: shortDay(c.open.startedAt, i18n.locale) })}</span
                >
              {/if}
            {/if}
          </span>
          <span class="cell">
            <span class="label">{t('classes.col.done')}</span>
            {#if c.total > 0}{t('classes.progress', { done: c.done, total: c.total })}{:else}<span
                class="muted">—</span
              >{/if}
          </span>
          <span class="num cell">
            <span class="label">{t('classes.col.average')}</span>
            {#if c.average !== null}<b>{average(c.average, i18n.locale)}</b>{:else}<span
                class="muted">—</span
              >{/if}
          </span>
          {#if full}
            <span class="num cell">
              <span class="label">{t('classes.col.journal')}</span>
              {#if c.emaktabHours !== null}
                <span class="hours" title={t('classes.hoursLabel', { count: c.emaktabHours })}
                  >{t('classes.hours', { count: c.emaktabHours })}</span
                >
              {:else}<span class="muted">—</span>{/if}
            </span>
          {/if}
          <span class="chev" aria-hidden="true"><Icon name="forward" size={18} /></span>
        </a>
      </li>
    {/each}
  </ul>
</div>

<style>
  .rows {
    --cols: minmax(150px, 1.1fr) minmax(200px, 2fr) minmax(80px, 0.7fr) minmax(60px, 0.5fr) 24px;
  }
  .rows.full {
    --cols: minmax(70px, 0.6fr) minmax(70px, 0.5fr) minmax(120px, 1fr) minmax(200px, 2fr)
      minmax(80px, 0.7fr) minmax(60px, 0.5fr) minmax(60px, 0.5fr) 24px;
  }
  .head,
  .row {
    display: grid;
    grid-template-columns: var(--cols);
    align-items: center;
    gap: var(--space-3);
    padding: 0 var(--space-3);
  }
  .head {
    min-height: 36px;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--c-muted);
    border-bottom: 1px solid var(--c-line-soft);
  }
  /* The "›" column has no heading. */
  .head::after {
    content: '';
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--c-line-soft);
  }
  .row {
    min-height: 60px;
    color: var(--c-text);
    text-decoration: none;
    border-radius: var(--radius);
  }
  .row:hover {
    background: var(--c-surface-2);
    color: var(--c-text);
  }
  .name {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex-wrap: wrap;
    color: var(--c-dark);
  }
  .name b {
    font-size: var(--text-lg);
  }
  .num {
    text-align: right;
    justify-content: flex-end;
  }
  .cell {
    min-width: 0;
  }
  .next {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .label {
    display: none;
  }
  .state {
    align-self: flex-start;
    padding: 1px 8px;
    border-radius: var(--radius-pill);
    font-size: var(--text-xs);
    font-weight: 700;
  }
  /* Left open on another day: a dashed outline — "not finished" is told by shape (ADR-027). */
  .state.open {
    border: 1.5px dashed var(--c-danger);
    color: var(--c-danger);
  }
  .state.running {
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .hours {
    display: inline-block;
    padding: 1px 8px;
    border-radius: var(--radius-pill);
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
    font-weight: 700;
  }
  .chev {
    color: var(--c-muted);
    display: flex;
  }

  @media (max-width: 720px) {
    .head {
      display: none;
    }
    .row {
      grid-template-columns: 1fr auto;
      gap: 4px var(--space-3);
      padding: var(--space-3);
    }
    .name,
    .cell {
      grid-column: 1;
    }
    .num {
      text-align: left;
    }
    .label {
      display: inline;
      color: var(--c-muted);
      font-size: var(--text-sm);
      margin-right: 6px;
    }
    .next .label {
      display: none;
    }
    .chev {
      grid-column: 2;
      grid-row: 1 / span 6;
    }
  }
</style>
