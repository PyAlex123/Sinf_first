<script lang="ts">
  import {
    authoredToLesson,
    defaultStage,
    emptyAuthoredPlan,
    lessonGaps,
    newBlockId,
    STAGE_KEYS,
    type AuthoredBlock,
    type AuthoredLesson,
    type AuthoredLessonDoc,
    type AuthoredStage,
    type Course,
    type LessonGap,
    type LessonVisibility,
    type StageKey,
  } from '@sinf/shared';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { ensureStylesheet, forgetLesson } from '../../lib/content.js';
  import { i18n, t } from '../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import AppShell from '../../lib/ui/AppShell.svelte';
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import PageHeader from '../../lib/ui/PageHeader.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import Tabs from '../../lib/ui/Tabs.svelte';
  import LessonPlayer from '../../player/LessonPlayer.svelte';
  import BlockGallery from './editor/BlockGallery.svelte';
  import { freshBlock, type BlockChoice } from './editor/blocks.js';
  import LiveQuizEditor from './editor/LiveQuizEditor.svelte';
  import PlanForm from './editor/PlanForm.svelte';
  import PollEditor from './editor/PollEditor.svelte';
  import PracticePanel from './editor/PracticePanel.svelte';
  import QuestionForm from './editor/QuestionForm.svelte';
  import SlideForm from './editor/SlideForm.svelte';
  import TaskEditor from './editor/TaskEditor.svelte';
  import Timeline from './editor/Timeline.svelte';

  /**
   * The lesson constructor (PLAN.md 3.3; stage 4, W2; ADR-019): the stages on the lesson's 45
   * minutes, the slides of each, and the lesson as the class will see it. Everything is saved by
   * itself a moment after the last change, over the version it was made from.
   *
   * fix_bug F5: stages are added from the timeline («+ Этап») and taken away with their «×»; each
   * stage says what it does and where the children look; the practice task and the live quiz are
   * tabs of their own stages, beside the screen being edited. The forms live in `./editor/`.
   *
   * Stage 11, E3 (ADR-034): «+ Задание, рефлексия…» opens a gallery of every block a lesson can
   * have, and a line above says what the lesson lacks — a goal, consolidation, a reflection.
   *
   * F6 (ADR-031): «Поурочный план» beside the lesson — goals, kind, equipment and "Ход урока" —
   * and each stage's «Ход этапа»; the plan downloads as a Word file and feeds "Подготовка к уроку".
   */
  let { params }: PageProps = $props();
  const lessonId = $derived(params['id'] ?? '');

  let lesson = $state<AuthoredLesson | null>(null);
  let doc = $state<AuthoredLessonDoc | null>(null);
  let title = $state('');
  let grade = $state(5);
  let topic = $state('');
  let visibility = $state<LessonVisibility>('private');
  let version = $state(1);
  let course = $state<Course | null>(null);
  let error = $state<string | null>(null);
  let status = $state<'saved' | 'dirty' | 'saving' | 'conflict' | 'failed'>('saved');
  let stageKey = $state<StageKey>('theory');
  let blockId = $state<string | null>(null);
  let preview = $state(false);
  let previewIndex = $state(0);
  /** The right-hand side: the screen being edited, the stage's practice task or live quiz, its course. */
  let panel = $state<'screen' | 'practice' | 'quiz' | 'course'>('screen');
  /** The lesson as the class sees it, or its lesson plan. */
  let view = $state<'lesson' | 'plan'>('lesson');

  const stage = $derived(doc?.stages.find((s) => s.key === stageKey) ?? doc?.stages[0] ?? null);
  const block = $derived(stage?.blocks.find((b) => b.id === blockId) ?? null);

  // ---------- loading and saving

  onMount(() => {
    void (async () => {
      try {
        const loaded = await api.authoredLesson(lessonId);
        if (!loaded.editable) {
          router.navigate(`/teacher/lesson/${loaded.id}`, { replace: true });
          return;
        }
        lesson = loaded;
        // A lesson made before the plan existed gets an empty one; it is saved with the next change.
        doc = { ...loaded.doc, plan: loaded.doc.plan ?? emptyAuthoredPlan() };
        title = loaded.title;
        grade = loaded.grade;
        topic = loaded.topic;
        visibility = loaded.visibility;
        version = loaded.version;
        stageKey = loaded.doc.stages[0]?.key ?? 'theory';
        blockId = loaded.doc.stages[0]?.blocks[0]?.id ?? null;
        course = await api.lessonCourse(loaded.id);
        ensureStylesheet(course.styles);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
          return;
        }
        error =
          e instanceof ApiError && e.status === 404 ? t('common.notFound') : t('common.error');
      }
    })();
  });

  let timer: ReturnType<typeof setTimeout> | null = null;
  let loadedOnce = false;
  /** One save at a time: a change made while one travels is saved right after it, over its version. */
  let inFlight = false;
  let again = false;

  /** Every change is saved a moment after the last one: no "Save" button to forget. */
  $effect(() => {
    // Everything that is saved is read here, so the effect follows it — and nothing else.
    const snapshot = JSON.stringify({ doc, title, grade, topic, visibility });
    untrack(() => {
      if (!doc) return;
      if (!loadedOnce) {
        loadedOnce = true;
        return;
      }
      void snapshot;
      if (status === 'conflict') return;
      status = 'dirty';
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void save(), 1200);
    });
  });

  async function save(): Promise<void> {
    if (!doc || !lesson || status === 'conflict' || !title.trim()) return;
    if (inFlight) {
      again = true;
      return;
    }
    // An emptied "minutes" field is not a reason to lose the rest: it counts as one minute.
    const toSave = $state.snapshot(doc);
    for (const st of toSave.stages) {
      st.minutes = Math.min(90, Math.max(1, Math.round(Number(st.minutes) || 1)));
    }
    if (toSave.stages.reduce((sum, st) => sum + st.minutes, 0) > 90) {
      status = 'failed';
      return;
    }
    inFlight = true;
    again = false;
    status = 'saving';
    try {
      const saved = await api.saveAuthoredLesson(lesson.id, {
        title: title.trim(),
        grade,
        topic: topic.trim(),
        visibility,
        doc: toSave,
        version,
      });
      version = saved.version;
      forgetLesson(saved.id);
      if (status === 'saving') status = 'saved';
    } catch (e) {
      status = e instanceof ApiError && e.code === 'version_conflict' ? 'conflict' : 'failed';
      again = false;
    } finally {
      inFlight = false;
    }
    if (again) void save();
  }

  /** Leaving with a change not yet saved: it goes now, without waiting for the timer. */
  function flush(): void {
    if (timer && status === 'dirty') {
      clearTimeout(timer);
      void save();
    }
  }

  /** The Word file of the plan, with what was typed a moment ago: the change is saved first. */
  async function downloadPlan(): Promise<void> {
    if (!lesson) return;
    if (timer && status === 'dirty') {
      clearTimeout(timer);
      await save();
    }
    while (inFlight) await new Promise((resolve) => setTimeout(resolve, 100));
    const link = document.createElement('a');
    link.href = api.lessonPlanUrl(lesson.id, i18n.locale);
    link.download = '';
    link.click();
  }

  // ---------- stages

  function addStage(key: StageKey): void {
    if (!doc || doc.stages.some((s) => s.key === key)) return;
    const fresh: AuthoredStage = defaultStage(key, 5);
    doc.stages = [...doc.stages, fresh].sort(
      (a, b) => STAGE_KEYS.indexOf(a.key) - STAGE_KEYS.indexOf(b.key),
    );
    pickStage(key);
  }

  async function removeStage(key: StageKey): Promise<void> {
    const target = doc?.stages.find((s) => s.key === key);
    if (!doc || !target || doc.stages.length === 1) return;
    // A stage with something in it is asked about; an empty one simply goes.
    if (target.blocks.length > 0) {
      const sure = await dialogs.confirm({
        title: t('editor.stage.removeConfirm', { title: target.title }),
        text: t('editor.stage.removeText', { count: target.blocks.length }),
        confirm: t('own.delete'),
        danger: true,
      });
      if (!sure || !doc) return;
    }
    doc.stages = doc.stages.filter((s) => s.key !== key);
    if (stageKey === key) pickStage(doc.stages[0]?.key ?? 'theory');
  }

  function pickStage(key: StageKey): void {
    stageKey = key;
    panel = 'screen';
    blockId = doc?.stages.find((s) => s.key === key)?.blocks[0]?.id ?? null;
  }

  function pickBlock(id: string): void {
    blockId = id;
    panel = 'screen';
  }

  /**
   * The tabs of the right-hand side: the practice stage has its task, the quiz stage its quiz, and
   * every stage its course for the lesson plan.
   */
  const panelTabs = $derived([
    { id: 'screen', label: t('editor.tab.screen') },
    ...(stage?.key === 'practice'
      ? [
          {
            id: 'practice',
            label: doc?.practice ? `${t('editor.practice.title')} ✓` : t('editor.practice.title'),
          },
        ]
      : stage?.key === 'reflection'
        ? [
            {
              id: 'quiz',
              label: t('editor.quiz.open', { count: doc?.quiz?.questions.length ?? 0 }),
            },
          ]
        : []),
    {
      id: 'course',
      label:
        stage?.teacher?.trim() || stage?.students?.trim()
          ? `${t('editor.tab.course')} ✓`
          : t('editor.tab.course'),
    },
  ]);

  // ---------- blocks

  let gallery = $state(false);

  /** A fresh block of any kind at the end of the stage (stage 11, E3). */
  function addBlock(choice: BlockChoice): void {
    if (!stage) return;
    const fresh = freshBlock(choice, {
      goalTitle: t('editor.goal.title'),
      goalLines: [t('editor.goal.b1'), t('editor.goal.b2'), t('editor.goal.b3')],
      sentence: t('editor.poll.preset.1'),
    });
    stage.blocks = [...stage.blocks, fresh];
    pickBlock(fresh.id);
  }

  const addSlide = (): void => addBlock({ kind: 'slide' });
  const addQuestion = (): void => addBlock({ kind: 'question' });

  // ---------- what the lesson lacks (stage 11, E3)

  let gapsHidden = $state(false);
  const gaps = $derived(doc && !gapsHidden ? lessonGaps(doc) : []);

  /** The stage a missing part belongs to, made if the lesson has none. */
  function openStage(key: StageKey): void {
    if (doc?.stages.some((s) => s.key === key)) pickStage(key);
    else addStage(key);
    view = 'lesson';
  }

  /** One press on a hint: the part is added, or the gallery opens where it belongs. */
  function fixGap(gap: LessonGap): void {
    if (gap === 'goal') {
      openStage('goal');
      addBlock({ kind: 'goal' });
    } else if (gap === 'reflection') {
      const fresh = !doc?.stages.some((s) => s.key === 'reflection');
      openStage('reflection');
      // A stage made for the reflection is called so; one that was there keeps the teacher's name.
      const made = doc?.stages.find((s) => s.key === 'reflection');
      if (fresh && made) made.title = t('gallery.group.reflection');
      addBlock({ kind: 'poll', mode: 'light' });
    } else {
      openStage('practice');
      gallery = true;
    }
  }

  function removeBlock(id: string): void {
    if (!stage) return;
    const i = stage.blocks.findIndex((b) => b.id === id);
    stage.blocks = stage.blocks.filter((b) => b.id !== id);
    blockId = stage.blocks[Math.max(0, i - 1)]?.id ?? null;
  }

  function duplicate(id: string): void {
    if (!stage) return;
    const i = stage.blocks.findIndex((b) => b.id === id);
    const source = stage.blocks[i];
    if (!source) return;
    const copy = { ...$state.snapshot(source), id: newBlockId() };
    stage.blocks = [...stage.blocks.slice(0, i + 1), copy, ...stage.blocks.slice(i + 1)];
    blockId = copy.id;
  }

  function move(id: string, by: number): void {
    if (!stage) return;
    const i = stage.blocks.findIndex((b) => b.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= stage.blocks.length) return;
    const list = [...stage.blocks];
    const [item] = list.splice(i, 1);
    if (item) list.splice(j, 0, item);
    stage.blocks = list;
  }

  /** Drag and drop in the list of slides; the arrows do the same from the keyboard. */
  let dragging = $state<string | null>(null);
  function drop(targetId: string): void {
    if (!stage || !dragging || dragging === targetId) return;
    const from = stage.blocks.findIndex((b) => b.id === dragging);
    const to = stage.blocks.findIndex((b) => b.id === targetId);
    if (from < 0 || to < 0) return;
    const list = [...stage.blocks];
    const [item] = list.splice(from, 1);
    if (item) list.splice(to, 0, item);
    stage.blocks = list;
    dragging = null;
  }

  onDestroy(flush);

  // ---------- slides from a PDF (W3)

  let pdfProgress = $state<{ done: number; total: number } | null>(null);
  async function importPdf(file: File | undefined): Promise<void> {
    if (!file || !stage) return;
    const target = stage;
    error = null;
    pdfProgress = { done: 0, total: 0 };
    try {
      const { pdfToPictures, PdfProblem } = await import('../../lib/pdf-slides.js');
      try {
        const pictures = await pdfToPictures(
          file,
          (done, total) => (pdfProgress = { done, total }),
        );
        const added: AuthoredBlock[] = [];
        for (const picture of pictures) {
          const asset = await api.uploadAsset(picture.blob, 'webp');
          added.push({
            id: newBlockId(),
            kind: 'slide',
            title: '',
            text: '',
            bullets: [],
            image: { sha: asset.sha, ext: 'webp', width: picture.width, height: picture.height },
          });
        }
        target.blocks = [...target.blocks, ...added].slice(0, 60);
        blockId = added[0]?.id ?? blockId;
      } catch (e) {
        error = e instanceof PdfProblem ? t(`editor.pdf.${e.code}`) : t('editor.pdf.unreadable');
      }
    } finally {
      pdfProgress = null;
    }
  }

  // ---------- slides from PowerPoint (stage 6, B4)

  let pptxProgress = $state<{ done: number; total: number } | null>(null);
  async function importPptx(file: File | undefined): Promise<void> {
    if (!file || !stage) return;
    const target = stage;
    error = null;
    pptxProgress = { done: 0, total: 0 };
    try {
      const { pptxToSlides, PptxProblem } = await import('../../lib/pptx-slides.js');
      try {
        const slides = await pptxToSlides(file, (done, total) => (pptxProgress = { done, total }));
        const added: AuthoredBlock[] = [];
        for (const slide of slides) {
          const asset = slide.picture ? await api.uploadAsset(slide.picture.blob, 'webp') : null;
          added.push({
            id: newBlockId(),
            kind: 'slide',
            title: slide.title,
            text: slide.text,
            bullets: slide.bullets,
            image:
              asset && slide.picture
                ? {
                    sha: asset.sha,
                    ext: 'webp',
                    width: slide.picture.width,
                    height: slide.picture.height,
                  }
                : null,
          });
        }
        target.blocks = [...target.blocks, ...added].slice(0, 60);
        blockId = added[0]?.id ?? blockId;
      } catch (e) {
        error = e instanceof PptxProblem ? t(`editor.pptx.${e.code}`) : t('editor.pptx.unreadable');
      }
    } finally {
      pptxProgress = null;
    }
  }

  const setError = (message: string | null): void => {
    error = message;
  };

  // ---------- preview

  const previewLesson = $derived(
    doc && lesson
      ? authoredToLesson({
          id: lesson.id,
          title: title || lesson.title,
          topic,
          doc: $state.snapshot(doc),
        })
      : null,
  );

  function openPreview(): void {
    if (!doc) return;
    // The screen of the slide being edited: stages before it, each with at least one screen.
    let at = 0;
    for (const s of doc.stages) {
      if (s.key === stageKey) {
        const i = s.blocks.findIndex((b) => b.id === blockId);
        at += Math.max(0, i);
        break;
      }
      at += Math.max(1, s.blocks.length);
    }
    previewIndex = at;
    preview = true;
  }

  function closeOnEscape(event: KeyboardEvent): void {
    if (event.key === 'Escape' && preview) preview = false;
  }

  function blockLabel(b: AuthoredBlock, i: number): string {
    switch (b.kind) {
      case 'question':
        return `? ${b.text.trim().slice(0, 40) || t('editor.questionN', { n: i + 1 })}`;
      case 'task':
        return `✎ ${b.prompt.trim().slice(0, 40) || t(`task.type.${b.task.type}`)}`;
      case 'poll':
        return `◔ ${b.text.trim().slice(0, 40) || t(`poll.mode.${b.mode}`)}`;
      case 'slide':
        return b.title.trim() || b.text.trim().slice(0, 40) || t('editor.slideN', { n: i + 1 });
    }
  }
