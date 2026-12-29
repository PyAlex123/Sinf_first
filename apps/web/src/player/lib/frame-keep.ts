/**
 * What the author's engine keeps between its screens (ADR-041): a half-made site, a cartoon. The
 * frame has no storage, so the lesson page holds it — in the tab, to survive the page being opened
 * again. Only one child's work is held at a time: the next one at this computer starts clean.
 */
const PREFIX = 'sinf.frame:';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export class FrameKeep {
  private readonly values = new Map<string, string>();
  private readonly name: string;

  /** `name` — whose work it is; empty — nothing is written anywhere. */
  constructor(
    name: string,
    private readonly store: Store | null = tabStore(),
  ) {
    this.name = name === '' ? '' : PREFIX + name;
    if (this.name === '' || !this.store) return;
    for (const key of ownKeys(this.store)) {
      if (key !== this.name) this.store.removeItem(key);
    }
    for (const [key, value] of read(this.store.getItem(this.name))) this.values.set(key, value);
  }

  all(): Record<string, string> {
    return Object.fromEntries(this.values);
  }

  set(key: string, value: string | null): void {
    if (value === null) this.values.delete(key);
    else this.values.set(key, value);
    if (this.name === '' || !this.store) return;
    try {
      this.store.setItem(this.name, JSON.stringify(this.all()));
    } catch {
      // The tab's storage is full: the work stays in memory until the page is closed.
    }
  }
}

function tabStore(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null; // storage is forbidden in this browser
  }
}

function ownKeys(store: Store): string[] {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  return keys;
}

function read(text: string | null): [string, string][] {
  if (text === null) return [];
  try {
    const data: unknown = JSON.parse(text);
    if (typeof data !== 'object' || data === null) return [];
    return Object.entries(data).filter((e): e is [string, string] => typeof e[1] === 'string');
  } catch {
    return [];
  }
}
