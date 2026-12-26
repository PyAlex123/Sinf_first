<script lang="ts">
  import { onMount } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { clickerKey, type ClickerKey } from '../lib/keys.js';
  import { hostSend, platform } from '../lib/platform.js';
  import { loadLessonBundle, type LessonBundle } from '../lib/content.js';
  import { t } from '../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../lib/router.svelte.js';
  import { SessionStore } from '../lib/stores/session.svelte.js';
  import { QUIZ_OPTION_LETTERS } from '@sinf/shared';
  import Button from '../lib/ui/Button.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import QuizOption from '../lib/ui/QuizOption.svelte';
  import { speak } from '../player/lib/speech.js';
  import Notice from '../lib/ui/Notice.svelte';
  import QrCode from '../lib/ui/QrCode.svelte';
  import RestScreen from '../lib/ui/RestScreen.svelte';
  import StageTimer from '../lib/ui/StageTimer.svelte';
  import LessonPlayer from '../player/LessonPlayer.svelte';
  import ShownTask from '../player/ShownTask.svelte';

  let { params }: PageProps = $props();
  const sessionId = $derived(params['id'] ?? '');

  let bundle = $state<LessonBundle | null>(null);
  let error = $state<string | null>(null);
  let endedBefore = $state(false);
  let joinCode = $state('');
  let classSize = $state(0);
  let store = $state<SessionStore | null>(null);
  let index = $state(0);

  const session = $derived(store?.state ?? null);
  /** "Ответили 12 из 20" under a reflection (stage 11, E2): who answered is known to everybody. */
  function pollCount(screen: number): { n: number; of: number } | null {
    if (!session) return null;
    const here = Object.values(session.participants).filter((p) => p.online);
    return { n: here.filter((p) => p.polled.includes(screen)).length, of: here.length };
  }

  const ended = $derived(endedBefore || session?.status === 'ended' || store?.status === 'ended');
  const participants = $derived(store?.participants ?? []);
  const online = $derived(participants.filter((p) => p.online).length);
  /**
   * Where the children go: in the teacher's app the room's address (the page itself is on
   * 127.0.0.1, which a child's computer or phone cannot reach); in a browser, this site.
   */
  const joinUrl = $derived(
    typeof location === 'undefined'
      ? ''
      : `${platform.lanUrl ?? location.origin}/join?code=${joinCode}`,
  );
  /**
   * Before anybody joined the projector shows the code and the QR; then the lesson screen. A task
   * the teacher shows (S6) is what the projector is asked for, so it comes before the code.
   */
  const showCode = $derived((participants.length === 0 || !!session?.lobby) && !session?.show);

  /**
   * The live quiz (S1.12). On the projector it is the whole screen: question, time, four colours —
   * the children look up from their own screens and answer what they see here.
   */
  const quiz = $derived(session?.quiz ?? null);
  const question = $derived(
    quiz && bundle?.quiz ? (bundle.quiz.questions[quiz.questionIndex] ?? null) : null,
  );
  const answered = $derived(quiz ? Object.keys(quiz.answers).length : 0);

  /** Who is ahead: the whole table, best first; the screen takes the top of it. */
  const leaders = $derived.by(() => {
    if (!quiz) return [];
    return participants
      .map((p) => ({
        name: p.name ?? t('session.participant', { number: p.number }),
        virtual: p.virtual,
        points: quiz.scores[p.id] ?? 0,
      }))
      .sort((a, b) => b.points - a.points);
  });

  // The question is read aloud once, as the trainer reads its tasks.
  let spokenQuestion = $state(-1);
  $effect(() => {
    if (!question || !quiz || quiz.phase !== 'question') return;
    if (spokenQuestion === quiz.questionIndex) return;
    spokenQuestion = quiz.questionIndex;
    speak(question.say);
  });

  /** Seconds left of this question; it ticks locally, like the stage timer (S1.8). */
  let tick = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (tick = Date.now()), 500);
    return () => clearInterval(timer);
  });
  const secondsLeft = $derived.by(() => {
    void tick;
    if (!quiz || quiz.phase !== 'question') return 0;
    const now = store?.now() ?? Date.now();
    return Math.max(0, Math.ceil((quiz.startedAt + quiz.limitSec * 1000 - now) / 1000));
  });

  $effect(() => {
    if (session) index = session.screenIndex;
  });

  /**
   * In the teacher's app the projector is a window of its own (K1): its keys go to the lesson panel
   * through the app, so a clicker works whichever window has the focus, and Esc ends the show. With
   * one screen (the projector repeats it) the window covers everything, so a small panel here turns
   * the lesson, calls "Attention!" and closes the show.
   */
  const inApp = platform.isDesktop && platform.role === 'teacher';
  const solo =
    inApp && typeof location !== 'undefined' && new URLSearchParams(location.search).has('solo');
  const lockedAll = $derived(!!session?.lock.all);
  function send(key: ClickerKey | 'close'): void {
    hostSend({ type: 'key', key });
  }
  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      send('close');
      return;
    }
    const key = clickerKey(event);
    if (!key) return;
    event.preventDefault();
    send(key);
  }

  function toggleFullscreen(): void {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }

  onMount(() => {
    const id = sessionId;
    // The projector page in the teacher's panel window (a link, the address bar): it opens in the
    // projector's own window instead, and the panel goes back to the lesson (finding 2026-12-15).
    if (platform.window === 'main') {
      hostSend({ type: 'projector', on: true, sessionId: id });
      router.navigate(`/teacher/session/${id}`, { replace: true });
      return;
    }
    const s = new SessionStore(id, 'projector');
    store = s;
    void (async () => {
      try {
        const info = await api.joinSession(id);
        if (info.status === 'ended') {
          endedBefore = true;
          return;
        }
        joinCode = info.joinCode;
        bundle = await loadLessonBundle(info.lessonId);
        const roster = await api.joinLookup(info.joinCode).catch(() => null);
        classSize = roster?.students.length ?? 0;
        s.connect();
      } catch (e) {
        error =
          e instanceof ApiError && e.status === 404 ? t('common.notFound') : t('common.error');
      }
    })();
    if (inApp) document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      s.disconnect();
    };
  });
