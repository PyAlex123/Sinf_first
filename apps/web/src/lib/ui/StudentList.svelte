<script lang="ts">
  import type { ClassSummary, Pics, Student } from '@sinf/shared';
  import { SvelteSet } from 'svelte/reactivity';
  import { api, ApiError } from '../api.js';
  import { average } from '../format.js';
  import { i18n, t } from '../i18n/index.svelte.js';
  import Avatar from './Avatar.svelte';
  import Badge from './Badge.svelte';
  import Button from './Button.svelte';
  import { dialogs } from './dialogs.svelte.js';
  import Field from './Field.svelte';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';
  import MoreMenu from './MoreMenu.svelte';
  import Notice from './Notice.svelte';
  import type { MenuItem } from './types.js';

  /**
   * The children of a class as rows (STAGE7 R3, ADR-027): initials, name, how the year goes, the
   * code behind an eye, and the rare actions behind "⋯" — new code, "Мои работы", another class,
   * the name, removal. Asks through the platform's own windows, never the browser's `confirm()`.
   */
  let {
    students,
    pics,
    stats = null,
    showCodes = false,
    targets = [],
    onChange,
    onRename,
    onRemove,
    onMove,
  }: {
    students: Student[];
    pics: Pics;
    /** Lessons attended and the average for the school year so far; the rows stand without it. */
    stats?: Map<string, { present: number; lessons: number; average: number | null }> | null;
    /** Every code at once — the teacher reads them out at the first lesson. */
    showCodes?: boolean;
    /** Classes of the same school a child can be moved to. */
    targets?: ClassSummary[];
    onChange: (student: Student) => void;
    onRename: (student: Student, lastName: string, firstName: string) => Promise<void>;
    onRemove: (student: Student) => Promise<void>;
    onMove: (student: Student, classId: string) => Promise<void>;
  } = $props();

  const shown = new SvelteSet<string>();
  let busy = $state<string | null>(null);

  // The two windows of the list: a new name, another class.
  let renaming = $state<Student | null>(null);
  let renameOpen = $state(false);
  let lastName = $state('');
  let firstName = $state('');
  let moving = $state<Student | null>(null);
  let moveOpen = $state(false);
  let target = $state('');
  let formError = $state<string | null>(null);

  const fullName = (s: Student): string => `${s.lastName} ${s.firstName}`;

  function statsLine(s: Student): string {
    const row = stats?.get(s.id);
    if (!row) return '';
    if (row.lessons === 0) return t('class.row.noLessons');
    const lessons = t('class.row.lessons', { present: row.present, lessons: row.lessons });
    return row.average === null
      ? lessons
      : `${lessons} · ${t('class.row.average', { average: average(row.average, i18n.locale) })}`;
  }

  function toggle(s: Student): void {
    if (shown.has(s.id)) shown.delete(s.id);
    else shown.add(s.id);
  }

  async function reissue(s: Student): Promise<void> {
    const ok = await dialogs.confirm({
      title: t('teacher.code.reissue'),
      text: t('teacher.code.confirm', { name: fullName(s) }),
      confirm: t('teacher.code.reissue'),
    });
    if (!ok) return;
    busy = s.id;
    try {
      const { student } = await api.reissueCode(s.id);
      onChange(student);
      shown.add(s.id);
      dialogs.toast(t('class.code.issued', { name: fullName(s) }));
    } catch {
      dialogs.toast(t('common.error'), 'error');
    } finally {
      busy = null;
    }
  }

  async function remove(s: Student): Promise<void> {
    const ok = await dialogs.confirm({
      title: t('class.remove.title'),
      text: t('class.remove.confirm', { name: fullName(s) }),
      confirm: t('class.remove'),
      danger: true,
    });
    if (!ok) return;
    busy = s.id;
    try {
      await onRemove(s);
    } catch {
      dialogs.toast(t('common.error'), 'error');
    } finally {
      busy = null;
    }
  }

  function openRename(s: Student): void {
    renaming = s;
    lastName = s.lastName;
    firstName = s.firstName;
    formError = null;
    renameOpen = true;
  }

  async function saveName(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const s = renaming;
    if (!s || !lastName.trim() || !firstName.trim()) return;
    busy = s.id;
    formError = null;
    try {
      await onRename(s, lastName.trim(), firstName.trim());
      renameOpen = false;
    } catch {
      formError = t('common.error');
    } finally {
      busy = null;
    }
  }

  function openMove(s: Student): void {
    moving = s;
    target = targets[0]?.id ?? '';
    formError = null;
    moveOpen = true;
  }

  async function saveMove(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const s = moving;
    if (!s || !target) return;
    busy = s.id;
    formError = null;
    try {
      await onMove(s, target);
      moveOpen = false;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      formError =
        code === 'has_history'
          ? t('class.move.hasHistory')
          : code === 'name_taken'
            ? t('class.move.nameTaken')
            : code === 'class_full'
              ? t('class.move.full')
              : t('common.error');
    } finally {
      busy = null;
    }
  }

  function items(s: Student): MenuItem[] {
    const visible = showCodes || shown.has(s.id);
    return [
      {
        label: visible ? t('class.code.hide') : t('class.code.show'),
        icon: visible ? 'eye-off' : 'eye',
        onclick: () => toggle(s),
      },
      { label: t('teacher.code.reissue'), icon: 'refresh', onclick: () => void reissue(s) },
      { label: t('files.title'), icon: 'folder', href: `/teacher/student/${s.id}/files` },
      ...(s.isActive && targets.length > 0
        ? [{ label: t('class.move'), icon: 'arrow' as const, onclick: () => openMove(s) }]
        : []),
      { label: t('class.rename'), icon: 'edit', onclick: () => openRename(s) },
      {
        label: t('class.remove'),
        icon: 'trash',
        danger: true,
        onclick: () => void remove(s),
      },
    ];
  }
