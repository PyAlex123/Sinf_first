<script lang="ts">
  import {
    defaultChoices,
    lessonFromPresentation,
    lessonGaps,
    planPresentation,
    STAGE_KEYS,
    type ImageAsset,
    type PresentationSlide,
    type PresentationWords,
    type SlideChoice,
    type SlidePlan,
    type SlideProposal,
    type StageKey,
  } from '@sinf/shared';
  import { api, ApiError } from '../../lib/api.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import type { SlidePicture } from '../../lib/images.js';
  import type { ImportedSlide } from '../../lib/pptx-slides.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import Button from '../../lib/ui/Button.svelte';
  import Card from '../../lib/ui/Card.svelte';
  import Field from '../../lib/ui/Field.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import PageHeader from '../../lib/ui/PageHeader.svelte';

  /**
   * "Урок из презентации" (stage 11, P2; ADR-036): the slides of a `.pptx` sorted into the stages
   * of a lesson by rules, each with its reason. Nothing is decided for the teacher: a stage can be
   * changed, a slide left out, and a slide that looks like a question, steps or pairs made a task
   * with one press. The same presentation as PDF, if added, gives the slides their own look.
   */
  let { params: _params }: PageProps = $props();

  let slides = $state<ImportedSlide[]>([]);
  let choices = $state<SlideChoice[]>([]);
  /** Stages the teacher chose by hand: their reason is the teacher's own. */
  let touched = $state<boolean[]>([]);
  let pages = $state<SlidePicture[] | null>(null);
  let pdfNote = $state<{ kind: 'ok' | 'mismatch'; pages: number } | null>(null);
  let addGoal = $state(true);
  let addReflection = $state(true);
  let title = $state('');
  let grade = $state(5);
  let progress = $state<{ what: 'pptx' | 'pdf' | 'upload'; done: number; total: number } | null>(
    null,
  );
  let error = $state<string | null>(null);

  const facts = $derived(slides.map((s) => ({ title: s.title, paragraphs: s.paragraphs })));
  const plan = $derived<SlidePlan[]>(planPresentation(facts));
  const words = $derived<PresentationWords>({
    stages: {
      greeting: t('editor.stage.greeting'),
      goal: t('editor.stage.goal'),
      theory: t('editor.stage.theory'),
      practice: t('editor.stage.practice'),
      reflection: t('gallery.group.reflection'),
      summary: t('editor.stage.summary'),
    },
    goalTitle: t('editor.goal.title'),
    goalLines: [t('editor.goal.b1'), t('editor.goal.b2'), t('editor.goal.b3')],
    sentence: t('editor.poll.preset.1'),
  });

  /** The lesson as it stands, pictures aside: for the counts and for "what is missing". */
  const bare = $derived<PresentationSlide[]>(
    facts.map((f) => ({ ...f, image: null, page: false })),
  );
  const gaps = $derived(
    slides.length > 0
      ? lessonGaps(lessonFromPresentation(bare, choices, { goal: false, reflection: false }, words))
      : [],
  );
  const extras = $derived({
    goal: gaps.includes('goal') && addGoal,
    reflection: gaps.includes('reflection') && addReflection,
  });
  const draft = $derived(
    slides.length > 0 ? lessonFromPresentation(bare, choices, extras, words) : null,
  );
  const taken = $derived(choices.filter((c) => c.take).length);
  const blocks = $derived(draft?.stages.reduce((sum, s) => sum + s.blocks.length, 0) ?? 0);
  const minutes = $derived(draft?.stages.reduce((sum, s) => sum + s.minutes, 0) ?? 0);

  async function pickPptx(file: File | undefined): Promise<void> {
    if (!file) return;
    error = null;
    progress = { what: 'pptx', done: 0, total: 0 };
    try {
      const { pptxToSlides, PptxProblem } = await import('../../lib/pptx-slides.js');
      try {
        const read = await pptxToSlides(
          file,
          (done, total) => (progress = { what: 'pptx', done, total }),
        );
        slides = read;
        const first = planPresentation(
          read.map((s) => ({ title: s.title, paragraphs: s.paragraphs })),
        );
        choices = defaultChoices(first);
        touched = read.map(() => false);
        pages = null;
        pdfNote = null;
        title = file.name
          .replace(/\.pptx$/i, '')
          .replace(/_+/g, ' ')
          .trim()
          .slice(0, 120);
      } catch (e) {
        error = e instanceof PptxProblem ? t(`editor.pptx.${e.code}`) : t('editor.pptx.unreadable');
      }
    } finally {
      progress = null;
    }
  }

  async function pickPdf(file: File | undefined): Promise<void> {
    if (!file || slides.length === 0) return;
    error = null;
    progress = { what: 'pdf', done: 0, total: 0 };
    try {
      const { pdfToPictures, PdfProblem } = await import('../../lib/pdf-slides.js');
      try {
        const read = await pdfToPictures(
          file,
          (done, total) => (progress = { what: 'pdf', done, total }),
        );
        // A page for every slide, or the PDF is of something else (or has hidden slides left out).
        if (read.length === slides.length) {
          pages = read;
          pdfNote = { kind: 'ok', pages: read.length };
        } else {
          pages = null;
          pdfNote = { kind: 'mismatch', pages: read.length };
        }
      } catch (e) {
        error = e instanceof PdfProblem ? t(`editor.pdf.${e.code}`) : t('editor.pdf.unreadable');
      }
    } finally {
      progress = null;
    }
  }

  function setStage(i: number, stage: StageKey): void {
    const choice = choices[i];
    if (!choice) return;
    choice.stage = stage;
    touched[i] = true;
  }

  function setAs(i: number, as: SlideChoice['as']): void {
    const choice = choices[i];
    if (!choice) return;
    choice.as = as;
    if (as !== 'question') choice.correct = [];
  }

  function toggleRight(i: number, option: number): void {
    const choice = choices[i];
    if (!choice) return;
    choice.correct = choice.correct.includes(option)
      ? choice.correct.filter((c) => c !== option)
      : [...choice.correct, option];
  }

  function why(i: number): string {
    const p = plan[i];
    const choice = choices[i];
    if (!p || !choice) return '';
    if (touched[i] && choice.stage !== p.stage) return t('pres.why.yours');
    if (p.meant) {
      return t('pres.why.meant', { word: p.word, meant: words.stages[p.meant] });
    }
    if (p.reason === 'word') return t('pres.why.word', { word: p.word });
    if (p.reason === 'default' && p.stage !== 'theory') {
      return t('pres.why.goesOn', { stage: words.stages[p.stage] });
    }
    return t(`pres.why.${p.reason}`);
  }

  /** The answers of a slide, as the question would show them: without "А)" and numbers. */
  const optionsOf = (slide: ImportedSlide): string[] =>
    slide.paragraphs
      .map((p) => p.replace(/^\s*(?:[а-гa-d]\s*[).]|\d+\s*[.)]|[-–—•*])\s*/i, '').trim())
      .filter(Boolean)
      .slice(0, 6);

  const PROPOSALS: SlideProposal[] = ['question', 'match', 'order', 'mood', 'sentence', 'light'];

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!title.trim() || progress || slides.length === 0) return;
    error = null;
    // Pictures go to the server first: a slide of the lesson holds a picture by its address.
    const wanted = slides.flatMap((slide, i) => {
      const choice = choices[i];
      if (!choice?.take || choice.as !== 'slide') return [];
      const picture = pages?.[i] ?? slide.picture;
      return picture ? [{ i, picture, page: !!pages?.[i] }] : [];
    });
    progress = { what: 'upload', done: 0, total: wanted.length };
    try {
      // By the slide's number; a slide without a picture has no entry.
      const images: Record<number, { image: ImageAsset; page: boolean }> = {};
      for (const [n, item] of wanted.entries()) {
        const asset = await api.uploadAsset(item.picture.blob, 'webp');
        images[item.i] = {
          image: {
            sha: asset.sha,
            ext: 'webp',
            width: item.picture.width,
            height: item.picture.height,
          },
          page: item.page,
        };
        progress = { what: 'upload', done: n + 1, total: wanted.length };
      }
      const full: PresentationSlide[] = facts.map((f, i) => ({
        ...f,
        image: images[i]?.image ?? null,
        page: images[i]?.page ?? false,
      }));
      const lesson = await api.createAuthoredLesson({
        title: title.trim(),
        grade,
        topic: '',
        visibility: 'private',
        template: 'empty',
        doc: lessonFromPresentation(full, $state.snapshot(choices), extras, words),
      });
      router.navigate(`/teacher/lessons/${lesson.id}/edit`);
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'edit_on_platform'
          ? t('own.onPlatform')
          : t('common.error');
    } finally {
      progress = null;
    }
  }
