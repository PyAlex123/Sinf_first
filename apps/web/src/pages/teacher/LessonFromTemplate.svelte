<script lang="ts">
  import {
    lessonFromRows,
    pollProblem,
    questionProblem,
    taskProblem,
    templateScore,
    type AuthoredBlock,
    type ParsedTables,
    type TemplateNote,
  } from '@sinf/shared';
  import { api, ApiError } from '../../lib/api.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Badge from '../../lib/ui/Badge.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Field from '../../lib/ui/Field.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';

  /**
   * "Урок из шаблона" (stage 11, T3; ADR-033): the template to download, the filled file to upload,
   * and the lesson it makes — its stages and blocks with the notes on what was not understood —
   * before the lesson is created. The file is read on the server into rows of text; the lesson is
   * made of them here, by the same function the tests check.
   */
  let { params: _params }: PageProps = $props();

  let tables = $state<ParsedTables['tables']>([]);
  let tableIndex = $state(0);
  let fileName = $state('');
  let title = $state('');
  let grade = $state(5);
  let reading = $state(false);
  let saving = $state(false);
  let error = $state<string | null>(null);

  const lang = $derived(i18n.locale === 'uz' ? 'uz' : 'ru');
  const result = $derived(
    tables.length > 0 ? lessonFromRows(tables[tableIndex]?.rows ?? []) : null,
  );
  const doc = $derived(result?.doc ?? null);
  const minutes = $derived(doc?.stages.reduce((sum, s) => sum + s.minutes, 0) ?? 0);
  /** Rows with a note that the block is not finished: their blocks are marked in the list. */
  const rowNotes = $derived((result?.notes ?? []).filter((n) => n.level !== 'info'));
  const hints = $derived((result?.notes ?? []).filter((n) => n.level === 'info'));

  async function pick(file: File | undefined): Promise<void> {
    if (!file) return;
    reading = true;
    error = null;
    tables = [];
    try {
      const parsed = await api.parseTables(file, file.name, { lines: true });
      if (parsed.tables.length === 0) {
        error = t('tpl.noTable');
        return;
      }
      // A file may hold other tables (a cover, a list): the one that looks like a lesson is taken.
      const scores = parsed.tables.map((table) => templateScore(table.rows));
      tableIndex = scores.indexOf(Math.max(...scores));
      tables = parsed.tables;
      fileName = file.name;
      title = file.name
        .replace(/\.(xlsx|docx)$/i, '')
        .replace(/[_]+/g, ' ')
        .trim()
        .slice(0, 120);
    } catch (e) {
      error =
        e instanceof ApiError && e.code.startsWith('file_')
          ? t('tpl.unreadable')
          : t('common.error');
    } finally {
      reading = false;
    }
  }

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!doc || !title.trim() || saving) return;
    saving = true;
    error = null;
    try {
      const lesson = await api.createAuthoredLesson({
        title: title.trim(),
        grade,
        topic: '',
        visibility: 'private',
        template: 'empty',
        doc,
      });
      router.navigate(`/teacher/lessons/${lesson.id}/edit`);
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'edit_on_platform'
          ? t('own.onPlatform')
          : t('common.error');
    } finally {
      saving = false;
    }
  }

  function reset(): void {
    tables = [];
    fileName = '';
    error = null;
  }

  /** What a note says, in the teacher's language. */
  function noteText(note: TemplateNote): string {
    if (note.code === 'gap') return t(`tpl.note.gap.${note.detail}`);
    if (note.code === 'not_ready') {
      const [kind, problem] = note.detail.split('.');
      const why =
        kind === 'question'
          ? t(`editor.problem.${problem}`)
          : kind === 'sentence'
            ? t('editor.poll.problem')
            : t(`editor.task.problem.${problem}`);
      return t('tpl.note.not_ready', { problem: why });
    }
    return t(`tpl.note.${note.code}`, { detail: note.detail });
  }

  /** Not finished: the class would see a slide in its place until the teacher completes it. */
  function isDraft(block: AuthoredBlock): boolean {
    switch (block.kind) {
      case 'slide':
        return false;
      case 'question':
        return questionProblem(block) !== null;
      case 'task':
        return taskProblem(block.task) !== null;
      case 'poll':
        return pollProblem(block) !== null;
    }
  }

  function blockName(block: AuthoredBlock): string {
    switch (block.kind) {
      case 'slide':
        return t('gallery.slide');
      case 'question':
        return t('gallery.question');
      case 'task':
        return t(`task.type.${block.task.type}`);
      case 'poll':
        return t(`poll.mode.${block.mode}`);
    }
  }

  function blockWords(block: AuthoredBlock): string {
    switch (block.kind) {
      case 'slide':
        return block.title || block.text.slice(0, 80) || block.bullets[0] || '';
      case 'question':
        return block.text;
      case 'task':
        return block.prompt || t(`task.do.${block.task.type}`);
      case 'poll':
        return block.text || (block.mode === 'sentence' ? '' : t(`poll.ask.${block.mode}`));
    }
  }
</script>

