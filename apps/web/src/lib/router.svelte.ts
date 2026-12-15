import { allowedInKiosk, platform } from './platform.js';
import type { Component } from 'svelte';

/**
 * Tiny History-API router: route patterns with `:param`, lazily loaded pages, link interception.
 * Kept in-house to stay within the bundle budget (CLAUDE.md §3.1).
 */

export type PageProps = { params: Record<string, string>; query: URLSearchParams };
export type PageModule = { default: Component<PageProps> };

export interface RouteDef {
  pattern: string;
  load: () => Promise<PageModule>;
}

interface CompiledRoute extends RouteDef {
  regex: RegExp;
  keys: string[];
}

export interface Match {
  route: RouteDef;
  params: Record<string, string>;
  query: URLSearchParams;
  path: string;
}

export function compile(route: RouteDef): CompiledRoute {
  const keys: string[] = [];
  const source = route.pattern
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        keys.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { ...route, regex: new RegExp(`^${source}/?$`), keys };
}

export function matchPath(routes: readonly CompiledRoute[], url: string): Match | undefined {
  const [pathPart = '/', queryPart = ''] = url.split('?');
  const path = pathPart === '' ? '/' : pathPart;
  for (const route of routes) {
    const found = route.regex.exec(path);
    if (!found) continue;
    const params: Record<string, string> = {};
    route.keys.forEach((key, i) => {
      params[key] = decodeURIComponent(found[i + 1] ?? '');
    });
    // Query params are read-only for pages; no need for SvelteURLSearchParams here.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    return { route, params, query: new URLSearchParams(queryPart), path };
  }
  return undefined;
}

class Router {
  current = $state.raw<Match | undefined>(undefined);
  page = $state.raw<Component<PageProps> | undefined>(undefined);
  notFound = $state(false);
  /** Pages opened in this visit: the first one is not a "navigation" (STAGE7 R1, focus on h1). */
  opened = 0;
  private routes: CompiledRoute[] = [];
  private loadId = 0;
  /** Path and query of the page on screen, to tell a new page from a jump inside this one. */
  private shown = '';

  start(routes: RouteDef[]): void {
    this.routes = routes.map(compile);
    window.addEventListener('popstate', () => {
      // A click on "#pricing" fires popstate too. Rendering the page again would scroll it back to
      // the top and the landing's menu would seem dead (author's test, 2026-12-15): the browser
      // has already scrolled to the section, so a jump within this page is left to it.
      if (location.pathname + location.search === this.shown) return;
      void this.resolve();
    });
    document.addEventListener('click', (event) => {
      const anchor = (event.target as Element | null)?.closest('a');
      if (
        !anchor ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        anchor.target === '_blank' ||
        anchor.hasAttribute('download') ||
        anchor.origin !== location.origin ||
        // "#main" and the like on this same page: the browser scrolls, we do not reload the page.
        (anchor.hash !== '' &&
          anchor.pathname === location.pathname &&
          anchor.search === location.search)
      ) {
        return;
      }
      event.preventDefault();
      // The fragment goes along: "/#pilot" from another page opens the landing at the form.
      this.navigate(anchor.pathname + anchor.search + anchor.hash);
    });
    void this.resolve();
  }

  /** Whether this site has a page at `path` — the menu shows a section once its page exists. */
  knows(path: string): boolean {
    return matchPath(this.routes, path) !== undefined;
  }

  navigate(url: string, options: { replace?: boolean } = {}): void {
    if (options.replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
    void this.resolve();
  }

  private async resolve(): Promise<void> {
    // In a classroom kiosk only the lesson's own pages open; anything else goes back to the way in.
    if (platform.role === 'student' && !allowedInKiosk(location.pathname)) {
      history.replaceState(null, '', '/join');
    }
    const id = ++this.loadId;
    const match = matchPath(this.routes, location.pathname + location.search);
    if (!match) {
      this.current = undefined;
      this.page = undefined;
      this.notFound = true;
      return;
    }
    const mod = await match.route.load();
    if (id !== this.loadId) return; // a newer navigation won
    this.current = match;
    this.page = mod.default;
    this.notFound = false;
    this.opened += 1;
    this.shown = location.pathname + location.search;
    const target = location.hash.slice(1);
    if (target) this.scrollTo(decodeURIComponent(target), id);
    else window.scrollTo(0, 0);
  }

  /**
   * Scrolls to a section of the page just opened. A page may draw it only after its own request
   * (the landing asks the server what kind of site this is), so it is looked for frame by frame,
   * up to about two seconds, and given up if another page has been opened meanwhile.
   */
  private scrollTo(section: string, loadId: number, frames = 120): void {
    if (loadId !== this.loadId) return;
    const element = document.getElementById(section);
    if (element) element.scrollIntoView();
    else if (frames > 0) requestAnimationFrame(() => this.scrollTo(section, loadId, frames - 1));
  }
}

export const router = new Router();
