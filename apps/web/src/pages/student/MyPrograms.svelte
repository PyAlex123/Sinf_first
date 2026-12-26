<script lang="ts">
  import type { AppId, RoomApp } from '@sinf/shared';
  import { appName } from '../../lib/apps.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import type { MyProgram } from '../../lib/my-programs.js';
  import Icon from '../../lib/ui/Icon.svelte';

  /**
   * "Мои программы" (STAGE10 S7): the lesson's programs as tiles. A live tile opens its program; a
   * grey one cannot be pressed and says when it opens. The rule is `myPrograms`; this only draws it.
   */
  let {
    programs,
    room,
    onOpen,
  }: {
    programs: MyProgram[];
    room: readonly RoomApp[] | undefined;
    onOpen: (app: AppId) => void;
  } = $props();
</script>

{#if programs.length === 0}
  <p class="none">{t('programs.empty')}</p>
{:else}
  <ul class="programs" data-my-programs>
    {#each programs as program (program.id)}
      {@const live = program.state === 'open'}
      <li>
        <button
          type="button"
          class="tile"
          class:live
          disabled={!live}
          data-program={program.id}
          data-state={program.state}
          onclick={() => onOpen(program.id)}
        >
          <span class="ico" aria-hidden="true"><Icon name="programs" size={26} /></span>
          <b>{appName(program.id, room)}</b>
          <span class="when">
            {#if live}<Icon name="play" size={14} />{/if}{t(`programs.state.${program.state}`)}
          </span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .programs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .tile {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    column-gap: var(--space-3);
    row-gap: 2px;
    width: 100%;
    min-height: 84px;
    padding: var(--space-3) var(--space-4);
    border: 2px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface-2);
    color: var(--c-muted);
    font: inherit;
    text-align: left;
  }
  .ico {
    grid-row: span 2;
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: var(--radius);
    background: var(--c-line-soft);
  }
  .tile b {
    font-size: var(--text-lg);
    overflow-wrap: anywhere;
  }
  .when {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }
  .tile.live {
    border-color: var(--c-accent);
    background: var(--c-surface);
    color: var(--c-text);
    box-shadow: var(--depth-plain);
    cursor: pointer;
  }
  .tile.live .ico {
    background: var(--c-accent-softer);
    color: var(--c-accent-strong);
  }
  .tile.live .when {
    color: var(--c-accent-strong);
    font-weight: 700;
  }
  .tile.live:hover {
    background: var(--c-accent-softer);
  }
  .none {
    margin: 0;
    color: var(--c-muted);
  }
</style>
