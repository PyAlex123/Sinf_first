<script lang="ts">
  import type { HomeLookupResponse, HomeMeResponse } from '@sinf/shared';
  import { onMount } from 'svelte';
  import { ApiError } from '../lib/api.js';
  import { home } from '../lib/files.js';
  import { t } from '../lib/i18n/index.svelte.js';
  import type { PageProps } from '../lib/router.svelte.js';
  import Avatar from '../lib/ui/Avatar.svelte';
  import Brand from '../lib/ui/Brand.svelte';
  import Button from '../lib/ui/Button.svelte';
  import CodePad from '../lib/ui/CodePad.svelte';
  import FilesPanel from '../lib/ui/FilesPanel.svelte';
  import LangSwitch from '../lib/ui/LangSwitch.svelte';
  import NamePicker from '../lib/ui/NamePicker.svelte';
  import Notice from '../lib/ui/Notice.svelte';

  /**
   * "Мои работы" at home (H12, author's choice): the class code from the card, then one's own name,
   * then one's own code — and the folder. Only for classes with digit codes: two pictures out of six
   * are too easy to guess from home.
   */
  let { params: _params, query: _query }: PageProps = $props();

  const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const CODE_LENGTH = 4;

  type Step = 'checking' | 'class' | 'name' | 'code' | 'files';
  let step = $state<Step>('checking');
  let classCode = $state('');
  let lookup = $state<HomeLookupResponse | null>(null);
  let studentId = $state<string | null>(null);
  let entered = $state<string[]>([]);
  let me = $state<HomeMeResponse | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  const chosen = $derived(lookup?.students.find((s) => s.id === studentId) ?? null);
  /** Three steps, as in a browser lesson (ADR-027): the class code, one's name, one's own code. */
  const stepNumber = $derived(step === 'class' ? 1 : step === 'name' ? 2 : step === 'code' ? 3 : 0);

  onMount(() => {
    void (async () => {
      try {
        me = await home.me();
        step = 'files';
      } catch {
        step = 'class';
        // The QR of the child's card (stage 5, A8): the class code and who it is, ready.
        const query = new URLSearchParams(location.search);
        const card = (query.get('c') ?? '').replace(/\D/g, '').slice(0, 6);
        if (card.length === 6) {
          classCode = card;
          await findClass();
          const who = query.get('s');
          // `findClass` moved on to the names only when the class was found.
          if (lookup && who && lookup.students.some((s) => s.id === who)) {
            studentId = who;
            step = 'code';
          }
        }
      }
    })();
  });

  async function findClass(): Promise<void> {
    if (classCode.length !== 6 || busy) return;
    busy = true;
    error = null;
    try {
      lookup = await home.lookup(classCode);
      step = 'name';
    } catch (e) {
      error =
        e instanceof ApiError && e.code === 'picture_codes'
          ? t('my.pictures')
          : e instanceof ApiError && e.code === 'locked'
            ? t('join.locked', { sec: Number(e.details?.['retryAfterSec'] ?? 600) })
            : e instanceof ApiError && e.status === 404
              ? t('my.wrongClass')
              : t('common.error');
    } finally {
      busy = false;
    }
  }

  async function press(digit: string): Promise<void> {
    if (entered.length >= CODE_LENGTH || busy || !studentId) return;
    entered = [...entered, digit];
    if (entered.length < CODE_LENGTH) return;
    busy = true;
    error = null;
    try {
      me = await home.login(classCode, studentId, entered);
      step = 'files';
    } catch (e) {
      entered = [];
      error =
        e instanceof ApiError && e.code === 'wrong_code'
          ? t('join.wrongCode', { count: Number(e.details?.['attemptsLeft'] ?? 0) })
          : e instanceof ApiError && e.code === 'locked'
            ? t('join.locked', { sec: Number(e.details?.['retryAfterSec'] ?? 120) })
            : t('common.error');
    } finally {
      busy = false;
    }
  }

  function pick(s: { id: string }): void {
    studentId = s.id;
    entered = [];
    error = null;
    step = 'code';
  }

  async function logout(): Promise<void> {
    await home.logout();
    me = null;
    entered = [];
    studentId = null;
    step = 'class';
  }
