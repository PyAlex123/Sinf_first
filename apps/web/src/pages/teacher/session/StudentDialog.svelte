<script lang="ts">
  import type { Participant, SessionState } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import type { SessionStore } from '../../../lib/stores/session.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import Icon from '../../../lib/ui/Icon.svelte';
  import Modal from '../../../lib/ui/Modal.svelte';

  /**
   * One child, large (H8, STAGE7 R5): the live screen where the classroom app sends one, where the
   * child is in the lesson, and what the teacher can do for this child alone — "Внимание!", the hand
   * down, a screenshot, the screen shown to the class. Esc closes it: the window's own "cancel".
   */
  let {
    store,
    session,
    id = $bindable(),
    lockText,
    stepScreens,
    questionScreens,
    stageKey,
  }: {
    store: SessionStore;
    session: SessionState;
    /** The child shown; null — the window is closed. */
    id: string | null;
    lockText: string;
    stepScreens: readonly number[];
    questionScreens: readonly number[];
    /** The stage now: "Пустить дальше" frees the child for it (STAGE10 S5). */
    stageKey: string | undefined;
  } = $props();

  const p = $derived<Participant | null>(id ? (session.participants[id] ?? null) : null);
  const lockedAll = $derived(!!session.lock.all);
  const locked = $derived(!!p && !!(session.lock.byParticipant[p.id] ?? lockedAll));
  const step = $derived(p ? stepScreens.indexOf(p.screenIndex) + 1 : 0);
  const answered = $derived(
    p ? questionScreens.filter((i) => p.doneScreens.includes(i)).length : 0,
  );
  const name = $derived(p ? (p.name ?? t('session.participant', { number: p.number })) : '');

  function toggleLock(): void {
    if (!p) return;
    if (!locked) store.lock([p.id], lockText);
    else if (!lockedAll) store.unlock([p.id]);
  }
</script>

<Modal
  class="zoom"
  width={960}
  title={name}
  bind:open={
    () => id !== null,
    (open) => {
      if (!open) id = null;
    }
  }
>
  {#if p}
    <div class="body">
      <div class="shot">
        {#if store.thumbs[p.id]}
          <img class="zimg" src={store.thumbs[p.id]} alt={t('session.thumb')} />
        {:else}
          <p class="none">{p.pc ? t('session.zoom.wait') : t('session.zoom.browser')}</p>
        {/if}
      </div>
      <dl class="facts">
        <div>
          <dt>{t('session.zoom.status')}</dt>
          <dd>
            <span class="dot" class:on={p.online}></span>{p.online
              ? t('session.online')
              : t('session.offline')}{#if p.pc}
              · {p.pc}{/if}
          </dd>
        </div>
        <div>
          <dt>{t('session.zoom.where')}</dt>
          <dd>
            {step > 0
              ? t('session.step', { n: step, total: stepScreens.length })
              : t('session.screenShort', { index: p.screenIndex + 1 })}
          </dd>
        </div>
        <div>
          <dt>{t('session.zoom.stars')}</dt>
          <dd>{t('session.stars', { count: p.stars })}</dd>
        </div>
        {#if questionScreens.length > 0}
          <div>
            <dt>{t('quiz.title')}</dt>
            <dd>{t('session.test', { answered, total: questionScreens.length })}</dd>
          </div>
        {/if}
        {#if p.check}
          <div>
            <dt>{t('session.practice.title')}</dt>
            <dd>{t('session.check', { passed: p.check.passed, total: p.check.total })}</dd>
          </div>
        {/if}
        {#if p.hand || p.hidden || p.escapes > 0}
          <div>
            <dt>{t('session.zoom.flags')}</dt>
            <dd class="flags">
              {#if p.hand}<span class="flag hand">{t('session.hand')}</span>{/if}
              {#if p.hidden}<span class="flag">{t('session.hidden')}</span>{/if}
              {#if p.escapes > 0}<span class="flag"
                  >{t('session.escapes', { count: p.escapes })}</span
                >{/if}
            </dd>
          </div>
        {/if}
      </dl>
    </div>
    <div class="zacts">
      <Button
        variant={locked ? 'secondary' : 'danger'}
        disabled={locked && lockedAll}
        title={locked && lockedAll ? t('session.unlock.blocked') : undefined}
        onclick={toggleLock}
      >
        <Icon name={locked ? 'unlock' : 'lock'} />
        {locked ? t('session.unlock.one') : t('session.lock.one')}
      </Button>
      {#if p.hand}
        <Button variant="sun" onclick={() => p && store.clearHand(p.id)}>
          <Icon name="hand" />{t('session.handDown')}
        </Button>
      {/if}
      {#if session.mode === 'free' && stageKey}
        <!-- The tasks go in order (S5); a child who is stuck is let through by the teacher. -->
        {#if p.released === stageKey}
          <span class="freed" data-released>{t('session.release.done')}</span>
        {:else}
          <Button
            variant="secondary"
            title={t('session.release.hint')}
            data-release={p.id}
            onclick={() => p && store.release([p.id])}
          >
            <Icon name="forward" />{t('session.release.one')}
          </Button>
        {/if}
      {/if}
      {#if p.pc}
        <Button variant="secondary" onclick={() => p && store.screenshot([p.id])}>
          <Icon name="screen" />{t('session.shot.one')}
        </Button>
        <!-- A good piece of work, to everybody (H14, "Экран ученика"). -->
        <Button
          variant="secondary"
          onclick={() => {
            if (p) store.demoStart('fullscreen', p.id);
            id = null;
          }}
        >
          {t('share.showChild')}
        </Button>
      {/if}
    </div>
  {/if}
</Modal>

<style>
  .freed {
    align-self: center;
    color: var(--c-accent-ink);
    font-weight: 700;
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 220px;
    gap: var(--space-4);
  }
  .shot {
    display: grid;
    place-items: center;
    min-height: 240px;
    overflow: hidden;
    border-radius: var(--radius);
    background: var(--c-screen);
  }
  .zimg {
    display: block;
    width: 100%;
    height: auto;
  }
  .none {
    max-width: 32ch;
    margin: 0;
    padding: var(--space-4);
    color: var(--c-on-screen);
    text-align: center;
  }
  .facts {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0;
  }
  dt {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  dd {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 2px 0 0;
    color: var(--c-dark);
    font-weight: 600;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-line-strong);
  }
  .dot.on {
    background: var(--c-ok);
  }
  .flag {
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--c-warn-soft);
    color: var(--c-warn);
    font-size: var(--text-sm);
  }
  .flag.hand {
    background: var(--c-sun);
    color: var(--c-on-sun);
  }
  .zacts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
  @media (max-width: 760px) {
    .body {
      grid-template-columns: 1fr;
    }
  }
</style>
