<script lang="ts">
  import { DEMO_TEACHER_ID } from '@sinf/shared';
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../api.js';
  import { i18n, LOCALE_NAMES, t } from '../i18n/index.svelte.js';
  import { router } from '../router.svelte.js';
  import { me } from '../stores/me.svelte.js';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';
  import MoreMenu from './MoreMenu.svelte';
  import type { IconName, MenuItem } from './types.js';

  /**
   * The teacher's cabinet around every page of it (STAGE7 R1, ADR-027): a light menu on the left
   * with the sections, help, language and the profile; below 900 px the menu folds into a top bar
   * and opens by a button. The page itself goes into `<main id="main">`, which the "skip" link and
   * the router's focus-on-h1 lead to.
   */
  let {
    children,
    wide = false,
    width,
  }: {
    children: Snippet;
    /** The whole width: a table that needs it (the gradebook). */
    wide?: boolean;
    /** A narrower column for a form or a short page. */
    width?: 'mid' | 'narrow';
  } = $props();

  interface NavItem {
    id: string;
    icon: IconName;
    label: string;
    href: string;
    /** Paths that belong to this section, so "Classes" stays lit on a class page. */
    match: string[];
    badge?: number;
  }

  let menuOpen = $state(false);
  let main = $state<HTMLElement | null>(null);

  const person = $derived(me.value);
  const firstClass = $derived(person?.classes[0]?.id);
  const school = $derived(person?.schools[0] ?? null);

  const items = $derived<NavItem[]>([
    { id: 'home', icon: 'home', label: t('nav.home'), href: '/teacher', match: [] },
    {
      id: 'classes',
      icon: 'classes',
      label: t('nav.classes'),
      href: '/teacher/classes',
      match: ['/teacher/classes', '/teacher/class/', '/teacher/student/'],
    },
    {
      id: 'journal',
      icon: 'journal',
      label: t('nav.journal'),
      href: firstClass ? `/teacher/journal/${firstClass}` : '',
      match: ['/teacher/journal/'],
      badge: me.waiting,
    },
    {
      id: 'programs',
      icon: 'programs',
      label: t('nav.programs'),
      href: '/teacher/programs',
      match: ['/teacher/programs'],
    },
    {
      id: 'lessons',
      icon: 'lessons',
      label: t('nav.lessons'),
      href: '/teacher/lessons',
      match: ['/teacher/lessons', '/teacher/lesson/', '/teacher/library', '/teacher/practice'],
    },
    { id: 'ktp', icon: 'ktp', label: t('nav.ktp'), href: '/teacher/ktp', match: ['/teacher/ktp'] },
    {
      id: 'calendar',
      icon: 'calendar',
      label: t('nav.calendar'),
      href: '/teacher/calendar',
      match: ['/teacher/calendar', '/teacher/session/'],
    },
  ] satisfies NavItem[]);
  // A section shows up once its page exists (stage 7 adds them step by step) and has somewhere to go.
  const shown = $derived(items.filter((item) => item.href && router.knows(item.href)));
  const helpReady = $derived(router.knows('/teacher/help'));

  const path = $derived(router.current?.path ?? '');
  function active(item: NavItem): boolean {
    if (path === item.href) return true;
    return item.match.some((prefix) => path.startsWith(prefix));
  }

  const profileItems = $derived.by(() => {
    const list: MenuItem[] = [
      school
        ? { label: t('nav.mySchool'), icon: 'school', href: `/school/${school.id}` }
        : { label: t('nav.findSchool'), icon: 'school', href: '/teacher/schools' },
    ];
    // The demo teacher's reset and virtual pupils (ADR-013).
    if (person?.teacher.id === DEMO_TEACHER_ID)
      list.push({ label: t('teacher.demo.open'), icon: 'play', href: '/teacher/demo' });
    if (person?.isSuperadmin) list.push({ label: t('admin.open'), icon: 'flag', href: '/admin' });
    list.push({
      label: t('teacher.logout'),
      icon: 'logout',
      onclick: () => void logout(),
      danger: true,
    });
    return list;
  });

  async function logout(): Promise<void> {
    try {
      await api.logout();
    } finally {
      me.clear();
      router.navigate('/', { replace: true });
    }
  }

  function closeOnEscape(event: KeyboardEvent): void {
    if (event.key === 'Escape' && menuOpen) menuOpen = false;
  }

  function skip(event: MouseEvent): void {
    event.preventDefault();
    main?.focus();
  }

  // A new page closes the folded menu.
  $effect(() => {
    void path;
    menuOpen = false;
  });

  onMount(() => {
    me.load().then(
      () => me.loadWaiting(),
      (error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          const here = location.pathname + location.search;
          router.navigate(`/teacher/login?next=${encodeURIComponent(here)}`, { replace: true });
        }
      },
    );
  });
