<script lang="ts">
  import {
    CLASS_LETTERS,
    classKey,
    compareClassNames,
    gridClassName,
    parallelOf,
  } from '@sinf/shared';
  import { api } from '../../lib/api.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { router } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import Field from '../../lib/ui/Field.svelte';
  import Modal from '../../lib/ui/Modal.svelte';
  import Notice from '../../lib/ui/Notice.svelte';

  /**
   * "Add classes" in a window (STAGE7 R2; fix_bug F7, ADR-032): a grid of parallels 1–11 and the
   * letters of the school, the classes already there grey; other names ("Кружок") below. One click
   * per class, one button for all of them. A single new class opens at once, ready for its pupils.
   */
  let {
    open = $bindable(false),
    grade = 1,
    oncreated,
  }: { open?: boolean; grade?: number; oncreated?: () => void } = $props();

  const GRADES = Array.from({ length: 11 }, (_, i) => i + 1);

  let picked = $state<string[]>([]);
  let others = $state('');
  let otherGrade = $state(1);
  let schoolId = $state<string | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const schools = $derived(me.value?.schools ?? []);
  const letters = $derived(CLASS_LETTERS[i18n.locale]);
  /** The classes of the chosen school (or the personal ones) already there, by their key. */
  const existing = $derived(
    new Set(
      (me.value?.classes ?? [])
        .filter((c) => (schools.length > 0 ? c.schoolId === schoolId : c.schoolId === null))
        .map((c) => classKey(c.name)),
    ),
  );
  /** "Кружок, 5 IT" — a name per comma or line; the number in front is its parallel. */
  const otherNames = $derived(
    others
      .split(/[,;\n]/)
      .map((n) => n.trim().slice(0, 20))
      .filter(Boolean),
  );
  const wanted = $derived.by(() => {
    const out: { name: string; grade: number }[] = [];
    // A temporary tally inside a derived, not reactive state itself.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const keys = new Set<string>();
    const add = (name: string, g: number): void => {
      const key = classKey(name);
      if (!key || keys.has(key) || existing.has(key)) return;
      keys.add(key);
      out.push({ name, grade: g });
    };
    for (const name of [...picked].sort(compareClassNames)) add(name, parallelOf(name) ?? 1);
    for (const name of otherNames) add(name, parallelOf(name) ?? otherGrade);
    return out;
  });
  const otherWithoutNumber = $derived(otherNames.some((n) => parallelOf(n) === null));

  $effect(() => {
    if (!open) return;
    picked = [];
    others = '';
    otherGrade = grade;
    schoolId = schools[0]?.id ?? null;
    error = null;
  });

  function toggle(name: string): void {
    picked = picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name];
  }

  /** A whole parallel at once: all its free letters, or none when all were picked. */
  function toggleRow(g: number): void {
    const row = letters.map((l) => gridClassName(g, l)).filter((n) => !existing.has(classKey(n)));
    const all = row.every((n) => picked.includes(n));
    picked = all ? picked.filter((n) => !row.includes(n)) : [...new Set([...picked, ...row])];
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (wanted.length === 0) return;
    busy = true;
    error = null;
    try {
      const { created, skipped } = await api.createClasses({
        classes: wanted,
        ...(schools.length > 1 && schoolId ? { schoolId } : {}),
      });
      void me.load(true);
      open = false;
      oncreated?.();
      if (skipped.length > 0) {
        dialogs.toast(t('class.grid.skipped', { names: skipped.join(', ') }), 'info');
      }
      const only = created.length === 1 ? created[0] : undefined;
      if (only) router.navigate(`/teacher/class/${only.id}`);
      else if (created.length > 0) {
        dialogs.toast(t('class.grid.created', { count: created.length }), 'ok');
      }
    } catch (e) {
      error = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
    } finally {
      busy = false;
    }
  }
</script>

<Modal bind:open title={t('class.grid.title')}>
  <form class="form" onsubmit={submit} data-class-grid>
    {#if schools.length > 1}
      <Field label={t('class.create.school')}>
        <select bind:value={schoolId}>
          {#each schools as school (school.id)}
            <option value={school.id}>{school.name}</option>
          {/each}
        </select>
      </Field>
    {/if}
    <p class="hint">{t('class.grid.hint')}</p>
    <div class="grid" role="group" aria-label={t('class.grid.title')}>
      {#each GRADES as g (g)}
        <button
          type="button"
          class="row-head"
          onclick={() => toggleRow(g)}
          title={t('class.grid.row', { grade: g })}
          aria-label={t('class.grid.row', { grade: g })}>{g}</button
        >
        {#each letters as letter (letter)}
          {@const name = gridClassName(g, letter)}
          {@const there = existing.has(classKey(name))}
          <button
            type="button"
            class="cell"
            class:on={picked.includes(name)}
            class:there
            disabled={there}
            aria-pressed={picked.includes(name)}
            title={there ? t('class.grid.there') : undefined}
            onclick={() => toggle(name)}
            data-grid-class={name}>{name}</button
          >
        {/each}
      {/each}
    </div>
    <Field label={t('class.grid.others')} hint={t('class.grid.othersHint')}>
      <input bind:value={others} maxlength="400" placeholder={t('class.grid.othersExample')} />
    </Field>
    {#if otherWithoutNumber}
      <Field label={t('class.grid.otherGrade')}>
        <select bind:value={otherGrade}>
          {#each GRADES as g (g)}<option value={g}>{g}</option>{/each}
        </select>
      </Field>
    {/if}
    {#if error}<Notice kind="error">{error}</Notice>{/if}
    <div class="actions">
      <Button variant="ghost" onclick={() => (open = false)}>{t('common.cancel')}</Button>
      <Button type="submit" disabled={busy || wanted.length === 0} data-grid-submit>
        {wanted.length > 0
          ? t('class.grid.submit', { count: wanted.length })
          : t('class.grid.none')}
      </Button>
    </div>
  </form>
</Modal>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .hint {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .grid {
    display: grid;
    grid-template-columns: 40px repeat(5, minmax(0, 1fr));
    gap: 4px;
  }
  .row-head,
  .cell {
    min-height: 36px;
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .row-head {
    border-color: transparent;
    background: transparent;
    color: var(--c-muted);
  }
  .row-head:hover {
    color: var(--c-accent-ink);
  }
  .cell:hover:not(:disabled) {
    border-color: var(--c-accent);
  }
  .cell.on {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  .cell.there {
    background: var(--c-line-soft);
    color: var(--c-muted);
    cursor: default;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
