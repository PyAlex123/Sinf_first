<script lang="ts">
  import type { StageKey } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Modal from '../../../lib/ui/Modal.svelte';
  import PollFace from '../../../player/PollFace.svelte';
  import { choiceKey, GALLERY, galleryOrder, type BlockChoice } from './blocks.js';

  /**
   * "Добавить блок" (stage 11, E3): every block a lesson can have, with a small picture of what
   * the class will see. The group that suits the stage comes first.
   */
  let {
    open = $bindable(false),
    stage,
    onPick,
  }: { open?: boolean; stage: StageKey; onPick: (choice: BlockChoice) => void } = $props();

  const groups = $derived(galleryOrder(stage));

  function pick(choice: BlockChoice): void {
    open = false;
    onPick(choice);
  }

  const nameOf = (choice: BlockChoice): string => {
    if (choice.kind === 'task') return t(`task.type.${choice.type}`);
    if (choice.kind === 'poll') return t(`poll.mode.${choice.mode}`);
    return t(`gallery.${choice.kind}`);
  };
</script>

<Modal bind:open title={t('gallery.title')} width={860} class="gallery">
  <div class="gallery" data-gallery>
    {#each groups as group (group)}
      <section>
        <h3>{t(`gallery.group.${group}`)}</h3>
        {#if group !== 'theory'}
          <p class="note">{t(group === 'practice' ? 'gallery.taskNote' : 'gallery.pollNote')}</p>
        {/if}
        <div class="tiles">
          {#each GALLERY[group] as choice (choiceKey(choice))}
            {@const key = choiceKey(choice)}
            <button type="button" class="tile" data-add={key} onclick={() => pick(choice)}>
              <span class="pic p-{key}" aria-hidden="true">
                {#if key === 'light'}
                  <i class="lamp l0"></i><i class="lamp l1"></i><i class="lamp l2"></i>
                {:else if key === 'mood'}
                  <PollFace mood={0} /><PollFace mood={2} /><PollFace mood={4} />
                {:else if key === 'match'}
                  <i class="bar"></i><i class="chip"></i><i class="bar"></i><i class="chip"></i>
                {:else if key === 'sort'}
                  <i class="box"><i class="chip"></i></i><i class="box"><i class="chip"></i></i>
                {:else if key === 'gap'}
                  <i class="bar"></i><i class="chip"></i><i class="bar"></i>
                {:else if key === 'order'}
                  <b>1</b><i class="bar"></i><b>2</b><i class="bar"></i>
                {:else if key === 'spot'}
                  <i class="bar"></i><i class="bar bad"></i><i class="bar"></i>
                {:else if key === 'sentence'}
                  <i class="bar"></i><i class="dots">…</i>
                {:else if key === 'cloud'}
                  <b class="big">Aa</b><b>aa</b><b class="mid">Aa</b>
                {:else if key === 'question'}
                  <b class="big">?</b>
                {:else}
                  <i class="bar wide"></i><i class="bar"></i><i class="bar"></i>
                {/if}
              </span>
              <b class="name">{nameOf(choice)}</b>
              <span class="about">{t(`gallery.${key}.about`)}</span>
            </button>
          {/each}
        </div>
      </section>
    {/each}
  </div>
</Modal>

<style>
  .gallery {
    display: grid;
    gap: var(--space-4);
    max-height: min(70vh, 640px);
    overflow-y: auto;
    padding: var(--space-1);
  }
  h3 {
    margin: 0;
    font-size: var(--text-md);
  }
  .note {
    margin: var(--space-1) 0 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .tile {
    display: grid;
    align-content: start;
    gap: var(--space-1);
    padding: var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .tile:hover {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .tile:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
  .about {
    color: var(--c-muted);
    font-size: var(--text-sm);
    line-height: var(--leading-tight);
  }
  /* A small drawing of the block: bars for text, rounded chips for cards. */
  .pic {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-content: center;
    gap: 4px;
    height: 56px;
    padding: var(--space-2);
    border-radius: var(--radius);
    background: var(--c-bg-2);
    color: var(--c-forest);
    overflow: hidden;
  }
  .pic :global(svg) {
    width: 30px;
    height: 30px;
  }
  .bar {
    flex: 1 1 40%;
    height: 8px;
    border-radius: var(--radius-pill);
    background: var(--c-line-strong);
  }
  .bar.wide {
    flex-basis: 100%;
    height: 10px;
    background: var(--c-forest);
  }
  .bar.bad {
    background: var(--c-danger);
  }
  .chip {
    flex: 0 0 34px;
    height: 16px;
    border: 2px solid var(--c-accent);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
  }
  .box {
    display: grid;
    place-items: center;
    flex: 1;
    height: 100%;
    border: 2px solid var(--c-forest);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
  }
  .lamp {
    width: 26px;
    height: 26px;
    border-radius: 50%;
  }
  .l0 {
    background: var(--c-ok);
  }
  .l1 {
    background: var(--c-sun);
  }
  .l2 {
    background: var(--c-danger);
  }
  .pic b {
    font-size: var(--text-sm);
  }
  .pic .big {
    font-size: var(--text-2xl);
    line-height: 1;
  }
  .pic .mid {
    font-size: var(--text-lg);
  }
  .p-order b {
    flex: 0 0 18px;
  }
  .p-order .bar {
    flex: 1 1 60%;
  }
  .dots {
    font-style: normal;
    font-weight: 800;
  }
</style>
