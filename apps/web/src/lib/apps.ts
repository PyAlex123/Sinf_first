import { isRoomAppId, type AppId, type RoomApp } from '@sinf/shared';
import { t } from './i18n/index.svelte.js';

/**
 * A program tile's name: one of the eight by the interface's language, a classroom's own (K8) as the
 * teacher wrote it on the teacher's computer.
 */
export function appName(app: AppId, room: readonly RoomApp[] | undefined): string {
  if (isRoomAppId(app)) return room?.find((r) => r.id === app)?.name ?? app;
  return t(`apps.${app}`);
}