</script>

<svelte:window onkeydown={closeOnEscape} onbeforeunload={flush} />

<AppShell>
  <PageHeader
    crumbs={[
      { href: '/teacher/lessons', label: t('nav.lessons') },
      { href: '/teacher/lessons/mine', label: t('own.title') },
      { label: t('editor.title') },
    ]}
    title={title || t('editor.title')}
  >
    {#snippet actions()}
      <span class="status" data-status={status} role="status">
        {t(`editor.status.${status}`)}
      </span>
      {#if doc && lesson}
        <Button variant="ghost" onclick={() => void downloadPlan()} data-plan-download>
          {t('plan.download')}
        </Button>
        <Button variant="secondary" onclick={openPreview}>{t('editor.preview')}</Button>
      {/if}
    {/snippet}
  </PageHeader>

  <div class="editor">
    {#if error}<Notice kind="error">{error}</Notice>{/if}
    {#if status === 'conflict'}
      <Notice kind="error">{t('editor.conflict')}</Notice>
    {/if}
    {#if !doc}
      {#if !error}<p aria-busy="true" class="muted">{t('common.loading')}</p>{/if}
    {:else}
      {#if gaps.length > 0}
        <!-- What every lesson should have and this one has not yet (E3): a hint, never a ban. -->
        <div class="gaps" data-gaps>
          <b>{t('editor.gaps.title')}</b>
          {#each gaps as gap (gap)}
            <span class="gap">
              {t(`editor.gaps.${gap}`)}
              <button type="button" data-gap-fix={gap} onclick={() => fixGap(gap)}
                >+ {t(`editor.gaps.${gap}.add`)}</button
              >
            </span>
          {/each}
          <button type="button" class="quiet" onclick={() => (gapsHidden = true)}
            >{t('editor.gaps.dismiss')}</button
          >
        </div>
      {/if}
      <section class="meta">
        <label class="wide">
          <span>{t('own.lessonTitle')}</span>
          <input bind:value={title} maxlength="120" required data-field="title" />
        </label>
        <label>
          <span>{t('class.create.grade')}</span>
          <select bind:value={grade}>
            {#each Array.from({ length: 11 }, (_, i) => i + 1) as g (g)}
              <option value={g}>{g}</option>
            {/each}
          </select>
        </label>
        <label class="wide">
          <span>{t('editor.topic')}</span>
          <input bind:value={topic} maxlength="200" />
        </label>
        <label>
          <span>{t('editor.visibility')}</span>
          <select bind:value={visibility}>
            <option value="private">{t('own.visibility.private')}</option>
            <option value="school">{t('own.visibility.school')}</option>
            <option value="public">{t('own.visibility.public')}</option>
          </select>
        </label>
      </section>

      <Tabs
        label={t('editor.view')}
        tabs={[
          { id: 'lesson', label: t('editor.view.lesson') },
          { id: 'plan', label: t('editor.view.plan') },
        ]}
        selected={view}
        onselect={(id: string) => (view = id === 'plan' ? 'plan' : 'lesson')}
      />

      {#if view === 'plan' && doc.plan}
        <PlanForm bind:plan={doc.plan} bind:stages={doc.stages} />
      {:else}
        <Timeline
          stages={doc.stages}
          selected={stage?.key ?? null}
          onpick={pickStage}
          onadd={addStage}
          onremove={(key: StageKey) => void removeStage(key)}
        />

        {#if stage}
          <div class="work">
            <section class="stagebox">
              <h2>{t('editor.stageSettings')}</h2>
              <p class="about" data-stage-about>{t(`editor.stageAbout.${stage.key}`)}</p>
              <div class="pair">
                <label>
                  <span>{t('editor.stageTitle')}</span>
                  <input bind:value={stage.title} maxlength="40" data-field="stage-title" />
                </label>
                <label>
                  <span>{t('editor.stageMinutes')}</span>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    bind:value={stage.minutes}
                    data-field="stage-minutes"
                  />
                </label>
              </div>
              <fieldset class="place">
                <legend>{t('editor.place')}</legend>
                {#each ['projector', 'computer'] as const as where (where)}
                  <label class="choice" class:on={stage.place === where}>
                    <input type="radio" value={where} bind:group={stage.place} data-place={where} />
                    <span class="text">
                      <b>{t(`editor.place.${where}`)}</b>
                      <small>{t(`editor.placeAbout.${where}`)}</small>
                    </span>
                  </label>
                {/each}
              </fieldset>

              <h2>{t('editor.slides')}</h2>
              <ol class="blocks">
                {#each stage.blocks as b, i (b.id)}
                  <li
                    class:on={b.id === blockId && panel === 'screen'}
                    draggable="true"
                    ondragstart={() => (dragging = b.id)}
                    ondragover={(e) => e.preventDefault()}
                    ondrop={() => drop(b.id)}
                    data-block={b.id}
                  >
                    <button type="button" class="pick" onclick={() => pickBlock(b.id)}>
                      {i + 1}. {blockLabel(b, i)}
                    </button>
                    <span class="tools">
                      <button
                        type="button"
                        aria-label={t('editor.up')}
                        title={t('editor.up')}
                        onclick={() => move(b.id, -1)}
                        disabled={i === 0}>↑</button
                      >
                      <button
                        type="button"
                        aria-label={t('editor.down')}
                        title={t('editor.down')}
                        onclick={() => move(b.id, 1)}
                        disabled={i === stage.blocks.length - 1}>↓</button
                      >
                    </span>
                  </li>
                {/each}
              </ol>
              {#if stage.blocks.length === 0}<p class="muted small">{t('editor.noSlides')}</p>{/if}
              <div class="row">
                <Button size="sm" variant="secondary" onclick={addSlide}
                  >+ {t('editor.addSlide')}</Button
                >
                <Button size="sm" variant="secondary" onclick={addQuestion}
                  >+ {t('editor.addQuestion')}</Button
                >
                <Button size="sm" onclick={() => (gallery = true)} data-gallery-open
                  >+ {t('gallery.open')}</Button
                >
              </div>
              <div class="row">
                <label class="file ghost">
                  {pptxProgress
                    ? t('editor.pptx.progress', {
                        done: pptxProgress.done,
                        total: pptxProgress.total || '…',
                      })
                    : t('editor.pptx.import')}
                  <input
                    type="file"
                    accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                    disabled={!!pptxProgress}
                    onchange={(e) => void importPptx(e.currentTarget.files?.[0])}
                    data-field="pptx"
                  />
                </label>
                <label class="file ghost">
                  {pdfProgress
                    ? t('editor.pdf.progress', {
                        done: pdfProgress.done,
                        total: pdfProgress.total || '…',
                      })
                    : t('editor.pdf.import')}
                  <input
                    type="file"
                    accept="application/pdf"
                    disabled={!!pdfProgress}
                    onchange={(e) => void importPdf(e.currentTarget.files?.[0])}
                    data-field="pdf"
                  />
                </label>
              </div>
              <p class="muted small">{t('editor.pdf.hint')}</p>
            </section>

            <section class="blockbox">
              <Tabs
                variant="segment"
                label={t('editor.panel')}
                tabs={panelTabs}
                selected={panel}
                onselect={(id) => (panel = id as typeof panel)}
              />
              {#if panel === 'course'}
                <div class="course" data-stage-course>
                  <p class="muted small">{t('editor.course.hint')}</p>
                  <label>
                    <span>{t('plan.teacher')}</span>
                    <textarea
                      rows="5"
                      maxlength="1500"
                      bind:value={stage.teacher}
                      placeholder={t('editor.course.teacherHint')}
                      data-field="stage-teacher"
                    ></textarea>
                  </label>
                  <label>
                    <span>{t('plan.students')}</span>
                    <textarea
                      rows="5"
                      maxlength="1500"
                      bind:value={stage.students}
                      placeholder={t('editor.course.studentsHint')}
                      data-field="stage-students"
                    ></textarea>
                  </label>
                </div>
              {:else if panel === 'practice' && stage.key === 'practice'}
                <PracticePanel bind:practice={doc.practice} onerror={setError} />
              {:else if panel === 'quiz' && stage.key === 'reflection'}
                <LiveQuizEditor bind:quiz={doc.quiz} />
              {:else if block}
                {#each stage.blocks as b, i (b.id)}
                  {#if b.id === block.id}
                    {#if b.kind === 'slide'}
                      <SlideForm
                        bind:block={
                          () => b,
                          (v: AuthoredBlock) => {
                            if (stage) stage.blocks[i] = v;
                          }
                        }
                        onduplicate={() => duplicate(b.id)}
                        onremove={() => removeBlock(b.id)}
                        onerror={setError}
                      />
                    {:else if b.kind === 'question'}
                      <QuestionForm
                        bind:block={
                          () => b,
                          (v: AuthoredBlock) => {
                            if (stage) stage.blocks[i] = v;
                          }
                        }
                        onduplicate={() => duplicate(b.id)}
                        onremove={() => removeBlock(b.id)}
                      />
                    {:else if b.kind === 'task'}
                      <!-- A consolidation task and a reflection (stage 11, E3). -->
                      <div class="blockform">
                        <TaskEditor bind:block={() => b, () => {}} />
                        <div class="row">
                          <Button size="sm" variant="secondary" onclick={() => duplicate(b.id)}
                            >{t('editor.task.copy')}</Button
                          >
                          <Button size="sm" variant="ghost" onclick={() => removeBlock(b.id)}
                            >{t('editor.task.remove')}</Button
                          >
                        </div>
                      </div>
                    {:else}
                      <div class="blockform">
                        <PollEditor bind:block={() => b, () => {}} />
                        <div class="row">
                          <Button size="sm" variant="ghost" onclick={() => removeBlock(b.id)}
                            >{t('editor.task.remove')}</Button
                          >
                        </div>
                      </div>
                    {/if}
                  {/if}
                {/each}
              {:else}
                <div class="empty" data-empty-screen>
                  <p>{t('editor.pickSlide')}</p>
                  <div class="row">
                    <Button size="sm" onclick={addSlide}>+ {t('editor.addSlide')}</Button>
                    <Button size="sm" variant="secondary" onclick={addQuestion}
                      >+ {t('editor.addQuestion')}</Button
                    >
                    <Button size="sm" variant="secondary" onclick={() => (gallery = true)}
                      >+ {t('gallery.open')}</Button
                    >
                  </div>
                  <p class="muted small">{t('editor.questionVsQuiz')}</p>
                </div>
              {/if}
            </section>
          </div>
        {/if}
      {/if}
    {/if}
  </div>
</AppShell>

{#if stage}
  <BlockGallery bind:open={gallery} stage={stage.key} onPick={addBlock} />
{/if}

{#if preview && previewLesson && course}
  <div class="previewer" role="dialog" aria-label={t('editor.preview')}>
    <LessonPlayer
      lesson={previewLesson}
      {course}
      pics={{}}
      bind:index={previewIndex}
      navigation="free"
    />
    <button type="button" class="closer" onclick={() => (preview = false)}
      >{t('common.close')}</button
    >
  </div>
{/if}

<style>
  .editor {
    display: grid;
    gap: var(--space-4);
  }
  .status {
    align-self: center;
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .status[data-status='conflict'],
  .status[data-status='failed'] {
    color: var(--c-danger);
  }
  /* The forms of ./editor/ share these, so the whole constructor looks one. */
  .editor :global(label) {
    display: grid;
    gap: var(--space-1);
  }
  .editor :global(label > span) {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--c-muted);
  }
  .editor :global(:is(input, select, textarea)) {
    font: inherit;
    padding: var(--space-2);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
  }
  .editor :global(h2) {
    margin: 0;
    font-size: var(--text-lg);
  }
  .editor :global(.row) {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .editor :global(.file) {
    display: inline-flex;
    align-items: center;
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-weight: 700;
    cursor: pointer;
  }
  .editor :global(.file input) {
    display: none;
  }
  .editor :global(.file.ghost) {
    background: var(--c-surface);
    color: var(--c-dark);
    border: 1px solid var(--c-field-line);
  }
  .editor :global(.option) {
    display: grid;
    grid-template-columns: 24px 1fr 32px;
    gap: var(--space-2);
    align-items: center;
  }
  .editor :global(.x) {
    border: 0;
    background: none;
    font-size: var(--text-lg);
    cursor: pointer;
  }
  .editor :global(.warn) {
    margin: 0;
    color: var(--c-danger);
    font-size: var(--text-sm);
  }
  .editor :global(.muted) {
    color: var(--c-muted);
  }
  .editor :global(.small) {
    font-size: var(--text-sm);
  }
  .meta {
    display: grid;
    grid-template-columns: 2fr 90px 2fr 160px;
    gap: var(--space-3);
  }
  .work {
    display: grid;
    grid-template-columns: 360px minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
  }
  .stagebox,
  .blockbox {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .about {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--c-accent-softer);
    color: var(--c-accent-ink);
    font-size: var(--text-sm);
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 90px;
    gap: var(--space-2);
  }
  .place {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
  }
  .place legend {
    margin-bottom: var(--space-1);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--c-muted);
  }
  .editor .choice {
    display: flex;
    gap: var(--space-2);
    align-items: flex-start;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
    cursor: pointer;
  }
  .editor .choice.on {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  .choice .text {
    display: grid;
    gap: 2px;
  }
  .choice small {
    color: var(--c-muted);
  }
  .blocks {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  .blocks li {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    background: var(--c-bg);
  }
  .blocks li.on {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
  }
  .pick {
    flex: 1;
    min-width: 0;
    padding: var(--space-2);
    border: 0;
    background: none;
    font: inherit;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: grab;
  }
  .tools button {
    border: 0;
    background: none;
    font-size: var(--text-md);
    padding: 0 var(--space-1);
    cursor: pointer;
  }
  .course {
    display: grid;
    gap: var(--space-3);
  }
  .course p {
    margin: 0;
  }
  .course textarea {
    resize: vertical;
  }
  .empty {
    display: grid;
    gap: var(--space-3);
    justify-items: start;
    padding: var(--space-4);
    border: 1px dashed var(--c-line-strong);
    border-radius: var(--radius);
  }
  .empty p {
    margin: 0;
  }
  .previewer {
    position: fixed;
    inset: 0;
    z-index: 80;
    background: var(--c-bg);
  }
  .closer {
    position: fixed;
    top: var(--space-2);
    right: var(--space-2);
    z-index: 81;
    min-height: var(--control-sm);
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--c-forest);
    color: var(--c-on-forest);
    font-weight: 700;
  }
  @media (max-width: 1100px) {
    .meta {
      grid-template-columns: 1fr 1fr;
    }
    .work {
      grid-template-columns: 1fr;
    }
  }
  .blockform {
    display: grid;
    gap: var(--space-3);
  }
  .gaps {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-sun-softer);
    font-size: var(--text-sm);
  }
  .gap {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .gaps button {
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
  .gaps button:hover {
    border-color: var(--c-accent);
  }
  .gaps .quiet {
    margin-left: auto;
    border-color: transparent;
    background: transparent;
    color: var(--c-muted);
    font-weight: 400;
  }
</style>
