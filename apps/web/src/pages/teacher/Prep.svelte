<script lang="ts">
  import type { LessonPrep } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { loadLessonBundle, type LessonBundle } from '../../lib/content.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { licenseError } from '../../lib/license.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Notice from '../../lib/ui/Notice.svelte';
  import QuizOption from '../../lib/ui/QuizOption.svelte';
  import LessonPlayer from '../../player/LessonPlayer.svelte';

  /**
   * "Подготовка к уроку" (STAGE7 R4, ADR-027): the teacher reads the lesson the evening before, in
   * five steps — what it is about and what to get ready, the scenario stage by stage with the lines
   * to say, the children's screens, the quiz with its answers, grading and typical mistakes. Full
   * screen, without the menu; "Начать урок" is always at the top. A teacher's own lesson has no
   * scenario: its stages come from the lesson itself.
   */
  let { params, query }: PageProps = $props();
  const lessonId = $derived(params['id'] ?? '');

  const STEPS = ['overview', 'scenario', 'screens', 'quiz', 'grading'] as const;
  type Step = (typeof STEPS)[number];

  let bundle = $state<LessonBundle | null>(null);
  let prep = $state<LessonPrep | null>(null);
  let error = $state<string | null>(null);
  // `?step=` and `?class=` only seed the page; later choices are local.
  let step = $state<Step>(STEPS.find((s) => s === query.get('step')) ?? 'overview');
  // svelte-ignore state_referenced_locally
  let classId = $state(query.get('class') ?? '');
  let screen = $state(0);
  let starting = $state(false);
  let startError = $state<string | null>(null);
  /** Ticks of "Перед уроком", kept by this browser for this lesson. */
  let ready = $state<number[]>([]);

  const lesson = $derived(bundle?.lesson ?? null);
  const index = $derived(STEPS.indexOf(step));
  const classes = $derived(me.value?.classes ?? []);
  const minutes = $derived(lesson ? (lesson.stages.at(-1)?.endMin ?? 0) : 0);
  /** The stages to read: the scenario's, or the lesson's own when there is no scenario. */
  const stages = $derived(
    prep?.stages ??
      (lesson?.stages ?? []).map((s, i) => ({
        n: i + 1,
        title: s.title.charAt(0).toUpperCase() + s.title.slice(1),
        minutes: s.endMin - s.startMin,
        range: `${s.startMin}–${s.endMin}`,
        place: s.place,
        html: '',
      })),
  );
  // A dash keeps to the word before it, so a wrapped title never starts a line with "—".
  const title = $derived(
    lesson
      ? (lesson.group === 'own'
          ? lesson.title
          : `${t('teacher.lesson.number', { num: lesson.num })}. ${lesson.title}`
        ).replaceAll(' — ', '\u00a0— ')
      : '',
  );
  const eyebrow = $derived(
    [t('prep.eyebrow'), lesson && lesson.group !== 'own' ? t(`teacher.group.${lesson.group}`) : '']
      .filter(Boolean)
      .join(' · '),
  );
  const counters = $derived(
    lesson
      ? [
          t('dash.minutes', { count: minutes }),
          t('prep.stages', { count: stages.length }),
          t('teacher.lesson.screens', { count: lesson.screens.length }),
          bundle?.quiz ? t('prep.quizCount', { count: bundle.quiz.questions.length }) : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : '',
  );
  const storageKey = $derived(`sinf.prep.${lessonId}`);

  onMount(() => {
    void me.load().then(
      (m) => {
        if (!classId && m.classes.length === 1) classId = m.classes[0]?.id ?? '';
      },
      () => undefined,
    );
  });

  $effect(() => {
    const id = lessonId;
    bundle = null;
    prep = null;
    error = null;
    loadLessonBundle(id).then(
      async (b) => {
        bundle = b;
        if (b.lesson.teacherPrep) {
          // Without the scenario the page still stands on the lesson's own stages.
          prep = await api.lessonPrep(b.lesson.teacherPrep).catch(() => null);
        }
      },
      (e: unknown) => {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
          return;
        }
        error = e instanceof ApiError && e.status === 404 ? t('prep.notFound') : t('common.error');
      },
    );
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(`sinf.prep.${id}`) ?? '[]');
      ready = Array.isArray(saved) ? saved.filter((n): n is number => typeof n === 'number') : [];
    } catch {
      ready = [];
    }
  });

  function tick(i: number, on: boolean): void {
    ready = on ? [...new Set([...ready, i])] : ready.filter((n) => n !== i);
    try {
      localStorage.setItem(storageKey, JSON.stringify(ready));
    } catch {
      // A private window: the ticks live until the page closes.
    }
  }

  function go(next: Step): void {
    step = next;
    window.scrollTo({ top: 0 });
  }

  // On a phone the steps are one scrolling row: the current one is kept in sight.
  $effect(() => {
    // The steps appear once the lesson has loaded: a page opened on `?step=quiz` waits for them.
    if (!lesson) return;
    void step;
    document
      .querySelector('nav.steps [aria-current=step]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  /** "на экран" in the scenario: the children's screen of that step (`data-open` is its index). */
  function openScreen(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-open]');
    if (!button || !lesson) return;
    const n = Number(button.dataset['open']);
    if (!Number.isInteger(n) || n < 0 || n >= lesson.screens.length) return;
    screen = n;
    go('screens');
  }

  async function start(): Promise<void> {
    if (!classId) return;
    starting = true;
    startError = null;
    try {
      const { session } = await api.createSession({ classId, lessonId });
      router.navigate(`/teacher/session/${session.id}`);
    } catch (e) {
      startError = licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
      starting = false;
    }
  }

  const placeLabel = (place: 'projector' | 'computer' | null): string =>
    place === 'computer'
      ? t('prep.place.computer')
      : place === 'projector'
        ? t('prep.place.projector')
        : '';
</script>

<div class="prep" data-prep>
  <header class="top">
    <a class="back" href={classId ? `/teacher/class/${classId}/program` : '/teacher/lessons'}>
      <Icon name="back" size={18} />{t('common.back')}
    </a>
    <div class="what">
      <p class="eyebrow">{eyebrow}</p>
      <h1>{title || t('prep.title')}</h1>
      {#if counters}<p class="sub">{counters}</p>{/if}
    </div>
    <div class="go">
      {#if classes.length > 1}
        <select bind:value={classId} aria-label={t('prep.class')} data-prep-class>
          <option value="" disabled>{t('prep.class')}</option>
          {#each classes as c (c.id)}
            <option value={c.id}>{c.name}</option>
          {/each}
        </select>
      {/if}
      <Button disabled={!classId || !lesson || starting} onclick={() => void start()}>
        <Icon name="play" />{t('teacher.lesson.start')}
      </Button>
    </div>
  </header>
  {#if startError}<div class="note"><Notice kind="error">{startError}</Notice></div>{/if}
  {#if classes.length === 0 && me.value}
    <div class="note"><Notice kind="info">{t('prep.noClass')}</Notice></div>
  {/if}

  {#if error}
    <div class="note"><Notice kind="error">{error}</Notice></div>
  {:else if !lesson}
    <p class="note muted" aria-busy="true">{t('common.loading')}</p>
  {:else}
    <div class="cols">
      <nav class="steps" aria-label={t('prep.steps')}>
        <ol>
          {#each STEPS as s, i (s)}
            <li>
              <button
                type="button"
                class:on={s === step}
                aria-current={s === step ? 'step' : undefined}
                data-step={s}
                onclick={() => go(s)}
              >
                <span class="n">{i + 1}</span>{t(`prep.step.${s}`)}
              </button>
            </li>
          {/each}
        </ol>
      </nav>

      <main class="body">
        <h2>{t(`prep.step.${step}`)}</h2>

        {#if step === 'overview'}
          {#if prep?.lead}<p class="lead">{@html prep.lead}</p>{:else if lesson.sub}<p class="lead">
              {lesson.sub}
            </p>{/if}
          {#if prep && prep.facts.length > 0}
            <dl class="facts">
              {#each prep.facts as f (f.label)}
                <div>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              {/each}
            </dl>
          {/if}
          <div class="stagebar" aria-hidden="true">
            {#each stages as s (s.n)}
              <span class={s.place ?? ''} style:flex-grow={Math.max(s.minutes, 1)}>
                <b>{s.range}</b>{s.title}
              </span>
            {/each}
          </div>
          <div class="two">
            {#if prep?.goal || (prep && prep.words.length > 0)}
              <section class="box">
                <h3>{t('prep.goal')}</h3>
                <div class="scn">{@html prep.goal}</div>
                {#if prep.words.length > 0}
                  <p class="words">
                    {#each prep.words as w (w)}<span>{w}</span>{/each}
                  </p>
                {/if}
              </section>
            {/if}
            {#if prep && prep.before.length > 0}
              <section class="box" data-before>
                <h3>{t('prep.before')}</h3>
                <ul class="check">
                  {#each prep.before as item, i (i)}
                    <li>
                      <label>
                        <input
                          type="checkbox"
                          checked={ready.includes(i)}
                          onchange={(e) => tick(i, e.currentTarget.checked)}
                        />
                        <span>{@html item}</span>
                      </label>
                    </li>
                  {/each}
                </ul>
                <p class="muted small">
                  {t('prep.before.count', { done: ready.length, total: prep.before.length })}
                </p>
              </section>
            {/if}
          </div>
          {#if !prep}<Notice kind="info">{t('prep.noScenario')}</Notice>{/if}
        {:else if step === 'scenario'}
          <nav class="jump" aria-label={t('prep.stages.jump')}>
            {#each stages as s (s.n)}
              <a href={`#prep-stage-${s.n}`}>{s.n}. {s.title}</a>
            {/each}
          </nav>
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="stagelist" onclick={openScreen}>
            {#each stages as s (s.n)}
              <section class="stage" id={`prep-stage-${s.n}`} data-stage={s.n}>
                <header>
                  <span class="sn">{s.n}</span>
                  <h3>{s.title}</h3>
                  <span class="mins">{t('dash.minutes', { count: s.minutes })} · {s.range}</span>
                  {#if s.place}<span class="place {s.place}">{placeLabel(s.place)}</span>{/if}
                </header>
                {#if s.html}<div class="scn">{@html s.html}</div>{/if}
              </section>
            {/each}
          </div>
          {#if !prep}<Notice kind="info">{t('prep.noScenario')}</Notice>{/if}
        {:else if step === 'screens'}
          <p class="muted small">{t('prep.screens.hint')}</p>
          <div class="player">
            <LessonPlayer
              lesson={bundle?.lesson ?? lesson}
              course={bundle!.course}
              pics={bundle!.pics}
              bind:index={screen}
            />
          </div>
        {:else if step === 'quiz'}
          {#if bundle?.quiz}
            <ol class="quiz">
              {#each bundle.quiz.questions as q, qi (qi)}
                <li data-question={qi + 1}>
                  <p class="q"><b>{qi + 1}.</b> {q.text}</p>
                  {#if q.say && q.say !== q.text}
                    <p class="aloud"><span>{t('prep.quiz.say')}</span> {q.say}</p>
                  {/if}
                  <div class="opts">
                    {#each q.options as o, oi (oi)}
                      <QuizOption
                        option={o}
                        index={oi}
                        pics={bundle.pics}
                        state={oi === q.correct ? 'correct' : 'dim'}
                      />
                    {/each}
                  </div>
                </li>
              {/each}
            </ol>
          {:else}
            <EmptyState icon="star" title={t('prep.quiz.none')} text={t('prep.quiz.noneHint')} />
          {/if}
        {:else if step === 'grading'}
          {#if prep?.grading || prep?.mistakes}
            {#if prep.grading}
              <section class="block">
                <h3>{t('prep.grading')}</h3>
                <div class="scn">
                  {@html prep.grading}
                </div>
              </section>
            {/if}
            {#if prep.mistakes}
              <section class="block" data-mistakes>
                <h3>{t('prep.mistakes')}</h3>
                <div class="scn">
                  {@html prep.mistakes}
                </div>
              </section>
            {/if}
          {:else}
            <EmptyState icon="star" title={t('prep.grading.none')} text={t('prep.noScenario')} />
          {/if}
        {/if}
      </main>
    </div>

    <footer class="pager">
      <Button
        variant="secondary"
        disabled={index === 0}
        onclick={() => go(STEPS[index - 1] ?? 'overview')}
      >
        <Icon name="back" size={18} />{t('prep.prev')}
      </Button>
      <span class="count">{t('prep.of', { n: index + 1, total: STEPS.length })}</span>
      {#if index < STEPS.length - 1}
        <Button variant="secondary" onclick={() => go(STEPS[index + 1] ?? 'grading')}>
          {t('prep.next')}<Icon name="forward" size={18} />
        </Button>
      {:else}
        <Button disabled={!classId || starting} onclick={() => void start()}>
          <Icon name="play" />{t('teacher.lesson.start')}
        </Button>
      {/if}
    </footer>
  {/if}
</div>

<style>
  .prep {
    /* The bars line up with the page column below them. */
    --edge: max(var(--space-5), calc((100% - var(--page-max)) / 2 + var(--space-5)));
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--c-bg);
  }
  .top {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-3) var(--edge);
    border-bottom: 1px solid var(--c-line);
    background: var(--c-surface);
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: var(--control);
    font-weight: 600;
    color: var(--c-text);
    text-decoration: none;
  }
  .what {
    flex: 1;
    min-width: 0;
  }
  .eyebrow {
    margin: 0;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--c-accent-ink);
  }
  h1 {
    margin: 2px 0 0;
    font-size: var(--text-xl);
    line-height: var(--leading-tight);
  }
  .sub {
    margin: 2px 0 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .go {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .go select {
    min-height: var(--control);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    font: inherit;
  }
  .note {
    padding: var(--space-3) var(--edge) 0;
  }
  .cols {
    flex: 1;
    display: grid;
    grid-template-columns: 240px minmax(0, 1fr);
    gap: var(--space-5);
    width: 100%;
    max-width: var(--page-max);
    margin: 0 auto;
    padding: var(--space-5);
  }
  .steps ol {
    position: sticky;
    top: var(--space-4);
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .steps button {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: var(--control);
    padding: 6px var(--space-3);
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--c-text);
    font: inherit;
    font-weight: 600;
    text-align: left;
  }
  .steps button:hover {
    background: var(--c-line-soft);
  }
  .steps button.on {
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .steps .n {
    display: grid;
    place-items: center;
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: 1px solid var(--c-line-strong);
    font-size: var(--text-sm);
  }
  .steps .on .n {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  .body {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .body > h2 {
    margin: 0;
    font-size: var(--text-2xl);
  }
  .lead {
    margin: 0;
    font-size: var(--text-lg);
    line-height: var(--leading-normal);
  }
  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: var(--space-3);
    margin: 0;
  }
  .facts div {
    padding: var(--space-3);
    border-radius: var(--radius);
    background: var(--c-bg);
  }
  .facts dt {
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .facts dd {
    margin: 2px 0 0;
    font-weight: 700;
    color: var(--c-dark);
  }
  .stagebar {
    display: flex;
    gap: 3px;
    overflow: hidden;
    border-radius: var(--radius);
  }
  .stagebar span {
    min-width: 0;
    padding: 6px 8px;
    background: var(--c-line-soft);
    font-size: var(--text-xs);
    color: var(--c-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .stagebar span b {
    display: block;
    font-variant-numeric: tabular-nums;
  }
  .stagebar .computer {
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .stagebar .projector {
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
  }
  .two {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    align-items: start;
    gap: var(--space-4);
  }
  .box {
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
  }
  .box h3,
  .block h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-lg);
  }
  .words {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: var(--space-3) 0 0;
  }
  .words span {
    padding: 2px 10px;
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  .check {
    list-style: none;
    margin: 0 0 var(--space-2);
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .check label {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    cursor: pointer;
  }
  .check input {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 2px 0 0;
    accent-color: var(--c-accent);
  }
  .check input:checked + span {
    color: var(--c-muted);
    text-decoration: line-through;
  }
  .jump {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .jump a {
    padding: 4px 12px;
    border: 1px solid var(--c-line);
    border-radius: var(--radius-pill);
    color: var(--c-text);
    font-size: var(--text-sm);
    font-weight: 600;
    text-decoration: none;
  }
  .jump a:hover {
    border-color: var(--c-accent);
    color: var(--c-accent-ink);
  }
  .stagelist {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  .stage {
    scroll-margin-top: var(--space-4);
  }
  .stage > header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding-bottom: var(--space-2);
    border-bottom: 2px solid var(--c-line-soft);
  }
  .stage h3 {
    margin: 0;
    font-size: var(--text-lg);
  }
  .sn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--c-forest);
    color: var(--c-on-forest);
    font-weight: 800;
  }
  .mins {
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .place {
    padding: 2px 10px;
    border-radius: var(--radius-pill);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .place.computer {
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .place.projector {
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
  }
  .player {
    /* The whole player, its buttons included, fits above the bottom bar. */
    height: max(420px, calc(100vh - 390px));
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .quiz {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  .q {
    margin: 0 0 var(--space-2);
    font-size: var(--text-lg);
  }
  .aloud {
    margin: 0 0 var(--space-2);
    color: var(--c-muted);
  }
  .aloud span {
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--c-accent-ink);
  }
  .opts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: var(--space-2);
  }
  .block + .block {
    margin-top: var(--space-4);
  }
  .pager {
    position: sticky;
    bottom: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--edge);
    border-top: 1px solid var(--c-line);
    background: var(--c-surface);
  }
  .count {
    color: var(--c-muted);
    font-weight: 600;
  }

  /* The author's scenario: lines to say, what the children do, figures, steps, tables. */
  .scn {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    line-height: var(--leading-normal);
  }
  .scn :global(p),
  .scn :global(h4),
  .scn :global(ol),
  .scn :global(ul),
  .scn :global(figure) {
    margin: 0;
  }
  .scn :global(h4) {
    margin-top: var(--space-2);
    font-size: var(--text-md);
    color: var(--c-dark);
  }
  .scn :global(.say) {
    margin: 0;
    padding: var(--space-3) var(--space-4);
    border-left: 4px solid var(--c-accent);
    border-radius: 0 var(--radius) var(--radius) 0;
    background: var(--c-accent-softer);
  }
  .scn :global(.say > span),
  .scn :global(.kids > span) {
    display: block;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--c-accent-ink);
  }
  .scn :global(.say i) {
    font-style: normal;
    font-size: var(--text-lg);
    color: var(--c-dark);
  }
  .scn :global(.kids) {
    padding: var(--space-2) var(--space-4);
    border-left: 4px solid var(--c-sun);
    background: var(--c-sun-softer);
  }
  .scn :global(.kids > span) {
    color: var(--c-sun-ink);
  }
  .scn :global(.note) {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    background: var(--c-bg);
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .scn :global(.fig) {
    max-width: 640px;
  }
  .scn :global(.fig-box svg) {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-sm);
  }
  .scn :global(figcaption) {
    margin-top: 4px;
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .scn :global(.stepcard) {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
  }
  .scn :global(.sc-head) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .scn :global(.sc-head h4) {
    margin: 0;
  }
  .scn :global(.sc-n) {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--c-line-soft);
    font-weight: 700;
  }
  .scn :global(.stars) {
    color: var(--c-star-ink);
  }
  .scn :global([data-open]) {
    margin-left: auto;
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-pill);
    background: var(--c-surface);
    color: var(--c-accent-ink);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .scn :global([data-open]:hover) {
    border-color: var(--c-accent);
  }
  .scn :global(ol),
  .scn :global(ul) {
    padding-left: var(--space-5);
  }
  .scn :global(.tbl) {
    width: 100%;
    border-collapse: collapse;
  }
  .scn :global(.tbl th),
  .scn :global(.tbl td) {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--c-line-soft);
    text-align: left;
    vertical-align: top;
  }
  .scn :global(.tbl th) {
    font-size: var(--text-sm);
    color: var(--c-muted);
  }

  @media (max-width: 900px) {
    .top {
      flex-wrap: wrap;
      padding: var(--space-3) var(--space-4);
    }
    .what {
      flex-basis: 100%;
      order: 2;
    }
    .go {
      order: 1;
      margin-left: auto;
    }
    .cols {
      grid-template-columns: minmax(0, 1fr);
      padding: var(--space-3);
      gap: var(--space-3);
    }
    .steps ol {
      position: static;
      flex-direction: row;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .steps button {
      white-space: nowrap;
    }
    .body {
      padding: var(--space-4);
    }
    .pager {
      padding: var(--space-2) var(--space-3);
    }
    .note {
      padding: var(--space-3) var(--space-4) 0;
    }
  }
</style>
