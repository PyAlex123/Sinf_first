<script lang="ts">
  /** A face of the mood reflection: 0 is the gladdest, 4 the saddest. Drawn, so it needs no font. */
  let { mood }: { mood: number } = $props();

  const MOUTHS = [
    'M18 36 Q32 54 46 36 Z',
    'M20 38 Q32 48 44 38',
    'M21 42 H43',
    'M21 45 Q32 36 43 45',
    'M19 47 Q32 32 45 47',
  ];
  const mouth = $derived(MOUTHS[mood] ?? MOUTHS[2]);
</script>

<svg class="face f{mood}" viewBox="0 0 64 64" aria-hidden="true">
  <circle cx="32" cy="32" r="28" class="head" />
  <circle cx="23" cy="26" r="3.5" class="ink" />
  <circle cx="41" cy="26" r="3.5" class="ink" />
  <path d={mouth} class={mood === 0 ? 'ink' : 'line'} />
  {#if mood === 4}<path d="M47 30 q4 7 0 9 q-4 -2 0 -9" class="tear" />{/if}
</svg>

<style>
  .face {
    display: block;
    width: 100%;
    height: 100%;
  }
  .head {
    stroke: var(--c-dark);
    stroke-width: 3;
  }
  .f0 .head {
    fill: var(--c-ok-soft);
  }
  .f1 .head {
    fill: var(--c-accent-soft);
  }
  .f2 .head {
    fill: var(--c-sun-soft);
  }
  .f3 .head {
    fill: var(--c-info-soft);
  }
  .f4 .head {
    fill: var(--c-danger-soft);
  }
  .ink {
    fill: var(--c-dark);
  }
  .line {
    fill: none;
    stroke: var(--c-dark);
    stroke-width: 3.5;
    stroke-linecap: round;
  }
  .tear {
    fill: var(--c-info);
  }
</style>
