<script lang="ts">
  import { onMount } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { boardTasks, lessonPrograms, stageScreenRange } from '@sinf/shared';
  import { loadLessonBundle, type LessonBundle } from '../lib/content.js';
  import { t } from '../lib/i18n/index.svelte.js';
  import { appName } from '../lib/apps.js';
  import { myPrograms } from '../lib/my-programs.js';
  import { canShareScreen } from '../lib/screen-share.js';
  import { hostSend, onHostEvent, platform } from '../lib/platform.js';
  import { router, type PageProps } from '../lib/router.svelte.js';
  import { readParticipantToken, SessionStore } from '../lib/stores/session.svelte.js';
  import {
    LESSON_APPS,
    MISSES_TO_PASS,
    PRACTICE_STAGE_KEY,
    QUIZ_OPTION_LETTERS,
    isRoomAppId,
    normalizeFileName,
    realMsUntilStageEnd,
    type AppId,
    type LessonApp,
    type PollValue,
    type RoomAppId,
  } from '@sinf/shared';
  import Brand from '../lib/ui/Brand.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import QuizOption from '../lib/ui/QuizOption.svelte';
  import { speak } from '../player/lib/speech.js';
  import Notice from '../lib/ui/Notice.svelte';
  import RestScreen from '../lib/ui/RestScreen.svelte';
  import StageTimer from '../lib/ui/StageTimer.svelte';
  import LessonPlayer from '../player/LessonPlayer.svelte';
  import ShownTask from '../player/ShownTask.svelte';
  import FilesPanel from '../lib/ui/FilesPanel.svelte';
  import LessonFiles from '../lib/ui/LessonFiles.svelte';
  import LessonPage from '../lib/ui/LessonPage.svelte';
  import PracticeCard from '../lib/ui/PracticeCard.svelte';
  import { capitalize } from './teacher/session/names.js';
  import LessonBar from './student/LessonBar.svelte';
  import MyPrograms from './student/MyPrograms.svelte';
  import MoodAsk from './student/MoodAsk.svelte';
  import TaskProgress from './student/TaskProgress.svelte';

  let { params }: PageProps = $props();
  const sessionId = $derived(params['id'] ?? '');

  let bundle = $state<LessonBundle | null>(null);
  let error = $state<string | null>(null);
  let endedBefore = $state(false);
  let started = $state(false);
  let store = $state<SessionStore | null>(null);
  let index = $state(0);

  const session = $derived(store?.state ?? null);
  const me = $derived(store?.me);
  const lock = $derived(store?.myLock ?? null);

  /**
   * In the classroom app "Attention!" is real (H4): the app stops keyboard and mouse while the
   * curtain is up. In a browser this sends nothing — the curtain is all there is. "Мой экран на весь
   * экран" holds the input the same way: the class looks, and does not click (CLAUDE.md §4.4).
   */
  $effect(() => {
    const on = (!!lock || fullscreenDemo) && !ended;
    hostSend({ type: 'lock', on });
    return () => hostSend({ type: 'lock', on: false });
  });

  /** This computer films its screen while it is the one shown (H14). */
  $effect(() => {
    if (!filmed || !inClassroomApp) return;
    const token = readParticipantToken(sessionId) ?? undefined;
    hostSend({ type: 'share', on: true, sessionId, ...(token ? { token } : {}) });
    return () => hostSend({ type: 'share', on: false, sessionId });
  });

  /** "В окне" over an open program: the lesson becomes a small picture in a corner (H14). */
  $effect(() => {
    const on = watching && demo?.mode === 'window' && paintRunning;
    if (!on) return;
    hostSend({ type: 'pip', on: true });
    return () => hostSend({ type: 'pip', on: false });
  });

  /**
   * Screens of classroom computers (H5): thumbnails only while a teacher's panel is open, and a
   * screenshot whenever the teacher or the lesson asks. The app takes the pictures; the page sends
   * thumbnails over the lesson socket and uploads screenshots to the teacher's computer.
   */
  $effect(() => {
    const on = !!store?.thumbsWanted && !ended;
    hostSend({ type: 'thumbs', on });
    return () => hostSend({ type: 'thumbs', on: false });
  });
  // The classroom app says which programs it has (H15).
  // The classroom's own programs come with the lesson (K8): asked again only when they change.
  const roomHello = $derived(
    JSON.stringify((session?.apps.room ?? []).map(({ id, exe }) => ({ id, exe }))),
  );
  $effect(() => {
    if (inClassroomApp) {
      hostSend({ type: 'hello', room: JSON.parse(roomHello) as { id: RoomAppId; exe: string }[] });
    }
  });
  // The teacher took a program away: it closes, offering to save first (H15).
  $effect(() => {
    const keep = allowedApps;
    if (inClassroomApp && paintRunning && !ended) hostSend({ type: 'closeApps', keep: [...keep] });
  });
  /** The working folder of this lesson: the child's files on this computer while it lasts (H15). */
  $effect(() => {
    if (!inClassroomApp || ended) return;
    const token = readParticipantToken(sessionId);
    if (!token) return;
    hostSend({ type: 'folder', on: true, sessionId, token });
    return () => hostSend({ type: 'folder', on: false, sessionId });
  });
  /** The stage's time for the strip over a program (H15). */
  $effect(() => {
    if (!inClassroomApp || !session || !bundle) return;
    const left = realMsUntilStageEnd(session, bundle.lesson.stages, store?.now() ?? Date.now());
    hostSend({ type: 'timer', inMs: left });
  });

  // Leaving the practice closes its program; nothing else ever does, so the work is not lost early.
  let wasInPractice = false;
  $effect(() => {
    const now = inPractice && !ended;
    if (wasInPractice && !now) hostSend({ type: 'closeApps' });
    wasInPractice = now;
  });
  $effect(() => {
    const asked = store?.screenshotAsked;
    if (asked) hostSend({ type: 'screenshot', reason: asked.reason });
  });
  $effect(() =>
    onHostEvent((event) => {
      if (event.type === 'thumb') {
        store?.sendThumb(event.jpeg);
        return;
      }
      if (event.type === 'app') {
        paintRunning = event.running;
        return;
      }
      if (event.type === 'installed') {
        installed = event.apps;
        return;
      }
      if (event.type === 'saved') {
        lastSaved = event.name;
        return;
      }
      if (event.type === 'hand') {
        store?.hand(true);
        return;
      }
      if (event.type === 'screenshot') {
        const token = readParticipantToken(sessionId);
        if (!token) return;
        void api
          .uploadScreenshot(sessionId, token, {
            jpeg: event.jpeg,
            width: event.width,
            height: event.height,
            reason: event.reason,
          })
          .catch(() => undefined);
      }
    }),
  );
  /** The teacher put the lesson aside (stage 9, L1): for this page it is over, with other words. */
  let postponedBefore = $state(false);
  const postponed = $derived(postponedBefore || store?.postponed === true);
  const ended = $derived(
    endedBefore || postponed || session?.status === 'ended' || store?.status === 'ended',
  );

  /**
   * A screen broadcast (H14): the teacher's screen, or a classmate's. This child watches it — unless
   * it is this child's own screen being shown, which this computer films instead.
   */
  const demo = $derived(session?.demo ?? null);
  const filmed = $derived(!!demo && !!me && demo.source === me.id);
  const watching = $derived(!!demo && !filmed && !ended);
  const fullscreenDemo = $derived(watching && demo?.mode === 'fullscreen');

  /**
   * On a classroom computer (stage 3, H2) the lesson is not the end: after a moment the screen goes
   * back to waiting for the next one. In a browser the child sees "the lesson is over" and stays.
   */
  const BACK_TO_WAITING_MS = 5000;
  /**
   * "Как тебе урок?" (stage 9, L5) is asked on the last screen: the classroom computer waits a
   * little longer for the child's answer, and goes on as soon as it is given.
   */
  const MOOD_WAIT_MS = 25_000;
  let moodGiven = $state(false);
  /** The child's lesson token, read once the lesson is over; a lesson put aside asks nothing. */
  const moodToken = $derived(ended && me ? readParticipantToken(sessionId) : null);
  $effect(() => {
    if (!ended || platform.role !== 'student') return;
    const wait = !postponed && moodToken && !moodGiven ? MOOD_WAIT_MS : BACK_TO_WAITING_MS;
    const timer = setTimeout(() => router.navigate('/join', { replace: true }), wait);
    return () => clearTimeout(timer);
  });
  const kicked = $derived(store?.kicked === true);
  // Logged in on another computer (H8): this one goes back to waiting as well, for whoever sits here.
  $effect(() => {
    if (!kicked || platform.role !== 'student') return;
    const timer = setTimeout(() => router.navigate('/join', { replace: true }), BACK_TO_WAITING_MS);
    return () => clearTimeout(timer);
  });
  const free = $derived(session?.mode === 'free');
  /** During the rest part of practice the screen is covered (STAGE1 S1.8). */
  const resting = $derived(session?.stage.part === 'rest');
  /** A task the teacher shows on every screen (STAGE10 S6); a showing for the projector is not ours. */
  const shownToAll = $derived(session?.show?.to === 'all' ? session.show : null);
  /**
   * A step of the Paint practice (S1.11): the child works in Paint and tells the teacher when the
   * step is done. It is shown whoever drives the screens, because the work happens off-screen.
   */
  const step = $derived.by(() => {
    if (!bundle) return null;
    const screen = bundle.lesson.screens[index];
    return screen?.kind === 'step' ? screen : null;
  });
  const stepDone = $derived(!!me?.steps.includes(index));

  /**
   * Paint on the practice of a club lesson (stage 3, H6): in the classroom app the child opens the
   * real Paint from here, and when the practice is over the app closes it, asking to save first.
   */
  const inPractice = $derived(
    !!session && !!bundle && bundle.lesson.stages[session.stage.index]?.key === PRACTICE_STAGE_KEY,
  );
  /** Programs the lesson itself is done in: those its author named, or Paint of a club lesson. */
  const authorApps = $derived<LessonApp[]>(bundle ? lessonPrograms(bundle.lesson) : []);
  /** A lesson program is open on this computer (H6; the app tells). */
  let paintRunning = $state(false);

  /**
   * Program tiles (CLAUDE.md §4.2; H15). The lesson gives its own — Paint on the practice of a club
   * lesson — and the teacher may give others, to everybody or to this child. Only programs this
   * computer has, and the school allows (A3), are shown.
   */
  let installed = $state<string[]>([]);
  let lastSaved = $state<string | null>(null);
  /** The practice task in a real program (H16): its program is the practice's tile. */
  const task = $derived(bundle?.practice ?? null);
  const taskApp = $derived<LessonApp | null>(
    task && (LESSON_APPS as readonly string[]).includes(task.app) ? (task.app as LessonApp) : null,
  );
  /** The lesson's own programs, whatever the stage; without them, the task's program. */
  const ownApps = $derived<LessonApp[]>(
    authorApps.length > 0 ? authorApps : taskApp ? [taskApp] : [],
  );
  const lessonApps = $derived<LessonApp[]>(inPractice ? ownApps : []);
  /**
   * "Показать экран учителю" (S1.14, ADR-039): in a browser on a computer, over HTTPS, while the
   * practice is held in a real program — in the lesson's own screens the teacher sees it all anyway.
   */
  const offerScreen = $derived(
    inPractice &&
      !ended &&
      platform.role !== 'student' &&
      (authorApps.length > 0 || !!task) &&
      canShareScreen(),
  );
  /** The program opens the practice's file from the lesson's working folder (H15). */
  function launch(app: AppId): void {
    hostSend(
      app === taskApp && task
        ? { type: 'launch', app, file: task.fileName }
        : { type: 'launch', app },
    );
  }
  const allowedApps = $derived<AppId[]>(
    (
      (me ? session?.apps.byParticipant[me.id] : undefined) ??
      session?.apps.all ??
      lessonApps
    ).filter((a) =>
      isRoomAppId(a)
        ? !!session?.apps.room.some((r) => r.id === a)
        : !session?.apps.allowed || session.apps.allowed.includes(a),
    ),
  );
  const tiles = $derived(allowedApps.filter((a) => installed.includes(a)));
  /**
   * "Мои программы" (STAGE10 S7): the same programs with those that open later, from the waiting
   * room on. In a browser it is a list: only the classroom app opens programs.
   */
  const programs = $derived(
    myPrograms({
      lesson: ownApps,
      inPractice,
      given: (me ? session?.apps.byParticipant[me.id] : undefined) ?? session?.apps.all ?? null,
      allowed: session?.apps.allowed ?? null,
      room: session?.apps.room ?? [],
      installed: platform.role === 'student' ? installed : null,
    }),
  );
  let programsOpen = $state(false);
  /**
   * Sites of the lesson (stage 13, L5): the training mail, the training internet. For the practice,
   * like its programs, and any time on the child's own screen; once opened they stay loaded.
   */
  const sites = $derived(
    inPractice || free ? (bundle?.lesson.files ?? []).filter((f) => f.kind === 'page') : [],
  );
  /** Files of the lesson that cannot be in "Мои работы": folders in one archive. */
  const archives = $derived(
    (bundle?.lesson.files ?? []).filter(
      (f) => f.kind === 'file' && f.for === 'all' && !normalizeFileName(f.name).ok,
    ),
  );
  let siteOpen = $state<string | null>(null);
  let sitesSeen = $state<string[]>([]);
  function toggleSite(url: string): void {
    siteOpen = siteOpen === url ? null : url;
    if (!sitesSeen.includes(url)) sitesSeen = [...sitesSeen, url];
    programsOpen = false;
    filesOpen = false;
  }
  /**
   * The warm-up of the waiting room (STAGE10 S8): opened by the child, closed with the room — a
   * lesson put aside and taken up again starts with the card, not with the game.
   */
  let warmupOpen = $state(false);
  let grade = $state<number | null>(null);
  $effect(() => {
    if (!session?.lobby) warmupOpen = false;
  });

  /**
   * The live quiz (S1.12). While it is on, it is the whole screen: the lesson waits, and the child
   * has four big buttons and nothing else to think about.
   */
  const quiz = $derived(session?.quiz ?? null);
  const question = $derived(
    quiz && bundle?.quiz ? (bundle.quiz.questions[quiz.questionIndex] ?? null) : null,
  );
  const myAnswer = $derived(me && quiz ? (quiz.answers[me.id] ?? null) : null);
  const myScore = $derived(me && quiz ? (quiz.scores[me.id] ?? 0) : 0);

  // A new question is read aloud once, the way the trainer reads its tasks.
  let spokenQuestion = $state(-1);
  $effect(() => {
    if (!question || !quiz || quiz.phase !== 'question') return;
    if (spokenQuestion === quiz.questionIndex) return;
    spokenQuestion = quiz.questionIndex;
    speak(question.say);
  });

  function optionState(i: number): 'idle' | 'chosen' | 'correct' | 'wrong' | 'dim' {
    if (!quiz || !question) return 'idle';
    if (quiz.phase === 'question') return myAnswer?.optionIndex === i ? 'chosen' : 'idle';
    if (i === question.correct) return 'correct';
    return myAnswer?.optionIndex === i ? 'wrong' : 'dim';
  }

  /** In free mode a student walks through the screens of the current stage only (S1.9). */
  const range = $derived.by(() => {
    if (!session || !bundle || session.mode !== 'free') return null;
    const key = bundle.lesson.stages[session.stage.index]?.key;
    return stageScreenRange(
      bundle.lesson.screens.map((screen) => screen.stage),
      key,
    );
  });

  /**
   * Required tasks still holding this child (STAGE10 S5): the server keeps the same rule. Left out:
   * steps marked done, tasks tried three times, and everything once the teacher let the child go.
   */
  const requiredScreens = $derived(
    bundle
      ? boardTasks(bundle.lesson.screens, null)
          .filter((task) => !task.extra)
          .map((task) => task.screen)
      : [],
  );
  const holdAt = $derived.by((): number[] => {
    if (!session || !bundle || !me || session.mode !== 'free') return [];
    if (me.released === bundle.lesson.stages[session.stage.index]?.key) return [];
    return requiredScreens.filter(
      (s) => !me.steps.includes(s) && (me.misses[String(s)] ?? 0) < MISSES_TO_PASS,
    );
  });

  /** "Open this screen for everybody" (W6): in free mode the child is taken there, once per press. */
  let lastGoto = 0;
  $effect(() => {
    const g = store?.goto;
    if (!g || g.n === lastGoto) return;
    lastGoto = g.n;
    if (session?.mode === 'free') index = g.index;
  });

  // In presentation mode the teacher drives the screen; in free mode the student keeps their own place.
  $effect(() => {
    if (session && session.mode === 'presentation') index = session.screenIndex;
  });
  /**
   * Coming back into a lesson in free mode — the page was opened again, or the lesson was put aside
   * and goes on (stage 9, L1) — the child is where they were, not on the first screen.
   */
  let placed = false;
  $effect(() => {
    if (placed || !session || !me) return;
    placed = true;
    if (session.mode === 'free') index = me.screenIndex;
  });

  /** The child's strip under the lesson (ADR-027): the name, the stage, the practice task beside. */
  const myName = $derived(me ? me.name || t('student.numberShort', { number: me.number }) : '');
  const stageName = $derived.by(() => {
    const title = session && bundle ? bundle.lesson.stages[session.stage.index]?.title : undefined;
    return title ? capitalize(title) : null;
  });
  const taskShown = $derived(inPractice && !!task && !lock && !resting && !quiz && !fullscreenDemo);
  /**
   * The tasks of the stage and which of them this child did (stage 9, L4): steps they marked, typing
   * tasks and trainer levels the lesson checked. Null on a stage without tasks.
   */
  const myTasks = $derived.by(() => {
    if (!session || !bundle || !me) return null;
    const screens = bundle.lesson.screens;
    const tasks = boardTasks(
      screens,
      stageScreenRange(
        screens.map((screen) => screen.stage),
        bundle.lesson.stages[session.stage.index]?.key,
      ),
    );
    if (tasks.length === 0) return null;
    const piece = (task: (typeof tasks)[number]) => ({
      screen: task.screen,
      done:
        task.kind === 'step'
          ? me.steps.includes(task.screen)
          : me.doneScreens.includes(task.screen),
    });
    return {
      required: tasks.filter((task) => !task.extra).map(piece),
      extra: tasks.filter((task) => task.extra).map(piece),
    };
  });

  /** The classroom app's window already covers the screen (stage 3): nothing to press there. */
  const inClassroomApp = platform.role === 'student';

  /**
   * "Мои работы" in a browser lesson (H12): the child's folder over the lesson page. Not in the
   * classroom app: a file dialog there would show the computer's disks; the classroom has its own
   * work folder (H15).
   */
  let filesOpen = $state(false);
  const filesToken = $derived(readParticipantToken(sessionId));

  function start(): void {
    started = true;
    const root = document.documentElement;
    if (!inClassroomApp && root.requestFullscreen) {
      root.requestFullscreen().catch(() => undefined);
    }
    store?.connect();
  }

  function report(): void {
    store?.visibility(document.hidden, inClassroomApp || !!document.fullscreenElement);
  }

  onMount(() => {
    const id = sessionId;
    const s = new SessionStore(id, 'student');
    store = s;
    void (async () => {
      try {
        const info = await api.joinSession(id);
        if (info.status === 'ended') {
          endedBefore = true;
          return;
        }
        if (info.status === 'postponed') {
          postponedBefore = true;
          return;
        }
        if (!readParticipantToken(id)) {
          // No token in this tab: the student has not entered the personal code yet (S1.7).
          router.navigate(`/join?code=${encodeURIComponent(info.joinCode ?? '')}`, {
            replace: true,
          });
          return;
        }
        grade = info.grade;
        bundle = await loadLessonBundle(info.lessonId);
        if (inClassroomApp) start();
      } catch (e) {
        error =
          e instanceof ApiError && e.status === 404 ? t('common.notFound') : t('common.error');
      }
    })();
    const onVisibility = (): void => {
      report();
    };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onVisibility);
      s.disconnect();
    };
  });
