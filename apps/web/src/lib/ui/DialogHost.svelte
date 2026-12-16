<script lang="ts">
  import { t } from '../i18n/index.svelte.js';
  import Button from './Button.svelte';
  import { dialogs } from './dialogs.svelte.js';
  import Icon from './Icon.svelte';

  /**
   * Shows what pages ask through `dialogs` (STAGE7 R1): one modal at a time and the toasts. The
   * modal is the browser's own `<dialog>`, so focus stays inside it and Esc closes it without any
   * code of ours; focus goes back to where it was when it closes.
   */
  let box = $state<HTMLDialogElement | null>(null);
  let answer = $state('');
  const request = $derived(dialogs.current);

  $effect(() => {
    if (!box) return;
    if (request) {
      answer = request.kind === 'ask' ? request.value : '';
      if (!box.open) box.showModal();
    } else if (box.open) {
      box.close();
    }
  });

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (!request || request.kind === 'choose') return;
    dialogs.settle(request.kind === 'ask' ? answer.trim() : true);
  }
</script>

<dialog
  bind:this={box}
  class="dialog"
  aria-labelledby="dialog-title"
  onclose={() => dialogs.settle(null)}
>
  {#if request}
    <form method="dialog" onsubmit={submit}>
      <h2 id="dialog-title">{request.title}</h2>
      {#if request.kind === 'confirm' || request.kind === 'choose'}
        {#if request.text}<p class="text">{request.text}</p>{/if}
      {:else}
        <label class="field">
          <span>{request.label}</span>
          {#if request.multiline}
            <textarea bind:value={answer} rows="4"></textarea>
          {:else}
            <input bind:value={answer} />
          {/if}
        </label>
      {/if}
      <div class="actions">
        <Button variant="ghost" onclick={() => dialogs.settle(null)}>{t('common.cancel')}</Button>
        {#if request.kind === 'choose'}
          {#each request.options as option (option.id)}
            <Button
              variant={option.variant ?? 'secondary'}
              data-choice={option.id}
              onclick={() => dialogs.settle(option.id)}>{option.label}</Button
            >
          {/each}
        {:else}
          <Button
            type="submit"
            variant={request.kind === 'confirm' && request.danger ? 'danger' : 'primary'}
            >{request.confirm}</Button
          >
        {/if}
      </div>
    </form>
  {/if}
</dialog>

{#if dialogs.toasts.length > 0}
  <div class="toasts">
    {#each dialogs.toasts as item (item.id)}
      <div class="toast {item.kind}" role={item.kind === 'error' ? 'alert' : 'status'}>
        <span>{item.text}</span>
        <button
          type="button"
          class="x"
          aria-label={t('dialog.toastClose')}
          onclick={() => dialogs.dismiss(item.id)}><Icon name="close" size={18} /></button
        >
      </div>
    {/each}
  </div>
{/if}

<style>
  .dialog {
    width: min(540px, calc(100vw - 2 * var(--space-4)));
    padding: var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    color: var(--c-text);
    box-shadow: var(--shadow-lg);
  }
  .dialog::backdrop {
    background: var(--c-scrim);
  }
  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
  }
  .text {
    margin: 0;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    font-weight: 600;
    color: var(--c-dark);
  }
  input,
  textarea {
    min-height: var(--control);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius);
    background: var(--c-surface);
    font-weight: 400;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-5);
    flex-wrap: wrap;
  }
  .toasts {
    position: fixed;
    right: var(--space-4);
    bottom: var(--space-4);
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-width: min(420px, calc(100vw - 2 * var(--space-4)));
  }
  .toast {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
    border-radius: var(--radius);
    background: var(--c-forest);
    color: var(--c-on-forest);
    box-shadow: var(--shadow-lg);
  }
  .toast.error {
    background: var(--c-danger-strong);
  }
  .toast span {
    flex: 1 1 auto;
  }
  .x {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--control);
    height: var(--control);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
  }
</style>
