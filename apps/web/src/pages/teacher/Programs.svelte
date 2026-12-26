<script lang="ts">
  import type { ClassProgram } from '@sinf/shared';
  import { untrack } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { startLesson } from '../../lib/start-lesson.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Chips from '../../lib/ui/Chips.svelte';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Loading from '../../lib/ui/Loading.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import ProgramPicker from './ProgramPicker.svelte';
  import ProgramQuarters from './ProgramQuarters.svelte';

  /**
   * "Programmes" (STAGE7 R8, the "Program" mock-up): the programme of one class by quarters — the
   * classes as buttons above, the quarter with the next lesson open, "Prepare" and "Start lesson" on
   * that lesson only. Making and changing programmes is on "All programmes" (`ProgramList.svelte`).
   */
  let { query }: PageProps = $props();

  const classes = $derived(me.value?.classes ?? []);
  const cls = $derived(classes.find((c) => c.id === query.get('class')) ?? classes[0] ?? null);

  let info = $state<ClassProgram | null>(null);
  let error = $state<string | null>(null);
  let picking = $state(false);
  let starting = $state<string | null>(null);
  let startError = $state<string | null>(null);

  async function load(classId: string): Promise<void> {
    info = null;
    error = null;
    try {
      const answer = await api.classProgram(classId);
      // A class picked meanwhile wins: the late answer is about the old one.
      if (cls?.id === classId) info = answer;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      error = t('common.error');
    }
  }

  $effect(() => {
    me.load().catch(() => undefined);
  });
  $effect(() => {
    const id = cls?.id;
    if (id) untrack(() => void load(id));
  });

  async function start(lessonId: string): Promise<void> {
    if (!cls) return;
    starting = lessonId;
    startError = null;
    try {
      // Asks first when the lesson's preparation was not read (stage 9, L2).
      if (!(await startLesson(cls.id, lessonId))) starting = null;
    } catch (e) {
      startError = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
      starting = null;
    }
  }

  const done = $derived(info?.items.filter((i) => i.done).length ?? 0);
</script>

<AppShell>
  <PageHeader
    eyebrow={cls ? t('programs.eyebrow', { year: cls.academicYear }) : undefined}
    title={cls ? t('programs.ofClassTitle', { name: cls.name }) : t('programs.title')}
    subtitle={info?.program
      ? t('programs.summary', { title: info.program.title, done, total: info.items.length })
      : undefined}
  >
    {#snippet actions()}
      {#if cls && info?.program}
        <Button variant="secondary" onclick={() => (picking = true)} data-program-change>
          {t('programs.change')}
        </Button>
      {/if}
      <Button variant="ghost" href="/teacher/programs/all" data-programs-all>
        {t('programs.all')}
      </Button>
    {/snippet}
    {#snippet filters()}
      {#if classes.length > 1 && cls}
        <Chips
          label={t('programs.classes')}
          selected={cls.id}
          onselect={(id: string) =>
            router.navigate(`/teacher/programs?class=${encodeURIComponent(id)}`, { replace: true })}
          items={classes.map((c) => ({ id: c.id, label: c.name }))}
        />
      {/if}
    {/snippet}
  </PageHeader>

  {#if startError}<Notice kind="error">{startError}</Notice>{/if}

  {#if me.value && !cls}
    <Card>
      <EmptyState icon="classes" title={t('programs.noClass')}>
        <Button href="/teacher/classes">{t('nav.classes')}</Button>
      </EmptyState>
    </Card>
  {:else if error || !info || !cls}
    <Loading {error} onretry={() => cls && void load(cls.id)} />
  {:else if !info.program}
    <Card>
      <EmptyState
        icon="programs"
        title={t('programs.noneForClassOf', { name: cls.name })}
        text={t('programs.noneForClassHint')}
      >
        <Button onclick={() => (picking = true)} data-program-change>
          <Icon name="plus" size={18} />
          {t('programs.set')}
        </Button>
      </EmptyState>
    </Card>
  {:else}
    <ProgramQuarters
      {info}
      classId={cls.id}
      busyId={starting}
      onStart={(id: string) => void start(id)}
    />
    {#if !info.next}<Notice kind="ok">{t('programs.allDone')}</Notice>{/if}
  {/if}

  {#if cls}
    <ProgramPicker
      bind:open={picking}
      classId={cls.id}
      className={cls.name}
      currentId={info?.program?.id ?? null}
      onchange={(next: ClassProgram) => (info = next)}
    />
  {/if}
</AppShell>
