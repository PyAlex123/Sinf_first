<script lang="ts">
  import { api } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { router } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import Field from '../../lib/ui/Field.svelte';
  import Modal from '../../lib/ui/Modal.svelte';
  import Notice from '../../lib/ui/Notice.svelte';

  /**
   * "New class" in a window (STAGE7 R2): name, grade and — for a teacher of several schools — the
   * school. The new class opens at once, ready for its list of pupils.
   */
  let { open = $bindable(false), grade = 1 }: { open?: boolean; grade?: number } = $props();

  let name = $state('');
  let chosenGrade = $state(1);
  let schoolId = $state<string | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const schools = $derived(me.value?.schools ?? []);

  $effect(() => {
    if (!open) return;
    name = '';
    chosenGrade = grade;
    schoolId = schools[0]?.id ?? null;
    error = null;
  });

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!name.trim()) return;
    busy = true;
    error = null;
    try {
      const { class: created } = await api.createClass({
        name: name.trim(),
        grade: chosenGrade,
        ...(schools.length > 1 && schoolId ? { schoolId } : {}),
      });
      void me.load(true);
      open = false;
      router.navigate(`/teacher/class/${created.id}`);
    } catch (e) {
      error = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
    } finally {
      busy = false;
    }
  }
</script>

<Modal bind:open title={t('class.create.title')}>
  <form class="form" onsubmit={submit}>
    <Field label={t('class.create.name')}>
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:value={name} required maxlength="20" placeholder="5Б" autofocus />
    </Field>
    <Field label={t('class.create.grade')}>
      <select bind:value={chosenGrade}>
        {#each Array.from({ length: 11 }, (_, i) => i + 1) as g (g)}
          <option value={g}>{g}</option>
        {/each}
      </select>
    </Field>
    {#if schools.length > 1}
      <Field label={t('class.create.school')}>
        <select bind:value={schoolId}>
          {#each schools as school (school.id)}
            <option value={school.id}>{school.name}</option>
          {/each}
        </select>
      </Field>
    {/if}
    {#if error}<Notice kind="error">{error}</Notice>{/if}
    <div class="actions">
      <Button variant="ghost" onclick={() => (open = false)}>{t('common.cancel')}</Button>
      <Button type="submit" disabled={busy}>{t('class.create.submit')}</Button>
    </div>
  </form>
</Modal>

<style>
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
</style>
