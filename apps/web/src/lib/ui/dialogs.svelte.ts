/**
 * The platform's own "Are you sure?", "Type a name" and "Saved" (STAGE7 R1): the browser's
 * `confirm()` and `prompt()` look foreign, cannot be translated and block the lesson's socket, so
 * pages ask through these instead. One host component (`DialogHost.svelte`, mounted in `App.svelte`)
 * shows whatever is asked.
 */

export interface ConfirmRequest {
  kind: 'confirm';
  title: string;
  text?: string;
  /** The words on the button that does it: "Remove", not "OK". */
  confirm: string;
  /** For what cannot be taken back: the button turns red. */
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

export interface AskRequest {
  kind: 'ask';
  title: string;
  label: string;
  value: string;
  confirm: string;
  /** A longer answer (a comment, a reason) gets a text area. */
  multiline?: boolean;
  resolve: (value: string | null) => void;
}

/** One of several ways to go on (stage 9): "End the lesson", "Go on later". */
export interface ChoiceOption {
  id: string;
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
}

export interface ChooseRequest {
  kind: 'choose';
  title: string;
  text?: string;
  /** In the order of the buttons; "Cancel" is always there besides them. */
  options: ChoiceOption[];
  resolve: (id: string | null) => void;
}

export type DialogRequest = ConfirmRequest | AskRequest | ChooseRequest;

export interface ToastItem {
  id: number;
  text: string;
  kind: 'ok' | 'error' | 'info';
}

class Dialogs {
  current = $state.raw<DialogRequest | null>(null);
  toasts = $state<ToastItem[]>([]);
  private next = 0;

  confirm(options: Omit<ConfirmRequest, 'kind' | 'resolve'>): Promise<boolean> {
    this.settle(null);
    return new Promise((resolve) => {
      this.current = { kind: 'confirm', ...options, resolve };
    });
  }

  ask(
    options: Omit<AskRequest, 'kind' | 'resolve' | 'value'> & { value?: string },
  ): Promise<string | null> {
    this.settle(null);
    return new Promise((resolve) => {
      this.current = { kind: 'ask', value: '', ...options, resolve };
    });
  }

  /** Which of the ways the person took; null — none ("Cancel", Esc). */
  choose(options: Omit<ChooseRequest, 'kind' | 'resolve'>): Promise<string | null> {
    this.settle(null);
    return new Promise((resolve) => {
      this.current = { kind: 'choose', ...options, resolve };
    });
  }

  /** Called by the host when the dialog closes, whichever way; a newer question cancels an older one. */
  settle(answer: boolean | string | null): void {
    const request = this.current;
    this.current = null;
    if (!request) return;
    if (request.kind === 'confirm') request.resolve(answer === true);
    else request.resolve(typeof answer === 'string' ? answer : null);
  }

  /** A short line in the corner that goes away by itself; errors stay until closed. */
  toast(text: string, kind: ToastItem['kind'] = 'ok'): void {
    const id = ++this.next;
    this.toasts = [...this.toasts.slice(-2), { id, text, kind }];
    if (kind !== 'error') setTimeout(() => this.dismiss(id), 4000);
  }

  dismiss(id: number): void {
    this.toasts = this.toasts.filter((item) => item.id !== id);
  }
}

export const dialogs = new Dialogs();
