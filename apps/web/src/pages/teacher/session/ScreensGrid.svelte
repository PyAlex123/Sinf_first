<script lang="ts">
  import type { Participant, SessionState } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import type { SessionStore } from '../../../lib/stores/session.svelte.js';
  import EmptyState from '../../../lib/ui/EmptyState.svelte';
  import Icon from '../../../lib/ui/Icon.svelte';

  /**
   * "Экраны класса" (STAGE7 R5, the practice board of the canvas): a tile per child with the live
   * screen where the classroom app sends one, where the child is in the lesson, and what to look at.
   * A press on a tile chooses the child for the group buttons; ⤢ opens the screen large.
   */
  let {
    store,
    session,
    tiles,
    selected = $bindable(),
    stepScreens,
    questionScreens,
    showStars,
    screensOffered = false,
    lockText,
    onZoom,
  }: {
    store: SessionStore;
    session: SessionState;
    /** The children in the order the teacher chose. */
    tiles: readonly Participant[];
    selected: string[];
    stepScreens: readonly number[];
    questionScreens: readonly number[];
    /** The Paint practice is on: stars for the drawing right on the tile (S1.11). */
    showStars: boolean;
    /** A practice in a real program: a child in a browser is offered to show their screen (S1.14). */
    screensOffered?: boolean;
    /** What "Внимание!" says on the child's screen. */
    lockText: string;
    onZoom: (id: string) => void;
  } = $props();

  const quiz = $derived(session.quiz);
  const lockedAll = $derived(!!session.lock.all);
  const isLocked = (p: Participant): boolean => !!(session.lock.byParticipant[p.id] ?? lockedAll);
  /** 1-based number of the step this child is looking at; 0 when it is not a step screen. */
  const stepOf = (p: Participant): number => stepScreens.indexOf(p.screenIndex) + 1;
  const answeredOf = (p: Participant): number =>
    questionScreens.filter((i) => p.doneScreens.includes(i)).length;

  function toggle(id: string): void {
    selected = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
  }

  function toggleLock(p: Participant): void {
    if (!isLocked(p)) store.lock([p.id], lockText);
    else if (!lockedAll) store.unlock([p.id]);
  }
</script>

