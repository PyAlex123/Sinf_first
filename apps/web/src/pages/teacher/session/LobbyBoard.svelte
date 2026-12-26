<script lang="ts">
  import type { Participant } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import Icon from '../../../lib/ui/Icon.svelte';
  import { shortName } from './names.js';

  /**
   * The waiting room, the teacher's side (stage 9, L7): who has come in and who has not, large
   * enough to read from the middle of the classroom, and one button — "Начать урок". The clock
   * stands until it is pressed; nobody has to be waited for.
   */
  let {
    participants,
    roster,
    resumed,
    onStart,
  }: {
    participants: Participant[];
    /** The class list; null until it is read. */
    roster: readonly { id: string; name: string }[] | null;
    /** The lesson was put aside and is taken up again: the words say "go on", not "start". */
    resumed: boolean;
    onStart: () => void;
  } = $props();

  const here = $derived(participants.filter((p) => p.online));
  /** The children of the class who are not in yet. */
  const missing = $derived.by(() => {
    const inLesson = new Set(here.map((p) => p.studentId));
    return (roster ?? []).filter((s) => !inLesson.has(s.id));
  });
  const total = $derived(here.length + missing.length);
</script>

<section class="lobby" data-lobby>
  <header>
    <div>
      <h2>{t('lobby.title')}</h2>
      <p class="count" data-lobby-count>
        {#if roster}
          {t('lobby.count', { n: here.length, total })}
        {:else}
          {t('lobby.count.only', { n: here.length })}
        {/if}
      </p>
    </div>
    <Button size="lg" data-lobby-start onclick={onStart}>
      <Icon name="play" />{resumed ? t('lobby.resume') : t('lobby.start')}
    </Button>
  </header>
  <p class="soft">{t('lobby.hint')}</p>

  <ul class="names">
    {#each here as p (p.id)}
      <li class="in" data-lobby-in={p.id}>
        <Icon name="check" size={16} />
        <span>{p.name ? shortName(p.name) : t('session.participant', { number: p.number })}</span>
        {#if p.pc}<small>{p.pc}</small>{/if}
      </li>
    {/each}
    {#each missing as s (s.id)}
      <li class="out" data-lobby-out={s.id}><span>{shortName(s.name)}</span></li>
    {/each}
  </ul>
</section>

<style>
  .lobby {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
  }
  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  .count {
    margin: var(--space-1) 0 0;
    font-size: var(--text-xl);
    font-weight: 700;
    color: var(--c-dark);
  }
  .soft {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .names {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    font-weight: 600;
  }
  li span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li.in {
    border: 1px solid var(--c-accent);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  li.out {
    border: 1px dashed var(--c-line-strong);
    color: var(--c-muted);
    font-weight: 400;
  }
  small {
    font-size: var(--text-xs);
    font-weight: 400;
  }
</style>
