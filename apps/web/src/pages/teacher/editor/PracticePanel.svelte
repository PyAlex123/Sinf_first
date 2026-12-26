<script lang="ts">
  import {
    PRACTICE_FILE_EXTENSIONS,
    type AssetExtension,
    type AuthoredLessonDoc,
    type PracticeTask,
  } from '@sinf/shared';
  import { api, ApiError } from '../../../lib/api.js';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import { dialogs } from '../../../lib/ui/dialogs.svelte.js';
  import PracticeTaskEditor from '../../../lib/ui/PracticeTaskEditor.svelte';

  /**
   * The practice task of the lesson (stage 4, W5): the program, the child's file and its template,
   * the criteria. It runs in the practice stage: each save is checked by itself, a screenshot is
   * taken before the end.
   */
  let {
    practice = $bindable(),
    onerror,
  }: {
    practice: AuthoredLessonDoc['practice'];
    onerror: (message: string | null) => void;
  } = $props();

  let templateBusy = $state(false);
  /** A removed task starts the editor anew, without what was typed into it. */
  let generation = $state(0);

  /** The editor's task, kept with this lesson's template and check-list switch. */
  function changed(task: PracticeTask | null): void {
    if (!task) return;
    const next: PracticeTask = {
      ...task,
      template: practice?.template ?? null,
      showChecklist: practice?.showChecklist ?? true,
    };
    // The editor reports the same task when it opens: that is not a change to save.
    if (JSON.stringify(next) !== JSON.stringify($state.snapshot(practice))) practice = next;
  }

  async function remove(): Promise<void> {
    const sure = await dialogs.confirm({
      title: t('editor.practice.removeConfirm'),
      confirm: t('own.delete'),
      danger: true,
    });
    if (!sure) return;
    practice = null;
    generation += 1;
  }

  async function pickTemplate(file: File | undefined): Promise<void> {
    if (!file || !practice) return;
    const kinds = PRACTICE_FILE_EXTENSIONS[practice.app];
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!kinds.includes(ext)) {
      onerror(t('editor.practice.wrongTemplate', { kinds: kinds.map((e) => `.${e}`).join(', ') }));
      return;
    }
    templateBusy = true;
    onerror(null);
    try {
      const asset = await api.uploadAsset(file, ext as AssetExtension);
      if (practice) practice.template = `${asset.sha}.${asset.ext}`;
    } catch (e) {
      onerror(e instanceof ApiError ? e.message : t('common.error'));
    } finally {
      templateBusy = false;
    }
  }
</script>

<h2>{t('editor.practice.title')}</h2>
<p class="muted small">{t('editor.practice.hint')}</p>
{#key generation}
  <PracticeTaskEditor initial={practice} onChange={changed} />
{/key}
{#if practice}
  <div class="template">
    <span class="muted small">
      {practice.template
        ? t('editor.practice.templateSet', { name: practice.fileName })
        : t('editor.practice.noTemplate')}
    </span>
    <label class="file ghost">
      {templateBusy ? t('files.uploading') : t('editor.practice.uploadTemplate')}
      <input
        type="file"
        disabled={templateBusy}
        onchange={(e) => void pickTemplate(e.currentTarget.files?.[0])}
        data-field="template"
      />
    </label>
  </div>
  <label class="check">
    <input type="checkbox" bind:checked={practice.showChecklist} />
    {t('editor.practice.checklist')}
  </label>
  <div class="row">
    <Button size="sm" variant="ghost" onclick={() => void remove()}
      >{t('editor.practice.remove')}</Button
    >
  </div>
{/if}

<style>
  .template {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    flex-wrap: wrap;
  }
  .check {
    display: inline-flex;
    gap: var(--space-2);
    align-items: center;
  }
</style>
