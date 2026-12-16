<script lang="ts">
  import { DEFAULT_GRADE_THRESHOLDS, type ClassProgram, type ClassSummary } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { startLesson } from '../../lib/start-lesson.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import ClassHeader from './ClassHeader.svelte';
  import ProgramPicker from './ProgramPicker.svelte';
  import ProgramQuarters from './ProgramQuarters.svelte';

  /**
   * The "Programme" tab of a class (STAGE7 R3, R8): which programme the class follows, how far it
   * is, its lessons by quarters with the next one to start (W7), and how the lesson's stars become a
   * grade (S1.13).
   */
  let { params }: PageProps = $props();
  const classId = $derived(params['id'] ?? '');

  let cls = $state<ClassSummary | null>(null);
  let canEditSettings = $state(false);
  let savingSettings = $state(false);
  let error = $state<string | null>(null);
  /** The lesson being started from the programme card. */
  let starting = $state<string | null>(null);
  let startError = $state<string | null>(null);
  let program = $state<ClassProgram | null>(null);
  let programFailed = $state(false);
  let picking = $state(false);
  const done = $derived(program?.items.filter((i) => i.done).length ?? 0);

  onMount(() => {
    void (async () => {
      try {
        const details = await api.classDetails(classId);
        cls = details.class;
        canEditSettings = details.canEditSettings;
        api.classProgram(classId).then(
          (p) => (program = p),
          () => (programFailed = true),
        );
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
          return;
        }
        error = e instanceof ApiError && e.status === 404 ? t('class.notFound') : t('common.error');
      }
    })();
  });

  async function start(lessonId: string): Promise<void> {
    starting = lessonId;
    startError = null;
    try {
      // Asks first when the lesson's preparation was not read (stage 9, L2).
      if (!(await startLesson(classId, lessonId))) starting = null;
    } catch (e) {
      startError = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
      starting = null;
    }
  }

  /** Grades are worked out when results are read, so the switch applies to past lessons too. */
  async function setStarsToGrade(value: boolean): Promise<void> {
    savingSettings = true;
    error = null;
    try {
      const details = await api.setStarsToGrade(classId, value);
      cls = details.class;
      canEditSettings = details.canEditSettings;
    } catch {
      error = t('common.error');
    } finally {
      savingSettings = false;
    }
  }
</script>

<AppShell>
  {#if error && !cls}
    <Notice kind="error">{error}</Notice>
  {:else if !cls}
    <p aria-busy="true" class="muted">{t('common.loading')}</p>
  {:else}
    <ClassHeader {classId} {cls} tab="program" />
    <div class="cols">
      <section class="stack">
        <Card>
          <div class="head">
            <div>
              <h2>{t('programs.ofClass')}</h2>
              {#if programFailed}
                <p class="muted small">{t('common.error')}</p>
              {:else if program?.program}
                <p class="name" data-class-program>{program.program.title}</p>
                <p class="muted small">
                  {t('programs.progress', { done, total: program.items.length })}
                </p>
              {:else if program}
                <p class="muted small">{t('programs.noneForClass')}</p>
              {/if}
            </div>
            {#if program}
              <Button
                size="sm"
                variant={program.program ? 'secondary' : 'primary'}
                onclick={() => (picking = true)}
                data-program-change
              >
                {program.program ? t('programs.change') : t('programs.set')}
              </Button>
            {/if}
          </div>
        </Card>
        {#if startError}<Notice kind="error">{startError}</Notice>{/if}
        {#if program?.program}
          <ProgramQuarters
            info={program}
            {classId}
            busyId={starting}
            onStart={(id: string) => void start(id)}
          />
          {#if !program.next}<Notice kind="ok">{t('programs.allDone')}</Notice>{/if}
        {/if}
      </section>
      <aside class="stack">
        <Card>
          <h2>{t('class.settings.title')}</h2>
          <label class="switch">
            <input
              type="checkbox"
              checked={cls.settings.starsToGrade}
              disabled={!canEditSettings || savingSettings}
              onchange={(e) => void setStarsToGrade(e.currentTarget.checked)}
            />
            <span>{t('class.settings.starsToGrade')}</span>
          </label>
          <p class="muted small">
            {canEditSettings
              ? t('class.settings.hint', cls.settings.gradeThresholds ?? DEFAULT_GRADE_THRESHOLDS)
              : t('class.settings.locked')}
          </p>
          {#if error}<Notice kind="error">{error}</Notice>{/if}
        </Card>
      </aside>
    </div>
    <ProgramPicker
      bind:open={picking}
      {classId}
      className={cls.name}
      currentId={program?.program?.id ?? null}
      onchange={(next: ClassProgram) => (program = next)}
    />
  {/if}
</AppShell>

<style>
  .cols {
    display: grid;
    gap: var(--space-5);
    grid-template-columns: minmax(0, 1fr) minmax(260px, 320px);
    align-items: start;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-3);
    flex-wrap: wrap;
  }
  .head h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-md);
  }
  .name {
    margin: 0;
    font-weight: 700;
    color: var(--c-dark);
  }
  .head p {
    margin: 0;
  }
  .muted {
    color: var(--c-muted);
  }
  .small {
    font-size: var(--text-sm);
  }
  .switch {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin-top: var(--space-3);
    font-weight: 600;
    color: var(--c-dark);
    cursor: pointer;
  }
  .switch input {
    width: 20px;
    height: 20px;
    margin: 2px 0 0;
    flex: none;
    accent-color: var(--c-accent);
  }
  @media (max-width: 900px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
