<script lang="ts">
  import type { Show } from '@sinf/shared';
  import type { LessonBundle } from '../../../lib/content.js';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import type { SessionStore } from '../../../lib/stores/session.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import Icon from '../../../lib/ui/Icon.svelte';
  import Modal from '../../../lib/ui/Modal.svelte';
  import { Pointing } from '../../../lib/ui/pointing.svelte.js';
  import LessonPlayer from '../../../player/LessonPlayer.svelte';

  /**
   * "Показать, как выполнять" (STAGE10 S6; ADR-037): the teacher does a task of the practice in
   * this window, and the projector — or every child's screen — repeats each move. It is a showing:
   * the teacher is not a participant, so nothing here gives stars or goes to the results.
   */
  let {
    store,
    bundle,
    show,
    title,
  }: {
    store: SessionStore;
    bundle: LessonBundle;
    show: Show;
    /** The task's name on the board, under the window's heading. */
    title: string;
  } = $props();

  let open = $state(true);
  /** The pointer (S1.17) over the task: seen wherever the showing is. */
  const pointing = new Pointing(() => store);
  // Esc, the cross or the button: the showing ends for everybody.
  $effect(() => {
    if (open) return;
    pointing.away();
    store.showStop();
  });
</script>

<Modal bind:open title={t('show.title')} width={1080} class="taskshow">
  <div class="top" data-task-show={show.index}>
    <p class="what">{title}</p>
    <div class="to" role="group" aria-label={t('show.to')}>
      <button
        type="button"
        aria-pressed={show.to === 'projector'}
        data-show-to="projector"
        onclick={() => store.showTo('projector')}
      >
        <Icon name="screen" size={16} />{t('show.to.projector')}
      </button>
      <button
        type="button"
        aria-pressed={show.to === 'all'}
        title={t('show.to.all.hint')}
        data-show-to="all"
        onclick={() => store.showTo('all')}
      >
        <Icon name="classes" size={16} />{t('show.to.all')}
      </button>
    </div>
    <Button
      variant={pointing.on ? 'primary' : 'ghost'}
      size="sm"
      aria-pressed={pointing.on}
      title={t('session.pointer.hint')}
      data-pointer
      onclick={() => pointing.toggle()}
    >
      <Icon name="target" size={16} />{t('session.pointer')}
    </Button>
    <Button
      variant="secondary"
      size="sm"
      data-show-again
      onclick={() => store.showStart(show.index, show.to)}
    >
      <Icon name="back" size={16} />{t('show.again')}
    </Button>
    <Button size="sm" data-show-close onclick={() => (open = false)}>{t('show.close')}</Button>
  </div>
  <p class="note">{show.to === 'all' ? t('show.to.all.hint') : t('show.note')}</p>
  <!-- Only watched, never handled: the task under the mouse works as before. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="player"
    onpointermove={(event) => pointing.move(event)}
    onpointerleave={() => pointing.away()}
  >
    {#key show.run}
      <LessonPlayer
        lesson={bundle.lesson}
        course={bundle.course}
        pics={bundle.pics}
        index={show.index}
        navigation="locked"
        header={false}
        pointer={pointing.at}
        show={{
          role: 'lead',
          send: (state: { won: boolean; task: unknown }) => store.showState(state),
        }}
      />
    {/key}
  </div>
</Modal>

<style>
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .what {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-weight: 700;
    color: var(--c-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .to {
    display: inline-flex;
    padding: 2px;
    border-radius: var(--radius-pill);
    background: var(--c-surface-2);
  }
  .to button {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 36px;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--c-muted);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .to button[aria-pressed='true'] {
    background: var(--c-surface);
    color: var(--c-text);
    box-shadow: var(--shadow-sm);
  }
  .note {
    margin: var(--space-2) 0 var(--space-3);
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .player {
    position: relative;
    /* As much of the window as a classroom screen (1366×768) gives: the task should not scroll. */
    height: calc(100vh - 264px);
    min-height: 300px;
    max-height: 640px;
    border: 1px solid var(--c-line-soft);
    border-radius: var(--radius-lg);
    overflow: hidden;
  }
</style>
