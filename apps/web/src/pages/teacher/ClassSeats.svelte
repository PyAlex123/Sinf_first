<script lang="ts">
  import type { ClassSummary, Student } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import ClassHeader from './ClassHeader.svelte';
  import SeatPlan from './SeatPlan.svelte';

  /**
   * The "Seating" tab of a class (H8; STAGE7 R3). The seating lives on the classroom's teacher
   * computer, so elsewhere — the platform, a browser at home — the page says where to find it
   * instead of asking a server that has none.
   */
  let { params }: PageProps = $props();
  const classId = $derived(params['id'] ?? '');

  let cls = $state<ClassSummary | null>(null);
  let students = $state<Student[]>([]);
  let error = $state<string | null>(null);

  onMount(() => {
    void (async () => {
      try {
        const [details] = await Promise.all([api.classDetails(classId), me.load()]);
        cls = details.class;
        students = details.students;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
          return;
        }
        error = e instanceof ApiError && e.status === 404 ? t('class.notFound') : t('common.error');
      }
    })();
  });
</script>

<AppShell>
  {#if error && !cls}
    <Notice kind="error">{error}</Notice>
  {:else if !cls}
    <p aria-busy="true" class="muted">{t('common.loading')}</p>
  {:else}
    <ClassHeader {classId} {cls} tab="seats" />
    {#if !me.value?.classroom}
      <Notice kind="info">{t('seats.elsewhere')}</Notice>
    {:else if students.length === 0}
      <EmptyState icon="pc" title={t('class.noStudents')} text={t('seats.noStudents')} />
    {:else}
      <SeatPlan {classId} {students} />
    {/if}
  {/if}
</AppShell>
