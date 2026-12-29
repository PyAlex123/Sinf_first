<script lang="ts">
  import type { LessonFile } from '@sinf/shared';
  import { formatSize } from '../files.js';
  import { i18n, t } from '../i18n/index.svelte.js';
  import Badge from './Badge.svelte';
  import Icon from './Icon.svelte';

  /**
   * Files that go with the author's lesson (stage 13, L5): blanks, pictures, tables, finished works
   * for the teacher, sites to work in. A file is saved, a site opens over the page.
   */
  let {
    files,
    onPage,
  }: {
    files: readonly LessonFile[];
    onPage: (page: LessonFile) => void;
  } = $props();
</script>

<ul class="lessonfiles" data-lesson-files>
  {#each files as file (file.url)}
    <li>
      {#if file.kind === 'page'}
        <button type="button" class="row" data-page={file.url} onclick={() => onPage(file)}>
          <Icon name="screen" size={18} /><span class="name">{file.name}</span>
          <span class="soft">{t('lessonFiles.open')}</span>
        </button>
      {:else}
        <a class="row" href={file.url} download={file.name}>
          <Icon name="folder" size={18} /><span class="name">{file.name}</span>
          {#if file.for === 'teacher'}<Badge>{t('lessonFiles.teacher')}</Badge>{/if}
          <span class="soft">{formatSize(file.size, i18n.locale)}</span>
        </a>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .lessonfiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: var(--space-1) var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: var(--control);
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius);
    background: none;
    color: var(--c-text);
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }
  .row:hover {
    background: var(--c-line-soft);
  }
  .name {
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .soft {
    margin-left: auto;
    color: var(--c-muted);
    font-size: var(--text-sm);
    white-space: nowrap;
  }
</style>
