<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  /**
   * A button of the Windows app (stage 10, S3), drawn the way the new look wants it: rounded, a
   * hair of depth, a clear accent for the one main action. C#: `apps/desktop/NativeStyle.cs` (S4),
   * today the pills of `ProgramPanel.cs` and the buttons of `TeacherPanel.cs`.
   */
  interface Props extends HTMLButtonAttributes {
    variant?: 'accent' | 'plain' | 'sun' | 'danger' | 'ghost' | 'dark';
    size?: 'sm' | 'md' | 'lg';
    children: Snippet;
  }

  let { variant = 'plain', size = 'md', children, type = 'button', ...rest }: Props = $props();
</script>

<button class="nb {variant} {size}" {type} {...rest}>{@render children()}</button>

<style>
  .nb {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    font: inherit;
    font-weight: 600;
    border-radius: var(--radius-sm);
    border: 1px solid var(--c-line-strong);
    background: var(--c-surface);
    color: var(--c-text);
    cursor: pointer;
    white-space: nowrap;
    box-shadow: var(--shadow-sm);
    transition:
      background-color 80ms linear,
      transform 80ms linear;
  }
  .nb:hover {
    background: var(--c-surface-2);
  }
  .nb:active {
    transform: translateY(1px);
    box-shadow: none;
  }
  .nb:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
  .nb:disabled {
    opacity: 0.5;
    cursor: default;
    transform: none;
  }
  .sm {
    min-height: 28px;
    padding: 0 var(--space-3);
    font-size: var(--text-sm);
  }
  .md {
    min-height: 34px;
    padding: 0 var(--space-4);
    font-size: var(--text-sm);
  }
  .lg {
    min-height: 44px;
    padding: 0 var(--space-5);
    font-size: var(--text-md);
    border-radius: var(--radius);
  }
  .accent {
    background: var(--c-accent);
    border-color: var(--c-accent-strong);
    color: var(--c-on-accent);
  }
  .accent:hover {
    background: var(--c-accent-strong);
  }
  .sun {
    background: var(--c-sun);
    border-color: var(--c-sun-strong);
    color: var(--c-on-sun);
  }
  .sun:hover {
    background: var(--c-sun-strong);
  }
  .danger {
    background: var(--c-danger);
    border-color: var(--c-danger-strong);
    color: var(--c-on-accent);
  }
  .danger:hover {
    background: var(--c-danger-strong);
  }
  .dark {
    background: var(--c-forest-2);
    border-color: var(--c-forest-line);
    color: var(--c-on-forest);
    box-shadow: none;
  }
  .dark:hover {
    background: var(--c-forest);
  }
  .ghost {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
  }
  .ghost:hover {
    background: var(--c-surface-2);
  }
</style>
