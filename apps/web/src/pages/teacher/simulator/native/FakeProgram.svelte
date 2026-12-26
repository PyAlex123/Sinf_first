<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../../../lib/i18n/index.svelte.js';
  import NativeWindow from './NativeWindow.svelte';

  /**
   * A program opened from a lesson tile (H6, H15): in the simulator only its window, to see how the
   * strip and the lesson's corner sit over it. Paint gets a canvas to scribble on; the text programs
   * a page to type on. The real program is Windows' own.
   */
  interface Props {
    app: string;
    file: string | null;
    onclose: () => void;
  }

  let { app, file, onclose }: Props = $props();

  const MARKS: Record<string, string> = {
    paint: 'P',
    notepad: 'N',
    word: 'W',
    excel: 'X',
    powerpoint: 'P',
    scratch: 'S',
    arduino: 'A',
    python: 'Py',
  };
  const draws = $derived(app === 'paint' || app === 'scratch');
  const name = $derived(app.startsWith('room-') ? t('sim.program.room') : t(`practice.app.${app}`));

  let canvas = $state<HTMLCanvasElement | null>(null);
  let drawing = false;

  onMount(() => {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--c-accent').trim() || 'black';
  });

  function point(event: PointerEvent): [number, number] {
    const box = canvas!.getBoundingClientRect();
    return [
      ((event.clientX - box.left) / box.width) * canvas!.width,
      ((event.clientY - box.top) / box.height) * canvas!.height,
    ];
  }
  function down(event: PointerEvent): void {
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    drawing = true;
    ctx.beginPath();
    ctx.moveTo(...point(event));
  }
  function move(event: PointerEvent): void {
    const ctx = canvas?.getContext('2d');
    if (!drawing || !ctx) return;
    ctx.lineTo(...point(event));
    ctx.stroke();
  }
</script>

<div class="program" data-sim-program={app}>
  <NativeWindow
    title={`${file ?? t('sim.program.untitled')} — ${name}`}
    mark={MARKS[app] ?? '▢'}
    {onclose}
  >
    <div class="ribbon" aria-hidden="true">
      {#each [1, 2, 3, 4, 5, 6] as n (n)}<span></span>{/each}
    </div>
    {#if draws}
      <canvas
        bind:this={canvas}
        width="1200"
        height="600"
        onpointerdown={down}
        onpointermove={move}
        onpointerup={() => (drawing = false)}
        onpointerleave={() => (drawing = false)}
      ></canvas>
    {:else}
      <div class="sheet">
        <textarea aria-label={name} placeholder={t('sim.program.type')}></textarea>
      </div>
    {/if}
  </NativeWindow>
</div>

<style>
  .program {
    position: absolute;
    inset: 0;
    z-index: 2;
    background: var(--c-surface);
  }
  .ribbon {
    display: flex;
    gap: var(--space-2);
    height: 56px;
    padding: var(--space-2) var(--space-3);
    background: var(--c-bg-2);
    border-bottom: 1px solid var(--c-line-soft);
  }
  .ribbon span {
    width: 64px;
    border-radius: var(--radius-sm);
    background: var(--c-line-soft);
  }
  canvas {
    display: block;
    width: 100%;
    height: calc(100% - 56px);
    background: var(--c-surface);
    cursor: crosshair;
    touch-action: none;
  }
  .sheet {
    height: calc(100% - 56px);
    padding: var(--space-5);
    background: var(--c-bg-2);
    overflow: auto;
  }
  textarea {
    display: block;
    width: 720px;
    height: 100%;
    margin: 0 auto;
    padding: var(--space-6);
    border: 1px solid var(--c-line);
    background: var(--c-surface);
    font: inherit;
    resize: none;
  }
</style>
