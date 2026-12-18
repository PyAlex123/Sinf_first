<script lang="ts">
  import {
    LESSON_APPS,
    LinkSchema,
    remainingMs,
    SCREENSHOT_BEFORE_END_MS,
    type AppId,
    type LessonApp,
    type Participant,
    type PracticeTask,
    type SessionState,
    type Stage,
  } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { appName } from '../../../lib/apps.js';
  import { platform } from '../../../lib/platform.js';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import type { SessionStore } from '../../../lib/stores/session.svelte.js';
  import Button from '../../../lib/ui/Button.svelte';
  import { dialogs } from '../../../lib/ui/dialogs.svelte.js';
  import Icon from '../../../lib/ui/Icon.svelte';
  import Notice from '../../../lib/ui/Notice.svelte';
  import { shortName } from './names.js';

  /**
   * The right side of the lesson (STAGE7 R5): "Внимание всем" first, what the children see, the class
   * at a glance — who is in, whose hand is up — and the tools a teacher needs now and then: a message,
   * the programs on the classroom computers, a screenshot. During the practice, the task's card.
   */
  type RosterEntry = { id: string; name: string };

  let {
    store,
    session,
    stages,
    classId,
    joinCode,
    computers,
    participants,
    roster,
    selected = $bindable(),
    lockText = $bindable(),
    canShareMine,
    classroom,
    practice,
    paintSteps,
    practiceBlocked,
    onOpen,
    onCode,
  }: {
    store: SessionStore;
    session: SessionState;
    stages: readonly Stage[];
    classId: string;
    joinCode: string;
    /** The room's computers the teacher's app hears (K6); null in a browser. */
    computers: { online: number; known: number } | null;
    participants: readonly Participant[];
    /** The class list, for who has not come in yet; null until it loads or when it cannot. */
    roster: readonly RosterEntry[] | null;
    selected: string[];
    /** The teacher's own words for "Внимание!"; empty — the usual ones. */
    lockText: string;
    /** The teacher's app films its own screen (H14); a browser cannot. */
    canShareMine: boolean;
    /** This is the classroom's own computer: the seating plan lives here (H8). */
    classroom: boolean;
    /** The practice task of the lesson in a real program (H16), if any. */
    practice: PracticeTask | null;
    /** The Paint steps of a club lesson (S1.11), if any. */
    paintSteps: number;
    practiceBlocked: LessonApp | null;
    onOpen: (id: string) => void;
    /** A child who has not come in was pressed: show their code (author, 2026-12-18). */
    onCode: (studentId: string) => void;
  } = $props();

  const text = $derived(lockText.trim() || t('session.lock.text'));
  const lockedAll = $derived(!!session.lock.all);
  const someLocked = $derived(
    lockedAll || Object.values(session.lock.byParticipant).some((v) => !!v),
  );
  /** At a classroom app "Attention!" really stops keyboard and mouse (H4); in a browser it covers. */
  const inClassroom = $derived(participants.filter((p) => !!p.pc).length);
  const inBrowser = $derived(participants.filter((p) => !p.pc && !p.virtual).length);
  const online = $derived(participants.filter((p) => p.online));
  const hands = $derived(participants.filter((p) => p.hand).length);
  const demo = $derived(session.demo);

  /** The class in register order: who came in, and — dashed — who did not yet. */
  const rows = $derived.by(() => {
    const byStudent = new Map(
      participants.filter((p) => p.studentId).map((p) => [p.studentId as string, p]),
    );
    const listed = (roster ?? []).map((r, i) => ({
      key: r.id,
      n: i + 1,
      name: shortName(r.name),
      p: byStudent.get(r.id) ?? null,
    }));
    const known = new Set((roster ?? []).map((r) => r.id));
    const others = participants
      .filter((p) => !p.studentId || !known.has(p.studentId))
      .map((p) => ({
        key: p.id,
        n: p.number,
        name: shortName(p.name ?? t('session.participant', { number: p.number })),
        p,
      }));
    return [...listed, ...others];
  });
  /** Everybody on the list: the class, and anyone in the lesson who is not on it (the demo's virtual ones). */
  const total = $derived(rows.length);

  // ---------- what the children see
  const sees = $derived(
    demo?.source === 'teacher' ? 'mine' : session.mode === 'free' ? 'free' : 'slides',
  );
  function show(what: 'slides' | 'mine' | 'free'): void {
    if (what === 'mine') {
      if (canShareMine) store.demoStart('fullscreen', 'teacher');
      return;
    }
    if (demo) store.demoStop();
    store.setMode(what === 'free' ? 'free' : 'presentation');
  }

  async function editLockText(): Promise<void> {
    const answer = await dialogs.ask({
      title: t('session.lockText'),
      label: t('session.lockText'),
      value: lockText,
      confirm: t('common.save'),
    });
    if (answer !== null) lockText = answer.trim().slice(0, 120);
  }

  // ---------- the tools: a message to the class (W6), programs on the computers (H15)
  let tool = $state<'message' | 'apps' | null>(null);
  let messageText = $state('');
  let messageUrl = $state('');
  let messageSent = $state(false);
  const linkOk = $derived(!messageUrl.trim() || LinkSchema.safeParse(messageUrl.trim()).success);
  function sendMessage(targets: 'all' | string[]): void {
    if (!messageText.trim() || !linkOk) return;
    store.sendMessage(targets, messageText.trim(), messageUrl.trim() || undefined);
    messageText = '';
    messageUrl = '';
    messageSent = true;
    setTimeout(() => (messageSent = false), 3000);
  }
  let appChoice = $state<AppId[]>([]);
  /** The school's programs, then the classroom's own (K8). */
  const appOptions = $derived<AppId[]>([
    ...(session.apps.allowed ?? LESSON_APPS),
    ...session.apps.room.map((r) => r.id),
  ]);

  // ---------- the practice card
  const isPractice = $derived(stages[session.stage.index]?.key === 'practice');
  const saved = $derived(online.filter((p) => !!p.check).length);
  const stepsDone = $derived(online.filter((p) => p.steps.length >= paintSteps).length);
  let tick = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (tick = Date.now()), 1000);
    return () => clearInterval(timer);
  });
  /** Real seconds until the screens are photographed by themselves (H5, CLAUDE.md §4.8). */
  const shotIn = $derived.by(() => {
    void tick;
    const left = remainingMs(session, stages, store.now());
    if (left === null) return null;
    return Math.max(0, Math.ceil((left - SCREENSHOT_BEFORE_END_MS) / session.demoSpeed / 1000));
  });
  const clock = (sec: number): string =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
