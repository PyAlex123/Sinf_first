<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n/index.svelte.js';
  import Brand from './Brand.svelte';
  import Icon from './Icon.svelte';
  import LangSwitch from './LangSwitch.svelte';

  /**
   * The teacher's way in — sign in, register, forgot and reset the password, an invitation into a
   * school (ADR-027, R9). On a computer: the dark-green half says what Sinf is, the form waits on
   * the right. On a phone only the form card stays, with the Sinf mark above it.
   */
  let { back = '/', children }: { back?: string; children: Snippet } = $props();
</script>

<div class="auth">
  <aside class="side">
    <Brand href="/" class="on-forest" />
    <div class="pitch">
      <h2>{t('auth.side.title')}</h2>
      <ul>
        <li><Icon name="lessons" size={20} />{t('auth.side.lessons')}</li>
        <li><Icon name="check" size={20} />{t('auth.side.practice')}</li>
        <li><Icon name="journal" size={20} />{t('auth.side.journal')}</li>
      </ul>
    </div>
    <p class="foot">{t('auth.side.foot')}</p>
  </aside>

  <main id="main" class="main">
    <div class="top">
      <a class="back" href={back}><Icon name="back" size={18} />{t('common.back')}</a>
      <LangSwitch compact />
    </div>
    <div class="center">
      <div class="phone-brand"><Brand href="/" /></div>
      <div class="card">
        {@render children()}
      </div>
    </div>
  </main>
</div>

<style>
  .auth {
    display: grid;
    grid-template-columns: minmax(320px, 5fr) minmax(0, 7fr);
    min-height: 100vh;
    min-height: 100dvh;
    background: var(--c-bg);
  }
  .side {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: var(--space-6);
    padding: var(--space-6);
    background: var(--c-forest);
    color: var(--c-on-forest);
  }
  .side :global(.brand.on-forest),
  .side :global(.brand.on-forest:hover) {
    color: var(--c-on-forest);
  }
  .side :global(.brand.on-forest .mark) {
    background: var(--c-sun);
  }
  .pitch {
    max-width: 30rem;
  }
  .pitch h2 {
    margin: 0 0 var(--space-5);
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
    color: var(--c-on-forest);
  }
  ul {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    font-size: var(--text-md);
    line-height: 1.45;
  }
  li :global(svg) {
    flex: none;
    margin-top: 2px;
    color: var(--c-sun);
  }
  .foot {
    margin: 0;
    font-size: var(--text-sm);
    opacity: 0.75;
  }
  .main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: var(--space-4) var(--space-5) var(--space-6);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--control-sm);
    padding: 0 var(--space-2);
    border-radius: var(--radius);
    color: var(--c-dark);
    font-weight: 600;
    text-decoration: none;
  }
  .back:hover {
    background: var(--c-bg-2);
  }
  .center {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-4);
    padding-top: var(--space-5);
  }
  .card {
    width: 100%;
    max-width: 28rem;
    padding: var(--space-6);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-card);
  }
  .card :global(h1) {
    margin: 0 0 var(--space-2);
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
  }
  .phone-brand {
    display: none;
  }
  @media (max-width: 800px) {
    .auth {
      grid-template-columns: minmax(0, 1fr);
    }
    .side {
      display: none;
    }
    .phone-brand {
      display: block;
    }
    .main {
      padding: var(--space-3) var(--space-4) var(--space-5);
    }
    .center {
      justify-content: flex-start;
      padding-top: var(--space-3);
    }
    .card {
      padding: var(--space-5) var(--space-4);
    }
  }
</style>
