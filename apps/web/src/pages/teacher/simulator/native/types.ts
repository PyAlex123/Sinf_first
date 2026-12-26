/** Types the simulator's Windows parts share with its page (stage 10, S3). */

/** A line of the ⚙ Кабинет menu (`MainForm.cs`, `roomMenu`). */
export interface NativeMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  /** A line above this item. */
  divider?: boolean;
}

/** The small windows of ⚙ Кабинет the simulator shows. */
export type RoomDialogKind = 'room' | 'computers' | 'apps' | 'password' | 'school' | 'update';

/** The buttons of the teacher's small panel over programs (K5, `TeacherPanel.cs`). */
export type MiniPanelAction = 'attention' | 'next' | 'stop' | 'back';
