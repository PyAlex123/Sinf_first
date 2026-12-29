<script lang="ts">
  import type { Course, Lesson, Pics, PollSummary, PollValue } from '@sinf/shared';
  import { onMount, untrack } from 'svelte';
  import { mediaUrls, preload } from '../lib/content.js';
  import { t } from '../lib/i18n/index.svelte.js';
  import Frame from './screens/Frame.svelte';
  import Game from './screens/Game.svelte';
  import Slide from './screens/Slide.svelte';
  import TypeWord from './screens/TypeWord.svelte';
  import Poll from './screens/Poll.svelte';
  import Question from './screens/Question.svelte';
  import Task from './screens/Task.svelte';
  import { provideShow, type ShowLink } from './lib/show.svelte.js';
  import type { WinInfo } from './lib/types.js';
  import type { PointerAt } from '../lib/ui/pointer.js';
  import PointerTrail from '../lib/ui/PointerTrail.svelte';
  import WinDialog from './WinDialog.svelte';
  import { turnsSlide } from '../lib/keys.js';

  let {
    lesson,
    course,
    pics,
    index = $bindable(0),
    navigation = 'free',
    header = true,
    doneScreens = [],
    stars = 0,
    range,
    frozen = false,
    interactive = true,
    holdAt = [],
    onScreenDone,
    onNavigate,
    onMiss,
    seed = 0,
    keepKey = '',
    misses = {},
    polled = [],
    pollShown = null,
    pollCount = null,
    onPoll,
    pointer,
    show = null,
  }: {
    lesson: Lesson;
    course: Course;
    pics: Pics;
    /** Current screen. */
    index?: number;
    /** `free`: the viewer moves with buttons and arrow keys; `locked`: the index is set from outside. */
    navigation?: 'free' | 'locked';
    header?: boolean;
    /** Screens already rewarded (stars are given once per screen). */
    doneScreens?: readonly number[];
    stars?: number;
    /** Screens the viewer may walk through (the current stage in free mode, S1.9). */
    range?: { from: number; to: number } | null;
    /**
     * Something covers the lesson (the teacher's "Attention!" or the rest screen, S1.10). The curtain
     * stops the mouse by itself, but the keyboard listeners sit on `document`, so they are turned off
     * here too; otherwise the child pages through the lesson behind the curtain.
     */
    frozen?: boolean;
    /**
     * `false` — the lesson is only shown, not played: the teacher's panel and the projector show
     * the class's task, but only the children solve it (author's test, 2026-12-15). Tasks take no
     * mouse, touch, focus or keys; slides stay as they are, so a tall one still scrolls.
     */
    interactive?: boolean;
    /**
     * Required tasks that keep the child from going further until done (STAGE10 S5). Those passed
     * by wrong tries or freed by the teacher are left out by the page; done ones are checked here,
     * with the screens done this very moment, so "well done" leads straight on.
     */
    holdAt?: readonly number[];
    onScreenDone?: (index: number, stars: number) => void;
    onNavigate?: (index: number) => void;
    /** A wrong try on a task that knows one (STAGE10 S5). */
    onMiss?: (index: number) => void;
    /** Mixes the cards of a task (stage 11, E2): the child's number, so neighbours differ. */
    seed?: number;
    /**
     * Whose work it is: what the author's engine keeps between screens (ADR-041) stays in this tab
     * under this name, so a page opened again goes on from it. Without it, only until the page closes.
     */
    keepKey?: string;
    /** Wrong tries the lesson already knows of, by screen number. */
    misses?: Readonly<Record<string, number>>;
    /** Reflections this viewer has answered, by screen number. */
    polled?: readonly number[];
    /** The reflection summary the teacher is showing to the class, if any. */
    pollShown?: PollSummary | null;
    /** How many children answered the reflection on a screen, for screens that only show. */
    pollCount?: ((index: number) => { n: number; of: number } | null) | null;
    onPoll?: (index: number, value: PollValue) => void;
    /** The teacher's pointer over this slide (S1.17); left out where nobody can point. */
    pointer?: PointerAt | null | undefined;
    /**
     * A task the teacher shows how to do (STAGE10 S6; ADR-037). `lead` — this player is the
     * teacher's: every move is told. `follow` — it draws the teacher's task as `state` has it.
     */
    show?:
      | { role: 'lead'; send: (state: { won: boolean; task: unknown }) => void }
      | { role: 'follow'; state: unknown }
      | null;
  } = $props();

  const count = $derived(lesson.screens.length);
  const first = $derived(range?.from ?? 0);
  const last = $derived(range?.to ?? count - 1);
  const screen = $derived(lesson.screens[index]);
  let win = $state<WinInfo | null>(null);
  let localDone = $state<number[]>([]);
  let localStars = $state(0);
  const allDone = $derived(new Set([...doneScreens, ...localDone]));
  const totalStars = $derived(stars + localStars);
  /** The task on the teacher's screen as its screen last told it (S6). */
  let ledTask: unknown = null;
  function tell(): void {
    if (show?.role === 'lead') show.send({ won: allDone.has(index), task: ledTask });
  }
  /** What a following screen is given: the task's own part of the state. */
  const followed = $derived.by((): { won: boolean; task: unknown } | null => {
    if (show?.role !== 'follow') return null;
    const state = show.state;
    if (typeof state !== 'object' || state === null || Array.isArray(state)) return null;
    const { won, task } = state as { won?: unknown; task?: unknown };
    return { won: won === true, task: task ?? null };
  });
  provideShow((): ShowLink | null =>
    show
      ? {
          role: show.role,
          state: () => followed?.task ?? null,
          send: (task) => {
            ledTask = task;
            tell();
          },
        }
      : null,
  );
  // The task is done on the teacher's screen: the others show it done too.
  $effect(() => {
    void allDone.has(index);
    untrack(tell);
  });

  /** The furthest screen the child may go to now: the first required task not done, at most. */
  const reach = $derived.by(() => {
    const open = holdAt.find((s) => s >= first && s <= last && !allDone.has(s));
    return open === undefined ? last : Math.max(open, index);
  });
  /** "Дальше" waits for the task on this screen (S5). */
  const held = $derived(navigation === 'free' && index >= reach && index < last);

  function go(next: number): void {
    const clamped = Math.max(first, Math.min(next > index ? reach : last, next));
    if (clamped === index) return;
    win = null;
    index = clamped;
    onNavigate?.(clamped);
  }

  function handleWin(info: WinInfo): void {
    if (!allDone.has(index)) {
      localDone = [...localDone, index];
      localStars += info.stars;
      onScreenDone?.(index, info.stars);
    }
    win = info;
  }

  /** A test's answer (W4): counted like a trainer's, without the "well done" window. */
  function handleAnswer(stars: number): void {
    if (allDone.has(index)) return;
    localDone = [...localDone, index];
    localStars += stars;
    onScreenDone?.(index, stars);
  }

  /** The author's engine says a step is done (ADR-041); by then the class may be on another one. */
  function handleFrameDone(step: number, stars: number): void {
    const at = lesson.screens.findIndex((s) => s.kind === 'frame' && s.step === step);
    const done = lesson.screens[at];
    // A step only to look at is not a task: nothing to count.
    if (done?.kind !== 'frame' || done.n === null || allDone.has(at)) return;
    const earned = Math.min(stars, done.stars);
    localDone = [...localDone, at];
    localStars += earned;
    onScreenDone?.(at, earned);
  }

  /** Steps of the frame done already, for an engine that starts now. */
  const doneSteps = $derived(
    lesson.screens.flatMap((s, i) => (s.kind === 'frame' && allDone.has(i) ? [s.step] : [])),
  );

  /**
   * A page key pressed in the frame, or the engine's own "Дальше": the same as the key pressed here,
   * so whoever listens — this player, the teacher's panel, the projector — turns the screen.
   */
  let stage = $state<HTMLElement>();
  function turnFromFrame(key: 'PageDown' | 'PageUp'): void {
    stage?.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true }));
  }

  /** The frame is loaded with the screen before its first one, and stays: it holds the child's work. */
  let framed = $state(false);
  $effect(() => {
    if (screen?.kind === 'frame' || lesson.screens[index + 1]?.kind === 'frame') framed = true;
  });
  /** Steps to look at are pressed by the teacher as well: a card turns, an answer opens. */
  const watched = $derived(
    screen?.kind === 'slide' ||
      screen?.kind === 'step' ||
      (screen?.kind === 'frame' && screen.n === null),
  );

  function closeWin(): void {
    win = null;
    if (navigation === 'free') go(index + 1);
  }

  function onKey(event: KeyboardEvent): void {
    if (frozen || navigation !== 'free' || win || !turnsSlide(event)) return;
    if (event.key === 'ArrowRight' || event.key === 'PageDown') go(index + 1);
    if (event.key === 'ArrowLeft' || event.key === 'PageUp') go(index - 1);
  }

  $effect(() => {
    const next = lesson.screens[index + 1];
    if (next && (next.kind === 'slide' || next.kind === 'step')) preload(mediaUrls(next.html));
  });

  onMount(() => {
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
</script>

<div class="lesson-root">
  <!-- Shared SVG definitions (gradients, patterns) referenced by slides via url(#id). -->
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">{@html course.svgDefs}</svg
  >

  {#if header}
    <header class="bar">
      <span class="ltitle">{lesson.title}</span>
      <div class="prog"><i style="width:{((index + 1) / count) * 100}%"></i></div>
      <div class="count">{t('player.screen', { index: index + 1, count })}</div>
      <div class="score" title={t('session.stars', { count: totalStars })}>★ {totalStars}</div>
    </header>
  {/if}

  <main
    class="stage"
    bind:this={stage}
    inert={!interactive && !!screen && !watched}
    data-show-only={interactive ? undefined : ''}
  >
    {#if lesson.frame && framed}
      <Frame
        src={lesson.frame}
        step={screen?.kind === 'frame' ? screen.step : null}
        {frozen}
        {interactive}
        {keepKey}
        done={doneSteps}
        title={screen?.kind === 'frame' ? screen.title : lesson.title}
        onDone={handleFrameDone}
        onMiss={() => screen?.kind === 'frame' && screen.n !== null && onMiss?.(index)}
        onTurn={turnFromFrame}
      />
    {/if}
    {#if screen}
      {#key index}
        {#if screen.kind === 'slide' || screen.kind === 'step'}
          <Slide {screen} />
        {:else if screen.kind === 'type'}
          <TypeWord
            {screen}
            frozen={frozen || !interactive}
            done={(allDone.has(index) && !win) || !!followed?.won}
            onWin={(s: number) => handleWin({ stars: s })}
            onMiss={() => onMiss?.(index)}
          />
        {:else if screen.kind === 'question'}
          <Question
            {screen}
            frozen={frozen || !interactive}
            done={allDone.has(index)}
            onAnswer={handleAnswer}
          />
        {:else if screen.kind === 'task'}
          <Task
            {screen}
            frozen={frozen || !interactive}
            done={allDone.has(index) && !win}
            {seed}
            missed={misses[String(index)] ?? 0}
            onWin={handleWin}
            onMiss={() => onMiss?.(index)}
          />
        {:else if screen.kind === 'poll'}
          <Poll
            {screen}
            {frozen}
            {interactive}
            done={polled.includes(index)}
            shown={pollShown?.index === index ? pollShown : null}
            answered={pollCount?.(index) ?? null}
            onAnswer={(value: PollValue) => onPoll?.(index, value)}
          />
        {:else if screen.kind === 'game'}
          <Game
            {screen}
            {pics}
            abc={course.abc}
            abcColors={course.abcColors}
            done={(allDone.has(index) && !win) || !!followed?.won}
            onWin={handleWin}
            onMiss={() => onMiss?.(index)}
          />
        {/if}
      {/key}
    {/if}
    {#if pointer !== undefined}
      <PointerTrail point={pointer} clearKey={index} />
    {/if}
  </main>

  {#if navigation === 'free'}
    <footer class="nav">
      <button class="nb" type="button" disabled={index <= first} onclick={() => go(index - 1)}>
        ← {t('common.prev')}
      </button>
      <div class="sp"></div>
      {#if held}<span class="hold" data-hold>{t('player.doFirst')}</span>{/if}
      <button
        class="nb go2"
        type="button"
        disabled={index >= last || held}
        onclick={() => go(index + 1)}
      >
        {index >= last ? t('player.done') : `${t('common.next')} →`}
      </button>
    </footer>
  {/if}

  {#if win}
    <WinDialog info={win} {pics} onClose={closeWin} />
  {/if}
</div>

<style>
  .lesson-root {
    height: 100%;
    min-height: 0;
    /* One font for the whole product; the lesson CSS asks for its own stack (ADR-010). */
    font-family: var(--font);
  }
  .ltitle {
    font-weight: 800;
    font-size: var(--text-lg);
    line-height: var(--leading-tight);
    color: var(--acc, #b04a12);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 46vw;
  }

  /*
   * The thin layer over the author's lesson CSS (ADR-010). `content/<course>/lesson.css` is written
   * by the import, so it is never edited there — the chrome around the lesson is brought into line
   * from here instead, while the slides themselves keep the author's own look.
   *
   * These selectors beat `.lesson-root .bar` because Svelte adds its scope class to `.lesson-root`.
   */
  .lesson-root :global(.bar) {
    height: auto;
    min-height: var(--control-lg);
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
    background: var(--c-surface);
    border-bottom: 1px solid var(--c-line);
  }
  .lesson-root :global(.prog) {
    height: 8px;
    background: var(--c-bg-2);
    border-radius: var(--radius-pill);
  }
  .lesson-root :global(.count) {
    font-size: var(--text-sm);
    font-weight: 700;
    color: var(--c-muted);
    font-variant-numeric: tabular-nums;
  }
  .lesson-root :global(.score) {
    font-size: var(--text-lg);
    color: var(--c-star-ink);
    font-variant-numeric: tabular-nums;
  }
  .lesson-root :global(.nav) {
    height: auto;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--c-surface);
    border-top: 1px solid var(--c-line);
  }
  /* The lesson's own buttons stay playful; only their size and corners are ours. */
  .lesson-root :global(.nb) {
    min-height: var(--tap);
    padding: 0 var(--space-5);
    border-radius: var(--radius-lg);
    font-size: var(--text-lg);
  }
  /* One hint per word (S1.17): once it is spent the button has to look spent. */
  .lesson-root :global(.hintb:disabled) {
    opacity: 0.45;
    cursor: default;
  }
  /* "Сначала выполни задание" (STAGE10 S5): beside the waiting "Дальше", calm, not a warning. */
  .hold {
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .lesson-root :global(.win .box) {
    border-radius: var(--radius-lg);
    padding: var(--space-6);
    box-shadow: var(--shadow-lg);
  }
  /* A centred slide (no picture) keeps its points together: the list is centred, its lines are not. */
  .lesson-root :global(.slide.text.wide .s-list) {
    display: inline-block;
    text-align: left;
  }
  .lesson-root :global(.win .go) {
    min-height: var(--tap);
    border-radius: var(--radius-lg);
  }
</style>
