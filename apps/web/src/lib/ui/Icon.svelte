<script lang="ts">
  import type { IconName } from './types.js';

  /**
   * The icon set of the platform: hand-drawn paths, no icon library (CLAUDE.md §3.1 — a dependency
   * has to earn its weight, and sixteen paths cost about two kilobytes).
   *
   * An icon never carries meaning alone. Either a word stands next to it, or the control around it
   * has an aria-label; the icon itself is hidden from screen readers.
   */

  let { name, size = 20 }: { name: IconName; size?: number } = $props();

  const paths: Record<IconName, string> = {
    back: 'M15 5l-7 7 7 7',
    forward: 'M9 5l7 7-7 7',
    play: 'M8 5l11 7-11 7z',
    pause: 'M9 5v14M15 5v14',
    plus: 'M12 5v14M5 12h14',
    print: 'M7 9V4h10v5M7 18H5v-6h14v6h-2M7 14h10v6H7z',
    pc: 'M3 5h18v11H3zM9 20h6M12 16v4',
    school: 'M3 10l9-5 9 5v10H3zM9 20v-6h6v6',
    student: 'M12 4a4 4 0 110 8 4 4 0 010-8zM4 21a8 8 0 0116 0',
    lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3',
    unlock: 'M6 11h12v9H6zM9 11V8a3 3 0 015.6-1.5',
    hand: 'M8 13V5a1.5 1.5 0 013 0v6m0-2a1.5 1.5 0 013 0v2m0-1a1.5 1.5 0 013 0v5a6 6 0 01-6 6h-1a6 6 0 01-6-6v-2',
    close: 'M6 6l12 12M18 6L6 18',
    check: 'M5 13l4 4 10-10',
    star: 'M12 4l2.4 5 5.6.7-4 3.9 1 5.4-5-2.7-5 2.7 1-5.4-4-3.9 5.6-.7z',
    clock: 'M12 3a9 9 0 110 18 9 9 0 010-18zM12 7v5l4 2',
    skip: 'M6 5l8 7-8 7zM17 5v14',
    screen: 'M3 5h18v11H3zM8 20h8',
    home: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z',
    classes: 'M2 9l10-5 10 5-10 5zM6 11.5V16c3.5 2.5 8.5 2.5 12 0v-4.5M22 9v5',
    journal: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
    programs: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    lessons: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11',
    ktp: 'M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M8 11h8M8 15h5',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
    help: 'M12 3a9 9 0 110 18 9 9 0 010-18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01',
    globe:
      'M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18',
    logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
    more: 'M5 11a1 1 0 110 2 1 1 0 010-2zM12 11a1 1 0 110 2 1 1 0 010-2zM19 11a1 1 0 110 2 1 1 0 010-2z',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 9a3 3 0 110 6 3 3 0 010-6z',
    'eye-off':
      'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 9a3 3 0 110 6 3 3 0 010-6zM4 4l16 16',
    search: 'M11 4a7 7 0 110 14 7 7 0 010-14zM20 20l-4-4',
    book: 'M3 5h6a3 3 0 013 3v12a2 2 0 00-2-2H3zM21 5h-6a3 3 0 00-3 3v12a2 2 0 012-2h7z',
    flag: 'M5 21V4h11l-2 4 2 4H5',
    down: 'M6 9l6 6 6-6',
    up: 'M6 15l6-6 6 6',
    menu: 'M4 6h16M4 12h16M4 18h16',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    folder: 'M3 6h6l2 2h10v11H3z',
    refresh: 'M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    target:
      'M12 3a9 9 0 110 18 9 9 0 010-18zM12 7a5 5 0 110 10 5 5 0 010-10zM12 11a1 1 0 110 2 1 1 0 010-2z',
    'file-check': 'M14 3H6v18h12V7zM14 3v4h4M9 14l2 2 4-4',
    download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  };
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"><path d={paths[name]} /></svg
>

<style>
  .icon {
    flex: none;
    display: block;
  }
</style>
