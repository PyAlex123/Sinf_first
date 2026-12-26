<script lang="ts">
  import type { Student } from '@sinf/shared';
  import { onDestroy, onMount } from 'svelte';
  import { api, ApiError } from '../../../lib/api.js';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import type { HostCommand, HostEvent } from '../../../lib/platform.js';
  import { router, type PageProps } from '../../../lib/router.svelte.js';
  import { simFrameName, type SimEnvelope } from '../../../lib/sim-host.js';
  import { saveParticipantToken } from '../../../lib/stores/session.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import Chips from '../../../lib/ui/Chips.svelte';
  import Notice from '../../../lib/ui/Notice.svelte';
  import {
    BridgeLog,
    SIM_APPS,
    StudentHost,
    TeacherHost,
    type SearchState,
  } from './host.svelte.js';
  import Monitor from './Monitor.svelte';
  import FakeProgram from './native/FakeProgram.svelte';
  import LockShield from './native/LockShield.svelte';
  import PasswordDialog from './native/PasswordDialog.svelte';
  import ProgramStrip from './native/ProgramStrip.svelte';
  import RoomDialog from './native/RoomDialog.svelte';
  import SearchScreen from './native/SearchScreen.svelte';
  import TeacherBar from './native/TeacherBar.svelte';
  import TeacherMiniPanel from './native/TeacherMiniPanel.svelte';
  import type { MiniPanelAction, RoomDialogKind } from './native/types.js';

  /**
   * "Как это выглядит на Windows" (stage 10, S2): a student's computer and the teacher's side by
   * side, each a frame of this same site that believes it is in the Windows app (`lib/sim-host.ts`).
   * What the app draws itself — the search screen, the strip over a program, the bar and menu of
   * the teacher's window, the small windows — is drawn here (`native/`), the new look to try before
   * it goes into C# (S3, S4). The lesson between the two is a real one of the teacher's.
   */
  let { params: _params }: PageProps = $props();

  const origin = location.origin;
  const pcName = t('sim.pcName');
  const roomName = t('sim.roomName');
  const ROOM_CODE = '482 193';
  const ROOM_TAIL = '93';

  const log = new BridgeLog();
  let studentFrame = $state<HTMLIFrameElement | null>(null);
  let teacherFrame = $state<HTMLIFrameElement | null>(null);
  let projectorFrame = $state<HTMLIFrameElement | null>(null);

  function post(frame: HTMLIFrameElement | null, id: string, message: HostEvent): void {
    log.add(id, 'out', message);
    const envelope: SimEnvelope = { sinfSim: 'host', frame: id, message };
    frame?.contentWindow?.postMessage(envelope, origin);
  }

  const student = new StudentHost(pcName, (e) => post(studentFrame, 'student', e), picture);
  const teacher = new TeacherHost((e) => post(teacherFrame, 'teacher', e));

  type View = 'both' | 'student' | 'teacher';
  let view = $state<View>('both');
  let ready = $state(false);
  let error = $state<string | null>(null);
  let dialog = $state<RoomDialogKind | null>(null);
  let logOpen = $state(false);

  /** The running lesson the teacher's frame shows, and its class for "Войти учеником". */
  let lesson = $state<{ id: string; students: Student[] } | null>(null);
  let pick = $state<string | null>(null);
  let joining = $state(false);

  const online = $derived(!student.closed && student.search !== 'offline' ? 1 : 0);
  const computers = $derived([{ name: pcName, online: online === 1 }]);

  // ---------- the pretend screens

  /** A picture of the student's screen for thumbnails and screenshots: what is on it, in words. */
  function picture(width: number, height: number): string {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const css = getComputedStyle(document.documentElement);
    const color = (name: string): string => css.getPropertyValue(name).trim();
    const front = student.program && student.programFront ? student.program.app : null;
    ctx.fillStyle = color(student.locked ? '--c-forest' : front ? '--c-surface' : '--c-bg');
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = color(student.locked ? '--c-on-forest' : '--c-text');
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.round(height / 9)}px sans-serif`;
    const label = student.locked
      ? t('sim.thumb.locked')
      : front
        ? t(`practice.app.${front}`)
        : t('sim.thumb.lesson');
    ctx.fillText(label, width / 2, height / 2);
    ctx.font = `${Math.round(height / 14)}px sans-serif`;
    ctx.fillText(pcName, width / 2, height / 2 + height / 6);
    return canvas.toDataURL('image/jpeg', 0.7).split(',')[1] ?? '';
  }

  function isCommand(value: unknown): value is HostCommand {
    return (
      !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string'
    );
  }

  function onMessage(event: MessageEvent): void {
    if (event.origin !== origin) return;
    const data = event.data as Partial<SimEnvelope> | null;
    if (data?.sinfSim !== 'page' || !isCommand(data.message)) return;
    const message = data.message;
    if (data.frame === 'student' && event.source === studentFrame?.contentWindow) {
      log.add('student', 'in', message);
      student.handle(message);
    } else if (data.frame === 'teacher' && event.source === teacherFrame?.contentWindow) {
      log.add('teacher', 'in', message);
      teacher.handle(message);
    } else if (data.frame === 'projector' && event.source === projectorFrame?.contentWindow) {
      log.add('projector', 'in', message);
      if (message.type === 'key') teacher.projectorKey(message.key);
    }
  }

  // ---------- the student's computer finding its teacher (K9)

  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  function setSearch(state: SearchState): void {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = null;
    student.search = state;
    // The teacher answered: the lesson page comes a moment later, as in the app.
    if (state === 'found') searchTimer = setTimeout(() => (student.search = 'lesson'), 1200);
  }

  function startSearch(): void {
    setSearch('searching');
    searchTimer = setTimeout(() => setSearch('found'), 2500);
  }

  function restartStudent(): void {
    student.restart();
    startSearch();
  }

  /** The student frame's page; a frame put back keeps its name, so the pretend app comes back too. */
  function openStudent(path: string): void {
    const w = studentFrame?.contentWindow;
    if (w) w.location.assign(path);
  }

  function setInstalled(app: string, on: boolean): void {
    student.installed = on
      ? [...student.installed, app]
      : student.installed.filter((a) => a !== app);
    if (student.search === 'lesson' && !student.closed) {
      // A plain copy: the reactive list itself cannot be posted to a frame.
      post(studentFrame, 'student', { type: 'installed', apps: [...student.installed] });
    }
  }

  // ---------- the teacher's lesson, and a student let into it

  function teacherSessionId(): string | null {
    try {
      const path = teacherFrame?.contentWindow?.location.pathname ?? '';
      return /^\/teacher\/session\/([^/]+)\/?$/.exec(path)?.[1] ?? null;
    } catch {
      return null;
    }
  }

  async function watchLesson(): Promise<void> {
    const id = teacherSessionId();
    if (id === (lesson?.id ?? null)) return;
    if (!id) {
      lesson = null;
      return;
    }
    try {
      const { session } = await api.session(id);
      if (session.status !== 'active') return;
      const { students } = await api.classDetails(session.classId);
      lesson = { id, students: students.filter((s) => s.isActive) };
      pick = lesson.students[0]?.id ?? null;
    } catch {
      lesson = null;
    }
  }

  async function joinAsStudent(): Promise<void> {
    if (!lesson || !pick) return;
    joining = true;
    error = null;
    try {
      const res = await api.simJoin(lesson.id, { studentId: pick, pc: pcName });
      saveParticipantToken(res.session.id, res.token);
      if (student.closed) student.restart();
      setSearch('lesson');
      // The frame may be just coming: wait for it.
      await new Promise((resolve) => setTimeout(resolve, 50));
      openStudent(`/s/${res.session.id}`);
    } catch {
      error = t('sim.join.error');
    } finally {
      joining = false;
    }
  }

  // ---------- life of the page

  let lessonPoll: ReturnType<typeof setInterval> | null = null;
  let computersPoll: ReturnType<typeof setInterval> | null = null;

  onMount(() => {
    window.addEventListener('message', onMessage);
    void (async () => {
      try {
        await api.me();
        ready = true;
        startSearch();
        lessonPoll = setInterval(() => void watchLesson(), 1500);
        // "ПК на связи" every two seconds, as the teacher's app does (K6).
        computersPoll = setInterval(() => teacher.computers(online, 1), 2000);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
          return;
        }
        error = t('common.error');
      }
    })();
  });

  onDestroy(() => {
    window.removeEventListener('message', onMessage);
    if (searchTimer) clearTimeout(searchTimer);
    if (lessonPoll) clearInterval(lessonPoll);
    if (computersPoll) clearInterval(computersPoll);
    student.dispose();
  });

  const views = $derived([
    { id: 'both', label: t('sim.view.both') },
    { id: 'student', label: t('sim.view.student') },
    { id: 'teacher', label: t('sim.view.teacher') },
  ]);
  const searchStates = $derived(
    (['searching', 'help', 'offline', 'found'] as const).map((id) => ({
      id,
      label: t(`sim.search.pick.${id}`),
    })),
  );

  const DIALOGS: readonly RoomDialogKind[] = [
    'room',
    'computers',
    'apps',
    'password',
    'school',
    'update',
  ];

  function menu(id: string): void {
    if (id === 'reload') teacherFrame?.contentWindow?.location.reload();
    else if (id === 'address') void navigator.clipboard?.writeText(origin).catch(() => undefined);
    else if (DIALOGS.includes(id as RoomDialogKind)) dialog = id as RoomDialogKind;
    // The rest («Во весь экран», «Журнал работы», …) changes nothing a page would see.
  }

  function time(at: number): string {
    return new Date(at).toLocaleTimeString([], { hour12: false });
  }
</script>

<svelte:head><title>{t('sim.title')} · Sinf</title></svelte:head>

<div class="sim">
  <header class="top">
    <a class="back" href="/teacher/help">← {t('nav.help')}</a>
    <div class="titles">
      <h1>{t('sim.title')}</h1>
      <p>{t('sim.lead')}</p>
    </div>
    <Chips
      items={views}
      selected={view}
      onselect={(id) => (view = id as View)}
      label={t('sim.view.label')}
      size="sm"
    />
  </header>

  {#if error}<Notice kind="error">{error}</Notice>{/if}

  {#if ready}
    <section class="controls" aria-label={t('sim.controls')}>
      <div class="group">
        <span class="label">{t('sim.join.label')}</span>
        {#if lesson}
          <select bind:value={pick} aria-label={t('sim.join.label')} data-sim-pick>
            {#each lesson.students as s (s.id)}
              <option value={s.id}>{s.lastName} {s.firstName}</option>
            {/each}
          </select>
          <Button size="sm" onclick={joinAsStudent} disabled={joining || !pick} data-sim-join>
            {t('sim.join.button')}
          </Button>
        {:else}
          <span class="muted">{t('sim.join.wait')}</span>
        {/if}
      </div>
      <div class="group">
        <span class="label">{t('sim.search.label')}</span>
        <Chips
          items={searchStates}
          selected={student.search === 'lesson' ? null : student.search}
          onselect={(id) => setSearch(id as SearchState)}
          label={t('sim.search.label')}
          size="sm"
        />
      </div>
      <div class="group">
        <span class="label">{t('sim.installed')}</span>
        {#each SIM_APPS as app (app)}
          <label class="check">
            <input
              type="checkbox"
              checked={student.installed.includes(app)}
              onchange={(e) => setInstalled(app, e.currentTarget.checked)}
            />
            {t(`sim.app.${app}`)}
          </label>
        {/each}
      </div>
      <div class="group">
        <Button
          size="sm"
          variant="secondary"
          disabled={!teacher.shareOn}
          onclick={() => (teacher.away = !teacher.away)}
          data-sim-away
        >
          {teacher.away ? t('sim.away.back') : t('sim.away.go')}
        </Button>
        <Button size="sm" variant="ghost" onclick={() => (logOpen = !logOpen)}>
          {logOpen ? t('sim.log.hide') : t('sim.log.show')}
        </Button>
      </div>
    </section>

    <div class="monitors {view}">
      {#if view !== 'teacher'}
        <Monitor label={t('sim.student')} detail={pcName} testid="sim-student">
          {#if student.closed}
            <div class="desktop" data-sim-desktop>
              <p>{t('sim.desktop.text')}</p>
              <Button onclick={restartStudent}>{t('sim.desktop.start')}</Button>
            </div>
          {:else if student.search !== 'lesson'}
            <SearchScreen
              mode={student.search}
              {pcName}
              roomTail={ROOM_TAIL}
              onexit={() => (student.exitAsked = true)}
              onmanual={() => undefined}
            />
          {:else}
            <iframe
              bind:this={studentFrame}
              class="frame"
              class:pip={student.pip && student.program && student.programFront}
              title={t('sim.student')}
              name={simFrameName({ id: 'student', role: 'student', pcName, lanUrl: origin })}
              src="/join"
            ></iframe>
            {#if student.program && student.programFront}
              <FakeProgram
                app={student.program.app}
                file={student.program.file}
                onclose={() => student.closeProgram()}
              />
              <ProgramStrip
                endsAt={student.stageEndsAt}
                onback={() => student.backToLesson()}
                onhelp={() => student.help()}
              />
            {/if}
          {/if}
          {#if student.exitAsked}
            <PasswordDialog
              onexit={() => student.exit()}
              oncancel={() => (student.exitAsked = false)}
            />
          {/if}
          {#if student.locked && !student.closed}<LockShield />{/if}
        </Monitor>
      {/if}

      {#if view !== 'student'}
        <Monitor label={t('sim.teacher')} detail={roomName} testid="sim-teacher">
          <div class="teacher-win">
            <TeacherBar
              room={roomName}
              {online}
              known={1}
              lanUrl={origin}
              code={ROOM_CODE}
              onpick={menu}
            />
            <div class="teacher-body">
              <iframe
                bind:this={teacherFrame}
                class="frame"
                title={t('sim.teacher')}
                name={simFrameName({
                  id: 'teacher',
                  role: 'teacher',
                  window: 'main',
                  lanUrl: origin,
                })}
                src="/teacher"
              ></iframe>
              {#if teacher.away}
                <FakeProgram app="word" file={null} onclose={() => (teacher.away = false)} />
                <TeacherMiniPanel
                  attention={teacher.attention}
                  onaction={(a: MiniPanelAction) => teacher.panel(a)}
                />
              {/if}
            </div>
          </div>
          {#if dialog}
            <RoomDialog
              kind={dialog}
              room={roomName}
              code={ROOM_CODE}
              {computers}
              onclose={() => (dialog = null)}
            />
          {/if}
        </Monitor>
      {/if}
    </div>

    {#if teacher.projector}
      <div class="projector">
        <Monitor
          label={t('sim.projector')}
          detail={t('sim.projector.detail')}
          testid="sim-projector"
        >
          <iframe
            bind:this={projectorFrame}
            class="frame"
            title={t('sim.projector')}
            name={simFrameName({
              id: 'projector',
              role: 'teacher',
              window: 'projector',
              lanUrl: origin,
            })}
            src={`/present/${teacher.projector}`}
          ></iframe>
        </Monitor>
        <Button size="sm" variant="secondary" onclick={() => teacher.closeProjector()}>
          {t('sim.projector.close')}
        </Button>
      </div>
    {/if}

    {#if logOpen}
      <section class="log" aria-label={t('sim.log.title')} data-sim-log>
        <header>
          <strong>{t('sim.log.title')}</strong>
          <span class="muted">{t('sim.log.lead')}</span>
          <Button size="sm" variant="ghost" onclick={() => log.clear()}>{t('sim.log.clear')}</Button
          >
        </header>
        <ol>
          {#each [...log.lines].reverse() as line (line.n)}
            <li>
              <span class="when">{time(line.at)}</span>
              <span class="who">{t(`sim.log.${line.frame}`)}</span>
              <span class="dir {line.dir}">{line.dir === 'in' ? '→' : '←'}</span>
              <code>{line.text}</code>
            </li>
          {/each}
        </ol>
      </section>
    {/if}
  {/if}
</div>

<style>
  .sim {
    min-height: 100vh;
    padding: var(--space-4);
    display: grid;
    align-content: start;
    gap: var(--space-4);
    background: var(--c-bg);
  }
  .top {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-4);
  }
  .back {
    color: var(--c-link);
    text-decoration: none;
    font-size: var(--text-sm);
  }
  .titles {
    flex: 1;
    min-width: 240px;
  }
  h1 {
    margin: 0;
    font-size: var(--text-xl);
  }
  .titles p {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3) var(--space-6);
    padding: var(--space-3) var(--space-4);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
  }
  .group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .label {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .muted {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  select {
    height: var(--control-sm);
    padding: 0 var(--space-2);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    font: inherit;
    font-size: var(--text-sm);
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }
  .monitors {
    display: grid;
    gap: var(--space-5);
  }
  .monitors.both {
    grid-template-columns: 1fr 1fr;
  }
  @media (max-width: 900px) {
    .monitors.both {
      grid-template-columns: 1fr;
    }
  }
  .frame {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    background: var(--c-bg);
  }
  /* "Мой экран в окне" over a program (H14): the lesson in a corner. */
  .frame.pip {
    inset: auto var(--space-4) var(--space-4) auto;
    width: 420px;
    height: 236px;
    z-index: 4;
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
  }
  .desktop {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--space-4);
    background: var(--c-forest);
    color: var(--c-on-forest);
    font-size: var(--text-lg);
  }
  .teacher-win {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
  }
  .teacher-body {
    position: relative;
    flex: 1;
  }
  .projector {
    display: grid;
    justify-items: start;
    gap: var(--space-2);
    max-width: 50%;
  }
  .log {
    padding: var(--space-3) var(--space-4);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
  }
  .log header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .log ol {
    list-style: none;
    margin: var(--space-2) 0 0;
    padding: 0;
    max-height: 280px;
    overflow: auto;
    font-size: var(--text-xs);
  }
  .log li {
    display: flex;
    gap: var(--space-2);
    padding: 2px 0;
    border-bottom: 1px solid var(--c-line-soft);
  }
  .when {
    color: var(--c-muted);
  }
  .who {
    min-width: 72px;
    font-weight: 600;
  }
  .dir.in {
    color: var(--c-accent);
  }
  .dir.out {
    color: var(--c-sun-ink);
  }
  code {
    word-break: break-all;
  }
</style>
