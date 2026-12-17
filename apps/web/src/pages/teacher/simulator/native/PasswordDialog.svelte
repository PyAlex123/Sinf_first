<script lang="ts">
  import { t } from '../../../../lib/i18n/index.svelte.js';
  import NativeButton from './NativeButton.svelte';
  import NativeWindow from './NativeWindow.svelte';

  /**
   * The administrator's way out of a student computer (CLAUDE.md §8, ADR-014 4а): "Выход" on the
   * waiting screen or Ctrl+Alt+Shift+F12, then the room's password. C#: `PasswordDialogs.cs`. In the
   * simulator any password does: it only shows the window.
   */
  interface Props {
    onexit: () => void;
    oncancel: () => void;
  }

  let { onexit, oncancel }: Props = $props();
  let password = $state('');
  let wrong = $state(false);

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (password.trim().length === 0) {
      wrong = true;
      return;
    }
    onexit();
  }
</script>

<div class="scrim">
  <NativeWindow title={t('sim.password.title')} dialog width={440} onclose={oncancel}>
    <form onsubmit={submit}>
      <label>
        {t('sim.password.label')}
        <!-- svelte-ignore a11y_autofocus -->
        <input type="password" bind:value={password} autofocus data-sim-password />
      </label>
      {#if wrong}<p class="wrong">{t('sim.password.wrong')}</p>{/if}
      <p class="hint">{t('sim.password.hint')}</p>
      <div class="buttons">
        <NativeButton variant="ghost" onclick={oncancel}>{t('sim.password.cancel')}</NativeButton>
        <NativeButton variant="accent" type="submit">{t('sim.password.exit')}</NativeButton>
      </div>
    </form>
  </NativeWindow>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: grid;
    place-items: center;
    background: var(--c-scrim);
  }
  form {
    display: grid;
    gap: var(--space-3);
  }
  label {
    display: grid;
    gap: var(--space-1);
    font-weight: 600;
  }
  input {
    height: var(--control);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    font: inherit;
  }
  input:focus {
    outline: none;
    box-shadow: var(--focus-ring);
  }
  .wrong {
    margin: 0;
    color: var(--c-danger);
  }
  .hint {
    margin: 0;
    color: var(--c-muted);
    font-size: var(--text-xs);
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
