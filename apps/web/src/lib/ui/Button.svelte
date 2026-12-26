<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  /**
   * One button for the whole platform (ADR-010). The variant says how loud the action is, so a page
   * reads at a glance: one `primary`, `secondary` for the usual, `ghost` for the quiet ones and
   * `danger` for what cannot be taken back — removing a child, unpairing a computer. On the one dark
   * card of a screen, `sun` starts and `on-dark` is the second choice.
   */
  type Variant =
    | 'primary'
    | 'secondary'
    | 'ghost'
    | 'danger'
    | 'danger-ghost'
    /** Saffron: the one "start" on a dark card. */
    | 'sun'
    /** An outlined button on a dark card. */
    | 'on-dark';
  type Size = 'sm' | 'md' | 'lg' | 'xl';

  let {
    variant = 'primary',
    size = 'md',
    href,
    target,
    download = false,
    disabled = false,
    block = false,
    type = 'button',
    children,
    ...rest
  }: {
    variant?: Variant;
    size?: Size;
    href?: string;
    /** `_blank`: the link opens in a new window (the projector); the router then leaves it alone. */
    target?: string;
    /** The link is a file to save (the journal in Excel); the router then leaves it alone. */
    download?: boolean;
    disabled?: boolean;
    /** Fills the width of its container: forms on a phone, the student's big buttons. */
    block?: boolean;
    children: Snippet;
  } & HTMLButtonAttributes = $props();

  // A link-button keeps its `data-*` and `aria-*` marks (tests and screen readers find it by them);
  // the button-only attributes stay off the `<a>`.
  const linkAttrs = $derived(
    Object.fromEntries(
      Object.entries(rest).filter(([k]) => k.startsWith('data-') || k.startsWith('aria-')),
    ) as Record<`data-${string}` | `aria-${string}`, string>,
  );
</script>

{#if href && !disabled}
  <a
    class="btn {variant} {size}"
    class:block
    {href}
    {target}
    rel={target === '_blank' ? 'noopener' : undefined}
    download={download ? '' : undefined}
    {...linkAttrs}
    role="button">{@render children()}</a
  >
{:else}
  <button class="btn {variant} {size}" class:block {type} {disabled} {...rest}>
    {@render children()}
  </button>
{/if}

<style>
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    min-height: var(--control);
    padding: 0 var(--space-4);
    border: 1px solid transparent;
    border-radius: var(--radius);
    font-weight: 600;
    text-decoration: none;
    line-height: var(--leading-tight);
    white-space: nowrap;
    user-select: none;
    transition:
      background-color 0.12s,
      border-color 0.12s,
      color 0.12s;
  }
  .btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .sm {
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    font-size: var(--text-sm);
  }
  .lg {
    min-height: var(--control-lg);
    padding: 0 var(--space-5);
    font-size: var(--text-lg);
  }
  .xl {
    min-height: var(--tap);
    padding: 0 var(--space-6);
    font-size: var(--text-lg);
    border-radius: var(--radius-lg);
  }

  .primary {
    background: var(--c-accent);
    color: var(--c-on-accent);
    box-shadow: var(--depth-accent);
  }
  .primary:not(:disabled):hover {
    background: var(--c-accent-strong);
  }

  .secondary {
    background: var(--c-surface);
    color: var(--c-dark);
    border-color: var(--c-line-strong);
    box-shadow: var(--depth-plain);
  }
  .secondary:not(:disabled):hover {
    background: var(--c-bg-2);
    border-color: var(--c-muted);
  }

  /* The quiet one: it must not compete with the accent, so it carries no colour of its own. */
  .ghost {
    background: transparent;
    color: var(--c-muted);
  }
  .ghost:not(:disabled):hover {
    background: var(--c-bg-2);
    color: var(--c-dark);
  }

  .danger {
    background: var(--c-danger);
    color: var(--c-on-accent);
    box-shadow: var(--depth-accent);
  }
  .danger:not(:disabled):hover {
    background: var(--c-danger-strong);
  }

  /* Deleting is not a routine action, so it never looks like one. */
  .danger-ghost {
    background: transparent;
    color: var(--c-danger);
  }
  .danger-ghost:not(:disabled):hover {
    background: var(--c-danger-soft);
  }

  .sun {
    background: var(--c-sun);
    color: var(--c-on-sun);
    font-weight: 800;
    box-shadow: var(--depth-sun);
  }
  .sun:not(:disabled):hover {
    background: var(--c-sun-strong);
  }

  .on-dark {
    background: transparent;
    color: var(--c-on-forest);
    border-color: var(--c-forest-line);
  }
  .on-dark:not(:disabled):hover {
    background: var(--c-forest-2);
  }

  .block {
    width: 100%;
  }
</style>
