<script lang="ts">
  import type { ClassProgram, ProgramSummary } from '@sinf/shared';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import Modal from '../../lib/ui/Modal.svelte';
  import Notice from '../../lib/ui/Notice.svelte';

  /**
   * "Change programme" for a class (STAGE7 R8): my programmes and my school's in one window, the
   * current one marked, and "No programme". Making a new one is on "All programmes".
   */
  let {
    open = $bindable(false),
    classId,
    className,
    currentId,
    onchange,
  }: {
    open?: boolean;
    classId: string;
    className: string;
    currentId: string | null;
    onchange: (info: ClassProgram) => void;
  } = $props();

  let choices = $state<ProgramSummary[] | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  $effect(() => {
    if (!open) return;
    choices = null;
    error = null;
    void Promise.all([api.programs('mine'), api.programs('school')]).then(
      ([mine, school]) => {
        const seen = new Set(mine.programs.map((p) => p.id));
        choices = [...mine.programs, ...school.programs.filter((p) => !seen.has(p.id))];
      },
      () => (error = t('common.error')),
    );
  });

  async function choose(programId: string | null): Promise<void> {
    busy = true;
    error = null;
    try {
      onchange(await api.setClassProgram(classId, programId));
      open = false;
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'edit_on_platform'
          ? t('own.onPlatform')
          : t('common.error');
    } finally {
      busy = false;
    }
  }
</script>

<Modal bind:open title={t('programs.pickTitle', { name: className })} width={520} class="pick">
  {#if error}<Notice kind="error">{error}</Notice>{/if}
  {#if !choices && !error}
    <p class="muted" aria-busy="true">{t('common.loading')}</p>
  {:else if choices && choices.length === 0}
    <p class="muted">{t('programs.pickEmpty')}</p>
  {:else if choices}
    <ul class="list">
      {#each choices as p (p.id)}
        <li>
          <button
            type="button"
            class="choice"
            class:on={p.id === currentId}
            aria-pressed={p.id === currentId}
            disabled={busy}
            data-choose={p.id}
            onclick={() => void choose(p.id)}
          >
            <b>{p.title}</b>
            <span class="meta">
              {t('programs.meta', { grade: p.grade, count: p.lessons })}
              {#if !p.editable}· {t('own.by', { name: p.ownerName })}{/if}
            </span>
            {#if p.id === currentId}<span class="now">{t('programs.current')}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="actions">
    {#if currentId}
      <Button variant="ghost" disabled={busy} onclick={() => void choose(null)}>
        {t('programs.unset')}
      </Button>
    {/if}
    <Button variant="secondary" href="/teacher/programs/all">{t('programs.all')}</Button>
  </div>
</Modal>

<style>
  .list {
    list-style: none;
    margin: 0 0 var(--space-3);
    padding: 0;
    display: grid;
    gap: var(--space-2);
    max-height: 50vh;
    overflow: auto;
  }
  .choice {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px var(--space-2);
    text-align: left;
    padding: var(--space-3);
    min-height: var(--control);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    cursor: pointer;
  }
  .choice:hover {
    border-color: var(--c-accent);
  }
  .choice.on {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .choice b {
    color: var(--c-dark);
  }
  .meta {
    grid-column: 1;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .now {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: center;
    color: var(--c-link);
    font-weight: 700;
    font-size: var(--text-sm);
  }
  .actions {
    display: flex;
    gap: var(--space-2);
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  .muted {
    color: var(--c-muted);
  }
</style>