</script>

<AppShell>
  <PageHeader
    crumbs={[
      { href: '/teacher/lessons', label: t('nav.lessons') },
      { href: '/teacher/lessons/mine', label: t('own.title') },
      { label: t('pres.title') },
    ]}
    title={t('pres.title')}
    subtitle={t('pres.subtitle')}
  />

  <div class="page" data-presentation-page>
    <Card>
      <h2>{t('pres.step1')}</h2>
      <div class="row">
        <label class="file">
          {progress?.what === 'pptx'
            ? t('pres.reading', { done: progress.done, total: progress.total || '…' })
            : t('pres.pick')}
          <input
            type="file"
            accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            disabled={!!progress}
            onchange={(e) => {
              void pickPptx(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
            data-field="pptx"
          />
        </label>
        {#if slides.length > 0}
          <label class="file second">
            {progress?.what === 'pdf'
              ? t('pres.pdfReading', { done: progress.done, total: progress.total || '…' })
              : t('pres.pickPdf')}
            <input
              type="file"
              accept="application/pdf"
              disabled={!!progress}
              onchange={(e) => {
                void pickPdf(e.currentTarget.files?.[0]);
                e.currentTarget.value = '';
              }}
              data-field="pdf"
            />
          </label>
        {/if}
      </div>
      <p class="muted small">{t('pres.look')}</p>
      {#if pdfNote?.kind === 'ok'}
        <p class="ok" data-pdf="ok">
          {t('pres.pdfOk')}
          <button
            type="button"
            class="link"
            onclick={() => {
              pages = null;
              pdfNote = null;
            }}>{t('pres.pdfRemove')}</button
          >
        </p>
      {:else if pdfNote}
        <p class="warn" data-pdf="mismatch">
          {t('pres.pdfMismatch', { pages: pdfNote.pages, slides: slides.length })}
        </p>
      {/if}
      {#if error}<Notice kind="error">{error}</Notice>{/if}
    </Card>

    {#if slides.length > 0}
      <Card>
        <h2>{t('pres.step2')}</h2>
        <p class="muted">{t('pres.step2.hint')}</p>
        <ol class="slides" data-slides>
          {#each slides as slide, i (i)}
            {@const choice = choices[i]}
            {@const p = plan[i]}
            {#if choice && p}
              <li class:off={!choice.take} data-slide={i + 1} data-stage={choice.stage}>
                <label class="take">
                  <input
                    type="checkbox"
                    bind:checked={choice.take}
                    aria-label={t('pres.take', { n: i + 1 })}
                    data-take
                  />
                  <span class="n">{i + 1}</span>
                </label>
                <div class="what">
                  <b>{slide.title || t('pres.noTitle')}</b>
                  {#if slide.paragraphs[0]}
                    <span class="muted excerpt">{slide.paragraphs.join(' · ')}</span>
                  {/if}
                  {#if slide.picture || pages?.[i]}
                    <span class="tag">{t('pres.hasPicture')}</span>
                  {/if}
                </div>
                <div class="where">
                  <select
                    value={choice.stage}
                    disabled={!choice.take}
                    aria-label={t('pres.stage')}
                    onchange={(e) => setStage(i, e.currentTarget.value as StageKey)}
                    data-stage-select
                  >
                    {#each STAGE_KEYS as key (key)}
                      <option value={key}>{words.stages[key]}</option>
                    {/each}
                  </select>
                  <span class="muted small" data-why>{why(i)}</span>
                </div>
                {#if p.proposals.length > 0 && choice.take}
                  <div class="more">
                    <span class="muted small">{t('pres.looksLike')}</span>
                    <div class="seg" role="group" aria-label={t('pres.as')}>
                      <button
                        type="button"
                        class:on={choice.as === 'slide'}
                        aria-pressed={choice.as === 'slide'}
                        onclick={() => setAs(i, 'slide')}
                        data-as="slide">{t('pres.as.slide')}</button
                      >
                      {#each PROPOSALS.filter((kind) => p.proposals.includes(kind)) as kind (kind)}
                        <button
                          type="button"
                          class:on={choice.as === kind}
                          aria-pressed={choice.as === kind}
                          onclick={() => setAs(i, kind)}
                          data-as={kind}>{t(`pres.as.${kind}`)}</button
                        >
                      {/each}
                    </div>
                    {#if choice.as === 'question'}
                      <div class="right" data-right>
                        <span class="small"
                          >{t('pres.right')}
                          {#if choice.correct.length === 0}
                            <em class="warn">{t('pres.rightMissing')}</em>
                          {/if}
                        </span>
                        {#each optionsOf(slide) as option, o (o)}
                          <label>
                            <input
                              type="checkbox"
                              checked={choice.correct.includes(o)}
                              onchange={() => toggleRight(i, o)}
                              data-right-option={o}
                            />
                            {option}
                          </label>
                        {/each}
                      </div>
                    {/if}
                  </div>
                {/if}
              </li>
            {/if}
          {/each}
        </ol>
      </Card>

      <Card>
        <h2>{t('pres.step3')}</h2>
        <div class="missing" data-missing>
          {#if gaps.includes('goal')}
            <label
              ><input type="checkbox" bind:checked={addGoal} data-add="goal" />
              {t('pres.add.goal')}</label
            >
          {/if}
          {#if gaps.includes('reflection')}
            <label
              ><input type="checkbox" bind:checked={addReflection} data-add="reflection" />
              {t('pres.add.reflection')}</label
            >
          {/if}
          {#if gaps.includes('practice')}
            <p class="warn" data-gap="practice">{t('pres.gap.practice')}</p>
          {/if}
          {#if gaps.length === 0}<p class="ok">{t('pres.complete')}</p>{/if}
        </div>

        {#if draft}
          <p class="summary" data-summary>
            <b>{t('tpl.summary', { stages: draft.stages.length, blocks, minutes })}</b>
          </p>
        {/if}
        {#if taken === 0}<p class="warn">{t('pres.none')}</p>{/if}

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
            <Button type="submit" disabled={!!progress || !title.trim()} data-create>
              {progress?.what === 'upload'
                ? t('pres.uploading', { done: progress.done, total: progress.total })
                : t('tpl.create')}
            </Button>
          </div>
        </form>
      </Card>
    {/if}
  </div>
</AppShell>

<style>
  .page {
    display: grid;
    gap: var(--space-4);
    max-width: var(--page-max);
  }
  h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-lg);
  }
  .muted {
    margin: 0;
    color: var(--c-muted);
  }
  .small {
    font-size: var(--text-sm);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin: var(--space-3) 0;
  }
  .file {
    display: inline-flex;
    align-items: center;
    min-height: var(--control);
    padding: 0 var(--space-4);
    border: 1px solid var(--c-accent);
    border-radius: var(--radius);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-weight: 700;
    cursor: pointer;
  }
  .file.second {
    background: var(--c-surface);
    color: var(--c-accent-ink);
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
  .ok {
    margin: var(--space-2) 0 0;
    color: var(--c-ok);
    font-weight: 600;
  }
  .warn {
    margin: var(--space-2) 0 0;
    color: var(--c-warn);
    font-weight: 600;
    font-style: normal;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-link);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  ol {
    margin: var(--space-3) 0 0;
    padding: 0;
    list-style: none;
  }
  .slides > li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) minmax(220px, 300px);
    gap: var(--space-1) var(--space-3);
    align-items: start;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--c-line);
  }
  .slides > li.off .what,
  .slides > li.off .where {
    opacity: 0.45;
  }
  .take {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .n {
    display: inline-grid;
    place-items: center;
    min-width: 2em;
    height: 2em;
    border-radius: var(--radius);
    background: var(--c-bg-2);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .what {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .excerpt {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-sm);
  }
  .tag {
    justify-self: start;
    padding: 0 var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--c-info-soft);
    color: var(--c-info);
    font-size: var(--text-xs);
    font-weight: 700;
  }
  .where {
    display: grid;
    gap: var(--space-1);
  }
  select,
  input:not([type]) {
    width: 100%;
    min-height: var(--control);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    font: inherit;
  }
  .more {
    grid-column: 2 / -1;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    background: var(--c-sun-softer);
  }
  .seg {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .seg button {
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-pill);
    background: var(--c-surface);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .seg button.on {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  .right {
    display: grid;
    gap: var(--space-1);
  }
  .right label,
  .missing label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .missing {
    display: grid;
    gap: var(--space-2);
  }
  .missing p {
    margin: 0;
  }
  .summary {
    margin: var(--space-3) 0 0;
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
    margin: 0;
  }
  @media (max-width: 820px) {
    .slides > li {
      grid-template-columns: auto minmax(0, 1fr);
    }
    .where,
    .more {
      grid-column: 2;
    }
  }
</style>