</script>

<svelte:window onkeydown={closeOnEscape} />

<a class="skip" href="#main" onclick={skip}>{t('nav.skip')}</a>

<div class="shell">
  <header class="top">
    <a class="brand" href="/teacher">
      <span class="mark" aria-hidden="true"></span>
      <span class="name">{t('app.name')}</span>
    </a>
    <button
      type="button"
      class="burger"
      aria-expanded={menuOpen}
      aria-controls="cabinet-menu"
      onclick={() => (menuOpen = !menuOpen)}
    >
      <Icon name={menuOpen ? 'close' : 'menu'} />
      <span>{menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}</span>
    </button>
  </header>

  <aside class="side" class:open={menuOpen} id="cabinet-menu">
    <a class="brand wide" href="/teacher">
      <span class="mark" aria-hidden="true"></span>
      <span class="brand-text">
        <span class="name">{t('app.name')}</span>
        {#if school}<span class="school">{school.name}</span>{/if}
      </span>
    </a>

    <nav aria-label={t('nav.label')}>
      <ul>
        {#each shown as item (item.id)}
          <li>
            <a href={item.href} class="item" aria-current={active(item) ? 'page' : undefined}>
              <Icon name={item.icon} size={20} />
              <span class="label">{item.label}</span>
              {#if item.badge}
                <span class="badge" aria-label={t('nav.waiting', { count: item.badge })}
                  >{item.badge}</span
                >
              {/if}
            </a>
          </li>
        {/each}
      </ul>
    </nav>

    <div class="bottom">
      {#if helpReady}
        <a
          href="/teacher/help"
          class="item"
          aria-current={path.startsWith('/teacher/help') ? 'page' : undefined}
        >
          <Icon name="help" size={20} />
          <span class="label">{t('nav.help')}</span>
        </a>
      {/if}
      <label class="item lang">
        <Icon name="globe" size={20} />
        <span class="visually-hidden">{t('common.language')}</span>
        <select
          value={i18n.locale}
          onchange={(e) => void i18n.set(e.currentTarget.value as typeof i18n.locale)}
        >
          {#each i18n.locales as locale (locale)}
            <option value={locale}>{LOCALE_NAMES[locale]}</option>
          {/each}
        </select>
      </label>
      <MoreMenu items={profileItems} label={t('nav.profile')} up>
        {#snippet button()}
          <span class="profile">
            <Avatar name={person?.teacher.fullName ?? ''} />
            <span class="who">
              <span class="person">{person?.teacher.fullName ?? ''}</span>
              <span class="role">{school?.name ?? t('nav.role')}</span>
            </span>
            <Icon name="more" size={18} />
          </span>
        {/snippet}
      </MoreMenu>
    </div>
  </aside>

  <main
    id="main"
    tabindex="-1"
    bind:this={main}
    class:wide
    class:mid={width === 'mid'}
    class:narrow={width === 'narrow'}
  >
    {@render children()}
  </main>
</div>

<style>
  .skip {
    position: absolute;
    left: var(--space-3);
    top: -100px;
    z-index: 50;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius);
    background: var(--c-forest);
    color: var(--c-on-forest);
    font-weight: 700;
  }
  .skip:focus {
    top: var(--space-3);
  }

  .shell {
    display: grid;
    grid-template-columns: var(--menu-w) minmax(0, 1fr);
    min-height: 100vh;
    min-height: 100dvh;
  }
  .top {
    display: none;
  }
  .side {
    position: sticky;
    top: 0;
    height: 100vh;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-3);
    background: var(--c-surface);
    border-right: 1px solid var(--c-line);
    overflow-y: auto;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--control);
    padding: 0 var(--space-2);
    color: var(--c-dark);
    text-decoration: none;
  }
  .brand:hover {
    color: var(--c-dark);
  }
  .mark {
    flex: none;
    width: 30px;
    height: 30px;
    background: var(--c-accent);
    clip-path: polygon(
      50% 0%,
      61% 25%,
      85% 15%,
      75% 39%,
      100% 50%,
      75% 61%,
      85% 85%,
      61% 75%,
      50% 100%,
      39% 75%,
      15% 85%,
      25% 61%,
      0% 50%,
      25% 39%,
      15% 15%,
      39% 25%
    );
  }
  .brand-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.2;
  }
  .name {
    font-size: var(--text-lg);
    font-weight: 800;
    letter-spacing: -0.01em;
  }
  .school {
    font-size: var(--text-xs);
    color: var(--c-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  nav ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 44px;
    padding: 0 var(--space-3);
    border-radius: var(--radius);
    color: var(--c-text);
    font-weight: 600;
    text-decoration: none;
  }
  .item:hover {
    background: var(--c-surface-2);
    color: var(--c-dark);
  }
  .item[aria-current='page'] {
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-weight: 700;
  }
  .label {
    flex: 1 1 auto;
    min-width: 0;
  }
  .badge {
    min-width: 24px;
    height: 24px;
    padding: 0 7px;
    border-radius: var(--radius-pill);
    background: var(--c-sun);
    color: var(--c-on-sun);
    font-size: var(--text-xs);
    font-weight: 800;
    display: grid;
    place-items: center;
  }

  .bottom {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: var(--space-3);
    border-top: 1px solid var(--c-line-soft);
  }
  .lang select {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 36px;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .profile {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: var(--space-2);
    color: var(--c-dark);
  }
  .who {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }
  .person,
  .role {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .person {
    font-weight: 700;
  }
  .role {
    font-size: var(--text-xs);
    color: var(--c-muted);
  }

  /* One page template (ADR-027): the header, then the parts of the page, evenly apart. */
  main {
    min-width: 0;
    width: 100%;
    max-width: 1180px;
    padding: var(--space-6) var(--space-6) var(--space-7);
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  main.wide {
    max-width: none;
  }
  main.mid {
    max-width: var(--page-mid);
  }
  main.narrow {
    max-width: var(--page-narrow);
  }
  main:focus {
    outline: none;
  }

  /* On paper only the page itself. */
  @media print {
    .skip,
    .top,
    .side {
      display: none !important;
    }
    .shell {
      display: block;
    }
    main {
      max-width: none;
      padding: 0;
    }
  }

  /* A phone or a narrow window: the menu becomes a top bar and opens over the page by a button. */
  @media (max-width: 900px) {
    .shell {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto 1fr;
    }
    .top {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      min-height: 56px;
      padding: 0 var(--space-3);
      background: var(--c-surface);
      border-bottom: 1px solid var(--c-line);
    }
    .burger {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--control);
      padding: 0 var(--space-3);
      border: 1px solid var(--c-line);
      border-radius: var(--radius);
      background: var(--c-surface);
      color: var(--c-dark);
      font-weight: 700;
    }
    .side {
      display: none;
    }
    .side.open {
      display: flex;
      position: fixed;
      top: 56px;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 19;
      height: auto;
      border-right: 0;
      box-shadow: var(--shadow-lg);
    }
    .brand.wide {
      display: none;
    }
    main {
      padding: var(--space-4) var(--space-4) var(--space-6);
    }
  }
</style>
