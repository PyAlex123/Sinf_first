<script lang="ts">
  import { t } from '../../../../lib/i18n/index.svelte.js';
  import NativeButton from './NativeButton.svelte';
  import NativeWindow from './NativeWindow.svelte';
  import type { RoomDialogKind } from './types.js';

  /**
   * The small windows of ⚙ Кабинет (K3, K4, K8): what they hold and where the buttons sit. C#:
   * `RoomWizard.cs` (room), `RoomComputersDialog.cs` (computers), `RoomAppsDialog.cs` (apps),
   * `PasswordDialogs.cs` (password); the others are `MessageBox`es of `MainForm.cs`. Nothing is
   * saved: the simulator only shows them.
   */
  interface Props {
    kind: RoomDialogKind;
    room: string;
    code: string;
    computers: { name: string; online: boolean }[];
    onclose: () => void;
  }

  let { kind, room, code, computers, onclose }: Props = $props();
  let roomName = $derived(room);

  const online = $derived(computers.filter((pc) => pc.online).length);
</script>

<div class="scrim">
  <NativeWindow
    title={t(`sim.dialog.${kind}.title`)}
    dialog
    width={520}
    {onclose}
    testid="sim-dialog"
  >
    {#if kind === 'room'}
      <div class="grid">
        <p>{t('sim.dialog.room.lead')}</p>
        <label>{t('sim.dialog.room.name')}<input bind:value={roomName} /></label>
        <div class="code">
          <span>{t('sim.dialog.room.code')}</span>
          <strong>{code}</strong>
        </div>
        <p class="muted">{t('sim.dialog.room.hint')}</p>
      </div>
      <div class="buttons">
        <NativeButton variant="ghost">{t('sim.dialog.room.newCode')}</NativeButton>
        <NativeButton>{t('sim.dialog.room.usb')}</NativeButton>
        <span class="gap"></span>
        <NativeButton variant="accent" onclick={onclose}>{t('sim.dialog.done')}</NativeButton>
      </div>
    {:else if kind === 'computers'}
      <p>
        {computers.length === 0
          ? t('sim.dialog.computers.none')
          : t('sim.dialog.computers.count', { online, known: computers.length })}
      </p>
      <table>
        <thead>
          <tr><th>{t('sim.dialog.computers.pc')}</th><th>{t('sim.dialog.computers.state')}</th></tr>
        </thead>
        <tbody>
          {#each computers as pc (pc.name)}
            <tr>
              <td>{pc.name}</td>
              <td class:ok={pc.online}>
                {pc.online ? t('sim.dialog.computers.on') : t('sim.dialog.computers.off')}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="muted">{t('sim.dialog.computers.hint')}</p>
      <div class="buttons">
        <NativeButton variant="ghost">{t('sim.dialog.computers.forget')}</NativeButton>
        <span class="gap"></span>
        <NativeButton variant="accent" onclick={onclose}>{t('sim.dialog.close')}</NativeButton>
      </div>
    {:else if kind === 'apps'}
      <p class="muted">{t('sim.dialog.apps.lead')}</p>
      <div class="add">
        <input placeholder={t('sim.dialog.apps.name')} />
        <NativeButton>{t('sim.dialog.apps.file')}</NativeButton>
        <NativeButton variant="accent">{t('sim.dialog.apps.add')}</NativeButton>
      </div>
      <p class="empty">{t('sim.dialog.apps.empty')}</p>
      <div class="buttons">
        <span class="gap"></span>
        <NativeButton variant="ghost" onclick={onclose}>{t('sim.dialog.cancel')}</NativeButton>
        <NativeButton variant="accent" onclick={onclose}>{t('sim.dialog.save')}</NativeButton>
      </div>
    {:else if kind === 'password'}
      <div class="grid">
        <p class="muted">{t('sim.dialog.password.lead')}</p>
        <label>{t('sim.dialog.password.one')}<input type="password" /></label>
        <label>{t('sim.dialog.password.two')}<input type="password" /></label>
      </div>
      <div class="buttons">
        <span class="gap"></span>
        <NativeButton variant="ghost" onclick={onclose}>{t('sim.dialog.later')}</NativeButton>
        <NativeButton variant="accent" onclick={onclose}>{t('sim.dialog.save')}</NativeButton>
      </div>
    {:else}
      <p>{t(`sim.dialog.${kind}.text`)}</p>
      <div class="buttons">
        <span class="gap"></span>
        <NativeButton variant="accent" onclick={onclose}>OK</NativeButton>
      </div>
    {/if}
  </NativeWindow>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 9;
    display: grid;
    place-items: center;
    background: var(--c-scrim);
  }
  p {
    margin: 0 0 var(--space-3);
  }
  .muted {
    color: var(--c-muted);
    font-size: var(--text-xs);
  }
  .grid {
    display: grid;
    gap: var(--space-3);
  }
  .grid p {
    margin: 0;
  }
  label {
    display: grid;
    gap: var(--space-1);
    font-weight: 600;
  }
  input {
    height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    font: inherit;
  }
  .code {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }
  .code strong {
    font-size: var(--text-2xl);
    letter-spacing: 0.08em;
    color: var(--c-accent-ink);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: var(--space-3);
  }
  th,
  td {
    text-align: left;
    padding: var(--space-1) var(--space-2);
    border-bottom: 1px solid var(--c-line-soft);
  }
  td.ok {
    color: var(--c-ok);
    font-weight: 600;
  }
  .add {
    display: flex;
    gap: var(--space-2);
  }
  .add input {
    flex: 1;
  }
  .empty {
    margin: var(--space-4) 0;
    padding: var(--space-4);
    text-align: center;
    color: var(--c-muted);
    border: 1px dashed var(--c-line-strong);
    border-radius: var(--radius-sm);
  }
  .buttons {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-5);
  }
  .gap {
    flex: 1;
  }
</style>
