<script lang="ts">
  import {
    MISSES_TO_PASS,
    gapBank,
    shuffled,
    taskSolution,
    taskWrong,
    type TaskScreen,
  } from '@sinf/shared';
  import { z } from 'zod';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { shake } from '../lib/drag.js';
  import { showSync } from '../lib/show.svelte.js';
  import type { WinInfo } from '../lib/types.js';
  import Gap from '../tasks/Gap.svelte';
  import Match from '../tasks/Match.svelte';
  import Order from '../tasks/Order.svelte';
  import { Placing } from '../tasks/placing.svelte.js';
  import Sort from '../tasks/Sort.svelte';
  import Spot from '../tasks/Spot.svelte';

  const places = z.array(z.number().int().min(-1).max(200)).max(200);
  /** A task as it travels in a showing (S6): where the cards lie and what is marked. */
  const ShownTask = z.object({
    at: places,
    selected: z.number().int().nonnegative().nullable(),
    wrong: places,
    marked: places,
    said: z.literal('wrong').nullable(),
    solved: z.boolean(),
  });

  /**
   * A consolidation task of a teacher's lesson (stage 11, E2): pairs, groups, gaps, an order, "find
   * the mistake". The child tries until it is right; the star is for three tries or fewer, and
   * after three wrong ones the way on opens (the practice's order, STAGE10 S5).
   */
  let {
    screen,
    done = false,
    frozen = false,
    seed = 0,
    missed = 0,
    onWin,
    onMiss,
  }: {
    screen: TaskScreen;
    /** Already done in this lesson (after a reload too). */
    done?: boolean;
    frozen?: boolean;
    /** Mixes the cards: each child their own way, the same after a reload. */
    seed?: number;
    /** Wrong tries the lesson already knows of. */
    missed?: number;
    onWin: (info: WinInfo) => void;
    onMiss?: () => void;
  } = $props();

  // The task is fixed for the life of this component: LessonPlayer re-creates it per screen.
  // svelte-ignore state_referenced_locally
  const task = screen.task;
  // svelte-ignore state_referenced_locally
  const mix = seed * 131 + screen.n;

  function placingOf(): Placing | null {
    switch (task.type) {
      case 'match':
        return new Placing(task.pairs.length, task.pairs.length, true, mix);
      case 'sort':
        return new Placing(
          task.groups.reduce((sum, g) => sum + g.items.length, 0),
          task.groups.length,
          false,
          mix,
        );
      case 'gap':
        return new Placing(gapBank(task).length, taskSolution(task).length, true, mix);
      case 'order':
        return new Placing(task.steps.length, task.steps.length, true, mix);
      case 'spot':
        return null;
    }
  }
  const placing = placingOf();
  const lineOrder = task.type === 'spot' ? shuffled(task.lines.length, mix) : [];

  let marked = $state<number[]>([]);
  let tries = $state(0);
  let said = $state<'wrong' | null>(null);
  let solved = $state(false);
  let body = $state<HTMLElement | null>(null);

  // svelte-ignore state_referenced_locally
  if (done) showSolved();

  function showSolved(): void {
    solved = true;
    said = null;
    if (placing) placing.solve(taskSolution(task));
    else marked = taskSolution(task);
  }

  // A showing (S6): the teacher's cards, on every screen.
  showSync(
    () => ({
      at: placing ? placing.at : [],
      selected: placing ? placing.selected : null,
      wrong: placing ? placing.wrong : [],
      marked,
      said,
      solved,
    }),
    (state) => {
      const got = ShownTask.safeParse(state);
      if (!got.success) return;
      if (got.data.solved) {
        if (!solved) showSolved();
        return;
      }
      if (placing) {
        const { at, selected, wrong } = got.data;
        if (at.length !== placing.cards || at.some((place) => place >= placing.places)) return;
        placing.at = at;
        placing.selected = selected !== null && selected < placing.cards ? selected : null;
        placing.wrong = wrong.filter((w) => w >= 0);
      } else if (task.type === 'spot') {
        marked = got.data.marked.filter((line) => line >= 0 && line < task.lines.length);
      }
      said = got.data.said;
    },
  );

  const misses = $derived(missed + tries);
  const ready = $derived(placing ? placing.complete : marked.length > 0);
  const locked = $derived(solved || frozen);

  $effect(() => {
    if (placing && !solved) placing.locked = frozen;
  });

  function check(): void {
    if (locked || !ready) return;
    const wrong = taskWrong(task, placing ? placing.answer : marked);
    if (wrong.length === 0) {
      const stars = misses < MISSES_TO_PASS ? 1 : 0;
      showSolved();
      onWin({ stars });
      return;
    }
    tries += 1;
    said = 'wrong';
    // "Find the mistake" does not say which line: that would be the answer.
    placing?.mark(wrong);
    shake(body);
    onMiss?.();
  }

  $effect(() => {
    // The child is fixing it: the red line goes when nothing red is left.
    if (said === 'wrong' && placing && placing.wrong.length === 0 && !placing.complete) said = null;
  });
