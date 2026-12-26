<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t } from '../../../../lib/i18n/index.svelte.js';
  import NativeButton from './NativeButton.svelte';

  /**
   * The thin strip over a practice program (H6, H15; CLAUDE.md §8): back to the lesson, the stage
   * clock, "help". C#: `apps/desktop/ProgramPanel.cs`.
   */
  interface Props {
    endsAt: number | null;
    onback: () => void;
    onhelp: () => void;
  }

  let { endsAt, onback, onhelp }: Props = $props();

  let now = $state(Date.now());
  const timer = setInterval(() => (now = Date.now()), 500);
  onDestroy(() => clearInterval(timer));

  const left = $derived(endsAt === null ? null : Math.max(0, Math.round((endsAt - now) / 1000)));
  const clock = $derived(
    left === null
      ? null
      : `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`,
  );
</script>

<div class="strip" data-sim-strip>
  <NativeButton variant="accent" size="sm" onclick={onback} data-sim-back>
    ← {t('sim.strip.back')}
  </NativeButton>
  {#if clock}<span class="clock" class:soon={left !== null && left < 60}>⏱ {clock}</span>{/if}
  <NativeButton variant="sun" size="sm" onclick={onhelp}>✋ {t('sim.strip.help')}</NativeButton>
</div>

<style>
  .strip {
    position: absolute;
    top: var(--space-2);
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-1) var(--space-2);
    background: var(--c-forest);
    color: var(--c-on-forest);
    border-radius: var(--radius-pill);
    box-shadow: var(--shadow-lg);
    z-index: 3;
  }
  .clock {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .clock.soon {
    color: var(--c-sun);
  }
</style>
