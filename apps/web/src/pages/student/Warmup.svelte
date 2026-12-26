<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n/index.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import {
    KEY_ROWS,
    catchTarget,
    keyLabel,
    keyTimedOut,
    missTarget,
    pressKey,
    startKeys,
    startTargets,
    targetTimedOut,
    warmupLevel,
  } from '../../lib/warmup.js';
  import { LAYOUT } from '../../player/lib/typing.js';

  /**
   * The warm-up of the waiting room (STAGE10 S8): "press the key that is lit" and "catch the star".
   * Our own two games, drawn with the product's tokens. Nothing is sent and nothing is kept: the
   * points are this screen's. No animation, and the only clocks — for the older classes — stand
   * still while the page is not looked at (CLAUDE.md §3.1).
   */
  let { grade, onClose }: { grade: number | null; onClose: () => void } = $props();

  // The class does not change while the child waits.
  // svelte-ignore state_referenced_locally
  const level = warmupLevel(grade);
  let game = $state<'keys' | 'mouse'>('keys');
  let keys = $state(startKeys(level));
  let targets = $state(startTargets());
  /** The key pressed wrongly last, red until the next press. */
  let wrong = $state<string | null>(null);
  let visible = $state(true);
  /** A touch screen has no keys to press: there the drawn ones are tapped. */
  let touch = $state(false);

  const score = $derived(game === 'keys' ? keys.score : targets.score);

  function press(code: string): void {
    const pressed = pressKey(keys, code, level);
    if (pressed.result === 'ignored') return;
    keys = pressed.run;
    wrong = pressed.result === 'miss' ? code : null;
  }

  function onKey(event: KeyboardEvent): void {
    if (game !== 'keys' || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    // A press on "Закрыть" or a tab with Space or Enter is that button's own.
    if (event.target instanceof HTMLButtonElement && !event.target.dataset['key']) {
      if (event.code === 'Space' || event.code === 'Enter') return;
    }
    if (!KEY_ROWS.some((row) => row.includes(event.code))) return;
    // Space would scroll the page, a letter could reach a field under the game.
    event.preventDefault();
    press(event.code);
  }

  onMount(() => {
    visible = document.visibilityState === 'visible';
    touch = window.matchMedia('(pointer: coarse)').matches;
    const seen = (): void => void (visible = document.visibilityState === 'visible');
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', seen);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', seen);
    };
  });

  // The older classes' clock: one timer, only for the game in front and a page that is looked at.
  $effect(() => {
    if (!visible) return;
    if (game === 'keys' && level.keySeconds !== null) {
      void keys.lit;
      void keys.score.hits;
      const timer = setTimeout(() => (keys = keyTimedOut(keys, level)), level.keySeconds * 1000);
      return () => clearTimeout(timer);
    }
    if (game === 'mouse' && level.targetSeconds !== null) {
      void targets.spot;
      const timer = setTimeout(
        () => (targets = targetTimedOut(targets)),
        level.targetSeconds * 1000,
      );
      return () => clearTimeout(timer);
    }
    return;
  });

  const cyrillic = (code: string): string => LAYOUT[code] ?? '';
  /** What a key is called aloud: both of its letters, or its sign. */
  const spoken = (code: string): string =>
    code === 'Space'
      ? t('warmup.space')
      : [keyLabel(code), cyrillic(code)].filter(Boolean).join(' / ');
</script>