{#if tiles.length === 0}
  <EmptyState icon="student" title={t('session.participants.none')} text={t('session.joinHint')} />
{:else}
  <div class="tiles">
    {#each tiles as p (p.id)}
      <div
        class="tile"
        class:offline={!p.online}
        class:selected={selected.includes(p.id)}
        class:locked={isLocked(p)}
        class:hand={p.hand}
      >
        <button
          type="button"
          class="pick"
          aria-pressed={selected.includes(p.id)}
          onclick={() => toggle(p.id)}
        >
          {#if store.thumbs[p.id]}
            <img class="thumb" src={store.thumbs[p.id]} alt={t('session.thumb')} />
          {/if}
          <span class="tname">
            <span class="dot" class:on={p.online}></span>
            <span class="nm">{p.name ?? t('session.participant', { number: p.number })}</span>
            {#if p.pc}<span class="pcname">{p.pc}</span>{/if}
            {#if p.virtual}<span class="virt" title={t('virtual.badge')}>{t('virtual.short')}</span
              >{/if}
          </span>
          <span class="tmeta">
            <span>
              {#if stepScreens.length > 0 && stepOf(p) > 0}
                {t('session.step', { n: stepOf(p), total: stepScreens.length })}
              {:else}
                {t('session.screenShort', { index: p.screenIndex + 1 })}
              {/if}
            </span>
            <span class="stars">{t('session.stars', { count: p.stars })}</span>
          </span>
          {#if questionScreens.length > 0}
            <span class="tmeta">
              <span data-test={`${answeredOf(p)}/${questionScreens.length}`}>
                {t('session.test', { answered: answeredOf(p), total: questionScreens.length })}
              </span>
            </span>
          {/if}
          {#if quiz}
            <span class="tmeta">
              <span class="stars">{t('quiz.score', { points: quiz.scores[p.id] ?? 0 })}</span>
              <span>{quiz.answers[p.id] ? t('quiz.accepted') : ''}</span>
            </span>
          {/if}
          {#if p.check}
            <!-- The practice file, checked at every save (H16). -->
            <span class="tmeta">
              <span
                class="check"
                class:full={p.check.passed === p.check.total}
                data-check={`${p.check.passed}/${p.check.total}`}
              >
                {t('session.check', { passed: p.check.passed, total: p.check.total })}
              </span>
              {#if p.check.file !== 'ok'}<span class="flag away">{t('session.check.look')}</span
                >{/if}
            </span>
          {/if}
          {#if stepScreens.length > 0}
            <span class="tmeta">
              <span>{t('session.steps', { done: p.steps.length, total: stepScreens.length })}</span>
            </span>
          {/if}
          <span class="flags">
            {#if p.hand}<span class="flag hand">{t('session.hand')}</span>{/if}
            {#if p.hidden}<span class="flag away">{t('session.hidden')}</span>{/if}
            {#if p.escapes > 0}<span class="flag away"
                >{t('session.escapes', { count: p.escapes })}</span
              >{/if}
            {#if !p.online}<span class="flag">{t('session.offline')}</span>
            {:else if screensOffered && !p.pc && !p.virtual && !p.sharing}<span
                class="flag"
                data-no-screen>{t('session.noScreen')}</span
              >{/if}
          </span>
        </button>
        <div class="acts">
          {#if store.thumbs[p.id]}
            <button
              type="button"
              class="act"
              title={t('session.zoom')}
              aria-label={t('session.zoom')}
              onclick={() => onZoom(p.id)}
            >
              <Icon name="screen" size={16} />
            </button>
          {/if}
          <button
            type="button"
            class="act"
            class:on={isLocked(p)}
            disabled={isLocked(p) && lockedAll}
            title={isLocked(p)
              ? lockedAll
                ? t('session.unlock.blocked')
                : t('session.unlock.one')
              : t('session.lock.one')}
            aria-label={isLocked(p) ? t('session.unlock.one') : t('session.lock.one')}
            onclick={() => toggleLock(p)}
          >
            <Icon name={isLocked(p) ? 'unlock' : 'lock'} size={16} />
          </button>
          {#if p.hand}
            <button
              type="button"
              class="act hand"
              title={t('session.handDown')}
              aria-label={t('session.handDown')}
              onclick={() => store.clearHand(p.id)}
            >
              <Icon name="hand" size={16} />
            </button>
          {/if}
        </div>
        {#if showStars}
          <!-- Stars for the drawing, right on the tile: the teacher walks the room with them. -->
          <div class="give" role="group" aria-label={t('session.practiceStars')}>
            {#each [1, 2, 3] as n (n)}
              <button
                type="button"
                class="star"
                class:on={(p.practiceStars ?? 0) >= n}
                aria-pressed={(p.practiceStars ?? 0) >= n}
                aria-label={t('session.stars', { count: n })}
                onclick={() => store.setStars(p.id, p.practiceStars === n ? 0 : n)}
              >
                <Icon name="star" size={16} />
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
    gap: var(--space-3);
    align-content: start;
  }
  .tile {
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    box-shadow: var(--shadow-sm);
  }
  .pick {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-1);
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  .pick:has(.thumb) {
    padding: 0 0 var(--space-2);
  }
  .pick:has(.thumb) > :not(.thumb) {
    padding: 0 var(--space-3);
  }
  .thumb {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 10;
    margin-bottom: var(--space-1);
    border-bottom: 1px solid var(--c-line-soft);
    background: var(--c-bg-2);
    object-fit: cover;
  }
  .tname {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    color: var(--c-dark);
    font-weight: 700;
  }
  .nm {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-line-strong);
  }
  .dot.on {
    background: var(--c-ok);
  }
  .pcname {
    flex: none;
    color: var(--c-muted);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  /* Small and quiet: the class is the point, not which child the server plays. */
  .virt {
    flex: none;
    padding: 0 var(--space-1);
    border-radius: var(--radius-sm);
    background: var(--c-info-soft);
    color: var(--c-info);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .tmeta {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .stars {
    color: var(--c-star-ink);
    font-weight: 700;
  }
  .check {
    color: var(--c-teal);
    font-weight: 700;
  }
  .check.full {
    color: var(--c-ok);
  }
  .flags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    font-size: var(--text-xs);
  }
  .flags:empty {
    display: none;
  }
  .flag {
    padding: 1px var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--c-bg-2);
    color: var(--c-muted);
    font-weight: 600;
  }
  .flag.hand {
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
  }
  .flag.away {
    background: var(--c-danger-soft);
    color: var(--c-danger-strong);
  }
  /* Under the name in a browser; over the live screen, like its own controls, in the classroom. */
  .acts {
    display: flex;
    gap: var(--space-1);
    padding: 0 var(--space-3) var(--space-2);
  }
  .tile:has(.thumb) .acts {
    position: absolute;
    top: var(--space-1);
    right: var(--space-1);
    flex-direction: column;
    padding: 0;
  }
  .act {
    display: grid;
    place-items: center;
    width: var(--control-sm);
    height: var(--control-sm);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    color: var(--c-muted);
  }
  .act:hover:not(:disabled) {
    border-color: var(--c-field-line);
    color: var(--c-dark);
  }
  .act.on {
    border-color: var(--c-danger);
    background: var(--c-danger-soft);
    color: var(--c-danger-strong);
  }
  .act.hand {
    border-color: var(--c-sun-strong);
    background: var(--c-sun);
    color: var(--c-on-sun);
  }
  .act:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .tile.selected {
    border-color: var(--c-accent);
    box-shadow: 0 0 0 2px var(--c-accent);
  }
  .tile.hand {
    border-color: var(--c-sun-strong);
    background: var(--c-sun-softer);
  }
  .tile.locked {
    background: var(--c-danger-soft);
  }
  .tile.offline {
    border-style: dashed;
    opacity: 0.6;
  }
  .give {
    display: flex;
    gap: var(--space-1);
    padding: 0 var(--space-3) var(--space-2);
  }
  .star {
    display: grid;
    place-items: center;
    width: var(--control-sm);
    height: var(--control-sm);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    color: var(--c-line-strong);
  }
  .star.on {
    border-color: var(--c-star);
    background: var(--c-sun-soft);
    color: var(--c-star-ink);
  }
</style>