</script>

<ul class="rows">
  {#each students as s (s.id)}
    {@const visible = showCodes || shown.has(s.id)}
    <li
      class="row"
      class:off={!s.isActive}
      data-student-row
      data-name={fullName(s)}
      aria-busy={busy === s.id}
    >
      <span class="num">{s.sortOrder}</span>
      <Avatar name={fullName(s)} />
      <div class="who">
        <span class="name">{fullName(s)}</span>
        {#if !s.isActive}<Badge>{t('class.inactive')}</Badge>{/if}
        {#if stats}<span class="meta">{statsLine(s)}</span>{/if}
      </div>
      <div class="code" data-code={visible ? s.code.join('') : undefined}>
        {#if visible}
          {#each s.code as key, i (i)}
            <span class="pic" title={key}>
              {#if s.codeKind === 'pics'}{@html pics[key] ?? ''}{:else}<b>{key}</b>{/if}
            </span>
          {/each}
        {:else}
          <span class="hidden" aria-label={t('class.code.hidden')}>
            {#each s.code as _, i (i)}<span aria-hidden="true">•</span>{/each}
          </span>
        {/if}
      </div>
      <button
        type="button"
        class="eye"
        aria-pressed={visible}
        aria-label={t(visible ? 'class.code.hideOf' : 'class.code.showOf', { name: fullName(s) })}
        disabled={showCodes}
        onclick={() => toggle(s)}
      >
        <Icon name={visible ? 'eye-off' : 'eye'} size={20} />
      </button>
      <MoreMenu label={t('class.actions', { name: fullName(s) })} items={items(s)} />
    </li>
  {/each}
</ul>

<Modal bind:open={renameOpen} title={t('class.rename')}>
  <form class="form" onsubmit={saveName}>
    <Field label={t('class.edit.lastName')}>
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:value={lastName} required maxlength="60" autofocus />
    </Field>
    <Field label={t('class.edit.firstName')}>
      <input bind:value={firstName} required maxlength="60" />
    </Field>
    {#if formError}<Notice kind="error">{formError}</Notice>{/if}
    <div class="actions">
      <Button variant="ghost" onclick={() => (renameOpen = false)}>{t('common.cancel')}</Button>
      <Button type="submit" disabled={busy !== null}>{t('common.save')}</Button>
    </div>
  </form>
</Modal>

<Modal bind:open={moveOpen} title={t('class.move.title', { name: moving ? fullName(moving) : '' })}>
  <form class="form" onsubmit={saveMove}>
    <Field label={t('class.move.to')} hint={t('class.move.hint')}>
      <select bind:value={target}>
        {#each targets as c (c.id)}
          <option value={c.id}>{c.name}</option>
        {/each}
      </select>
    </Field>
    {#if formError}<Notice kind="error">{formError}</Notice>{/if}
    <div class="actions">
      <Button variant="ghost" onclick={() => (moveOpen = false)}>{t('common.cancel')}</Button>
      <Button type="submit" disabled={busy !== null || !target}>{t('class.move.submit')}</Button>
    </div>
  </form>
</Modal>

<style>
  .rows {
    list-style: none;
    margin: 0;
    padding: var(--space-1) 0;
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .row {
    display: grid;
    grid-template-columns: 2.2em auto minmax(0, 1fr) auto auto auto;
    align-items: center;
    gap: var(--space-3);
    min-height: 64px;
    padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4);
  }
  .row + .row {
    border-top: 1px solid var(--c-line-soft);
  }
  .num {
    color: var(--c-muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .who {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px var(--space-2);
    min-width: 0;
  }
  .name {
    font-weight: 700;
    color: var(--c-dark);
  }
  .off .name {
    text-decoration: line-through;
    color: var(--c-muted);
  }
  .meta {
    flex-basis: 100%;
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .code {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .pic {
    display: inline-block;
    width: 40px;
    height: 30px;
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    overflow: hidden;
    background: var(--c-surface);
  }
  .pic :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }
  .pic b {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    font-variant-numeric: tabular-nums;
  }
  .hidden {
    display: flex;
    gap: 10px;
    padding: 0 var(--space-2);
    color: var(--c-line-strong);
    font-weight: 800;
    letter-spacing: 0;
  }
  .eye {
    display: grid;
    place-items: center;
    width: var(--control);
    height: var(--control);
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--c-muted);
  }
  .eye:hover:not(:disabled),
  .eye[aria-pressed='true']:not(:disabled) {
    background: var(--c-line-soft);
    color: var(--c-dark);
  }
  .eye:disabled {
    opacity: 0.4;
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  /* A phone: the name takes the first line, the code and the buttons the second. */
  @media (max-width: 600px) {
    .row {
      grid-template-columns: auto minmax(0, 1fr) auto auto;
      grid-template-areas:
        'avatar who who more'
        'avatar code eye more';
      gap: var(--space-1) var(--space-3);
      padding: var(--space-3);
    }
    .num {
      display: none;
    }
    .row > :global(.avatar) {
      grid-area: avatar;
      align-self: start;
    }
    .who {
      grid-area: who;
    }
    .code {
      grid-area: code;
    }
    .eye {
      grid-area: eye;
    }
    .row > :global(.more) {
      grid-area: more;
      align-self: start;
    }
  }
</style>
