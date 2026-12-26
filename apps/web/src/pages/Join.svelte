<script lang="ts">
  import type { JoinLookupResponse, JoinStudent, Pics } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { loadPics } from '../lib/content.js';
  import { hostSend, platform } from '../lib/platform.js';
  import { t } from '../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../lib/router.svelte.js';
  import { saveParticipantToken } from '../lib/stores/session.svelte.js';
  import Avatar from '../lib/ui/Avatar.svelte';
  import Brand from '../lib/ui/Brand.svelte';
  import Button from '../lib/ui/Button.svelte';
  import CodePad from '../lib/ui/CodePad.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import LangSwitch from '../lib/ui/LangSwitch.svelte';
  import NamePicker from '../lib/ui/NamePicker.svelte';
  import Notice from '../lib/ui/Notice.svelte';

  let { query }: PageProps = $props();

  /** Which student this browser used last for a class — the "demo seating" of STAGE1 S1.7. */
  const SEAT_KEY = (classId: string): string => `sinf.seat.${classId}`;
  const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

  type Step = 'waiting' | 'code' | 'name' | 'personal';
  /** A browser walks three steps: the lesson code, one's name, one's own code (ADR-027). */
  const STEP_NUMBER: Record<Step, number> = { waiting: 0, code: 1, name: 2, personal: 3 };

  /**
   * A student computer in the classroom (stage 3, H2): no lesson code. It waits until the teacher
   * starts a lesson, then names the child who sat here last time. In a browser nothing changes.
   */
  const pc = platform.role === 'student' ? platform.pcName : null;
  const ROOM_POLL_MS = 3000;

  // svelte-ignore state_referenced_locally
  let codeInput = $state((query.get('code') ?? '').replace(/\D/g, '').slice(0, 4));
  let step = $state<Step>(pc ? 'waiting' : 'code');
  let lookup = $state<JoinLookupResponse | null>(null);
  let pics = $state<Pics>({});
  let student = $state<JoinStudent | null>(null);
  let entered = $state<string[]>([]);
  let error = $state<string | null>(null);
  let busy = $state(false);
  /** Whether the teacher's computer answered the last question about the room (kiosk only). */
  let online = $state<boolean | null>(null);

  const codeLength = $derived(lookup?.codeKind === 'digits' ? 4 : 2);
  const choices = $derived(lookup?.codeKind === 'digits' ? DIGITS : (lookup?.codePics ?? []));

  async function lookupCode(): Promise<void> {
    if (codeInput.length !== 4) return;
    busy = true;
    error = null;
    try {
      const [found, p] = await Promise.all([api.joinLookup(codeInput), loadPics()]);
      lookup = found;
      pics = p;
      // Known student in this browser → straight to the personal code.
      let seated: string | null = null;
      try {
        seated = localStorage.getItem(SEAT_KEY(found.class.id));
      } catch {
        seated = null;
      }
      // The child's card says who it is (stage 5, A8: its QR carries `s`), or this browser knows.
      const fromCard = query.get('s');
      const known = found.students.find((s) => s.id === (fromCard ?? seated));
      if (known) {
        student = known;
        step = 'personal';
      } else {
        step = 'name';
      }
    } catch (e) {
      error = e instanceof ApiError && e.status === 404 ? t('join.code.wrong') : t('common.error');
    } finally {
      busy = false;
    }
  }

  /**
   * Asks the teacher's computer which lesson is on, every few seconds for as long as this screen is
   * open: a lesson that starts opens the class list, one that ends while a child is still choosing
   * goes back to waiting (H8), and a new lesson replaces the old list.
   */
  async function pollRoom(): Promise<void> {
    clearTimeout(roomTimer);
    if (!pc || step === 'code') return;
    try {
      const { lesson } = await api.joinRoom(pc);
      online = true;
      if (!lesson) {
        if (step !== 'waiting') {
          lookup = null;
          student = null;
          entered = [];
          error = null;
          step = 'waiting';
        }
      } else if (step === 'waiting' || lesson.session.id !== lookup?.session.id) {
        const { seatedStudentId, ...found } = lesson;
        pics = await loadPics();
        lookup = found;
        const seated = found.students.find((s) => s.id === seatedStudentId);
        student = seated ?? null;
        entered = [];
        error = null;
        step = seated ? 'personal' : 'name';
      }
    } catch (e) {
      // An older teacher's computer does not know rooms: fall back to the lesson code.
      if (e instanceof ApiError && e.status === 404) {
        step = 'code';
        return;
      }
      online = false;
    }
    roomTimer = setTimeout(() => void pollRoom(), ROOM_POLL_MS);
  }

  let roomTimer: ReturnType<typeof setTimeout> | undefined;

  function pickStudent(s: JoinStudent): void {
    student = s;
    entered = [];
    error = null;
    step = 'personal';
  }

  function notMe(): void {
    student = null;
    entered = [];
    error = null;
    step = 'name';
  }

  function press(value: string): void {
    if (entered.length >= codeLength) return;
    entered = [...entered, value];
    if (entered.length === codeLength) void submit();
  }

  async function submit(): Promise<void> {
    if (!lookup || !student) return;
    busy = true;
    error = null;
    try {
      const res = await api.join({
        sessionId: lookup.session.id,
        studentId: student.id,
        code: entered,
        ...(pc ? { pc } : {}),
      });
      saveParticipantToken(res.session.id, res.token);
      try {
        localStorage.setItem(SEAT_KEY(lookup.class.id), student.id);
      } catch {
        // ignore
      }
      router.navigate(`/s/${res.session.id}`);
    } catch (e) {
      entered = [];
      if (pc && e instanceof ApiError && e.status === 404) {
        // The lesson ended while the child was typing: wait for the next one.
        lookup = null;
        student = null;
        step = 'waiting';
        void pollRoom();
        return;
      }
      if (e instanceof ApiError && e.code === 'wrong_code') {
        error = t('join.wrongCode', { count: Number(e.details?.['attemptsLeft'] ?? 0) });
      } else if (e instanceof ApiError && e.code === 'locked') {
        error = t('join.locked', { sec: Number(e.details?.['retryAfterSec'] ?? 60) });
      } else {
        error = t('common.error');
      }
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    if (pc) void pollRoom();
    else if (codeInput.length === 4) void lookupCode();
    return () => clearTimeout(roomTimer);
  });