</script>

<div class="present">
  {#if error}
    <main class="page"><Notice kind="error">{error}</Notice></main>
  {:else if ended}
    <main class="center"><h1>{t('present.ended')}</h1></main>
  {:else if !bundle || !session}
    <main class="center" aria-busy="true">{t('common.loading')}</main>
  {:else if showCode}
    <main class="codescreen">
      <!-- Before anybody joined: the code, big, for the back row (STAGE7 R5). -->
      <header class="band">
        <span class="brand">Sinf</span>
        <span class="lesson">{bundle.lesson.title}</span>
      </header>
      <div class="cols">
        <div class="col">
          <div class="label">{t('present.code')}</div>
          <div class="bigcode">{joinCode}</div>
          <div class="scan">{t('session.joinHint')}</div>
        </div>
        <div class="col qr">
          <QrCode value={joinUrl} size={280} />
          <div class="scan">{t('present.scan')}</div>
          <div class="url">{joinUrl.replace(/^https?:\/\//, '')}</div>
        </div>
      </div>
      {#if session.lobby && online > 0}
        <!-- The waiting room (stage 9, L7): who is in already, for the class to see. -->
        <p class="herecount" data-present-here>
          {t('lobby.present', { n: online })}
          <span class="herenames">
            {participants
              .filter((p) => p.online && p.name)
              .map((p) => p.name)
              .join(' · ')}
          </span>
        </p>
      {/if}
    </main>
  {:else}
    {#if session.demo && store}
      <!-- A screen broadcast goes to the projector as well (H14). -->
      {#await import('../lib/ui/ScreenView.svelte') then { default: ScreenView }}
        <main class="demo"><ScreenView {store} demo={session.demo} /></main>
      {/await}
    {:else if quiz && question}
      <main class="quiz">
        {#if quiz.phase === 'podium'}
          <h1 class="big">{t('quiz.podium')}</h1>
          <ol class="podium">
            {#each leaders.slice(0, 3) as leader, i (leader.name)}
              <li class="place p{i}">
                <span class="medal">{i + 1}</span>
                <span class="who"
                  >{leader.name}{#if leader.virtual}<small class="virt">
                      {t('virtual.short')}</small
                    >{/if}</span
                >
                <span class="pts">{t('quiz.points', { count: leader.points })}</span>
              </li>
            {/each}
          </ol>
        {:else if quiz.phase === 'leaderboard'}
          <h1 class="big">{t('quiz.leaders')}</h1>
          <ol class="board">
            {#each leaders.slice(0, 5) as leader (leader.name)}
              <li>
                <span class="who"
                  >{leader.name}{#if leader.virtual}<small class="virt">
                      {t('virtual.short')}</small
                    >{/if}</span
                >
                <span class="pts">{t('quiz.points', { count: leader.points })}</span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="qnum">
            {t('quiz.question', { n: quiz.questionIndex + 1, total: quiz.questionCount })}
          </p>
          <h1 class="qtext">{question.text}</h1>
          <div class="qopts">
            {#each question.options as option, i (i)}
              <QuizOption
                {option}
                index={i}
                pics={bundle.pics}
                big
                state={quiz.phase === 'reveal'
                  ? i === question.correct
                    ? 'correct'
                    : 'dim'
                  : 'idle'}
              />
            {/each}
          </div>
          <div class="qfoot">
            {#if quiz.phase === 'question'}
              <span class="clock">{secondsLeft}</span>
              <span>{t('quiz.answered', { count: answered, total: online })}</span>
            {:else}
              <span class="right">
                {t('quiz.rightIs', { letter: QUIZ_OPTION_LETTERS[question.correct] ?? '' })}
              </span>
            {/if}
          </div>
        {/if}
      </main>
    {:else if session.show}
      <!-- The teacher shows how a task is done (STAGE10 S6): the task, move by move. -->
      <div class="shown" data-task-shown={session.show.index}>
        <ShownTask {bundle} show={session.show} pointer={store?.pointer ?? null} />
      </div>
    {:else}
      <LessonPlayer
        lesson={bundle.lesson}
        course={bundle.course}
        pics={bundle.pics}
        bind:index
        navigation="locked"
        header={false}
        interactive={false}
        pollShown={session.pollShown}
        {pollCount}
        pointer={store?.pointer ?? null}
      />
      {#if session.stage.part === 'rest'}
        <RestScreen />
      {/if}
    {/if}
    <div class="hud">
      <span class="stagename">{bundle.lesson.stages[session.stage.index]?.title ?? ''}</span>
      <StageTimer
        {session}
        stages={bundle.lesson.stages}
        now={() => store?.now() ?? Date.now()}
        compact
      />
      <span>
        {classSize > 0
          ? t('present.joined', { count: online, total: classSize })
          : t('present.participants', { count: online })}
      </span>
      <span class="code">{t('present.code')}: <b>{joinCode}</b></span>
      {#if !inApp}
        <!-- The app's projector window already fills its screen. -->
        <Button
          variant="on-dark"
          size="sm"
          onclick={toggleFullscreen}
          aria-label={t('present.fullscreen')}
        >
          <Icon name="screen" />
        </Button>
      {/if}
    </div>
  {/if}
  {#if solo}
    <nav class="solo" aria-label={t('present.panel')} data-solo-panel>
      <Button
        variant="on-dark"
        size="sm"
        onclick={() => send('prev')}
        aria-label={t('common.back')}
      >
        <Icon name="back" size={16} />
      </Button>
      <Button variant="on-dark" size="sm" onclick={() => send('next')} data-solo="next">
        {t('common.next')}<Icon name="forward" size={16} />
      </Button>
      <Button
        variant={lockedAll ? 'on-dark' : 'danger'}
        size="sm"
        onclick={() => send('attention')}
        data-solo="attention"
      >
        <Icon name={lockedAll ? 'unlock' : 'lock'} size={16} />
        {lockedAll ? t('session.unlock.all') : t('session.lock.all')}
      </Button>
      <Button
        variant="on-dark"
        size="sm"
        onclick={() => send('close')}
        aria-label={t('present.close')}
        data-solo="close"
      >
        <Icon name="close" size={16} />
      </Button>
    </nav>
  {/if}
</div>

<style>
  .demo {
    position: fixed;
    inset: 0;
    background: var(--c-screen);
  }
  .present {
    height: 100vh;
  }
  .shown {
    height: 100%;
  }
  .center {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .codescreen {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    background: var(--c-bg);
    text-align: center;
  }
  .band {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-4) var(--space-6);
    background: var(--c-forest);
    color: var(--c-on-forest);
    text-align: left;
  }
  .brand {
    color: var(--c-sun);
    font-size: var(--text-xl);
    font-weight: 800;
  }
  .cols {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 6vw;
    padding: var(--space-6) var(--space-5);
  }
  .qr {
    padding: var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .herecount {
    margin: 0;
    padding: var(--space-3) var(--space-5) var(--space-5);
    font-size: var(--text-lg);
    font-weight: 700;
    color: var(--c-dark);
  }
  .herenames {
    display: block;
    margin-top: var(--space-1);
    font-size: var(--text-md);
    font-weight: 400;
    color: var(--c-muted);
  }
  .col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
  }
  .label {
    font-size: var(--text-xl);
    color: var(--c-muted);
  }
  .bigcode {
    padding: var(--space-3) var(--space-6);
    border-radius: var(--radius-xl);
    background: var(--c-accent-soft);
    font-size: clamp(80px, 18vw, 220px);
    font-weight: 800;
    letter-spacing: 0.08em;
    color: var(--c-accent-ink);
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .lesson {
    font-size: var(--text-xl);
    font-weight: 700;
  }
  .scan {
    font-size: var(--text-lg);
    color: var(--c-muted);
  }
  .url {
    font-size: var(--text-lg);
    font-weight: 700;
    color: var(--c-dark);
  }
  /* The quiz on the projector: readable from the back row. */
  .quiz {
    height: 100vh;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-6);
    background: var(--c-bg);
  }
  .qnum {
    margin: 0;
    font-size: var(--text-xl);
    color: var(--c-muted);
  }
  .qtext {
    margin: 0;
    font-size: clamp(32px, 5vw, 64px);
    text-wrap: balance;
  }
  .qopts {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: var(--space-4);
    min-height: 0;
  }
  .qfoot {
    display: flex;
    align-items: center;
    gap: var(--space-5);
    font-size: var(--text-xl);
    color: var(--c-muted);
  }
  .clock {
    min-width: 2.5ch;
    text-align: center;
    font-size: var(--text-3xl);
    font-weight: 900;
    color: var(--c-dark);
    font-variant-numeric: tabular-nums;
  }
  .right {
    font-size: var(--text-2xl);
    font-weight: 800;
    color: var(--c-ok);
  }
  .big {
    margin: 0;
    font-size: clamp(40px, 6vw, 72px);
    text-align: center;
  }
  .board,
  .podium {
    list-style: none;
    margin: 0 auto;
    padding: 0;
    width: min(100%, 720px);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .board li,
  .place {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-3) var(--space-5);
    background: var(--c-surface);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-sm);
    font-size: var(--text-2xl);
  }
  .board .who,
  .place .who {
    flex: 1;
    font-weight: 700;
    color: var(--c-dark);
  }
  .pts {
    color: var(--c-star-ink);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .medal {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: var(--radius-pill);
    background: var(--c-bg-2);
    font-weight: 900;
  }
  .p0 .medal {
    background: var(--c-medal-1);
  }
  .p1 .medal {
    background: var(--c-medal-2);
  }
  .p2 .medal {
    background: var(--c-medal-3);
  }

  .hud .code b {
    color: var(--c-sun);
    letter-spacing: 0.06em;
  }
  .stagename {
    color: var(--c-sun);
    font-weight: 700;
    text-transform: lowercase;
  }
  /* The lesson's band, small, at the bottom: the stage, the time, who is in, the code. */
  .hud {
    position: fixed;
    right: var(--space-3);
    bottom: var(--space-3);
    display: flex;
    align-items: center;
    gap: var(--space-3);
    background: var(--c-forest);
    box-shadow: var(--shadow-lg);
    border-radius: var(--radius-pill);
    padding: var(--space-1) var(--space-1) var(--space-1) var(--space-4);
    color: var(--c-on-forest);
    font-weight: 600;
    z-index: 40;
  }
  /* The show's own panel when the projector repeats the teacher's only screen (K1), opposite the band. */
  .solo {
    position: fixed;
    left: var(--space-3);
    bottom: var(--space-3);
    display: flex;
    align-items: center;
    gap: var(--space-2);
    background: var(--c-forest);
    box-shadow: var(--shadow-lg);
    border-radius: var(--radius-pill);
    padding: var(--space-1);
    z-index: 40;
  }
  .hud :global(.clock) {
    color: var(--c-on-forest);
  }
  .virt {
    margin-left: 0.4em;
    font-size: 0.5em;
    font-weight: 600;
    opacity: 0.7;
  }
</style>