</script>

<section class="task-screen" data-task={task.type} data-solved={solved ? '' : undefined}>
  <div class="head">
    <p class="num">{t('player.task', { n: screen.n })} <span aria-hidden="true">★</span></p>
    <h2>{screen.prompt || t(`task.do.${task.type}`)}</h2>
  </div>

  <div class="body" bind:this={body}>
    {#if task.type === 'match' && placing}
      <Match {task} {placing} />
    {:else if task.type === 'sort' && placing}
      <Sort {task} {placing} />
    {:else if task.type === 'gap' && placing}
      <Gap {task} {placing} />
    {:else if task.type === 'order' && placing}
      <Order {task} {placing} />
    {:else if task.type === 'spot'}
      <Spot {task} order={lineOrder} bind:marked {locked} />
    {/if}
  </div>

  <div class="foot">
    {#if solved}
      <p class="said ok" role="status">★ {t('player.done')}</p>
    {:else}
      <button type="button" class="go" data-check disabled={!ready || locked} onclick={check}
        >{t('task.check')}</button
      >
      {#if said === 'wrong'}
        <p class="said no" role="status">
          {t(task.type === 'spot' ? 'task.wrongSpot' : 'task.wrong')}
          {#if misses >= MISSES_TO_PASS}<span class="may">{t('task.mayGo')}</span>{/if}
        </p>
      {:else if placing}
        <p class="hint">{t('task.hint')}</p>
      {/if}
    {/if}
  </div>
</section>

<style>
  /*
   * The lesson's stage does not scroll, so the task fills it: the heading and "Проверить" are always
   * in sight, and a long task scrolls between them.
   */
  .task-screen {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: var(--space-2);
    width: min(100%, 1040px);
    margin: 0 auto;
    padding: var(--space-3) var(--space-4);
  }
  .head {
    display: grid;
    gap: var(--space-1);
  }
  .num {
    margin: 0;
    color: var(--c-muted);
    font-weight: 700;
  }
  .num span {
    color: var(--c-star);
  }
  h2 {
    margin: 0;
    font-size: clamp(20px, 2.4vw, 32px);
    line-height: var(--leading-tight);
  }
  .body {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    overflow-y: auto;
    padding: var(--space-1);
  }
  /* A wrong check shakes the task; the keyframes are ours, a teacher's lesson has no others. */
  .body:global(.shake) {
    animation: task-shake 0.45s;
  }
  @keyframes task-shake {
    20%,
    60% {
      transform: translateX(-8px);
    }
    40%,
    80% {
      transform: translateX(8px);
    }
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-4);
    min-height: var(--tap);
  }
  .go {
    min-height: var(--tap);
    padding: 0 var(--space-6);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font: inherit;
    font-weight: 800;
    font-size: var(--text-lg);
    cursor: pointer;
  }
  .go:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .said {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: 800;
  }
  .said.ok {
    color: var(--c-ok);
  }
  .said.no {
    color: var(--c-danger);
  }
  .may {
    color: var(--c-muted);
    font-weight: 600;
  }
  .hint {
    margin: 0;
    color: var(--c-muted);
  }
</style>
