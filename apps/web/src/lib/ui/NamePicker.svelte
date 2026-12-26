<script lang="ts" generics="T extends { id: string; firstName: string; lastName: string }">
  import Avatar from './Avatar.svelte';

  /**
   * "Find yourself" (CLAUDE.md §4.1; ADR-027): every child of the class as a big card with the
   * initials, the first name in bold and the last name under it. The same list on a classroom
   * computer, in a browser and at home ("Мои работы").
   */
  let {
    students,
    onpick,
    hint,
  }: {
    students: readonly T[];
    onpick: (student: T) => void;
    /** A line under the list, not a button: "not on the list? tell the teacher". */
    hint?: string | undefined;
  } = $props();
</script>

<div class="names">
  {#each students as s (s.id)}
    <button type="button" onclick={() => onpick(s)}>
      <Avatar name={`${s.firstName} ${s.lastName}`} size={44} />
      <span class="who">
        <b>{s.firstName}</b>
        <span class="last">{s.lastName}</span>
      </span>
    </button>
  {/each}
</div>
{#if hint}<p class="hint">{hint}</p>{/if}

<style>
  .names {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: var(--space-3);
    width: 100%;
  }
  button {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 68px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: 0 3px 0 var(--c-line);
    color: var(--c-dark);
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--c-accent);
    background: var(--c-accent-softer);
  }
  button:active {
    transform: translateY(2px);
    box-shadow: 0 1px 0 var(--c-line);
  }
  .who {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: var(--leading-tight);
  }
  .who b {
    font-size: var(--text-lg);
    font-weight: 800;
  }
  .last {
    color: var(--c-muted);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .who b,
  .last {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hint {
    margin: var(--space-4) 0 0;
    color: var(--c-muted);
    text-align: center;
  }
  /* A phone: two columns, as on the canvas. */
  @media (max-width: 560px) {
    .names {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-2);
    }
    button {
      gap: var(--space-2);
      padding: var(--space-2);
    }
    .who b {
      font-size: var(--text-md);
    }
  }
</style>
