<script lang="ts">
  import type { Pics } from '@sinf/shared';
  import type { CodedStudent } from './coded-student.js';
  import { faceName } from './names.js';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import Avatar from '../../../lib/ui/Avatar.svelte';
  import Modal from '../../../lib/ui/Modal.svelte';

  /**
   * A child's personal code inside the lesson (author, 2026-12-18): a child who forgot it no longer
   * sends the teacher out of the lesson to the class page. The same pictures or digits as on the
   * printed card (Cards.svelte), large enough to read out or show.
   */
  let {
    student = $bindable(null),
    pics,
  }: {
    /** Whose code is shown; null — the window is closed. */
    student?: CodedStudent | null;
    pics: Pics;
  } = $props();

  // Opens with a child; Esc or the cross close it and let the child go.
  let open = $derived(student !== null);
  $effect(() => {
    if (!open) student = null;
  });
</script>

<Modal bind:open title={t('studentCode.title')} width={420} class="student-code">
  {#if student}
    <div class="who" data-student-code={student.id}>
      <Avatar name={faceName(student.name)} size={72} tone="sun" />
      <p class="name">{student.name}</p>
      <div class="code" data-code-kind={student.codeKind}>
        {#each student.code as key, i (i)}
          <span class="key" class:digit={student.codeKind === 'digits'}>
            {#if student.codeKind === 'pics'}{@html pics[key] ?? ''}{:else}<b>{key}</b>{/if}
          </span>
        {/each}
      </div>
      <p class="soft">{t('studentCode.hint')}</p>
    </div>
  {/if}
</Modal>

<style>
  .who {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
    text-align: center;
  }
  .name {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: 800;
  }
  .code {
    display: flex;
    gap: var(--space-2);
    justify-content: center;
  }
  .key {
    width: 96px;
    height: 72px;
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--c-surface);
  }
  .key.digit {
    width: 56px;
  }
  .key :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
  .key b {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    font-size: var(--text-2xl);
  }
  .soft {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
</style>
