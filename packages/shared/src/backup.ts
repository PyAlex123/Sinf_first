import { z } from 'zod';

/**
 * What the site's copying service wrote about its last run (stage 12, Z3; ADR-038):
 * `backup-status.json` in the data folder, made by deploy/backup/backup.sh. Not strict: an older
 * site must read what a newer service adds.
 */
export const BackupStatusSchema = z.object({
  ok: z.boolean(),
  at: z.iso.datetime(),
  /** The last good copy; null — there has never been one. */
  lastOkAt: z.iso.datetime().nullable(),
  /** `s3` — outside this server; `server` — on its own disk, lost together with it. */
  place: z.enum(['s3', 'server']),
  error: z.string().nullable(),
});
export type BackupStatus = z.infer<typeof BackupStatusSchema>;

export const AdminBackupResponseSchema = z.strictObject({
  /** Null — nothing copies this site's data (a laptop, a server without the service). */
  backup: BackupStatusSchema.nullable(),
});
export type AdminBackupResponse = z.infer<typeof AdminBackupResponseSchema>;

/** Copies are made every 15 minutes, or once a day on the server itself. */
const LATE_AFTER_MS = { s3: 2 * 3_600_000, server: 26 * 3_600_000 } as const;

export type BackupHealth = 'none' | 'failed' | 'late' | 'here-only' | 'ok';

/** How worried to be: a copying that silently stopped is worse than none that was promised. */
export function backupHealth(status: BackupStatus | null, now: number): BackupHealth {
  if (!status) return 'none';
  if (!status.ok || !status.lastOkAt) return 'failed';
  if (now - Date.parse(status.lastOkAt) > LATE_AFTER_MS[status.place]) return 'late';
  return status.place === 'server' ? 'here-only' : 'ok';
}