<AppShell>
  <PageHeader
    crumbs={[
      { href: '/teacher/lessons', label: t('nav.lessons') },
      { href: '/teacher/lessons/mine', label: t('own.title') },
      { label: t('tpl.title') },
    ]}
    title={t('tpl.title')}
    subtitle={t('tpl.subtitle')}
  />

  <div class="page" data-template-page>
    <Card>
      <h2>{t('tpl.step1')}</h2>
      <p class="muted">{t('tpl.step1.hint')}</p>
      <div class="row">
        <Button
          variant="secondary"
          href={`/api/lesson-template?format=xlsx&lang=${lang}`}
          download
          data-template="xlsx">{t('tpl.download.xlsx')}</Button
        >
        <Button
          variant="secondary"
          href={`/api/lesson-template?format=docx&lang=${lang}`}
          download
          data-template="docx">{t('tpl.download.docx')}</Button
        >
      </div>
    </Card>

    <Card>
      <h2>{t('tpl.step2')}</h2>
      <div class="row">
        <label class="file">
          {reading ? t('tpl.reading') : t('tpl.pick')}
          <input
            type="file"
            accept=".xlsx,.docx"
            disabled={reading}
            onchange={(e) => {
              void pick(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
            data-field="template-file"
          />
        </label>
        {#if fileName}<span class="muted" data-file-name>{fileName}</span>{/if}
      </div>
      {#if error}<Notice kind="error">{error}</Notice>{/if}
    </Card>

    {#if result}
      <Card>
        <h2>{t('tpl.step3')}</h2>
        {#if tables.length > 1}
          <Field label={t('tpl.table')}>
            <select bind:value={tableIndex} data-field="table">
              {#each tables as table, i (i)}
                <option value={i}>{table.name}</option>
              {/each}
            </select>
          </Field>
        {/if}

        {#if doc}
          <p class="summary" data-summary>
            <b
              >{t('tpl.summary', {
                stages: doc.stages.length,
                blocks: result.blocks,
                minutes,
              })}</b
            >
            <span class="muted">
              {result.ready === result.blocks
                ? t('tpl.allReady')
                : t('tpl.someDraft', { ready: result.ready, blocks: result.blocks })}
            </span>
          </p>
        {/if}

        <section class="notes" data-notes>
          <h3>{t('tpl.notes')}</h3>
          {#if result.notes.length === 0}
            <p class="ok">{t('tpl.noNotes')}</p>
          {:else}
            <ul>
              {#each rowNotes as note, i (i)}
                <li class={note.level} data-note={note.code}>
                  {#if note.row !== null}<b>{t('tpl.row', { n: note.row })}.</b>{/if}
                  {noteText(note)}
                </li>
              {/each}
              {#each hints as note, i (i)}
                <li class="info" data-note={note.code}>{noteText(note)}</li>
              {/each}
            </ul>
          {/if}
        </section>

        {#if doc}
          <ol class="stages" data-stages>
            {#each doc.stages as stage (stage.key)}
              <li>
                <div class="stage">
                  <b>{stage.title}</b>
                  <span class="muted">{t('editor.minutes', { count: stage.minutes })}</span>
                </div>
                <ul class="blocks">
                  {#each stage.blocks as block (block.id)}
                    <li data-block-kind={block.kind}>
                      <Badge>{blockName(block)}</Badge>
                      <span class="words">{blockWords(block)}</span>
                      {#if isDraft(block)}<span class="draft" data-draft>{t('tpl.draft')}</span
                        >{/if}
                    </li>
                  {/each}
                </ul>
              </li>
            {/each}
          </ol>

          <form class="make" onsubmit={create}>
            <Field label={t('own.lessonTitle')}>
              <input bind:value={title} required maxlength="120" data-field="title" />
            </Field>
            <Field label={t('class.create.grade')}>
              <select bind:value={grade}>
                {#each Array.from({ length: 11 }, (_, i) => i + 1) as g (g)}
                  <option value={g}>{g}</option>
                {/each}
              </select>
            </Field>
            <div class="row">
              <Button type="submit" disabled={saving || !title.trim()} data-create
                >{t('tpl.create')}</Button
              >
              <Button variant="ghost" onclick={reset}>{t('tpl.other')}</Button>
            </div>
          </form>
        {/if}
      </Card>
    {/if}
  </div>
</AppShell>

<style>
  .page {
    display: grid;
    gap: var(--space-4);
    max-width: var(--page-mid);
  }
  h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-lg);
  }
  h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-md);
  }
  .muted {
    margin: 0;
    color: var(--c-muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }
  .file {
    display: inline-flex;
    align-items: center;
    min-height: var(--control);
    padding: 0 var(--space-4);
    border-radius: var(--radius);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-weight: 700;
    cursor: pointer;
  }
  .file:focus-within {
    box-shadow: var(--focus-ring);
  }
  .file input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    margin: var(--space-2) 0 var(--space-3);
  }
  .notes {
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--c-surface-2);
  }
  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .notes ul {
    display: grid;
    gap: var(--space-2);
  }
  .notes li {
    padding-left: var(--space-3);
    border-left: 3px solid var(--c-line-strong);
  }
  .notes li.warn {
    border-left-color: var(--c-sun);
  }
  .notes li.error {
    border-left-color: var(--c-danger);
    color: var(--c-danger);
    font-weight: 600;
  }
  .notes li.info {
    color: var(--c-muted);
  }
  .ok {
    margin: 0;
    color: var(--c-ok);
    font-weight: 600;
  }
  .stages {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }
  .stage {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    padding-bottom: var(--space-1);
    border-bottom: 1px solid var(--c-line);
  }
  .blocks {
    display: grid;
    gap: var(--space-1);
    margin-top: var(--space-2);
  }
  .blocks li {
    display: grid;
    grid-template-columns: 12.5em minmax(0, 1fr) auto;
    align-items: baseline;
    gap: var(--space-2);
  }
  .words {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .draft {
    color: var(--c-warn);
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
  }
  .make {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 8em;
    gap: var(--space-3);
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--c-line);
  }
  .make .row {
    grid-column: 1 / -1;
    margin-top: 0;
  }
</style>