</script>

<div class="student">
  {#if error}
    <main class="center"><div class="endcard"><Notice kind="error">{error}</Notice></div></main>
  {:else if kicked}
    <main class="center">
      <section class="endcard">
        <span class="ico" aria-hidden="true"><Icon name="pc" size={40} /></span>
        <h1>{t('student.kicked')}</h1>
        <Button href="/join" size="xl">{t('student.loginAgain')}</Button>
      </section>
    </main>
  {:else if ended}
    <main class="center">
      <section class="endcard">
        <span class="ico sun" aria-hidden="true"><Icon name="star" size={40} /></span>
        <h1 data-ended={postponed ? 'postponed' : 'ended'}>
          {postponed ? t('student.postponed') : t('student.ended')}
        </h1>
        {#if postponed}<p class="muted">{t('student.postponed.text')}</p>{/if}
        {#if me && me.stars > 0}
          <p class="muted">{t('student.endedStars', { count: me.stars })}</p>
        {/if}
        {#if !postponed && moodToken}
          <!-- "Как тебе урок?" (stage 9, L5): one press, while the lesson's token still lives. -->
          <MoodAsk {sessionId} token={moodToken} onAnswer={() => (moodGiven = true)} />
        {/if}
        <Button href="/join" size="xl">{t('common.home')}</Button>
      </section>
    </main>
  {:else if !bundle}
    <main class="center" aria-busy="true">{t('common.loading')}</main>
  {:else if !started}
    <main class="center">
      <section class="endcard">
        <Brand />
        <h1>{bundle.lesson.title}</h1>
        <p class="muted">{t('student.startHint')}</p>
        <Button size="xl" onclick={start}>
          <Icon name="play" />
          {t('student.start')}
        </Button>
      </section>
    </main>
  {:else if session?.lobby && !lock}
    <!-- The waiting room (stage 9, L7): the child is in; the lesson opens when the teacher starts it. -->
    <main class="center" data-lobby-wait>
      {#if warmupOpen}
        <!-- The warm-up (STAGE10 S8): loaded when asked for, gone the moment the lesson starts. -->
        {#await import('./student/Warmup.svelte') then { default: Warmup }}
          <Warmup {grade} onClose={() => (warmupOpen = false)} />
        {/await}
      {:else}
        <section class="endcard">
          <Brand />
          <h1>{t('lobby.child.title')}</h1>
          <p class="muted">
            {myName ? t('lobby.child.name', { name: myName }) : ''}
            {t('lobby.child.text')}
          </p>
          <p class="muted" data-lobby-here>
            {t('lobby.child.here', {
              n: (store?.participants ?? []).filter((p) => p.online).length,
            })}
          </p>
          <div class="warm">
            <Button size="lg" data-warmup-open onclick={() => (warmupOpen = true)}>
              <Icon name="target" size={20} />{t('warmup.open')}
            </Button>
            <span class="muted">{t('warmup.hint')}</span>
          </div>
        </section>
        {#if programs.length > 0}
          <!-- "Мои программы" (STAGE10 S7): what this lesson will open, seen before it starts. -->
          <section class="lobbyprograms" data-lobby-programs>
            <h2>{t('programs.title')}</h2>
            <p class="muted">{t(inClassroomApp ? 'programs.text' : 'programs.browser')}</p>
            <MyPrograms {programs} room={session?.apps.room} onOpen={launch} />
          </section>
        {/if}
      {/if}
    </main>
  {:else}
    <div class="play">
      {#if store?.message && !lock}
        <!-- The teacher's message (W6), a strip over the lesson rather than a window on it. A link
             opens in a browser; the classroom app opens no sites. -->
        <div class="message" role="alert" data-message>
          <span class="mico" aria-hidden="true"><Icon name="flag" size={24} /></span>
          <div class="mtext">
            <p>{store.message.text}</p>
            {#if store.message.url}
              {#if inClassroomApp}
                <p class="link">{store.message.url}</p>
                <p class="small">{t('student.message.noSites')}</p>
              {:else}
                <a href={store.message.url} target="_blank" rel="noopener noreferrer">
                  {t('student.message.open')} ↗
                </a>
              {/if}
            {/if}
          </div>
          <Button size="lg" variant="secondary" onclick={() => store && (store.message = null)}>
            {t('common.close')}
          </Button>
        </div>
      {/if}

      {#if offerScreen && store}
        <!-- The child's screen from a browser (S1.14): asked for, shown and stopped by the child. It
             stays mounted under "Attention!" and the rest, or the showing would break off. -->
        {#await import('./student/ShareScreen.svelte') then { default: ShareScreen }}
          <ShareScreen {store} {sessionId} />
        {/await}
      {/if}

      <div class="main" class:withtask={taskShown}>
        <div class="lessoncard">
          {#if quiz && question}
            <!-- The live quiz (S1.12) owns the card while it runs: four big buttons and nothing else. -->
            <section class="quiz">
              <header class="qhead">
                <span class="qnum">
                  {t('quiz.question', { n: quiz.questionIndex + 1, total: quiz.questionCount })}
                </span>
                {#if quiz.phase === 'question' && !myAnswer}
                  <button type="button" class="say" onclick={() => speak(question.say)}>
                    🔊 {t('quiz.repeat')}
                  </button>
                {/if}
              </header>
              <h1 class="qtext">{question.text}</h1>
              <div class="opts" class:two={question.options.length <= 2}>
                {#each question.options as option, i (i)}
                  <QuizOption
                    {option}
                    index={i}
                    pics={bundle.pics}
                    big
                    state={optionState(i)}
                    onclick={quiz.phase === 'question' && !myAnswer
                      ? () => store?.answerQuiz(quiz.questionIndex, i)
                      : undefined}
                  />
                {/each}
              </div>
              <div class="qfoot" aria-live="polite">
                {#if quiz.phase === 'question'}
                  {#if myAnswer}<span class="said">{t('quiz.accepted')}</span>{/if}
                {:else if myAnswer && myAnswer.optionIndex === question.correct}
                  <span class="said ok">{t('quiz.correct', { points: myAnswer.points })}</span>
                {:else if myAnswer}
                  <span class="said no">
                    {t('quiz.wrong', { letter: QUIZ_OPTION_LETTERS[question.correct] ?? '' })}
                  </span>
                {:else}
                  <!-- Не ответил вовсе — упрекать не за что, просто показываем верный. -->
                  <span class="said">
                    {t('quiz.rightIs', { letter: QUIZ_OPTION_LETTERS[question.correct] ?? '' })}
                  </span>
                {/if}
              </div>
            </section>
          {:else}
            <LessonPlayer
              lesson={bundle.lesson}
              course={bundle.course}
              pics={bundle.pics}
              bind:index
              header={false}
              navigation={free ? 'free' : 'locked'}
              {range}
              frozen={!!lock || resting || !!shownToAll}
              doneScreens={me?.doneScreens ?? []}
              stars={me?.stars ?? 0}
              {holdAt}
              onNavigate={(i: number) => store?.setScreen(i)}
              onScreenDone={(i: number, stars: number) => store?.screenDone(i, stars)}
              onMiss={(i: number) => store?.screenMiss(i)}
              seed={me?.number ?? 0}
              keepKey={me ? `${sessionId}:${me.id}` : ''}
              misses={me?.misses ?? {}}
              polled={me?.polled ?? []}
              pollShown={session?.pollShown ?? null}
              onPoll={(i: number, value: PollValue) => store?.pollAnswer(i, value)}
              pointer={free ? undefined : (store?.pointer ?? null)}
            />
          {/if}
          {#if shownToAll && !lock && !resting}
            <!-- The teacher shows how a task is done (STAGE10 S6). It lies over the child's own
                 screen, which stays as it was underneath and is back when the showing ends. -->
            <div class="showing" data-task-shown={shownToAll.index}>
              <p class="showhead" role="status">
                <Icon name="screen" size={18} /><b>{t('show.child')}</b>
                <span>{t('show.child.text')}</span>
              </p>
              <div class="showbody">
                <ShownTask {bundle} show={shownToAll} pointer={store?.pointer ?? null} />
              </div>
            </div>
          {/if}
        </div>
        {#if taskShown && task}
          <div class="task">
            <PracticeCard
              {task}
              check={me?.check ?? null}
              classroom={inClassroomApp}
              access={!inClassroomApp && filesToken
                ? { kind: 'lesson', sessionId, token: filesToken }
                : null}
              onOpen={() => taskApp && launch(taskApp)}
            />
          </div>
        {/if}
        {#each sites.filter((s) => sitesSeen.includes(s.url)) as site (site.url)}
          <LessonPage
            page={site}
            over="box"
            open={siteOpen === site.url && !lock && !resting && !quiz && !shownToAll}
            onClose={() => (siteOpen = null)}
          />
        {/each}
        {#if programsOpen && !lock}
          <!-- "Мои программы" (STAGE10 S7): over the lesson because the child opened it. -->
          <div class="filesover" role="dialog" aria-label={t('programs.title')} data-programs-panel>
            <div class="fhead">
              <h2>{t('programs.title')}</h2>
              <Button variant="secondary" size="lg" onclick={() => (programsOpen = false)}>
                {t('common.close')}
              </Button>
            </div>
            <div class="programsbody">
              <p class="muted">{t(inClassroomApp ? 'programs.text' : 'programs.browser')}</p>
              <MyPrograms
                {programs}
                room={session?.apps.room}
                onOpen={(app: AppId) => {
                  programsOpen = false;
                  launch(app);
                }}
              />
            </div>
          </div>
        {/if}
        {#if filesOpen && filesToken && !lock}
          <!-- "Мои работы" (H12): over the lesson because the child opened it; the strip stays. -->
          <div class="filesover" role="dialog" aria-label={t('files.title')}>
            <div class="fhead">
              <h2>{t('files.title')}</h2>
              <Button variant="secondary" size="lg" onclick={() => (filesOpen = false)}>
                {t('common.close')}
              </Button>
            </div>
            {#if archives.length > 0}
              <div class="programsbody">
                <LessonFiles files={archives} onPage={() => {}} />
              </div>
            {/if}
            <FilesPanel access={{ kind: 'lesson', sessionId, token: filesToken }} />
          </div>
        {/if}
      </div>

      {#if myTasks && !lock && !resting && !quiz && !fullscreenDemo}
        <!-- The child's own progress through the stage's tasks (stage 9, L4). -->
        <TaskProgress required={myTasks.required} extra={myTasks.extra} here={index} />
      {/if}
      <LessonBar
        name={myName}
        stage={stageName}
        {index}
        count={bundle.lesson.screens.length}
        stars={me?.stars ?? 0}
        score={quiz ? myScore : null}
        reconnecting={store?.status !== 'open'}
        {filmed}
      >
        {#snippet timer()}
          {#if session && bundle}
            <StageTimer
              {session}
              stages={bundle.lesson.stages}
              now={() => store?.now() ?? Date.now()}
              compact
            />
          {/if}
        {/snippet}
        {#if !lock && !resting && !quiz}
          {#if inClassroomApp}
            <!-- Program tiles (CLAUDE.md §4.2; H15): the real program is the loudest button (H6). -->
            {#each tiles as app (app)}
              <button type="button" class="paint go" data-app={app} onclick={() => launch(app)}>
                <Icon name="screen" size={20} />
                {paintRunning
                  ? t('student.app.back', { app: appName(app, session?.apps.room) })
                  : t('student.app.open', { app: appName(app, session?.apps.room) })}
              </button>
            {/each}
            {#if lastSaved}<span class="note saved">{t('student.saved', { name: lastSaved })}</span
              >{/if}
          {/if}
          {#if step}
            <!-- A step of the Paint practice (S1.11): the child tells the teacher it is done. -->
            <button
              type="button"
              class="did"
              class:go={!stepDone}
              class:on={stepDone}
              onclick={() => store?.stepDone(index, !stepDone)}
            >
              <Icon name={stepDone ? 'check' : 'forward'} size={20} />
              {stepDone ? t('step.done') : t('step.do')}
            </button>
            <button
              type="button"
              class="help"
              class:sun={!me?.hand}
              class:up={me?.hand}
              onclick={() => store?.hand(!me?.hand)}
            >
              <Icon name="hand" size={20} />
              {me?.hand ? t('step.helpCalled') : t('step.help')}
            </button>
          {/if}
        {/if}
        {#if !lock && !resting && !quiz}
          {#each sites as site (site.url)}
            <button
              type="button"
              class="filesbtn"
              aria-expanded={siteOpen === site.url}
              data-site={site.url}
              onclick={() => toggleSite(site.url)}
            >
              <Icon name="screen" size={20} />
              {site.name}
            </button>
          {/each}
        {/if}
        {#if programs.length > 0 && !quiz}
          <!-- "Мои программы" (S7): on every stage, beside "Мои работы". -->
          <button
            type="button"
            class="programsbtn"
            aria-expanded={programsOpen}
            aria-label={t('programs.title')}
            title={t('programs.title')}
            data-my-programs-open
            onclick={() => {
              programsOpen = !programsOpen;
              filesOpen = false;
              siteOpen = null;
            }}
          >
            <Icon name="programs" size={20} />
            <span class="lbl">{t('programs.title')}</span>
          </button>
        {/if}
        {#if !inClassroomApp && filesToken && !quiz}
          <button
            type="button"
            class="filesbtn"
            aria-expanded={filesOpen}
            onclick={() => {
              filesOpen = !filesOpen;
              siteOpen = null;
            }}
          >
            <Icon name="folder" size={20} />
            {t('files.title')}
          </button>
        {/if}
        {#if !step && !quiz}
          <!-- On a step the child has "Помогите" instead; one hand is enough. -->
          <button
            type="button"
            class="hand"
            class:sun={!me?.hand}
            class:up={me?.hand}
            onclick={() => store?.hand(!me?.hand)}
          >
            <Icon name="hand" size={20} />
            {me?.hand ? t('student.handDown') : t('student.hand')}
          </button>
        {/if}
      </LessonBar>

      {#if resting}
        <RestScreen />
      {/if}
      {#if watching && store && demo && !lock}
        {#await import('../lib/ui/ScreenView.svelte') then { default: ScreenView }}
          <div
            class="demo"
            class:full={demo.mode === 'fullscreen'}
            role="img"
            aria-label={t('share.watching')}
          >
            <ScreenView {store} {demo} />
          </div>
        {/await}
      {/if}
      {#if lock}
        <div class="lock" role="alert">
          <span class="lockicon" aria-hidden="true"><Icon name="lock" size={56} /></span>
          <div class="lock-text">{lock.text || t('student.lockDefault')}</div>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .student {
    height: 100vh;
    background: var(--c-bg);
  }
  .center {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-4);
    padding: var(--space-4);
    text-align: center;
  }
  /* The start, the end and "logged in elsewhere": one friendly card in the middle. */
  .endcard {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    width: min(100%, 560px);
    padding: var(--space-7) var(--space-6);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .endcard h1 {
    margin: 0;
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
    text-wrap: balance;
  }
  .ico {
    display: grid;
    place-items: center;
    width: 88px;
    height: 88px;
    border-radius: 50%;
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .ico.sun {
    background: var(--c-sun);
    color: var(--c-on-sun);
  }
  .muted {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-lg);
  }

  /* The lesson: the message strip, the lesson card (and the task beside it), the child's strip. */
  .play {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .main {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    gap: var(--space-4);
    padding: var(--space-4) var(--space-5);
  }
  .showing {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    background: var(--c-surface);
  }
  .showhead {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-2) var(--space-4);
    background: var(--c-sun-soft);
    color: var(--c-text);
  }
  .showhead span {
    color: var(--c-muted);
  }
  .showbody {
    position: relative;
    min-height: 0;
  }
  .lessoncard {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
    overflow: hidden;
  }
  /* A long slide of the author's (sized by the window) scrolls inside the card instead of being
     cut off; its look stays the author's (ADR-010 §4). "safe" keeps the top of a too-tall slide in
     view: a row slide centres vertically with align-items, a column one with justify-content. */
  .lessoncard :global(.slide) {
    overflow-y: auto;
    align-items: safe center;
    justify-content: safe center;
  }
  /* The practice's task (H16) beside the lesson, not on it. */
  .task {
    flex: 0 0 340px;
    min-height: 0;
    overflow: auto;
  }

  .message {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin: var(--space-4) var(--space-5) 0;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-sun);
    border-radius: var(--radius-lg);
    background: var(--c-sun-soft);
    color: var(--c-dark);
    font-size: var(--text-lg);
  }
  .mico {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--c-sun);
    color: var(--c-on-sun);
  }
  .mtext {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: var(--space-1);
  }
  .mtext p {
    margin: 0;
    white-space: pre-wrap;
    font-weight: 600;
  }
  .mtext a {
    color: var(--c-link);
    font-weight: 700;
  }
  .mtext .link {
    font-family: monospace;
    word-break: break-all;
  }
  .mtext .small {
    font-size: var(--text-sm);
    font-weight: 400;
    color: var(--c-text);
  }

  /* The quiz in the lesson card: the question on top, four big buttons under the thumb. */
  .quiz {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-5);
    overflow: auto;
  }
  .qhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    flex-wrap: wrap;
  }
  .qnum {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-weight: 700;
  }
  .qtext {
    margin: 0;
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
    text-wrap: balance;
  }
  .opts {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    min-height: 0;
  }
  .opts.two {
    grid-template-rows: 1fr;
  }
  .qfoot {
    min-height: var(--control);
    display: flex;
    align-items: center;
  }
  .say {
    min-height: var(--tap);
    padding: 0 var(--space-4);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--depth-plain);
    font: inherit;
    font-weight: 700;
    font-size: var(--text-lg);
    color: var(--c-dark);
    cursor: pointer;
  }
  .said {
    font-size: var(--text-xl);
    font-weight: 800;
    color: var(--c-dark);
  }
  .said.ok {
    color: var(--c-ok);
  }
  .said.no {
    color: var(--c-danger);
  }

  /* The buttons in the child's strip whose look depends on the moment. */
  .did.on {
    border-color: var(--c-ok);
    background: var(--c-ok);
    color: var(--c-on-accent);
  }
  .hand.up,
  .help.up {
    border-color: var(--c-sun);
    color: var(--c-sun);
  }

  .filesover {
    position: absolute;
    inset: 0;
    z-index: 20;
    overflow: auto;
    padding: var(--space-4) var(--space-5);
    background: var(--c-bg);
  }
  .fhead {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    max-width: 760px;
    margin: 0 auto var(--space-3);
  }
  .fhead h2 {
    margin: 0;
  }
  .filesover :global(.files) {
    max-width: 760px;
    margin: 0 auto;
  }
  /* A phone has no room for a third worded button in the bar: "Мои программы" is its icon there. */
  @media (max-width: 480px) {
    :global(.acts) button.programsbtn {
      flex: 0 0 auto;
    }
    .programsbtn .lbl {
      display: none;
    }
  }
  .programsbody {
    display: grid;
    gap: var(--space-3);
    max-width: 760px;
    margin: 0 auto;
  }
  .programsbody .muted {
    margin: 0;
  }
  /* "Разминка" in the waiting room's card (S8): the button and a line of what it is. */
  .warm {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
  }
  /* "Мои программы" in the waiting room (S7): under the card, the same width. */
  .lobbyprograms {
    display: grid;
    gap: var(--space-2);
    width: min(100%, 560px);
    text-align: left;
  }
  .lobbyprograms h2 {
    margin: 0;
    font-size: var(--text-lg);
  }
  .lobbyprograms .muted {
    margin: 0;
  }
  /* The folder's own buttons are the teacher's size elsewhere; a child's finger needs 56 px. */
  .filesover :global(.btn) {
    min-height: var(--control-lg);
  }

  /* A screen broadcast (H14): "В окне" is a panel in the corner, by design (CLAUDE.md §4.4). */
  .demo {
    position: fixed;
    z-index: 25;
    background: var(--c-screen);
    border-radius: var(--radius-lg);
    overflow: hidden;
    box-shadow: var(--shadow-lg);
    right: var(--space-3);
    bottom: 96px;
    width: min(48vw, 640px);
    height: min(27vw, 360px);
  }
  .demo.full {
    inset: 0;
    width: auto;
    height: auto;
    border-radius: 0;
  }
  /* The app shrank the window into a corner over a program: the picture is all it shows. */
  @media (max-width: 560px) {
    .demo {
      inset: 0;
      width: auto;
      height: auto;
      border-radius: 0;
    }
  }

  /* "Внимание!" (CLAUDE.md §4.5): the whole screen, nothing to press. */
  .lock {
    position: fixed;
    inset: 0;
    z-index: 70;
    background: var(--c-forest);
    color: var(--c-on-forest);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-6);
    padding: var(--space-6);
    text-align: center;
  }
  .lockicon {
    display: grid;
    place-items: center;
    width: 128px;
    height: 128px;
    border-radius: 50%;
    background: var(--c-sun);
    color: var(--c-on-sun);
  }
  .lock-text {
    max-width: 22ch;
    font-size: clamp(32px, 6vw, 64px);
    font-weight: 800;
    line-height: 1.15;
    text-wrap: balance;
  }

  @media (max-width: 860px) {
    .main {
      flex-direction: column;
      padding: var(--space-3);
      gap: var(--space-3);
    }
    .task {
      flex: 0 1 auto;
      max-height: 40vh;
    }
    .message {
      margin: var(--space-3) var(--space-3) 0;
      flex-wrap: wrap;
    }
    .quiz {
      padding: var(--space-3);
    }
    .qtext {
      font-size: var(--text-xl);
    }
    .filesover {
      padding: var(--space-3);
    }
  }
</style>
