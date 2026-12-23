<script lang="ts">
  import type { KtpPlanSummary } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';

  /**
   * The teacher's KTPs (PLAN.md 5.2; stage 4, W10; STAGE7 R8): one per class, imported from a file,
   * each with how far the class is along it.
   */
  let { params: _params }: PageProps = $props();
  let plans = $state<KtpPlanSummary[]>([]);
  let loaded = $state(false);
  let error = $state<string | null>(null);

  async function load(): Promise<void> {
    try {
      plans = (await api.ktpList()).plans;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        router.navigate('/teacher/login', { replace: true });
      else error = t('common.error');
    } finally {
      loaded = true;
    }
  }

  async function remove(plan: KtpPlanSummary): Promise<void> {
    const sure = await dialogs.confirm({
      title: t('ktp.deleteConfirm', { title: plan.title, className: plan.className }),
      confirm: t('own.delete'),
      danger: true,
    });
    if (!sure) return;
    try {
      plans = (await api.deleteKtp(plan.id)).plans;
    } catch {
      error = t('common.error');
    }
  }

  onMount(() => void load());
</script>

<AppShell>
  <PageHeader title={t('ktp.title')} subtitle={t('ktp.subtitle')}>
    {#snippet actions()}
      <Button variant="secondary" href="/teacher/ktp/import">{t('ktp.import')}</Button>
      <Button href="/teacher/ktp/new" data-build>{t('ktp.build')}</Button>
    {/snippet}
  </PageHeader>
  {#if error}<Notice kind="error">{error}</Notice>{/if}

  {#if loaded && plans.length === 0}
    <Card>
      <EmptyState icon="ktp" title={t('ktp.none')} text={t('ktp.noneHint')}>
        <Button href="/teacher/ktp/new">{t('ktp.build')}</Button>
        <Button variant="secondary" href="/teacher/ktp/import">{t('ktp.import')}</Button>
      </EmptyState>
    </Card>
  {/if}
  <ul class="list">
    {#each plans as plan (plan.id)}
      <li data-ktp={plan.id}>
        <Card>
          <div class="row">
            <span class="cls" aria-hidden="true">{plan.className}</span>
            <div class="info">
              <b>{plan.className} · {plan.title}</b>
              <div
                class="bar"
                role="progressbar"
                aria-label={t('ktp.progress')}
                aria-valuemin={0}
                aria-valuemax={plan.rows}
                aria-valuenow={plan.done}
              >
                <span style:width="{plan.rows ? Math.round((plan.done / plan.rows) * 100) : 0}%"
                ></span>
              </div>
              <div class="muted small">
                {t('ktp.meta', { count: plan.rows, done: plan.done })}
                {#if plan.planned !== null && plan.done < plan.planned}
                  · <span class="behind"
                    >{t('ktp.where.behind', { count: plan.planned - plan.done })}</span
                  >
                {/if}
                {#if plan.sourceFile}· {plan.sourceFile}{/if}
                {#if plan.kind === 'built'}· {t('ktp.kind.built')}{/if}
              </div>
            </div>
            {#if plan.kind === 'built'}
              <Button size="sm" href={`/teacher/ktp/${plan.id}/build`} data-board>
                {t('ktp.openBoard')}
              </Button>
            {/if}
            <Button size="sm" variant="secondary" href={`/teacher/ktp/${plan.id}`}>
              {t('teacher.lesson.open')}
            </Button>
            <Button size="sm" variant="ghost" onclick={() => remove(plan)}>{t('own.delete')}</Button
            >
          </div>
        </Card>
      </li>
    {/each}
  </ul>
</AppShell>

<style>
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .row {
    display: flex;
    gap: var(--space-3);
    align-items: center;
    flex-wrap: wrap;
  }
  .info {
    flex: 1 1 240px;
    min-width: 0;
    display: grid;
    gap: var(--space-1);
  }
  .info b {
    color: var(--c-dark);
  }
  .cls {
    flex: none;
    width: 48px;
    height: 48px;
    border-radius: var(--radius);
    display: grid;
    place-items: center;
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-weight: 800;
  }
  .bar {
    height: 6px;
    max-width: 360px;
    border-radius: var(--radius-pill);
    background: var(--c-bg-2);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--c-accent);
  }
  .muted {
    color: var(--c-muted);
  }
  .behind {
    color: var(--c-danger-strong);
    font-weight: 600;
  }
  .small {
    font-size: var(--text-sm);
  }
</style>
