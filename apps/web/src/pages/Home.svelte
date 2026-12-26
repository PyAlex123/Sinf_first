<script lang="ts">
  import type { Component } from 'svelte';
  import { onMount } from 'svelte';
  import { api } from '../lib/api.js';
  import { t } from '../lib/i18n/index.svelte.js';
  import type { PageProps } from '../lib/router.svelte.js';
  import Brand from '../lib/ui/Brand.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import LangSwitch from '../lib/ui/LangSwitch.svelte';

  let { params: _params, query: _query }: PageProps = $props();

  /**
   * The front door. On the platform it is the landing page (PLAN.md 8.4; B10; ADR-026), loaded as
   * its own chunk. A classroom server — the teacher's computer — keeps the plain page with big
   * buttons: children in the room need the way in, not an advertisement. Until the server answers
   * nothing is drawn, so neither page flashes before the other.
   */
  let kind = $state<'platform' | 'classroom' | null>(null);
  let Landing = $state<Component | null>(null);

  onMount(() => {
    void api
      .site()
      .then(async (site) => {
        if (site.kind === 'platform') Landing = (await import('./Landing.svelte')).default;
        kind = site.kind;
      })
      .catch(() => (kind = 'classroom'));
  });
</script>

{#if kind === 'platform' && Landing}
  <Landing />
{:else if kind === 'classroom'}
  <div class="home">
    <header class="top">
      <Brand />
      <LangSwitch />
    </header>
    <main class="body">
      <h1>{t('home.subtitle')}</h1>
      <div class="choice">
        <a class="door main" href="/join">
          <span class="ico" aria-hidden="true"><Icon name="student" size={32} /></span>
          {t('home.student')}
        </a>
        <a class="door" href="/teacher">
          <span class="ico" aria-hidden="true"><Icon name="school" size={32} /></span>
          {t('home.teacher')}
        </a>
        <a class="door" href="/my">
          <span class="ico" aria-hidden="true"><Icon name="folder" size={32} /></span>
          {t('home.myFiles')}
        </a>
      </div>
    </main>
  </div>
{/if}

<style>
  .home {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--c-bg);
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: var(--space-3) var(--space-5);
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-6);
    padding: var(--space-4);
    text-align: center;
  }
  h1 {
    margin: 0;
    font-size: var(--text-2xl);
    text-wrap: balance;
  }
  /* The three doors of the teacher's computer: children first, the loudest. */
  .choice {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-4);
    width: min(100%, 860px);
  }
  .door {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    min-height: 168px;
    padding: var(--space-5) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-xl);
    background: var(--c-surface);
    box-shadow: 0 4px 0 var(--c-line);
    color: var(--c-dark);
    font-size: var(--text-xl);
    font-weight: 800;
    text-decoration: none;
  }
  .door:hover {
    border-color: var(--c-accent);
    color: var(--c-dark);
  }
  .ico {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
  }
  .main {
    border-color: var(--c-accent);
    background: var(--c-accent);
    box-shadow: 0 4px 0 var(--c-accent-strong);
    color: var(--c-on-accent);
  }
  .main:hover {
    background: var(--c-accent-strong);
    color: var(--c-on-accent);
  }
  .main .ico {
    background: var(--c-sun);
    color: var(--c-on-sun);
  }
  @media (max-width: 720px) {
    .choice {
      grid-template-columns: 1fr;
    }
    .door {
      flex-direction: row;
      justify-content: flex-start;
      min-height: 88px;
    }
  }
</style>
