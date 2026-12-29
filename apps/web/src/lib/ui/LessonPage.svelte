<script lang="ts">
  import type { LessonFile } from '@sinf/shared';
  import { t } from '../i18n/index.svelte.js';
  import Button from './Button.svelte';

  /**
   * A site of the lesson over the page (stage 13, L5): the training mail, the training internet. It
   * is the author's own page, so it runs in a frame without an origin of ours (the server says the
   * same in its headers). Closed, it stays loaded: a letter half written is there next time.
   */
  let {
    page,
    open,
    onClose,
    over = 'window',
  }: {
    page: LessonFile;
    open: boolean;
    onClose: () => void;
    /** `box` — over the nearest positioned box: the child's strip under the lesson stays in sight. */
    over?: 'window' | 'box';
  } = $props();
</script>

<div
  class="site {over}"
  class:shut={!open}
  role="dialog"
  aria-label={page.name}
  data-lesson-page={open ? page.url : undefined}
>
  <div class="head">
    <h2>{page.name}</h2>
    <Button variant="secondary" onclick={onClose}>{t('common.close')}</Button>
  </div>
  <iframe src={page.url} title={page.name} sandbox="allow-scripts allow-forms allow-downloads"
  ></iframe>
</div>

<style>
  .site {
    inset: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    background: var(--c-bg);
  }
  .window {
    position: fixed;
  }
  .box {
    position: absolute;
  }
  .shut {
    display: none;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--c-line);
    background: var(--c-surface);
  }
  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  iframe {
    flex: 1;
    width: 100%;
    border: 0;
    background: var(--c-surface);
  }
</style>
