<script lang="ts">
  import { readFrameMessage, type FrameCommand } from '@sinf/shared';
  import { onMount, untrack } from 'svelte';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { FrameKeep } from '../lib/frame-keep.js';

  /**
   * The author's own engine (ADR-041): it shows the steps the platform has no screen for. One frame
   * serves the whole lesson and lives between its screens, so a site or a cartoon the child is
   * making is not lost on the way. The frame has no origin of its own and no network: all it can do
   * is talk to this component, and what it says is checked.
   */
  let {
    src,
    step,
    frozen,
    interactive,
    keepKey,
    done,
    title,
    onDone,
    onMiss,
    onTurn,
  }: {
    src: string;
    /** Step to show; `null` — the screen is another one, and the frame waits out of sight. */
    step: number | null;
    frozen: boolean;
    interactive: boolean;
    keepKey: string;
    /** Steps done already, told to an engine that starts. */
    done: readonly number[];
    title: string;
    onDone: (step: number, stars: number) => void;
    onMiss: () => void;
    onTurn: (key: 'PageDown' | 'PageUp') => void;
  } = $props();

  /** The engine lays its screens out for a window at least this large; a smaller place shows it reduced. */
  const MIN_WIDTH = 1000;
  const MIN_HEIGHT = 660;

  let frame = $state<HTMLIFrameElement>();
  let width = $state(0);
  let height = $state(0);
  const scale = $derived(
    width > 0 && height > 0 ? Math.min(1, width / MIN_WIDTH, height / MIN_HEIGHT) : 1,
  );
  let started = $state(false);
  /** The step the engine has on its screen. */
  let shown = $state<number | null>(null);
  // The page mounts a player per child and lesson: the name does not change while it lives.
  // svelte-ignore state_referenced_locally
  const keep = new FrameKeep(keepKey === '' ? '' : `${keepKey}:${src}`);

  function send(command: FrameCommand): void {
    // The frame's origin is opaque, so there is no name to address it by.
    frame?.contentWindow?.postMessage({ sinf: 1, ...command }, '*');
  }

  function receive(event: MessageEvent): void {
    if (!frame || event.source !== frame.contentWindow) return;
    const m = readFrameMessage(event.data);
    switch (m?.t) {
      case 'ready':
        started = false;
        shown = null;
        send({ t: 'start', kept: keep.all(), done: [...done] });
        break;
      case 'started':
        started = true;
        break;
      case 'shown':
        shown = m.step;
        focusTask();
        break;
      case 'done':
        onDone(m.step, m.stars);
        break;
      case 'miss':
        if (m.step === step) onMiss();
        break;
      case 'next':
        onTurn('PageDown');
        break;
      case 'prev':
        onTurn('PageUp');
        break;
      case 'keep':
        keep.set(m.key, m.value);
        break;
    }
  }

  /** Typing tasks listen inside the frame: it takes the keys, unless something else is being typed. */
  function focusTask(): void {
    if (!interactive || frozen || step === null || shown !== step) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('input, textarea, select, [role="dialog"]'))
      return;
    frame?.contentWindow?.focus();
  }

  $effect(() => {
    if (started) {
      const next = step;
      untrack(() => send(next === null ? { t: 'hide' } : { t: 'show', step: next }));
    }
  });
  $effect(() => {
    if (started) send({ t: 'freeze', on: frozen });
    if (!frozen) untrack(focusTask);
  });

  onMount(() => {
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  });
</script>

<div class="place" bind:clientWidth={width} bind:clientHeight={height}>
  <iframe
    bind:this={frame}
    style:width="{100 / scale}%"
    style:height="{100 / scale}%"
    style:transform={scale < 1 ? `scale(${scale})` : undefined}
    {src}
    {title}
    class:away={step === null || shown === null}
    inert={step === null || frozen}
    sandbox="allow-scripts allow-downloads"
    referrerpolicy="no-referrer"
    data-frame={shown}
  ></iframe>
</div>
{#if step !== null && shown === null}
  <p class="wait" role="status">{t('common.loading')}</p>
{/if}

<style>
  .place {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  iframe {
    display: block;
    border: 0;
    transform-origin: 0 0;
  }
  .away {
    visibility: hidden;
  }
  .wait {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    color: var(--c-muted);
  }
</style>
