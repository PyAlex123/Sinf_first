/**
 * Types shared by the components of `lib/ui` (STAGE7 R1). They live in a plain module so pages and
 * components import them the same way, without reaching into a component's module script.
 */

/** The names of the icons in `Icon.svelte`. */
export type IconName =
  | 'back'
  | 'forward'
  | 'play'
  | 'pause'
  | 'plus'
  | 'print'
  | 'pc'
  | 'school'
  | 'student'
  | 'lock'
  | 'unlock'
  | 'hand'
  | 'close'
  | 'check'
  | 'star'
  | 'clock'
  | 'skip'
  | 'screen'
  | 'home'
  | 'classes'
  | 'journal'
  | 'programs'
  | 'lessons'
  | 'ktp'
  | 'calendar'
  | 'help'
  | 'globe'
  | 'logout'
  | 'more'
  | 'eye'
  | 'eye-off'
  | 'search'
  | 'book'
  | 'flag'
  | 'down'
  | 'up'
  | 'menu'
  | 'edit'
  | 'trash'
  | 'folder'
  | 'refresh'
  | 'arrow'
  | 'target'
  | 'file-check'
  | 'download';

/** One action of a "⋯" menu (`MoreMenu.svelte`). */
export interface MenuItem {
  label: string;
  icon?: IconName;
  href?: string;
  /** The link is a file the browser saves (a ZIP of works), not a page. */
  download?: boolean;
  /** The link opens in a new window (the projector). */
  newTab?: boolean;
  onclick?: () => void;
  /** For what cannot be taken back: red, and below a line. */
  danger?: boolean;
}
