<script lang="ts">
  import type { SessionState, Stage } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import type { SessionStore } from '../../../lib/stores/session.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import Icon from '../../../lib/ui/Icon.svelte';
  import MoreMenu from '../../../lib/ui/MoreMenu.svelte';
  import StageTimer from '../../../lib/ui/StageTimer.svelte';
  import type { MenuItem } from '../../../lib/ui/types.js';
  import { capitalize } from './names.js';

  /**
   * The lesson's dark band (STAGE7 R5, the "Урок" boards of the canvas): what lesson and class, the
   * stages with the time left of the current one, and the few buttons a teacher presses without
   * looking — pause, five more minutes, the next stage. The rare ones live behind "⋯".
   */
  let {
    store,
    session,
    stages,
    title,
    subtitle,
    menu,
    onEnd,
  }: {
    store: SessionStore;
    session: SessionState;
    stages: readonly Stage[];
    title: string;
    subtitle: string;
    menu: MenuItem[];
    onEnd: () => void;
  } = $props();

  const current = $derived(session.stage.index);
  const paused = $derived(session.stage.pausedAt !== null);
  const next = $derived(stages[current + 1] ?? null);
</script>

<header class="bar" data-topbar>
  <a class="back" href="/teacher" aria-label={t('common.back')}>
    <Icon name="back" size={20} />
  </a>
  <div class="what">
    <h1>{title}</h1>
    <span class="sub">{subtitle}</span>
  </div>
  <ol class="stages" aria-label={t('session.stages')}>
    {#each stages as stage, i (i)}
      <li
        class:done={i < current}
        class:now={i === current}
        class:later={i > current + 1}
        title={i < current ? capitalize(stage.title) : undefined}
        aria-current={i === current ? 'step' : undefined}
        data-stage-chip={i}
      >
        {#if i < current}<Icon name="check" size={14} />{/if}
        <span class="name">{capitalize(stage.title)}</span>
        {#if i === current}
          <StageTimer {session} {stages} now={() => store.now()} compact />
        {:else if i > current}
          <span class="mins">· {t('dash.minutes', { count: stage.endMin - stage.startMin })}</span>
        {/if}
      </li>
    {/each}
  </ol>
  <div class="ctl">
    {#if paused}
      <Button variant="on-dark" size="sm" onclick={() => store.resumeStage()}>
        <Icon name="play" size={16} />{t('stage.resume')}
      </Button>
    {:else}
      <Button variant="on-dark" size="sm" onclick={() => store.pauseStage()}>
        <Icon name="pause" size={16} />{t('stage.pause')}
      </Button>
    {/if}
    <Button variant="on-dark" size="sm" onclick={() => store.extendStage(5)}>
      {t('stage.extend')}
    </Button>
    <Button
      variant="on-dark"
      size="sm"
      data-stage-skip
      title={next ? t('stage.next', { title: capitalize(next.title) }) : t('stage.skip')}
      onclick={() => store.skipStage()}
    >
      <span class="skip"
        >{#if next}{t('stage.nextShort')}<span class="to">: {capitalize(next.title)}</span
          >{:else}{t('stage.skip')}{/if}</span
      >
      <Icon name="forward" size={16} />
    </Button>
    <div class="more"><MoreMenu label={t('session.menu')} items={menu} /></div>
    <Button variant="on-dark" size="sm" onclick={onEnd}>{t('teacher.session.end')}</Button>
  </div>
</header>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 60px;
    padding: var(--space-2) var(--space-4);
    background: var(--c-forest);
    color: var(--c-on-forest);
  }
  .back {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-sm);
    background: var(--c-forest-2);
    color: var(--c-on-forest);
  }
  .what {
    display: flex;
    flex-direction: column;
    flex: 0 1 240px;
    min-width: 120px;
  }
  h1 {
    margin: 0;
    overflow: hidden;
    color: var(--c-on-forest);
    font-size: var(--text-md);
    font-weight: 700;
    line-height: var(--leading-tight);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .sub {
    overflow: hidden;
    color: var(--c-on-forest-muted);
    font-size: var(--text-sm);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .stages {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 2px;
    min-width: 0;
    margin: 0;
    padding: 0;
    overflow: hidden;
    list-style: none;
  }
  .stages li {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 4px;
    min-width: 0;
    padding: 6px 10px;
    border-radius: var(--radius-sm);
    color: var(--c-on-forest-muted);
    font-size: var(--text-sm);
    white-space: nowrap;
  }
  .stages .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* A stage behind is a tick; its name is in the tooltip. */
  .stages li.done .name {
    display: none;
  }
  .stages li.now {
    flex: none;
    padding: 6px 12px;
    background: var(--c-sun);
    color: var(--c-on-sun);
    font-weight: 700;
  }
  .stages .mins {
    flex: none;
  }
  .ctl {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-2);
  }
  .skip {
    display: inline-block;
    max-width: 180px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .more :global(.trigger) {
    background: var(--c-forest-2);
    color: var(--c-on-forest);
  }
  .more :global(.trigger:hover),
  .more :global(.trigger.open) {
    background: var(--c-forest-ornament);
    color: var(--c-on-forest);
  }

  @media (max-width: 1500px) {
    .stages li.later {
      display: none;
    }
  }
  /* A laptop: the other stages step aside for the current one and the buttons. */
  @media (max-width: 1240px) {
    .stages li:not(.now) {
      display: none;
    }
    .skip .to {
      display: none;
    }
  }
  @media (max-width: 760px) {
    .bar {
      flex-wrap: wrap;
    }
    .stages {
      order: 3;
      flex-basis: 100%;
    }
    .ctl {
      flex-wrap: wrap;
    }
  }
</style>