</script>

<main class="my">
  <header class="top">
    <Brand href="/" class="home" />
    <LangSwitch />
  </header>

  {#if stepNumber > 0}
    <p class="kicker">
      {[
        t('join.step', { n: stepNumber, total: 3 }),
        ...(lookup && step !== 'class' ? [t('join.inClass', { name: lookup.class.name })] : []),
      ].join(' · ')}
    </p>
  {/if}

  {#if step === 'checking'}
    <p class="muted" aria-busy="true">{t('common.loading')}</p>
  {:else if step === 'files' && me}
    <section class="head">
      <Avatar name={me.student.name} size={56} tone="sun" />
      <div class="who">
        <h1>{t('my.title')}</h1>
        <p class="muted">{me.student.name} · {me.student.className}</p>
      </div>
      <Button variant="secondary" onclick={logout}>{t('my.logout')}</Button>
    </section>
    <FilesPanel access={{ kind: 'home' }} />
  {:else if step === 'class'}
    <section class="card">
      <h1>{t('my.title')}</h1>
      <p class="muted">{t('my.classCode.hint')}</p>
      <form
        class="codeform"
        onsubmit={(e) => {
          e.preventDefault();
          void findClass();
        }}
      >
        <input
          class="code"
          inputmode="numeric"
          autocomplete="off"
          maxlength="6"
          placeholder="123456"
          aria-label={t('my.classCode')}
          bind:value={classCode}
          oninput={() => (classCode = classCode.replace(/\D/g, '').slice(0, 6))}
        />
        <Button type="submit" size="xl" block disabled={classCode.length !== 6 || busy}>
          {t('join.code.enter')}
        </Button>
      </form>
    </section>
  {:else if step === 'name' && lookup}
    <h1>{t('join.pickName')}</h1>
    <NamePicker students={lookup.students} onpick={pick} hint={t('join.notListed')} />
  {:else if step === 'code' && chosen}
    <section class="card">
      <Avatar name={`${chosen.firstName} ${chosen.lastName}`} size={72} tone="sun" />
      <h1>{t('join.hello', { name: chosen.firstName })}</h1>
      <p class="muted">{t('join.code.digits')}</p>
      <CodePad
        kind="digits"
        choices={DIGITS}
        {entered}
        length={CODE_LENGTH}
        {busy}
        mask
        onpress={(d: string) => void press(d)}
        onclear={() => (entered = [])}
      />
      <Button variant="ghost" size="lg" onclick={() => (step = 'name')}>{t('join.notMe')}</Button>
    </section>
  {/if}

  {#if error}
    <div class="err"><Notice kind="error">{error}</Notice></div>
  {/if}
</main>

<style>
  .my {
    min-height: 100vh;
    max-width: 820px;
    margin: 0 auto;
    padding: var(--space-3) var(--space-4) var(--space-6);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
  }
  .kicker {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-weight: 700;
  }
  h1 {
    margin: 0;
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
  }
  .muted {
    margin: 0;
    color: var(--c-muted);
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-6) var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
    text-align: center;
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
  }
  .who {
    flex: 1;
    min-width: 0;
  }
  .codeform {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    width: min(100%, 360px);
  }
  .code {
    width: 100%;
    font-size: 40px;
    font-weight: 800;
    text-align: center;
    letter-spacing: 0.2em;
    padding: var(--space-3);
    border: 2px solid var(--c-field-line);
    border-radius: var(--radius-lg);
    color: var(--c-dark);
    background: var(--c-surface);
  }
  .code:focus {
    border-color: var(--c-accent);
  }
  @media (max-width: 560px) {
    .card {
      padding: var(--space-5) var(--space-3);
    }
    .head {
      flex-wrap: wrap;
    }
  }
</style>
