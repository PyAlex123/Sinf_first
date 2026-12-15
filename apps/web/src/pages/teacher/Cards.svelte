<script lang="ts">
  import type { ClassDetailsResponse, Pics } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { loadPics } from '../../lib/content.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import QrCode from '../../lib/ui/QrCode.svelte';

  /** Cards with each child's code to cut out and hand over (S1.6, A8); in the class's frame (R3). */
  let { params }: PageProps = $props();
  const classId = $derived(params['id'] ?? '');
  let details = $state<ClassDetailsResponse | null>(null);
  let pics = $state<Pics>({});
  let error = $state<string | null>(null);
  const site = $derived(typeof location === 'undefined' ? '' : location.host);
  const origin = $derived(typeof location === 'undefined' ? '' : location.origin);
  /**
   * The card's QR (PLAN.md 2.4; stage 5, A8). Digit codes: "Мои работы" from home with the class
   * code and the child ready — only the own code is left to type. Picture codes (no home login):
   * the lesson's entrance, where after the lesson code the child goes straight to their pictures.
   * No secret is in it: the personal code is on the card for the eye, not in the QR.
   */
  function qrOf(studentId: string, digits: boolean, homeCode: string | null): string {
    return digits && homeCode
      ? `${origin}/my?c=${homeCode}&s=${encodeURIComponent(studentId)}`
      : `${origin}/join?s=${encodeURIComponent(studentId)}`;
  }

  onMount(() => {
    void (async () => {
      try {
        const [d, p] = await Promise.all([api.classDetails(classId), loadPics()]);
        details = d;
        pics = p;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
          return;
        }
        error = e instanceof Error ? e.message : t('common.error');
      }
    })();
  });
</script>

<AppShell>
  <div class="no-print">
    <PageHeader
      crumbs={[
        { href: '/teacher/classes', label: t('classes.title') },
        { href: `/teacher/class/${classId}`, label: details?.class.name ?? '…' },
        { label: t('cards.title') },
      ]}
      title={t('cards.title')}
      subtitle={details
        ? `${details.class.name} · ${t('teacher.students', { count: details.students.length })}`
        : undefined}
    >
      {#snippet actions()}
        <Button onclick={() => window.print()} disabled={!details}>
          <Icon name="print" />
          {t('cards.print')}
        </Button>
      {/snippet}
    </PageHeader>
    <p class="hint">{t('cards.perPage')} {t('cards.qrHint')}</p>
  </div>

  {#if error}
    <Notice kind="error">{error}</Notice>
  {:else if !details}
    <p aria-busy="true" class="muted">{t('common.loading')}</p>
  {:else}
    <div class="sheet">
      {#each details.students as s (s.id)}
        <article class="card">
          <div class="cls">{details.class.name} · {t('app.name')}</div>
          <div class="top">
            <div class="name">{s.lastName} {s.firstName}</div>
            <div class="qr" data-qr={qrOf(s.id, s.codeKind === 'digits', details.class.homeCode)}>
              <QrCode
                value={qrOf(s.id, s.codeKind === 'digits', details.class.homeCode)}
                size={76}
              />
            </div>
          </div>
          <div class="code">
            {#each s.code as key, i (i)}
              {#if i > 0}<span class="arrow">→</span>{/if}
              <span class="pic" class:digit={s.codeKind === 'digits'}>
                {#if s.codeKind === 'pics'}{@html pics[key] ?? ''}{:else}<b>{key}</b>{/if}
              </span>
            {/each}
          </div>
          <div class="foot">
            <span>{t('cards.hint')}</span>
            <span>{t('cards.site')}: {site}</span>
          </div>
          {#if s.codeKind === 'digits' && details.class.homeCode}
            <!-- "Мои работы" from home (H12): site/my, the class code, then one's own code. -->
            <div class="foot homecode">
              <span>{t('cards.home', { site: `${site}/my` })}</span>
              <b>{t('cards.classCode', { code: details.class.homeCode })}</b>
            </div>
          {/if}
        </article>
      {/each}
    </div>
  {/if}
</AppShell>

<style>
  .hint {
    margin: var(--space-3) 0 0;
    color: var(--c-muted);
  }
  .sheet {
    display: grid;
    /* Two columns that never grow past half a sheet, whatever is inside (A8). */
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6mm;
    max-width: 190mm;
  }
  .card {
    height: 62mm;
    border: 1px dashed var(--c-print-cut);
    border-radius: 4mm;
    padding: 4mm 5mm;
    background: var(--c-print-paper);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    break-inside: avoid;
    page-break-inside: avoid;
    color: var(--c-print-ink);
  }
  .cls {
    font-size: 10pt;
    color: var(--c-print-muted);
  }
  .top {
    display: flex;
    gap: 3mm;
    align-items: flex-start;
    justify-content: space-between;
  }
  .qr {
    flex: 0 0 auto;
    width: 20mm;
    height: 20mm;
  }
  .qr :global(.qr) {
    width: 20mm !important;
    height: 20mm !important;
  }
  .qr :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }
  .name {
    font-size: 16pt;
    font-weight: 800;
    line-height: 1.1;
  }
  .code {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3mm;
  }
  .pic {
    display: inline-block;
    width: 30mm;
    height: 22mm;
    border: 1px solid var(--c-print-line);
    border-radius: 3mm;
    overflow: hidden;
    background: var(--c-print-paper);
  }
  /* Four digits must fit half a sheet: narrow cells, the digit itself as big as before. */
  .pic.digit {
    width: 14mm;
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
    font-size: 28pt;
  }
  .arrow {
    font-size: 18pt;
    color: var(--c-print-mark);
    font-weight: 800;
  }
  .homecode {
    border-top: 1px dotted var(--c-print-dots);
    padding-top: 1.5mm;
  }
  .homecode {
    gap: 2mm;
    align-items: baseline;
  }
  .homecode b {
    font-size: 10pt;
    color: var(--c-print-ink);
    white-space: nowrap;
  }
  /* The site's address gives way to the class code: one line, cut if it must be. */
  .homecode span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .foot {
    display: flex;
    justify-content: space-between;
    font-size: 8pt;
    color: var(--c-print-muted);
  }
  /* A phone shows one card per line; paper always gets two (below). */
  @media screen and (max-width: 600px) {
    .sheet {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media print {
    @page {
      size: A4 portrait;
      margin: 8mm;
    }
    :global(body) {
      background: var(--c-print-paper);
    }
    .no-print {
      display: none;
    }
    .sheet {
      max-width: none;
      padding: 0;
      gap: 4mm;
    }
    .card {
      height: 64mm;
    }
  }
</style>
