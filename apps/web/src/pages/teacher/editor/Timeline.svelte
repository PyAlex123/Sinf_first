<script lang="ts">
  import { STAGE_KEYS, type AuthoredStage, type StageKey } from '@sinf/shared';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import MoreMenu from '../../../lib/ui/MoreMenu.svelte';
  import Notice from '../../../lib/ui/Notice.svelte';

  /**
   * The lesson's minutes as a bar (fix_bug F5): each stage as wide as it is long, picked with a
   * click, taken away with its «×»; «+ Этап» adds one of the stages the lesson does not have yet,
   * in its place in the lesson's order.
   */
  let {
    stages,
    selected,
    onpick,
    onadd,
    onremove,
  }: {
    stages: AuthoredStage[];
    selected: StageKey | null;
    onpick: (key: StageKey) => void;
    onadd: (key: StageKey) => void;
    onremove: (key: StageKey) => void;
  } = $props();

  const minutesOf = (s: AuthoredStage): number => Math.max(1, Math.round(Number(s.minutes) || 1));
  const total = $derived(stages.reduce((sum, s) => sum + minutesOf(s), 0));
  const missing = $derived(STAGE_KEYS.filter((key) => !stages.some((s) => s.key === key)));
</script>

<section class="timeline" aria-label={t('editor.timeline')}>
  <div class="bar">
    {#each stages as s (s.key)}
      <div
        class="seg"
        class:on={s.key === selected}
        class:pc={s.place === 'computer'}
        style:flex={minutesOf(s)}
        data-stage={s.key}
      >
        <button
          type="button"
          class="pick"
          aria-pressed={s.key === selected}
          onclick={() => onpick(s.key)}
        >
          <b>{s.title}</b>
          <span>{t('editor.minutes', { count: minutesOf(s) })}</span>
        </button>
        {#if stages.length > 1}
          <button
            type="button"
            class="x"
            title={t('editor.stage.remove')}
            aria-label={`${t('editor.stage.remove')}: ${s.title}`}
            onclick={() => onremove(s.key)}
            data-remove-stage={s.key}>×</button
          >
        {/if}
      </div>
    {/each}
    {#if missing.length > 0}
      <div class="add">
        <MoreMenu
          narrow
          label={t('editor.stage.add')}
          items={missing.map((key) => ({
            label: t(`editor.stage.${key}`),
            onclick: () => onadd(key),
          }))}
        >
          {#snippet button()}
            <span class="addlabel" data-add-stage>+ {t('editor.stage.addShort')}</span>
          {/snippet}
        </MoreMenu>
      </div>
    {/if}
  </div>
  <p class="total" class:long={total > 45} data-total={total}>
    {t('editor.total', { minutes: total })}
    {#if total <= 90 && total !== 45}· {t('editor.total45')}{/if}
  </p>
  {#if total > 90}
    <Notice kind="error">{t('editor.total90')}</Notice>
  {/if}
</section>

<style>
  .bar {
    display: flex;
    gap: 2px;
    min-height: 56px;
  }
  .seg {
    position: relative;
    min-width: 72px;
    display: flex;
    border: 2px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--c-accent-soft);
    overflow: hidden;
  }
  .seg.pc {
    background: var(--c-accent-softer);
  }
  .seg.on {
    border-color: var(--c-accent);
  }
  .pick {
    flex: 1;
    min-width: 0;
    display: grid;
    align-content: center;
    padding: var(--space-1) var(--space-5) var(--space-1) var(--space-2);
    border: 0;
    background: none;
    text-align: left;
    font: inherit;
    color: var(--c-text);
    cursor: pointer;
  }
  .pick b,
  .pick span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pick span {
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .x {
    position: absolute;
    top: 0;
    right: 0;
    width: 24px;
    height: 24px;
    border: 0;
    background: none;
    color: var(--c-muted);
    font-size: var(--text-lg);
    line-height: 1;
    cursor: pointer;
  }
  .x:hover {
    color: var(--c-danger);
  }
  .add {
    display: flex;
    align-items: center;
    padding-left: var(--space-2);
  }
  .addlabel {
    white-space: nowrap;
    font-weight: 700;
    color: var(--c-accent-strong);
  }
  .total {
    margin: var(--space-1) 0;
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .total.long {
    color: var(--c-sun-ink);
  }
</style>
