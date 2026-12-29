<script lang="ts">
  import {
    boardTasks,
    comparePcNames,
    DEMO_CLASS_ID,
    LESSON_APPS,
    practiceBoard,
    stageScreenRange,
    type LessonApp,
    type LessonFile,
    type LessonPrep,
    type SessionSummary,
  } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.js';
  import { loadLessonBundle, type LessonBundle } from '../../lib/content.js';
  import { t } from '../../lib/i18n/index.svelte.js';
  import { clickerKey, turnsSlide, type ClickerKey } from '../../lib/keys.js';
  import { hostSend, onHostEvent, platform } from '../../lib/platform.js';
  import { router, type PageProps } from '../../lib/router.svelte.js';
  import { me } from '../../lib/stores/me.svelte.js';
  import { SessionStore } from '../../lib/stores/session.svelte.js';
  import Button from '../../lib/ui/Button.svelte';
  import { dialogs } from '../../lib/ui/dialogs.svelte.js';
  import EmptyState from '../../lib/ui/EmptyState.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import LessonFiles from '../../lib/ui/LessonFiles.svelte';
  import LessonPage from '../../lib/ui/LessonPage.svelte';
  import { Pointing } from '../../lib/ui/pointing.svelte.js';
  import Notice from '../../lib/ui/Notice.svelte';
  import QuizOption from '../../lib/ui/QuizOption.svelte';
  import { resumeError } from '../../lib/start-lesson.js';
  import { LessonNotes } from '../../lib/stores/notes.svelte.js';
  import ScenarioHtml from '../../lib/ui/ScenarioHtml.svelte';
  import ScreenNote from '../../lib/ui/ScreenNote.svelte';
  import type { MenuItem } from '../../lib/ui/types.js';
  import LessonPlayer from '../../player/LessonPlayer.svelte';
  import ClassPanel from './session/ClassPanel.svelte';
  import { capitalize } from './session/names.js';
  import LobbyBoard from './session/LobbyBoard.svelte';
  import PollAnswers from './session/PollAnswers.svelte';
  import PracticeBoard from './session/PracticeBoard.svelte';
  import TaskShow from './session/TaskShow.svelte';
  import ScreensGrid from './session/ScreensGrid.svelte';
  import StudentDialog from './session/StudentDialog.svelte';
  import StudentCode from './session/StudentCode.svelte';
  import type { CodedStudent } from './session/coded-student.js';
  import TopBar from './session/TopBar.svelte';

  /**
   * The lesson at the teacher's desk (STAGE7 R5, the "Урок" boards of the canvas). A dark band on
   * top — the lesson, its stages, the time; on the left either the lesson itself (the slide the class
   * sees, the stage's scenario, the quiz) or the screens of the class; on the right "Внимание!", what
   * the children see and the class at a glance.
   */
  let { params }: PageProps = $props();
  const sessionId = $derived(params['id'] ?? '');

  let summary = $state<SessionSummary | null>(null);
  let bundle = $state<LessonBundle | null>(null);
  let prep = $state<LessonPrep | null>(null);
  /** The class list with each child's code (the code window, author 2026-12-18). */
  let roster = $state<CodedStudent[] | null>(null);
  /** Whose code is open over the lesson; null — none. */
  let codeOf = $state<CodedStudent | null>(null);
  const showCode = (studentId: string) => {
    codeOf = roster?.find((r) => r.id === studentId) ?? null;
  };
  let error = $state<string | null>(null);
  let store = $state<SessionStore | null>(null);
  let selected = $state<string[]>([]);
  let lockText = $state('');
  let index = $state(0);
  let zoomed = $state<string | null>(null);
  let scenarioOpen = $state(false);
  /** The list of the lesson's files, and the lesson's site the teacher has open (stage 13, L5). */
  let filesOpen = $state(false);
  let site = $state<LessonFile | null>(null);
  /** The teacher's own notes to this lesson's screens (stage 9, L3). */
  let notes = $state<LessonNotes | null>(null);

  const session = $derived(store?.state ?? null);
  const participants = $derived(store?.participants ?? []);
  const inClassroom = $derived(participants.filter((p) => !!p.pc).length);
  const lockWords = $derived(lockText.trim() || t('session.lock.text'));
  const className = $derived(me.value?.classes.find((c) => c.id === summary?.classId)?.name ?? '');

  /**
   * Tiles in register order, or the way the class sits (H8): by classroom computer, the room's own
   * numbering, children in a browser last. The choice is the teacher's habit, kept on this computer.
   */
  const ORDER_KEY = 'sinf.tiles.order';
  let order = $state<'list' | 'seats'>(readOrder());
  function readOrder(): 'list' | 'seats' {
    try {
      return localStorage.getItem(ORDER_KEY) === 'seats' ? 'seats' : 'list';
    } catch {
      return 'list';
    }
  }
  function setOrder(value: 'list' | 'seats'): void {
    order = value;
    try {
      localStorage.setItem(ORDER_KEY, value);
    } catch {
      // private mode: the order lasts for this page only
    }
  }
  const tiles = $derived(
    order === 'seats'
      ? [...participants].sort((a, b) =>
          a.pc && b.pc ? comparePcNames(a.pc, b.pc) : a.pc ? -1 : b.pc ? 1 : a.number - b.number,
        )
      : participants,
  );

  /**
   * Screen broadcast (H14). The teacher's own screen can only be filmed by the teacher's app; the
   * page asks the app to film while "Мой экран" is on — and to stop when it is off.
   */
  const canShareMine = platform.isDesktop && platform.role === 'teacher';
  $effect(() => {
    if (!canShareMine || session?.demo?.source !== 'teacher') return;
    hostSend({ type: 'share', on: true, sessionId });
    return () => hostSend({ type: 'share', on: false, sessionId });
  });

  /** The app's small panel over programs (K5) shows "Attention!" as it is in the lesson. */
  $effect(() => {
    if (!canShareMine || !session) return;
    hostSend({ type: 'attention', on: !!session.lock.all });
  });

  /**
   * The projector (§4.4, K1). In the teacher's app it is a window of its own — on the second screen,
   * or over the whole screen with a small panel — and this page stays; the app says when it is open.
   * In a browser it is a new tab, as before.
   */
  let projectorOpen = $state(false);
  /** The room's computers, as the teacher's app hears them (K6); null in a browser. */
  let computers = $state<{ online: number; known: number } | null>(null);
  function toggleProjector(): void {
    hostSend({ type: 'projector', on: !projectorOpen, sessionId });
  }

  const count = $derived(bundle?.lesson.screens.length ?? 0);
  const next = $derived(bundle?.lesson.screens[(session?.screenIndex ?? 0) + 1]);
  /** The screen the teacher's panel shows now. */
  const shownScreen = $derived(bundle?.lesson.screens[session?.screenIndex ?? 0]);
  const stages = $derived(bundle?.lesson.stages ?? []);
  /**
   * The next screen belongs to another stage: "Next" starts that stage for the whole class (the stage
   * follows the teacher's screen), so the button says so — "Next stage: practice".
   */
  const nextStage = $derived.by(() => {
    const here = bundle?.lesson.screens[session?.screenIndex ?? 0];
    if (!next || !here || next.stage === here.stage) return null;
    return stages.find((stage) => stage.key === next.stage) ?? null;
  });
  const stageIndex = $derived(session?.stage.index ?? 0);
  /** The stage's part of the author's scenario (R4), without the old window over the page. */
  const scenario = $derived(
    prep
      ? (prep.stages.find((s) => s.n === stageIndex + 1) ?? prep.stages[stageIndex] ?? null)
      : null,
  );

  /**
   * The Paint practice of a club lesson (S1.11): which screens are its steps, and from which stage
   * the teacher may start giving stars for the drawing.
   */
  const stepScreens = $derived(
    bundle ? bundle.lesson.screens.flatMap((screen, i) => (screen.kind === 'step' ? [i] : [])) : [],
  );
  const practiceStage = $derived(stages.findIndex((stage) => stage.key === 'practice'));
  /** The class is in a practice held in a real program: children in browsers may show it (S1.14). */
  const programPractice = $derived(
    stages[session?.stage.index ?? 0]?.key === 'practice' &&
      (stepScreens.length > 0 || !!bundle?.practice),
  );
  /** Questions of a teacher's test (W4): how far each child is (PLAN.md 4.4). */
  const questionScreens = $derived(
    bundle
      ? bundle.lesson.screens.flatMap((screen, i) => (screen.kind === 'question' ? [i] : []))
      : [],
  );
  const showStars = $derived(
    stepScreens.length > 0 && practiceStage >= 0 && stageIndex >= practiceStage,
  );

  /** The live quiz (S1.12): it starts with its stage, and these buttons move it along. */
  const quiz = $derived(session?.quiz ?? null);
  const hasQuiz = $derived(!!bundle?.quiz);
  const question = $derived(
    quiz && bundle?.quiz ? (bundle.quiz.questions[quiz.questionIndex] ?? null) : null,
  );
  const onlineCount = $derived(participants.filter((p) => p.online).length);
  const quizStatus = $derived(
    quiz
      ? [
          t('quiz.question', { n: quiz.questionIndex + 1, total: quiz.questionCount }),
          quiz.phase === 'podium'
            ? t('quiz.podium')
            : quiz.phase === 'leaderboard'
              ? t('quiz.leaders')
              : t('quiz.answered', { count: Object.keys(quiz.answers).length, total: onlineCount }),
        ].join(' · ')
      : '',
  );
  /** The practice's program, when the school's list leaves it out (stage 5, A3). */
  const practiceBlocked = $derived.by((): LessonApp | null => {
    const app = bundle?.practice?.app;
    const allowed = session?.apps.allowed;
    if (!app || !allowed || !(LESSON_APPS as readonly string[]).includes(app)) return null;
    return allowed.includes(app as LessonApp) ? null : (app as LessonApp);
  });

  const ended = $derived(session?.status === 'ended' || store?.status === 'ended');

  /**
   * "Урок" or "Экраны класса". The lesson is in front while the class follows the teacher's slide
   * or plays the quiz; the screens, while each child works alone. A choice of the teacher holds
   * until the class changes what it does.
   */
  type View = 'lesson' | 'screens' | 'tasks';
  let choice = $state<{ view: View; mode: string; quiz: boolean } | null>(null);
  const alone = $derived(!quiz && session?.mode === 'free');
  function setView(value: View): void {
    if (session) choice = { view: value, mode: session.mode, quiz: !!quiz };
  }
  /**
   * The tasks of the stage the class is on, and where each child is among them (stage 9, L4): the
   * third view, there only while the stage has tasks.
   */
  const board = $derived.by(() => {
    if (!bundle || !session) return null;
    const screens = bundle.lesson.screens;
    const range = stageScreenRange(
      screens.map((screen) => screen.stage),
      stages[session.stage.index]?.key,
    );
    if (boardTasks(screens, range).length === 0) return null;
    return practiceBoard(screens, range, participants);
  });
  /**
   * The practice (STAGE10 S6): each child goes alone through the stage's tasks. There is nothing
   * for the teacher to page through, so the board of tasks is in front and "Назад / Дальше" are
   * gone; a task is shown from the board, and the practice ends with its own button.
   */
  const practising = $derived(alone && !!board);
  /** The teacher's pointer over the slide (S1.17); it is put away when each child goes alone. */
  const pointing = new Pointing(() => store);
  $effect(() => {
    if (alone && pointing.on) pointing.toggle();
  });
  const usual = $derived<View>(practising ? 'tasks' : alone ? 'screens' : 'lesson');
  const view = $derived<View>(
    choice && session && choice.mode === session.mode && choice.quiz === !!quiz
      ? choice.view
      : usual,
  );
  const shown = $derived<View>(view === 'tasks' && !board ? (alone ? 'screens' : 'lesson') : view);
  /** The stage after this one: "Закончить практику" takes the class there. */
  const stageAfter = $derived(stages[stageIndex + 1] ?? null);
  async function endPractice(): Promise<void> {
    if (!stageAfter) return;
    const sure = await dialogs.confirm({
      title: t('practice.end.title'),
      text: t('practice.end.text', { title: capitalize(stageAfter.title) }),
      confirm: t('practice.end'),
    });
    if (sure) store?.skipStage();
  }
  /** The name of the task being shown, as the board calls it. */
  const shownTask = $derived.by(() => {
    const at = session?.show?.index;
    if (at === undefined || !board) return '';
    const row = [...board.required, ...board.extra].find((r) => r.screen === at);
    if (!row) return '';
    const name =
      row.kind !== 'step'
        ? t('board.task', { n: row.n ?? 0 })
        : row.n === null
          ? t('board.step.free')
          : t('board.step', { n: row.n });
    return row.title ? `${name}. ${row.title}` : name;
  });

  // The teacher's slide follows the shared screen index.
  $effect(() => {
    if (session) index = session.screenIndex;
  });

  function go(delta: number): void {
    if (!session) return;
    store?.setScreen(Math.max(0, Math.min(count - 1, session.screenIndex + delta)));
  }

  /** One child, large, with what the teacher can do for this child alone. */
  function zoom(id: string): void {
    zoomed = id;
  }

  /** A button "на экран" in the scenario opens that screen of the lesson for the class. */
  function openScreen(n: number): void {
    store?.setScreen(Math.max(0, Math.min(count - 1, n)));
  }

  const menu = $derived.by((): MenuItem[] => {
    if (!session || !summary) return [];
    const items: MenuItem[] = [
      { label: t('stage.prev'), icon: 'back', onclick: () => store?.backStage() },
      canShareMine
        ? {
            label: projectorOpen ? t('session.projector.close') : t('session.projector.open'),
            icon: 'screen',
            onclick: toggleProjector,
          }
        : {
            label: t('session.projector'),
            icon: 'screen',
            href: `/present/${summary.id}`,
            newTab: true,
          },
      {
        label: session.demoSpeed > 1 ? t('stage.demoSpeed.stop') : t('stage.demoSpeed.start'),
        icon: 'clock',
        onclick: () => store?.setDemoSpeed(session.demoSpeed > 1 ? 1 : 10),
      },
    ];
    if (summary.classId === DEMO_CLASS_ID) {
      items.push({ label: t('session.demo'), icon: 'student', href: '/teacher/demo' });
    }
    return items;
  });

  /**
   * "Завершить урок" asks which way (stage 9, L1): end it for good, or put it aside — the lesson
   * stops where it is, everybody leaves, and it goes on later from the same screen.
   */
  async function endSession(): Promise<void> {
    const way = await dialogs.choose({
      title: t('teacher.session.confirmEnd'),
      text: t('session.end.choice'),
      options: [
        { id: 'later', label: t('session.later') },
        { id: 'end', label: t('teacher.session.end'), variant: 'danger' },
      ],
    });
    if (way === 'later') {
      try {
        await api.postponeSession(sessionId);
        dialogs.toast(t('session.later.done'));
        router.navigate('/teacher');
      } catch (e) {
        dialogs.toast(e instanceof Error ? e.message : t('common.error'), 'error');
      }
      return;
    }
    if (way !== 'end') return;
    store?.end();
    try {
      await api.endSession(sessionId);
    } catch {
      // the socket command already ended it
    }
    // Right after the lesson the teacher sees how it went (S1.13).
    router.navigate(`/teacher/session/${sessionId}/results`);
  }

  /** A postponed lesson opened by its address goes on from here (L1). */
  async function resumeHere(): Promise<void> {
    try {
      await api.resumeSession(sessionId);
      location.reload();
    } catch (e) {
      dialogs.toast(resumeError(e), 'error');
    }
  }

  /** The arrows turn the class's slide, but never while the teacher types a message (review). */
  function onKey(event: KeyboardEvent): void {
    if (!turnsSlide(event)) return;
    const key = clickerKey(event);
    if (key) onClicker(key);
  }

  /**
   * A clicker's key, from this page or from the projector window (K1): forward and back turn the
   * class's screen (not during the quiz, which runs on its own); the black-screen key is "Attention!".
   */
  function onClicker(key: ClickerKey): void {
    if (key === 'attention') {
      toggleAttention();
      return;
    }
    // In the waiting room the children see no slides: there is nothing to turn yet (L7).
    if (session?.lobby) return;
    if (!quiz) go(key === 'next' ? 1 : -1);
  }

  function toggleAttention(): void {
    if (!store || !session) return;
    if (session.lock.all) store.unlock('all');
    else store.lock('all', lockWords);
  }

  onMount(() => {
    const id = sessionId;
    const s = new SessionStore(id, 'teacher');
    store = s;
    void me.load();
    void (async () => {
      try {
        const res = await api.session(id);
        summary = res.session;
        bundle = await loadLessonBundle(res.session.lessonId);
        if (res.session.status === 'ended') return;
        s.connect();
        // The teacher's own notes to the screens (stage 9, L3).
        notes = new LessonNotes(res.session.lessonId);
        void notes.load();
        if (bundle.lesson.teacherPrep) {
          void api
            .lessonPrep(bundle.lesson.teacherPrep)
            .then((p) => (prep = p))
            .catch(() => undefined);
        }
        // The class list: who has not come in yet (the theory board of the canvas).
        void api
          .classDetails(res.session.classId)
          .then((d) => {
            roster = d.students
              .filter((st) => st.isActive)
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((st) => ({
                id: st.id,
                name: `${st.lastName} ${st.firstName}`,
                codeKind: st.codeKind,
                code: st.code,
              }));
          })
          .catch(() => undefined);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
          return;
        }
        error = e instanceof Error ? e.message : t('common.error');
      }
    })();
    document.addEventListener('keydown', onKey);
    const stopHost = onHostEvent((event) => {
      if (event.type === 'projector') projectorOpen = event.open;
      if (event.type === 'computers') computers = { online: event.online, known: event.known };
      if (event.type === 'key') onClicker(event.key);
      if (event.type === 'stopShare' && session?.demo) store?.demoStop();
    });
    return () => {
      document.removeEventListener('keydown', onKey);
      stopHost();
      // A note typed a moment ago is saved before the page goes.
      notes?.flush();
      // The projector shows this lesson; it goes with the page.
      if (projectorOpen) hostSend({ type: 'projector', on: false, sessionId: id });
      s.disconnect();
    };
  });
