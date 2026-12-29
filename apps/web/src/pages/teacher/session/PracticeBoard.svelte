<script lang="ts">
  import type { BoardRow, Participant, PracticeBoard } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import Icon from '../../../lib/ui/Icon.svelte';
  import { shortName } from './names.js';

  /**
   * The practice at a glance (stage 9, L4): every task of the stage with how many did it and who
   * stands at it now — "Ждём" for the tasks everybody does, "Доп. задания" for the harder and free
   * ones, "Сделали всё" for those who are through. A name opens the child's window.
   */
  let {
    board,
    participants,
    onOpen,
    onReleaseAll,
    onShow,
    onEnd = null,
  }: {
    board: PracticeBoard;
    participants: Participant[];
    onOpen: (id: string) => void;
    /** "Пустить всех дальше" (STAGE10 S5): the order of the tasks is lifted for the whole class. */
    onReleaseAll: () => void;
    /** "Показать, как выполнять" (STAGE10 S6): the teacher does this task for the class to see. */
    onShow: (screen: number) => void;
    /** "Закончить практику" — there while a stage follows this one. */
    onEnd?: (() => void) | null;
  } = $props();

  const byId = $derived(new Map(participants.map((p) => [p.id, p])));
  const nameOf = (id: string): string => {
    const p = byId.get(id);
    return p?.name ? shortName(p.name) : t('session.participant', { number: p?.number ?? 0 });
  };
  const waiting = $derived(board.required.reduce((sum, row) => sum + row.at.length, 0));
  const hands = $derived(participants.filter((p) => p.online && p.hand));
  const away = $derived(participants.filter((p) => p.online && p.hidden));
  const offline = $derived(participants.filter((p) => !p.online));
  const label = (row: BoardRow): string =>
    row.kind === 'step'
      ? row.n === null
        ? t('board.step.free')
        : t('board.step', { n: row.n })
      : t('board.task', { n: row.n ?? 0 });
</script>

{#snippet chips(ids: string[])}
  {#each ids as id (id)}
    {@const p = byId.get(id)}
    <button
      type="button"
      class="chip"
      class:hand={p?.hand}
      class:away={p?.hidden}
      data-board-child={id}
      onclick={() => onOpen(id)}
    >
      {#if p?.hand}<Icon name="hand" size={14} />{/if}{nameOf(id)}
    </button>
  {/each}
{/snippet}

{#snippet rows(list: BoardRow[])}
  {#each list as row (row.screen)}
    <div class="row" class:empty={row.at.length === 0} data-board-row={row.screen}>
      <span class="n">{label(row)}</span>
      <span class="title" title={row.title}>{row.title}</span>
      <span class="meter" aria-hidden="true">
        <i style:width="{row.total ? (row.done / row.total) * 100 : 0}%"></i>
      </span>
      <b class="count">{t('session.of.n', { n: row.done, total: row.total })}</b>
      <span class="who">{@render chips(row.at)}</span>
      <!-- The author's own task (ADR-041) plays in a frame: its moves cannot be repeated elsewhere. -->
      {#if row.kind !== 'frame'}
        <button
          type="button"
          class="showit"
          title={t('show.do')}
          aria-label={`${t('show.do')}: ${label(row)}`}
          data-board-show={row.screen}
          onclick={() => onShow(row.screen)}
        >
          <Icon name="screen" size={16} /><span>{t('show.do')}</span>
        </button>
      {/if}
    </div>
  {/each}
{/snippet}

<div class="board" data-practice-board>
  <div class="facts">
    <span class="fact">{t('board.inLesson', { n: board.total })}</span>
    <span class="fact" class:warn={hands.length > 0} data-board-hands
      >{t('board.hands', { n: hands.length })}</span
    >
    <span class="fact" class:warn={away.length > 0}>{t('board.away', { n: away.length })}</span>
    <span class="fact">{t('board.offline', { n: offline.length })}</span>
    <span class="release">
      <Button
        variant="ghost"
        size="sm"
        title={t('session.release.hint')}
        data-release-all
        onclick={onReleaseAll}
      >
        <Icon name="forward" size={16} />{t('session.release.all')}
      </Button>
      {#if onEnd}
        <Button size="sm" data-end-practice onclick={onEnd}>{t('practice.end')}</Button>
      {/if}
    </span>
  </div>
  <p class="order">{t('session.release.hint')}</p>

  <section class="block" data-board-waiting>
    <h3>{t('board.waiting')} <span class="num">{waiting}</span></h3>
    <!-- The tasks are listed before anybody is in too: the teacher may show one (S6). -->
    {#if board.total === 0}<p class="soft">{t('board.nobody')}</p>{/if}
    {@render rows(board.required)}
  </section>

  {#if board.extra.length > 0}
    <section class="block more" data-board-extra>
      <h3>{t('board.extra')}</h3>
      {@render rows(board.extra)}
    </section>
  {/if}

  <section class="block fin" data-board-finished>
    <h3>{t('board.finished')} <span class="num">{board.finished.length}</span></h3>
    {#if board.finished.length === 0}
      <p class="soft">{t('board.finished.none')}</p>
    {:else}
      <div class="who">{@render chips(board.finished)}</div>
    {/if}
  </section>
</div>

<style>
  .board {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .release {
    margin-left: auto;
  }
  .order {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .fact {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .fact.warn {
    border-color: var(--c-sun-strong);
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
  }
  .block {
    display: flex;
    flex-direction: column;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .block.more {
    border-style: dashed;
    background: var(--c-surface-2);
  }
  .block.fin {
    background: var(--c-accent-softer);
  }
  h3 {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-2);
    font-size: var(--text-sm);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--c-dark);
  }
  .num {
    padding: 0 var(--space-2);
    border-radius: var(--radius);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .row {
    display: grid;
    grid-template-columns: 6.5em minmax(8em, 1.4fr) 96px 4.5em minmax(0, 2fr) auto;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--c-line-soft);
  }
  .row:first-of-type {
    border-top: 0;
  }
  .row.empty .title,
  .row.empty .n {
    color: var(--c-muted);
  }
  .n {
    font-weight: 700;
    color: var(--c-dark);
  }
  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meter {
    height: 8px;
    border-radius: var(--radius);
    background: var(--c-line);
    overflow: hidden;
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--c-accent);
  }
  .count {
    font-size: var(--text-sm);
    white-space: nowrap;
  }
  .who {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    min-width: 0;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: 2px var(--space-2);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  /* "Показать, как выполнять" (S6): quiet, at the end of the task's row. */
  .showit {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 32px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-pill);
    background: var(--c-surface);
    color: var(--c-accent-strong);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .showit:hover {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .chip:hover {
    border-color: var(--c-accent);
  }
  .chip.hand {
    border-color: var(--c-sun-strong);
    background: var(--c-sun-soft);
  }
  .chip.away {
    border-style: dashed;
    color: var(--c-muted);
  }
  .soft {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  @media (max-width: 900px) {
    .row {
      grid-template-columns: 6em 1fr 4.5em;
    }
    .meter {
      display: none;
    }
    .who {
      grid-column: 1 / -1;
    }
    .showit {
      grid-column: 1 / -1;
      justify-self: start;
    }
  }
</style>
