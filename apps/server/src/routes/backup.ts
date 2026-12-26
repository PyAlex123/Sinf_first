import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyPluginCallback } from 'fastify';
import { BackupStatusSchema, type AdminBackupResponse, type Teacher } from '@sinf/shared';
import { requireSuperadmin } from '../auth/access.js';
import { requireTeacher } from '../auth/teacher.js';

/** When the site's data was last copied (stage 12, Z3; ADR-038), for the superadmin only. */
export const backupRoutes: FastifyPluginCallback = (app, _opts, done) => {
  const { db, config } = app.ctx;

  app.get(
    '/admin/backup',
    { preHandler: requireTeacher },
    async (request): Promise<AdminBackupResponse> => {
      requireSuperadmin(db, request.teacher as Teacher);
      let text: string;
      try {
        text = await readFile(join(config.dataDir, 'backup-status.json'), 'utf8');
      } catch {
        return { backup: null };
      }
      let raw: unknown = null;
      try {
        raw = JSON.parse(text);
      } catch {
        // Not JSON: treated below like any other word the site cannot read.
      }
      const status = BackupStatusSchema.safeParse(raw);
      if (status.success) return { backup: status.data };
      request.log.warn('backup-status.json is not readable');
      const at = new Date().toISOString();
      return { backup: { ok: false, at, lastOkAt: null, place: 'server', error: null } };
    },
  );

  done();
};