</script>

{#snippet quizButtons()}
  {#if quiz?.phase === 'question'}
    <Button variant="secondary" onclick={() => store?.revealQuiz()}>
      {t('quiz.reveal')}
    </Button>
  {/if}
  <Button onclick={() => store?.nextQuiz()}>
    {t('quiz.next')}<Icon name="forward" size={16} />
  </Button>
  <span class="spacer"></span>
  <Button variant="danger-ghost" onclick={() => store?.finishQuiz()}>
    {t('quiz.finish')}
  </Button>
{/snippet}

<div class="screen">
  {#if error}
    <main class="page"><Notice kind="error">{error}</Notice></main>
  {:else if summary?.status === 'postponed' || store?.postponed}
    <!-- Put aside (stage 9, L1): it goes on from here, or ends for good. -->
    <main class="page" data-postponed>
      <EmptyState
        icon="clock"
        level={1}
        title={t('session.postponed.title')}
        text={summary?.lessonTitle ?? ''}
      >
        <Button onclick={() => void resumeHere()} data-resume>{t('session.resume')}</Button>
        <Button variant="ghost" href="/teacher">{t('common.back')}</Button>
      </EmptyState>
    </main>
  {:else if ended || summary?.status === 'ended'}
    <main class="page">
      <EmptyState
        icon="check"
        level={1}
        title={t('teacher.session.ended')}
        text={summary?.lessonTitle ?? ''}
      >
        <Button href={`/teacher/session/${sessionId}/results`}>
          {t('teacher.session.results')}
        </Button>
        <Button variant="ghost" href="/teacher">{t('common.back')}</Button>
      </EmptyState>
    </main>
  {:else if !bundle || !session || !store || !summary}
    <main class="page" aria-busy="true">{t('common.loading')}</main>
  {:else}
    <TopBar
      {store}
      {session}
      {stages}
      title={summary.lessonTitle}
      subtitle={[
        className,
        t('stage.of', { n: stageIndex + 1, total: stages.length }),
        // Always in sight (finding 2026-12-15): phones and browsers come in with it.
        `${t('present.code')} ${summary.joinCode}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      {menu}
      onEnd={() => void endSession()}
    />
    <div class="body">
      <main class="left">
        <div class="viewbar">
          <div class="views" role="tablist" aria-label={t('session.view')}>
            <button
              type="button"
              role="tab"
              aria-selected={shown === 'lesson'}
              data-view="lesson"
              onclick={() => setView('lesson')}
            >
              <Icon name="screen" size={16} />{t('session.view.lesson')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={shown === 'screens'}
              data-view="screens"
              onclick={() => setView('screens')}
            >
              <Icon name="classes" size={16} />{t('session.view.screens')}
              <span class="count">{onlineCount}</span>
            </button>
            {#if board}
              <button
                type="button"
                role="tab"
                aria-selected={shown === 'tasks'}
                data-view="tasks"
                onclick={() => setView('tasks')}
              >
                <Icon name="check" size={16} />{t('session.view.tasks')}
                <span class="count">{board.finished.length}/{board.total}</span>
              </button>
            {/if}
          </div>
          {#if shown === 'screens' && participants.length > 0}
            <div class="selbar">
              <button
                type="button"
                class="link"
                onclick={() => (selected = participants.map((p) => p.id))}
                >{t('session.selectAll')}</button
              >
              {#if selected.length}
                <button type="button" class="link" onclick={() => (selected = [])}
                  >{t('session.clearSelection')}</button
                >
              {/if}
              {#if inClassroom > 0}
                <div class="order" role="group" aria-label={t('session.order')}>
                  <button
                    type="button"
                    aria-pressed={order === 'list'}
                    onclick={() => setOrder('list')}>{t('session.order.list')}</button
                  >
                  <button
                    type="button"
                    aria-pressed={order === 'seats'}
                    onclick={() => setOrder('seats')}>{t('session.order.seats')}</button
                  >
                </div>
              {/if}
            </div>
          {/if}
        </div>

        {#if session.lobby}
          <!-- The waiting room (stage 9, L7): who is in, and "Начать урок". -->
          <div class="scroll" role="tabpanel" aria-label={t('lobby.title')}>
            <LobbyBoard
              {participants}
              {roster}
              resumed={session.stage.startedAt !== session.stage.pausedAt}
              onStart={() => store?.startLesson()}
              onCode={showCode}
            />
          </div>
        {:else if shown === 'tasks' && board}
          <div class="scroll" role="tabpanel" aria-label={t('session.view.tasks')}>
            <PracticeBoard
              {board}
              {participants}
              onOpen={zoom}
              onReleaseAll={() => store?.release('all')}
              onShow={(screen: number) => store?.showStart(screen, 'projector')}
              onEnd={practising && stageAfter ? endPractice : null}
            />
          </div>
        {:else if shown === 'screens'}
          <div class="scroll" role="tabpanel" aria-label={t('session.view.screens')}>
            {#if quiz}
              <!-- The quiz goes on while the teacher watches the screens: its buttons stay at hand. -->
              <section class="card quizbar" data-quiz-bar>
                <p class="qnum">{quizStatus}</p>
                {@render quizButtons()}
              </section>
            {/if}
            <ScreensGrid
              {store}
              {session}
              {tiles}
              bind:selected
              {stepScreens}
              {questionScreens}
              {showStars}
              screensOffered={programPractice}
              lockText={lockWords}
              onZoom={zoom}
            />
            <p class="hint">{t('session.tiles.hint')}</p>
          </div>
        {:else}
          <div class="scroll" role="tabpanel" aria-label={t('session.view.lesson')}>
            {#if quiz && question && bundle.quiz}
              <!-- The live quiz (S1.12): what the projector shows, and the buttons that move it. -->
              <section class="card quiz" data-quiz-panel>
                <p class="qnum">{quizStatus}</p>
                <h2 class="qtext">{question.text}</h2>
                <div class="qopts">
                  {#each question.options as option, i (i)}
                    <QuizOption
                      {option}
                      index={i}
                      pics={bundle.pics}
                      state={quiz.phase === 'question'
                        ? 'idle'
                        : i === question.correct
                          ? 'correct'
                          : 'dim'}
                    />
                  {/each}
                </div>
                <div class="bar">{@render quizButtons()}</div>
              </section>
            {:else}
              <section class="card slide">
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="player"
                  class:brief={shownScreen?.kind === 'poll'}
                  class:pointing={pointing.on}
                  onpointermove={(event) => pointing.move(event)}
                  onpointerleave={() => pointing.away()}
                >
                  <LessonPlayer
                    lesson={bundle.lesson}
                    course={bundle.course}
                    pics={bundle.pics}
                    bind:index
                    navigation="locked"
                    header={false}
                    interactive={false}
                    pollShown={session.pollShown}
                    pointer={pointing.at}
                  />
                </div>
                <div class="bar" data-slidebar data-practising={practising ? '' : undefined}>
                  {#if practising}
                    <!-- The practice (S6): nothing to page through; the tasks are on the board. -->
                    <Button variant="secondary" data-to-board onclick={() => setView('tasks')}>
                      <Icon name="check" size={16} />{t('practice.toBoard')}
                    </Button>
                  {:else}
                    <Button
                      variant="secondary"
                      disabled={session.screenIndex === 0}
                      data-slide="prev"
                      onclick={() => go(-1)}
                    >
                      <Icon name="back" size={16} />{t('common.prev')}
                    </Button>
                  {/if}
                  <div class="pos">
                    <b>{t('session.screen', { index: session.screenIndex + 1, count })}</b>
                    <div class="meter" aria-hidden="true">
                      <i style:width="{((session.screenIndex + 1) / Math.max(1, count)) * 100}%"
                      ></i>
                    </div>
                    <span class="soft">
                      {#if practising}
                        {t('practice.own')}
                      {:else}
                        {session.mode === 'free'
                          ? t('session.ownScreens')
                          : t('session.sameScreen')}
                        {#if next}· {t('session.nextIs', { kind: t(`screen.${next.kind}`) })}{/if}
                      {/if}
                    </span>
                  </div>
                  {#if !alone}
                    <!-- The pointer (S1.17): while the class looks at one slide. In the practice each
                         child has their own screen; there it is in the window of a shown task. -->
                    <Button
                      variant={pointing.on ? 'primary' : 'ghost'}
                      aria-pressed={pointing.on}
                      title={t('session.pointer.hint')}
                      data-pointer
                      onclick={() => pointing.toggle()}
                    >
                      <Icon name="target" size={16} />{t('session.pointer')}
                    </Button>
                  {/if}
                  {#if session.mode === 'free'}
                    <!-- Free mode: each child has their own screen; this sends them all to the teacher's (W6). -->
                    <Button
                      variant="ghost"
                      onclick={() => session && store?.screenEveryone(session.screenIndex)}
                      >{t('session.openForAll')}</Button
                    >
                  {/if}
                  {#if canShareMine}
                    <Button variant="ghost" onclick={toggleProjector} data-projector>
                      {projectorOpen ? t('session.projector.close') : t('session.projector.open')}
                    </Button>
                  {:else}
                    <Button variant="ghost" href={`/present/${summary.id}`} target="_blank">
                      {t('session.toProjector')} ↗
                    </Button>
                  {/if}
                  {#if practising}
                    {#if stageAfter}
                      <Button data-end-practice onclick={endPractice}>
                        {t('practice.end')}<Icon name="forward" size={16} />
                      </Button>
                    {/if}
                  {:else}
                    <Button
                      disabled={session.screenIndex >= count - 1}
                      data-slide="next"
                      data-next-stage={nextStage?.key}
                      onclick={() => go(1)}
                    >
                      {nextStage
                        ? t('stage.next', { title: capitalize(nextStage.title) })
                        : t('common.next')}<Icon name="forward" size={16} />
                    </Button>
                  {/if}
                </div>
              </section>
              {#if hasQuiz}
                <div class="quizstart">
                  <span class="soft">{t('session.quiz.hint')}</span>
                  <Button variant="secondary" onclick={() => store?.startQuiz()}>
                    <Icon name="star" size={16} />{t('quiz.start')}
                  </Button>
                </div>
              {/if}
            {/if}

            {#if store && shownScreen?.kind === 'poll' && !(quiz && question)}
              <!-- A reflection (stage 11, E4): who said what, and the button that shows the class. -->
              <PollAnswers {store} {session} screen={session.screenIndex} mode={shownScreen.mode} />
            {/if}

            {#if notes && !(quiz && question)}
              <!-- The teacher's own note to this screen (stage 9, L3); never sent to the class. -->
              <ScreenNote {notes} screen={session.screenIndex} />
            {/if}
            {#if scenario}
              <!-- The stage's part of the teacher's scenario (R4): the author's lines, at hand. -->
              <section class="card scenario">
                <button
                  type="button"
                  class="scnhead"
                  aria-expanded={scenarioOpen}
                  data-scenario-toggle
                  onclick={() => (scenarioOpen = !scenarioOpen)}
                >
                  <span>
                    <b>{t('session.scenario.stage')}</b>
                    <span class="soft"
                      >· {capitalize(scenario.title)}{#if scenario.range}
                        · {scenario.range}{/if}</span
                    >
                  </span>
                  <Icon name={scenarioOpen ? 'up' : 'down'} size={18} />
                </button>
                {#if scenarioOpen}
                  <div class="scnbody">
                    <ScenarioHtml html={scenario.html} onOpen={openScreen} />
                  </div>
                {/if}
              </section>
            {/if}
            {#if bundle.lesson.files.length > 0}
              <!-- Files of the author's lesson (stage 13, L5). -->
              <section class="card scenario">
                <button
                  type="button"
                  class="scnhead"
                  aria-expanded={filesOpen}
                  data-files-toggle
                  onclick={() => (filesOpen = !filesOpen)}
                >
                  <span>
                    <b>{t('lessonFiles.title')}</b>
                    <span class="soft">· {bundle.lesson.files.length}</span>
                  </span>
                  <Icon name={filesOpen ? 'up' : 'down'} size={18} />
                </button>
                {#if filesOpen}
                  <div class="scnbody">
                    <p class="hint">{t('lessonFiles.hint')}</p>
                    <LessonFiles
                      files={bundle.lesson.files}
                      onPage={(page: LessonFile) => (site = page)}
                    />
                  </div>
                {/if}
              </section>
            {/if}
            <p class="hint">{t('session.keys')}</p>
          </div>
        {/if}
      </main>

      <aside class="right" aria-label={t('session.class')}>
        <ClassPanel
          {store}
          {session}
          {stages}
          classId={summary.classId}
          joinCode={summary.joinCode}
          {computers}
          {participants}
          {roster}
          onCode={showCode}
          bind:selected
          bind:lockText
          {canShareMine}
          classroom={!!me.value?.classroom}
          practice={bundle.practice}
          paintSteps={stepScreens.length}
          {practiceBlocked}
          onOpen={zoom}
        />
      </aside>
    </div>
    <StudentCode bind:student={codeOf} pics={bundle.pics} />
    <StudentDialog
      {store}
      {session}
      bind:id={zoomed}
      lockText={lockWords}
      {stepScreens}
      {questionScreens}
      stageKey={bundle.lesson.stages[session.stage.index]?.key}
    />
    {#if session.show && store}
      <!-- "Показать, как выполнять" (STAGE10 S6): the teacher does the task, the class watches. -->
      <TaskShow {store} {bundle} show={session.show} title={shownTask} />
    {/if}
  {/if}
</div>
{#if site}<LessonPage page={site} open onClose={() => (site = null)} />{/if}

<style>
  .screen {
    display: flex;
    flex-direction: column;
    height: 100vh;
    background: var(--c-bg);
  }
  .page {
    max-width: var(--page-max);
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
  }
  .body {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) 360px;
    min-height: 0;
  }
  .left {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .viewbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4) 0;
  }
  .views {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius);
    background: var(--c-bg-2);
  }
  .views button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--c-text);
    font: inherit;
    font-weight: 600;
  }
  .views button[aria-selected='true'] {
    background: var(--c-surface);
    color: var(--c-dark);
    box-shadow: var(--shadow-sm);
  }
  .count {
    min-width: 22px;
    padding: 0 6px;
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-size: var(--text-xs);
    text-align: center;
  }
  .selbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-left: auto;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-link);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .order {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-sm);
    background: var(--c-bg-2);
  }
  .order button {
    min-height: 30px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--c-text);
    font: inherit;
    font-size: var(--text-sm);
  }
  .order button[aria-pressed='true'] {
    background: var(--c-surface);
    color: var(--c-dark);
    font-weight: 600;
    box-shadow: var(--shadow-sm);
  }
  .scroll {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-3);
    min-height: 0;
    padding: var(--space-3) var(--space-4) var(--space-4);
    overflow: auto;
  }
  .card {
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .slide {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  /* The column scrolls; it must not squeeze what is in it instead. It did once the notes came, and
     half of the slide and the stage's scenario were cut off. */
  .scroll > :global(*) {
    flex-shrink: 0;
  }
  /* The slide as large as it can be with the notes still showing under it. */
  .player {
    height: max(360px, calc(100vh - 420px));
    min-height: 0;
  }
  /* A reflection is a question and little else: its answers below must be in sight (E4). */
  .player.brief {
    height: 240px;
  }
  /* While the pointer is on, the slide is a pointing surface and says so. */
  .player.pointing {
    cursor: crosshair;
  }
  /* The author's engine (ADR-041) would keep the movements to itself. */
  .player.pointing :global(iframe) {
    pointer-events: none;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-top: 1px solid var(--c-line-soft);
  }
  .pos {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 180px;
    padding: 0 var(--space-2);
  }
  .pos b {
    color: var(--c-dark);
    font-variant-numeric: tabular-nums;
  }
  .meter {
    height: 4px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--c-line-soft);
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--c-accent);
  }
  .soft {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .spacer {
    flex: 1;
  }
  .quizstart {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px dashed var(--c-line-strong);
    border-radius: var(--radius-lg);
  }
  .quiz {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-4) 0;
  }
  .quiz .bar {
    margin: 0 calc(-1 * var(--space-4));
  }
  .quizbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4);
  }
  .quizbar .qnum {
    margin-right: var(--space-2);
  }
  .qnum {
    margin: 0;
    color: var(--c-muted);
    font-weight: 600;
  }
  .qtext {
    margin: 0;
    color: var(--c-dark);
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
  }
  .qopts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
  }
  .scenario {
    overflow: hidden;
  }
  .scnhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    min-height: var(--control);
    padding: var(--space-2) var(--space-4);
    border: 0;
    background: none;
    color: var(--c-dark);
    font: inherit;
    text-align: left;
  }
  .scnbody {
    max-height: 420px;
    padding: 0 var(--space-4) var(--space-4);
    overflow: auto;
  }
  .hint {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .right {
    /* Its own scroll: the grid row is the viewport height, so a class of 20 still reaches the end. */
    min-height: 0;
    padding: var(--space-3) var(--space-4) var(--space-4);
    overflow: auto;
    border-left: 1px solid var(--c-line);
    background: var(--c-bg-2);
  }
  @media (max-width: 1100px) {
    .body {
      grid-template-columns: minmax(0, 1fr) 320px;
    }
  }
  @media (max-width: 860px) {
    .screen {
      height: auto;
      min-height: 100vh;
    }
    .body {
      grid-template-columns: 1fr;
    }
    .right {
      border-left: 0;
      border-top: 1px solid var(--c-line);
    }
    .player {
      height: 60vh;
    }
  }
</style>
