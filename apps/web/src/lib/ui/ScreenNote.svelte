<script lang="ts">
  import { NOTE_MAX } from '@sinf/shared';
  import { t } from '../i18n/index.svelte.js';
  import type { LessonNotes } from '../stores/notes.svelte.js';
  import Icon from './Icon.svelte';

  /**
   * "Заметки к слайду" (stage 9, L3): what the teacher writes for themself beside a screen of the
   * lesson — in the preparation and during the lesson. It saves by itself. Nobody else sees it.
   */
  let { notes, screen }: { notes: LessonNotes; screen: number } = $props();
  const id = $props.id();
</script>

<section class="note" data-screen-note={screen}>
  <label for={id}>
    <Icon name="edit" size={16} />
    <b>{t('note.title')}</b>
    <span class="soft">· {t('note.screen', { n: screen + 1 })} · {t('note.private')}</span>
  </label>
  <textarea
    {id}
    rows="3"
    maxlength={NOTE_MAX}
    placeholder={t('note.placeholder')}
    value={notes.text(screen)}
    disabled={!notes.loaded}
    oninput={(e) => notes.set(screen, e.currentTarget.value)}
    onblur={() => notes.flush()}
  ></textarea>
  <span
    class="state"
    class:bad={notes.state === 'error'}
    role="status"
    data-note-state={notes.state}
  >
    {#if notes.state === 'saving'}{t('note.saving')}{:else if notes.state === 'saved'}{t(
        'note.saved',
      )}{:else if notes.state === 'error'}{t('note.error')}{/if}
  </span>
</section>

<style>
  .note {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-sun-softer);
  }
  label {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    color: var(--c-dark);
  }
  .soft {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  textarea {
    width: 100%;
    min-height: 72px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    resize: vertical;
  }
  .state {
    min-height: 1.2em;
    color: var(--c-muted);
    font-size: var(--text-xs);
  }
  .state.bad {
    color: var(--c-danger);
  }
</style>
