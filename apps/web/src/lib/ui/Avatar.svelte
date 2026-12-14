<script lang="ts">
  /**
   * A person's initials in a circle (ADR-027). No photos — we keep no faces of children
   * (CLAUDE.md §3.4) — and the initials are hidden from screen readers, which read the name beside.
   */
  let {
    name,
    size = 36,
    tone = 'mint',
  }: {
    name: string;
    size?: number;
    /** `sun` — the child greeted on the way in (ADR-027); `mint` everywhere else. */
    tone?: 'mint' | 'sun';
  } = $props();

  const initials = $derived(
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join(''),
  );
</script>

<span class="avatar {tone}" style:--size="{size}px" aria-hidden="true">{initials}</span>

<style>
  .avatar {
    flex: none;
    width: var(--size);
    height: var(--size);
    border-radius: 50%;
    background: var(--c-accent-soft);
    color: var(--c-accent-ink);
    font-size: calc(var(--size) * 0.37);
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .sun {
    background: var(--c-sun);
    color: var(--c-on-sun);
    box-shadow: inset 0 calc(var(--size) * -0.05) 0 var(--c-sun-strong);
  }
</style>