</script>

<div class="panel" data-class-panel>
  <!-- "Внимание!" (CLAUDE.md §4.5): the button a teacher finds without looking. -->
  <section class="card lock">
    {#if lockedAll}
      <Button variant="secondary" size="lg" block onclick={() => store.unlock('all')}>
        <Icon name="unlock" />{t('session.unlock.all')}
      </Button>
    {:else}
      <Button variant="danger" size="lg" block onclick={() => store.lock('all', text)}>
        <Icon name="lock" />{t('session.lock.all')}
      </Button>
      {#if someLocked}
        <Button variant="ghost" size="sm" onclick={() => store.unlock('all')}>
          {t('session.unlock.all')}
        </Button>
      {/if}
    {/if}
    {#if selected.length > 0}
      <div class="row" data-selection>
        <span class="muted">{t('session.selected', { count: selected.length })}</span>
        <Button variant="secondary" size="sm" onclick={() => store.lock([...selected], text)}>
          {t('session.lock.selected')}
        </Button>
        <Button variant="secondary" size="sm" onclick={() => store.unlock([...selected])}>
          {t('session.unlock.selected')}
        </Button>
        <button type="button" class="link" onclick={() => (selected = [])}>
          {t('session.clearSelection')}
        </button>
      </div>
    {/if}
    <button type="button" class="link small" data-lock-text onclick={() => void editLockText()}>
      <Icon name="edit" size={14} />{t('session.lockText.now', { text })}
    </button>
    {#if inClassroom > 0}
      <p class="soft">{t('session.lock.real', { count: inClassroom })}</p>
    {/if}
    {#if inBrowser > 0 || inClassroom === 0}
      <p class="soft">{t('session.lock.soft')}</p>
    {/if}
  </section>

  <!-- What the children see (CLAUDE.md §4.4): the slide, the teacher's screen, or each their own. -->
  <section class="sees" aria-labelledby="sees-title">
    <h2 id="sees-title" class="label">{t('session.sees')}</h2>
    <div class="seg" role="group" aria-labelledby="sees-title">
      <button
        type="button"
        aria-pressed={sees === 'slides'}
        data-sees="slides"
        onclick={() => show('slides')}>{t('session.sees.slides')}</button
      >
      <button
        type="button"
        aria-pressed={sees === 'mine'}
        data-sees="mine"
        disabled={!canShareMine}
        title={canShareMine ? undefined : t('share.appOnly')}
        onclick={() => show('mine')}>{t('session.sees.mine')}</button
      >
      <button
        type="button"
        aria-pressed={sees === 'free'}
        data-sees="free"
        onclick={() => show('free')}>{t('session.mode.free')}</button
      >
    </div>
    {#if demo}
      <div class="card demo">
        <p class="soft">
          {demo.source === 'teacher'
            ? t('share.on.mine')
            : t('share.on.child', { name: session.participants[demo.source]?.name ?? '' })}
          · {demo.mode === 'fullscreen' ? t('share.fullscreen') : t('share.window')}
        </p>
        {#if demo.source === 'teacher'}
          <div class="seg small" role="group" aria-label={t('share.title')}>
            <button
              type="button"
              aria-pressed={demo.mode === 'fullscreen'}
              onclick={() => store.demoStart('fullscreen', 'teacher')}
              >{t('share.mode.fullscreen')}</button
            >
            <button
              type="button"
              aria-pressed={demo.mode === 'window'}
              onclick={() => store.demoStart('window', 'teacher')}>{t('share.mode.window')}</button
            >
          </div>
        {:else}
          <!-- What the class sees of the child's screen. -->
          {#await import('../../../lib/ui/ScreenView.svelte') then { default: ScreenView }}
            <div class="demoview"><ScreenView {store} {demo} /></div>
          {/await}
        {/if}
        <Button variant="danger" block onclick={() => store.demoStop()}>{t('share.stop')}</Button>
      </div>
    {/if}
  </section>

  {#if practiceBlocked}
    <!-- The lesson's practice wants a program the school does not allow (A3). -->
    <Notice kind="warn"
      ><span data-practice-blocked
        >{t('session.apps.practiceBlocked', { app: t(`apps.${practiceBlocked}`) })}</span
      ></Notice
    >
  {/if}

  {#if isPractice && (practice || paintSteps > 0 || inClassroom > 0)}
    <!-- The practice (CLAUDE.md §4.7–4.8): who saved, when the screens are photographed. -->
    <section class="card task" data-practice-card>
      <h2 class="title">
        {t('session.practice.title')}{#if practice}
          · {t(`apps.${practice.app}`)}{/if}
      </h2>
      {#if practice}
        <div class="meter">
          <span>{t('session.practice.saved')}</span>
          <b>{t('session.of.n', { n: saved, total: online.length })}</b>
        </div>
        <div class="bar">
          <i style:width="{online.length ? (saved / online.length) * 100 : 0}%"></i>
        </div>
      {:else if paintSteps > 0}
        <div class="meter">
          <span>{t('session.practice.steps')}</span>
          <b>{t('session.of.n', { n: stepsDone, total: online.length })}</b>
        </div>
      {/if}
      {#if inClassroom > 0}
        <div class="meter">
          <span>{t('session.practice.autoShot')}</span>
          <b>
            {#if session.stage.shotRequested}{t(
                'session.practice.shotDone',
              )}{:else if shotIn !== null}{t('session.practice.in', { time: clock(shotIn) })}{/if}
          </b>
        </div>
        <Button variant="secondary" block onclick={() => store.screenshot('all')}>
          <Icon name="screen" />{t('session.shot.all')}
        </Button>
      {/if}
      <Button
        variant="secondary"
        block
        href={`/api/classes/${encodeURIComponent(classId)}/works.zip`}
        download
      >
        <Icon name="folder" />{t('files.collect')}
      </Button>
    </section>
  {/if}

  <!-- The class at a glance (the theory board of the canvas). -->
  <section class="card class" aria-labelledby="class-title">
    <div class="head">
      <h2 id="class-title" class="title">
        {t('session.inLesson', { count: online.length, total })}
      </h2>
      {#if hands > 0}<span class="hands"
          ><Icon name="hand" size={14} />{t('session.hands', { count: hands })}</span
        >{/if}
      {#if classroom}
        <a class="link small" href={`/teacher/class/${classId}/seats`}>{t('class.tab.seats')}</a>
      {/if}
    </div>
    <!-- The lesson's code is always in sight (finding 2026-12-15, after K6 had folded it away). -->
    <p class="code" data-join-code>{t('present.code')}: <b>{joinCode}</b></p>
    {#if canShareMine}
      <!-- In the room (K6): the computers come in by themselves; the code is for phones and browsers. -->
      {#if computers && computers.known > 0}
        <p class="soft" data-room-pcs>
          {t('session.pcs', { online: computers.online, known: computers.known })}
        </p>
      {/if}
      <p class="soft" data-join-other>
        {platform.lanUrl
          ? t('session.joinOther.at', { url: platform.lanUrl.replace(/^https?:\/\//, '') })
          : t('session.joinOther.hint')}
      </p>
    {/if}
    {#each store.moves as m (m.n)}
      <div class="moved">
        <Notice kind="warn">
          {t('session.moved', {
            name: session.participants[m.participantId]?.name ?? '',
            from: m.from ?? t('session.moved.browser'),
            to: m.to ?? t('session.moved.browser'),
          })}
        </Notice>
        <button
          type="button"
          class="act"
          aria-label={t('common.close')}
          title={t('common.close')}
          onclick={() => store.dismissMove(m.n)}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    {/each}
    {#if rows.length === 0}
      <p class="soft">{t('session.joinHint')}</p>
    {:else}
      <ul class="roster">
        {#each rows as row (row.key)}
          <li>
            {#if row.p}
              {@const p = row.p}
              <button
                type="button"
                class="who"
                class:off={!p.online}
                class:hand={p.hand}
                class:locked={!!(session.lock.byParticipant[p.id] ?? lockedAll)}
                data-who={p.id}
                onclick={() => onOpen(p.id)}
              >
                {#if p.hand}<Icon name="hand" size={14} />{:else}<span
                    class="dot"
                    class:on={p.online}
                  ></span>{/if}
                <span class="n">{String(row.n).padStart(2, '0')}</span>
                <span class="nm">{row.name}</span>
                {#if session.lock.byParticipant[p.id] ?? lockedAll}<Icon
                    name="lock"
                    size={14}
                  />{/if}
              </button>
            {:else}
              <button
                type="button"
                class="who out"
                data-absent
                aria-label={t('studentCode.show', { name: row.name })}
                onclick={() => onCode(row.key)}
              >
                <span class="ring"></span>
                <span class="n">{String(row.n).padStart(2, '0')}</span>
                <span class="nm">{row.name}</span>
              </button>
            {/if}
          </li>
        {/each}
      </ul>
      <p class="soft">{t('session.roster.hint')}</p>
    {/if}
  </section>

  <!-- Now and then: a message, the programs on the computers, a screenshot. -->
  <section class="tools">
    <button
      type="button"
      class="tool"
      data-tool="message"
      aria-expanded={tool === 'message'}
      onclick={() => (tool = tool === 'message' ? null : 'message')}
    >
      <Icon name="edit" size={18} />{t('session.message')}<Icon
        name={tool === 'message' ? 'up' : 'down'}
        size={16}
      />
    </button>
    {#if tool === 'message'}
      <!-- A message to the class, with a link if needed (PLAN.md 4.5; W6). -->
      <div class="card msgbox">
        <textarea
          bind:value={messageText}
          maxlength="300"
          rows="2"
          placeholder={t('session.message.text')}
          aria-label={t('session.message.text')}
          data-field="message"
        ></textarea>
        <input
          bind:value={messageUrl}
          maxlength="500"
          placeholder={t('session.message.url')}
          aria-label={t('session.message.url')}
          data-field="message-url"
        />
        {#if messageUrl.trim() && !linkOk}<p class="soft warn">
            {t('session.message.badUrl')}
          </p>{/if}
        <div class="row">
          <Button
            size="sm"
            disabled={!messageText.trim() || !linkOk}
            onclick={() => sendMessage('all')}>{t('session.message.all')}</Button
          >
          <Button
            variant="secondary"
            size="sm"
            disabled={!messageText.trim() || !linkOk || selected.length === 0}
            onclick={() => sendMessage([...selected])}>{t('session.message.selected')}</Button
          >
        </div>
        {#if messageSent}<p class="soft">{t('session.message.sent')}</p>{/if}
        <p class="soft">{t('session.message.soft')}</p>
      </div>
    {/if}

    {#if inClassroom > 0}
      <button
        type="button"
        class="tool"
        data-tool="apps"
        aria-expanded={tool === 'apps'}
        onclick={() => (tool = tool === 'apps' ? null : 'apps')}
      >
        <Icon name="pc" size={18} />{t('session.apps')}<Icon
          name={tool === 'apps' ? 'up' : 'down'}
          size={16}
        />
      </button>
      {#if tool === 'apps'}
        <!-- Program tiles on the classroom computers (H15, CLAUDE.md §4.2). -->
        <div class="card appsbox">
          <p class="soft">
            {session.apps.all === null
              ? t('session.apps.lesson')
              : t('session.apps.now', {
                  list:
                    session.apps.all.map((a) => appName(a, session.apps.room)).join(', ') ||
                    t('session.apps.none'),
                })}
          </p>
          <div class="appchecks">
            {#each appOptions as app (app)}
              <label>
                <input
                  type="checkbox"
                  checked={appChoice.includes(app)}
                  onchange={(e) =>
                    (appChoice = e.currentTarget.checked
                      ? [...appChoice, app]
                      : appChoice.filter((x) => x !== app))}
                />
                {appName(app, session.apps.room)}
              </label>
            {/each}
          </div>
          <div class="row">
            <Button size="sm" onclick={() => store.setApps('all', appChoice)}
              >{t('session.apps.all')}</Button
            >
            <Button
              variant="secondary"
              size="sm"
              disabled={selected.length === 0}
              onclick={() => store.setApps([...selected], appChoice)}
              >{t('session.apps.selected')}</Button
            >
            <Button variant="secondary" size="sm" onclick={() => store.setApps('all', null)}
              >{t('session.apps.reset')}</Button
            >
          </div>
          <p class="soft">{t('session.apps.hint')}</p>
          {#if classroom && session.apps.room.length === 0}
            <!-- K8: where the classroom's own programs are added. -->
            <p class="soft" data-room-apps-hint>{t('session.apps.roomHint')}</p>
          {/if}
          <!-- The school's own list (stage 5, A3): what is not on it is not offered at all. -->
          {#if session.apps.allowed && session.apps.allowed.length < LESSON_APPS.length}
            <p class="soft" data-school-apps>
              {t('session.apps.school', {
                list:
                  session.apps.allowed.map((a) => t(`apps.${a}`)).join(', ') ||
                  t('session.apps.none'),
              })}
            </p>
          {/if}
        </div>
      {/if}
      {#if !isPractice}
        <!-- Screens of classroom computers (H5): the chosen ones, or everybody's. -->
        <button
          type="button"
          class="tool"
          onclick={() => store.screenshot(selected.length ? [...selected] : 'all')}
        >
          <Icon name="screen" size={18} />{selected.length
            ? t('session.shot.selected')
            : t('session.shot.all')}
        </button>
      {/if}
    {/if}
  </section>
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .lock {
    padding: 0;
    border: 0;
    background: none;
  }
  .label {
    margin: 0 0 var(--space-1);
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .title {
    margin: 0;
    font-size: var(--text-md);
    font-weight: 700;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .muted,
  .soft {
    color: var(--c-muted);
  }
  .soft {
    margin: 0;
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
  }
  .warn {
    color: var(--c-danger);
  }
  .link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    padding: 2px 0;
    border: 0;
    background: none;
    color: var(--c-link);
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .small {
    font-size: var(--text-sm);
  }
  .seg {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius);
    background: var(--c-bg-2);
  }
  .seg button {
    min-height: var(--control-sm);
    padding: 0 var(--space-1);
    font-size: var(--text-sm);
    white-space: nowrap;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--c-text);
    font-family: inherit;
    font-weight: 600;
  }
  .seg button[aria-pressed='true'] {
    background: var(--c-surface);
    color: var(--c-dark);
    box-shadow: var(--shadow-sm);
  }
  .seg button:disabled {
    color: var(--c-line-strong);
    cursor: not-allowed;
  }
  .seg.small button {
    min-height: 30px;
    font-size: var(--text-sm);
  }
  .demo {
    margin-top: var(--space-2);
  }
  .demoview {
    aspect-ratio: 16 / 10;
    overflow: hidden;
    border-radius: var(--radius-sm);
  }
  .meter {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }
  .meter b {
    color: var(--c-dark);
    font-variant-numeric: tabular-nums;
  }
  .bar {
    height: 6px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--c-line-soft);
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--c-accent);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .head .title {
    flex: 1;
  }
  .hands {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 10px;
    border-radius: var(--radius-pill);
    background: var(--c-sun);
    color: var(--c-on-sun);
    font-size: var(--text-sm);
    font-weight: 700;
  }
  .code {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .code b {
    color: var(--c-dark);
    font-size: var(--text-md);
    letter-spacing: 0.08em;
  }
  .moved {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .moved > :global(.notice) {
    flex: 1;
  }
  .act {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--control-sm);
    height: var(--control-sm);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    color: var(--c-muted);
  }
  .roster {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: var(--control-sm);
    padding: 0 var(--space-2);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
  }
  button.who:hover {
    border-color: var(--c-field-line);
  }
  .who .n {
    color: var(--c-muted);
    font-variant-numeric: tabular-nums;
  }
  .who .nm {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .who.hand {
    border-color: var(--c-sun-strong);
    background: var(--c-sun-soft);
    color: var(--c-sun-ink);
    font-weight: 700;
  }
  .who.locked {
    border-color: var(--c-danger);
    background: var(--c-danger-soft);
  }
  .who.off {
    opacity: 0.6;
  }
  .who.out {
    border-style: dashed;
    background: none;
    color: var(--c-muted);
  }
  .dot,
  .ring {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .dot {
    background: var(--c-line-strong);
  }
  .dot.on {
    background: var(--c-ok);
  }
  .ring {
    border: 1.5px solid var(--c-line-strong);
  }
  .tools {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .tool {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--control);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    font-weight: 600;
    text-align: left;
  }
  .tool > :global(svg:last-child) {
    margin-left: auto;
  }
  .tool:hover {
    border-color: var(--c-field-line);
  }
  .msgbox textarea,
  .msgbox input {
    width: 100%;
    padding: var(--space-2);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    font: inherit;
  }
  .appchecks {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
  }
  .appchecks label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
</style>