<section class="warmup" data-warmup data-level={level.step}>
  <header class="head">
    <h1>{t('warmup.title')}</h1>
    <div class="games" role="group" aria-label={t('warmup.pick')}>
      <button
        type="button"
        aria-pressed={game === 'keys'}
        data-warmup-game="keys"
        onclick={() => (game = 'keys')}>{t('warmup.keys')}</button
      >
      <button
        type="button"
        aria-pressed={game === 'mouse'}
        data-warmup-game="mouse"
        onclick={() => (game = 'mouse')}>{t('warmup.mouse')}</button
      >
    </div>
    <p class="score" data-warmup-score={score.hits}>
      <b>{t('warmup.score', { n: score.hits })}</b>
      <span data-warmup-streak={score.streak}>{t('warmup.streak', { n: score.streak })}</span>
      <span>{t('warmup.best', { n: score.best })}</span>
    </p>
    <Button variant="secondary" data-warmup-close onclick={onClose}>{t('common.close')}</Button>
  </header>

  {#if game === 'keys'}
    <p class="do">{t(touch ? 'warmup.keys.touch' : 'warmup.keys.do')}</p>
    <p class="sr" aria-live="polite">{t('warmup.keys.now', { key: spoken(keys.lit) })}</p>
    <div class="board" data-warmup-keys data-lit={keys.lit}>
      {#each KEY_ROWS as row, r (r)}
        <div class="row">
          {#each row as code (code)}
            {@const on = code === keys.lit}
            <button
              type="button"
              class="key"
              class:on
              class:bad={code === wrong}
              class:off={!level.keys.includes(code)}
              class:space={code === 'Space'}
              tabindex="-1"
              disabled={!touch}
              data-key={code}
              aria-label={spoken(code)}
              onclick={() => press(code)}
            >
              {#if code === 'Space'}
                <b>{t('warmup.space')}</b>
              {:else}
                <small>{keyLabel(code)}</small><b>{cyrillic(code) || keyLabel(code)}</b>
              {/if}
            </button>
          {/each}
        </div>
      {/each}
    </div>
  {:else}
    <p class="do">{t('warmup.mouse.do')}</p>
    <!-- A press on the field beside the star is a miss; the field itself is not a control. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="field" data-warmup-field onclick={() => (targets = missTarget(targets))}>
      <button
        type="button"
        class="star"
        style:left="{targets.spot.x * 100}%"
        style:top="{targets.spot.y * 100}%"
        style:--size="{level.targetSize}px"
        aria-label={t('warmup.star')}
        data-warmup-star
        onclick={(event) => {
          event.stopPropagation();
          targets = catchTarget(targets);
        }}><span aria-hidden="true">★</span></button
      >
    </div>
  {/if}
  <p class="note">{t('warmup.note')}</p>
</section>

<style>
  .warmup {
    display: grid;
    gap: var(--space-3);
    width: min(100%, 980px);
    padding: var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
    text-align: left;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  h1 {
    margin: 0;
    font-size: var(--text-xl);
  }
  .games {
    display: inline-flex;
    padding: 2px;
    border-radius: var(--radius-pill);
    background: var(--c-surface-2);
  }
  .games button {
    min-height: var(--control-lg);
    padding: 0 var(--space-5);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--c-muted);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .games button[aria-pressed='true'] {
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  .score {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-3);
    margin: 0;
    color: var(--c-muted);
  }
  .score b {
    color: var(--c-text);
    font-size: var(--text-lg);
  }
  .do {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: 700;
  }
  .note {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* The keyboard: every key the same square, as on the desk in front of the child. */
  .board {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--c-surface-2);
  }
  .row {
    display: flex;
    justify-content: center;
    gap: var(--space-2);
  }
  .key {
    position: relative;
    display: grid;
    place-items: center;
    flex: 0 1 62px;
    min-width: 0;
    aspect-ratio: 1;
    padding: 0;
    border: 2px solid var(--c-line-strong);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
  }
  .key b {
    font-size: var(--text-lg);
  }
  .key small {
    position: absolute;
    top: 3px;
    left: 6px;
    color: var(--c-muted);
    font-size: var(--text-xs);
  }
  .key.space {
    flex: 0 1 380px;
    aspect-ratio: auto;
    min-height: 52px;
  }
  .key.space b {
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  /* A key that never lights for this class is drawn quieter. */
  .key.off {
    border-color: var(--c-line);
    color: var(--c-muted);
  }
  .key.on {
    border-color: var(--c-sun-strong);
    background: var(--c-sun);
    color: var(--c-dark);
    box-shadow: 0 0 0 4px var(--c-sun-soft);
  }
  .key.on small,
  .key.on.space b {
    color: var(--c-dark);
  }
  .key.bad {
    border-color: var(--c-danger);
    background: var(--c-danger-soft);
  }

  /* The field of the star. */
  .field {
    position: relative;
    height: clamp(320px, 56vh, 460px);
    border: 2px dashed var(--c-line-strong);
    border-radius: var(--radius-lg);
    background: var(--c-surface-2);
    overflow: hidden;
    cursor: crosshair;
  }
  .star {
    position: absolute;
    display: grid;
    place-items: center;
    width: var(--size);
    height: var(--size);
    padding: 0;
    border: 3px solid var(--c-sun-strong);
    border-radius: 50%;
    background: var(--c-sun);
    color: var(--c-dark);
    font-size: calc(var(--size) * 0.56);
    line-height: 1;
    transform: translate(-50%, -50%);
    cursor: pointer;
  }
  @media (max-width: 640px) {
    .warmup {
      padding: var(--space-3);
    }
    .board {
      gap: 3px;
      padding: var(--space-2);
    }
    .row {
      gap: 3px;
    }
    .key b {
      font-size: var(--text-sm);
    }
    .key small {
      display: none;
    }
  }
</style>