</script>

<div class="join" class:kiosk={!!pc}>
  <header class="top">
    <!-- A kiosk has no home page to go to (H3). -->
    <Brand href={pc ? undefined : '/'} class="home" />
    {#if pc && lookup && step !== 'waiting'}
      <span class="where">
        {t('join.where', { name: lookup.class.name, lesson: lookup.session.lessonTitle })}
      </span>
    {/if}
    <LangSwitch />
  </header>

  <main class="body">
    {#if !pc && STEP_NUMBER[step] > 0}
      <p class="kicker">
        {[
          t('join.step', { n: STEP_NUMBER[step], total: 3 }),
          ...(lookup && step !== 'code' ? [t('join.inClass', { name: lookup.class.name })] : []),
        ].join(' · ')}
      </p>
    {/if}

    {#if step === 'waiting'}
      <section class="card waiting" aria-live="polite">
        <span class="badge" aria-hidden="true"><Icon name="clock" size={40} /></span>
        <h1>{t('join.waiting')}</h1>
        <p class="muted">{t('join.waiting.hint')}</p>
        <Button variant="secondary" size="lg" onclick={() => (step = 'code')}>
          {t('join.byCode')}
        </Button>
      </section>
    {:else if step === 'code'}
      <section class="card narrow">
        <h1>{t('join.code.title')}</h1>
        <p class="muted">{t('join.code.hint')}</p>
        <form
          class="codeform"
          onsubmit={(e) => {
            e.preventDefault();
            void lookupCode();
          }}
        >
          <input
            class="code"
            inputmode="numeric"
            autocomplete="off"
            maxlength="4"
            placeholder="1234"
            aria-label={t('join.code.title')}
            bind:value={codeInput}
            oninput={() => (codeInput = codeInput.replace(/\D/g, '').slice(0, 4))}
          />
          <Button type="submit" size="xl" block disabled={codeInput.length !== 4 || busy}>
            {t('join.code.enter')}
          </Button>
        </form>
      </section>
    {:else if step === 'name' && lookup}
      <section class="wide">
        <h1>{t('join.pickName')}</h1>
        {#if !pc}<p class="muted">{lookup.session.lessonTitle}</p>{/if}
        <NamePicker students={lookup.students} onpick={pickStudent} hint={t('join.notListed')} />
      </section>
    {:else if step === 'personal' && student && lookup}
      <section class="card pair">
        <div class="me">
          <h1>{t('join.hello', { name: student.firstName })}</h1>
          <Avatar name={`${student.firstName} ${student.lastName}`} size={128} tone="sun" />
          <p class="full">{student.firstName} {student.lastName}</p>
          <Button variant="secondary" size="lg" onclick={notMe}>
            <Icon name="classes" size={20} />
            {t('join.notMe')}
          </Button>
        </div>
        <div class="keys">
          <h2>
            {lookup.codeKind === 'digits' ? t('join.code.digits') : t('join.code.personal')}
          </h2>
          <CodePad
            kind={lookup.codeKind}
            {choices}
            {pics}
            {entered}
            length={codeLength}
            {busy}
            onpress={press}
            onclear={() => (entered = [])}
          />
        </div>
      </section>
    {/if}

    {#if error}
      <div class="err"><Notice kind="error">{error}</Notice></div>
    {/if}
  </main>

  {#if pc}
    <!-- A classroom computer says which one it is (ADR-014) and lets the teacher out (CLAUDE.md §8). -->
    <footer class="bar">
      <span class="pc" title={t('join.pc')}>{pc}</span>
      {#if online !== null}
        <span class="link" class:off={!online}>
          <i aria-hidden="true"></i>{online ? t('join.online') : t('join.offline')}
        </span>
      {/if}
      <button type="button" class="exit" onclick={() => hostSend({ type: 'exit' })}>
        <Icon name="logout" size={20} />
        {t('join.exit')}
      </button>
    </footer>
  {/if}
</div>

<style>
  .join {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--c-bg);
  }
  .top {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-3) var(--space-5);
  }
  .where {
    margin-left: auto;
    color: var(--c-text);
    font-weight: 600;
    text-align: right;
  }
  .top :global(.lang) {
    margin-left: auto;
  }
  .where + :global(.lang) {
    margin-left: 0;
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    max-width: 1040px;
    margin: 0 auto;
    padding: var(--space-4) var(--space-5) var(--space-6);
  }
  .kicker {
    align-self: stretch;
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-weight: 700;
    text-align: center;
  }
  h1 {
    margin: 0;
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
    text-align: center;
    text-wrap: balance;
  }
  h2 {
    margin: 0;
    font-size: var(--text-xl);
    text-align: center;
  }
  .muted {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-lg);
    text-align: center;
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    padding: var(--space-6);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .narrow {
    max-width: 460px;
  }
  .waiting {
    max-width: 640px;
    margin-top: var(--space-6);
    padding: var(--space-7) var(--space-6);
  }
  .badge {
    display: grid;
    place-items: center;
    width: 88px;
    height: 88px;
    border-radius: 50%;
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .wide {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
  }
  .codeform {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
  }
  .code {
    width: 100%;
    font-size: 56px;
    font-weight: 800;
    text-align: center;
    letter-spacing: 12px;
    padding: var(--space-3);
    border: 2px solid var(--c-field-line);
    border-radius: var(--radius-lg);
    color: var(--c-dark);
    background: var(--c-surface);
  }
  .code:focus {
    border-color: var(--c-accent);
  }

  /* The child's own code: who it is on the left, the keys on the right (the canvas, StudentJoin). */
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
    align-items: stretch;
    gap: 0;
    padding: 0;
    overflow: hidden;
    max-width: 960px;
  }
  .me,
  .keys {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-4);
    padding: var(--space-6) var(--space-5);
  }
  .me {
    background: var(--c-accent-softer);
    border-right: 1px solid var(--c-line);
  }
  .full {
    margin: 0;
    font-size: var(--text-xl);
    font-weight: 800;
    text-align: center;
    line-height: var(--leading-tight);
  }
  .err {
    width: min(100%, 560px);
  }

  /* The classroom computer's own strip (StudentJoin): which PC, the link, the way out. */
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-height: 72px;
    padding: var(--space-2) var(--space-5);
    background: var(--c-forest);
    color: var(--c-on-forest);
  }
  .pc {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    background: var(--c-forest-2);
    font-weight: 800;
  }
  .link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--c-on-forest-2);
  }
  .link i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c-accent);
  }
  .link.off i {
    background: var(--c-danger);
  }
  .exit {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--control);
    padding: 0 var(--space-4);
    border: 1px solid var(--c-forest-line);
    border-radius: var(--radius);
    background: transparent;
    color: var(--c-on-forest);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .exit:hover {
    background: var(--c-forest-2);
  }

  @media (max-width: 760px) {
    .top {
      padding: var(--space-3) var(--space-4);
    }
    .body {
      padding: var(--space-2) var(--space-4) var(--space-5);
      gap: var(--space-3);
    }
    .kicker {
      text-align: left;
    }
    .wide h1,
    .wide .muted {
      align-self: flex-start;
      text-align: left;
    }
    .card {
      padding: var(--space-5) var(--space-4);
    }
    .pair {
      grid-template-columns: 1fr;
      padding: 0;
    }
    .me {
      border-right: 0;
      border-bottom: 1px solid var(--c-line);
      padding: var(--space-4);
      gap: var(--space-3);
    }
    .me :global(.avatar) {
      --size: 80px !important;
    }
    .keys {
      padding: var(--space-4) var(--space-3);
    }
    .code {
      font-size: 44px;
    }
    .where {
      display: none;
    }
    .bar {
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-3);
    }
  }
</style>
