/**
 * After a page change (STAGE7 R1): the browser tab is named after the page's h1 ("8А — Sinf"), so
 * the history and the taskbar say where the teacher is; and on a navigation — not the first page of
 * a visit — focus moves to that h1, so a screen reader announces the new page instead of silence.
 *
 * Pages load their data after they appear, so the h1 may come (or change its text) a moment later:
 * we watch the page for a few seconds and then stop, to cost nothing on a weak PC (CLAUDE.md §3.1).
 */

const WATCH_MS = 5000;
const SUFFIX = ' — Sinf';

let siteTitle: string | null = null;

export function followHeading(focus: boolean): () => void {
  siteTitle ??= document.title;
  const home = location.pathname === '/';
  let focused = !focus;
  document.title = siteTitle;

  const update = (): void => {
    const h1 = document.querySelector<HTMLElement>('main h1') ?? document.querySelector('h1');
    const text = h1?.textContent?.replace(/\s+/g, ' ').trim();
    if (!h1 || !text) return;
    if (!home) document.title = text + SUFFIX;
    if (focused) return;
    focused = true;
    // Only when nothing else holds focus: a page that focused its own field knows better.
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
    h1.focus({ preventScroll: true });
  };

  const observer = new MutationObserver(update);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  const timer = setTimeout(() => observer.disconnect(), WATCH_MS);
  update();
  return () => {
    observer.disconnect();
    clearTimeout(timer);
  };
}
