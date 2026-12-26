<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { api } from '../../lib/api.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { ScreenShare } from '../../lib/screen-share.js';

  import { readParticipantToken, type SessionStore } from '../../lib/stores/session.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import Icon from '../../lib/ui/Icon.svelte';

  /**
   * "Показать экран учителю" (S1.14, ADR-039): the teacher sees a drawing in Paint though the child
   * is in a browser. The child presses, the browser asks once more which screen; while it is shown a
   * bright strip says so, with "Остановить" at hand. It ends with the practice by itself.
   */
  let { store, sessionId }: { store: SessionStore; sessionId: string } = $props();

  let share = $state.raw<ScreenShare | null>(null);
  let asking = $state(false);
  /** The offer is put away: a quiet button stays. */
  let small = $state(false);
  let refused = $state(false);
  let sent = $state<'yes' | 'no' | null>(null);
  let sending = $state(false);

  async function start(): Promise<void> {
    asking = true;
    refused = false;
    try {
      const begun = await ScreenShare.start(() => stop());
      if (gone) begun.stop();
      else share = begun;
    } catch {
      // "No" is an answer: said once, never asked again by itself.
      refused = true;
      small = true;
    } finally {
      asking = false;
    }
  }

  function stop(): void {
    share?.stop();
    share = null;
    small = true;
    sent = null;
  }

  // The teacher is told, and told again when the connection comes back.
  const online = $derived(store.status === 'open');
  $effect(() => {
    if (online) store.share(share !== null);
  });

  // Small pictures: only while a teacher looks, one in three seconds, only when something changed.
  $effect(() => {
    if (!share || !online || !store.thumbsWanted) return;
    const shown = share;
    const send = (): void => {
      const picture = shown.thumb();
      if (picture) store.sendThumb(picture.jpeg);
    };
    shown.forget();
    send();
    const timer = setInterval(send, 3100);
    return () => clearInterval(timer);
  });

  // The lesson or the teacher asks for a full picture (CLAUDE.md §4.8).
  let answered = untrack(() => store.screenshotAsked?.n ?? 0);
  $effect(() => {
    const asked = store.screenshotAsked;
    if (!asked || asked.n === answered) return;
    answered = asked.n;
    const shown = untrack(() => share);
    if (shown) void upload(shown, asked.reason).catch(() => undefined);
  });

  async function upload(
    from: ScreenShare,
    reason: 'manual' | 'before_end' | 'stage_end' | 'done',
  ): Promise<void> {
    // Taken at once: the showing may be over by the time the network answers.
    const picture = from.shot();
    const token = readParticipantToken(sessionId);
    if (!picture || !token) throw new Error('no picture');
    await api.uploadScreenshot(sessionId, token, { ...picture, reason });
  }

  async function done(): Promise<void> {
    if (!share) return;
    sending = true;
    try {
      await upload(share, 'done');
      sent = 'yes';
    } catch {
      sent = 'no';
    } finally {
      sending = false;
    }
  }

  let gone = false;
  onDestroy(() => {
    gone = true;
    if (share) store.share(false);
    share?.stop();
  });
</script>

{#if share}
  <div class="strip on" role="status" data-share="on" lang={i18n.locale}>
    <span class="dot" aria-hidden="true"></span>
    <b>{t('screen.on')}</b>
    <span class="said" class:bad={sent === 'no'} data-share-sent={sent}>
      {#if sent === 'yes'}{t('screen.sent')}{:else if sent === 'no'}{t('screen.notSent')}{/if}
    </span>
    <Button size="sm" disabled={sending} data-share-done onclick={done}>
      <Icon name="check" size={16} />{t('screen.done')}
    </Button>
    <Button size="sm" variant="secondary" data-share-stop onclick={stop}>
      {t('screen.stop')}
    </Button>
  </div>
{:else if small}
  <div class="strip quiet" data-share="small">
    <span class="said">{refused ? t('screen.refused') : ''}</span>
    <Button size="sm" variant="ghost" disabled={asking} data-share-start onclick={start}>
      <Icon name="screen" size={16} />{t('screen.start')}
    </Button>
  </div>
{:else}
  <div class="strip" data-share="offer">
    <Icon name="screen" size={24} />
    <span class="said"><b>{t('screen.offer')}</b> {t('screen.offer.text')}</span>
    <Button disabled={asking} data-share-start onclick={start}>{t('screen.start')}</Button>
    <Button variant="ghost" data-share-later onclick={() => (small = true)}>
      {t('screen.later')}
    </Button>
  </div>
{/if}

<style>
  .strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin: var(--space-3) var(--space-5) 0;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    color: var(--c-text);
  }
  .strip.on {
    border-color: var(--c-sun-strong);
    background: var(--c-sun-soft);
    color: var(--c-dark);
  }
  .strip.quiet {
    margin-top: var(--space-1);
    padding: 0;
    border: 0;
    background: transparent;
  }
  .said {
    flex: 1;
    min-width: 12em;
  }
  .quiet .said {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .said.bad {
    color: var(--c-danger-strong);
  }
  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--c-danger);
  }
</style>
