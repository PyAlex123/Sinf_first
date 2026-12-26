<script lang="ts">
  import { onMount } from 'svelte';
  import { findPlace, type PointerAt } from './pointer.js';

  /**
   * The teacher's pointer over a slide (S1.17): a soft dot with a short trail behind it, so a child
   * at the back of the room can see what is being circled.
   *
   * What arrives is a place on the slide — an element and a part of it — and it is looked up here,
   * so the trail lies on the same word however this screen has laid the slide out.
   *
   * The drawing loop runs only while there is something to draw and stops as soon as the trail has
   * faded — nothing turns in the background on a classroom computer (CLAUDE.md §3.1).
   */
  let { point, clearKey = 0 }: { point: PointerAt | null; clearKey?: number } = $props();

  /** How long a piece of the trail stays visible: long enough to finish a circle before its start fades. */
  const TRAIL_MS = 1600;
  /**
   * Everything is measured against the height of the stage, not in pixels, so the pointer looks the
   * same on a projector and on a child's monitor — and stays thick enough to be seen from the back
   * row (CLAUDE.md §3.1 targets a 1366×768 classroom screen).
   */
  const TRAIL_WIDTH = 0.016;
  const DOT_RADIUS = 0.014;

  let canvas = $state<HTMLCanvasElement | null>(null);
  let frame: number | null = null;
  // Not reactive on purpose: the loop reads them every frame, and Svelte never needs to re-render.
  let trail: { x: number; y: number; at: number }[] = [];

  function resize(el: HTMLCanvasElement): void {
    const rect = el.getBoundingClientRect();
    // On a classroom machine one device pixel per CSS pixel is plenty; a retina laptop gets two.
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width * scale));
    const height = Math.max(1, Math.round(rect.height * scale));
    // Setting the size clears and reallocates the canvas: only when it is another one.
    if (el.width !== width) el.width = width;
    if (el.height !== height) el.height = height;
  }

  function draw(): void {
    const el = canvas;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const now = performance.now();
    trail = trail.filter((p) => now - p.at < TRAIL_MS);
    ctx.clearRect(0, 0, el.width, el.height);

    if (trail.length === 0) {
      frame = null;
      return;
    }

    const css = getComputedStyle(el);
    const ink = css.color;
    const halo = css.getPropertyValue('--c-surface');
    const w = el.width;
    const h = el.height;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /*
     * The trail is drawn in a few bands by age, each band as ONE path. Stroking every little
     * segment on its own looked like a string of beads: half-transparent round caps overlap at
     * every joint and double up there. Within a band the line is one stroke, so it cannot overlap
     * itself, and only the three joins between bands do — which the eye does not catch.
     */
    const BANDS = 5;
    for (const pass of [
      // A pale wide line underneath, so the pointer survives a dark picture; the accent on top.
      { color: halo, width: TRAIL_WIDTH * 1.9, alpha: 0.5 },
      { color: ink, width: TRAIL_WIDTH, alpha: 0.85 },
    ]) {
      ctx.lineWidth = Math.max(2, h * pass.width);
      for (let band = 0; band < BANDS; band++) {
        const from = Math.floor((trail.length - 1) * (band / BANDS));
        const to = Math.ceil((trail.length - 1) * ((band + 1) / BANDS));
        if (to <= from) continue;
        const last = trail[to];
        if (!last) continue;
        const fade = 1 - (now - last.at) / TRAIL_MS;
        if (fade <= 0) continue;
        ctx.strokeStyle = pass.color;
        ctx.globalAlpha = fade * pass.alpha;
        ctx.beginPath();
        for (let i = from; i <= to; i++) {
          const p = trail[i];
          if (!p) continue;
          if (i === from) ctx.moveTo(p.x * w, p.y * h);
          else ctx.lineTo(p.x * w, p.y * h);
        }
        ctx.stroke();
      }
    }

    const head = trail[trail.length - 1];
    if (head && now - head.at < TRAIL_MS) {
      const fade = 1 - (now - head.at) / TRAIL_MS;
      const x = head.x * w;
      const y = head.y * h;
      const r = h * DOT_RADIUS;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.globalAlpha = fade * 0.16;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
      ctx.fillStyle = halo;
      ctx.globalAlpha = fade * 0.75;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.globalAlpha = fade;
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    frame = requestAnimationFrame(draw);
  }

  function wake(): void {
    if (frame === null) frame = requestAnimationFrame(draw);
  }

  $effect(() => {
    const p = point;
    if (!canvas) return;
    if (!p || !p.on) {
      trail = [];
      wake();
      return;
    }
    // A screen opened just now must not draw where the teacher pointed long ago.
    if (Date.now() - p.at > TRAIL_MS) return;
    resize(canvas);
    const here = canvas.parentElement && findPlace(canvas.parentElement, p);
    if (!here) return;
    trail.push({ ...here, at: performance.now() });
    // A slow hand would otherwise grow the list without end.
    if (trail.length > 240) trail = trail.slice(-240);
    wake();
  });

  // A new screen is a clean slide: the old marks belonged to the one before it.
  $effect(() => {
    void clearKey;
    trail = [];
    wake();
  });

  onMount(() => () => {
    if (frame !== null) cancelAnimationFrame(frame);
  });
</script>

<canvas bind:this={canvas} class="trail" aria-hidden="true"></canvas>

<style>
  .trail {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    /* Over the slide, under nothing the child has to press. */
    z-index: 30;
    /* The ink of the trail: read by the drawing, so it stays a token. */
    color: var(--c-danger);
    pointer-events: none;
  }
</style>
