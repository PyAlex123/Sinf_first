import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AdminBackupResponseSchema } from '@sinf/shared';
import { ensureSuperadmin } from '../src/db/seed.js';
import { loginTeacher, testApp, type TestApp } from './helpers.js';

/** Stage 12, Z3 (ADR-038): the superadmin sees when the data was last copied. */
const ROOT = { email: 'root@sinf.uz', password: 'root-pass-1234' };

let t: TestApp | null = null;
afterEach(async () => {
  await t?.close();
  t = null;
});

describe('GET /api/admin/backup', () => {
  it('is what the copying service wrote, and the superadmin’s alone', async () => {
    t = await testApp();
    ensureSuperadmin(t.database.db, ROOT);
    const login = await t.app.inject({ method: 'POST', url: '/api/auth/teacher', payload: ROOT });
    const cookie = String(login.headers['set-cookie']).split(';')[0] ?? '';
    const ask = async (as: string) =>
      t!.app.inject({ method: 'GET', url: '/api/admin/backup', headers: { cookie: as } });
    const read = async () => AdminBackupResponseSchema.parse((await ask(cookie)).json()).backup;

    expect((await ask(await loginTeacher(t.app))).statusCode).toBe(404);
    expect(await read()).toBeNull();

    // The very line deploy/backup/backup.sh prints.
    const { dataDir } = t.app.ctx.config;
    mkdirSync(dataDir, { recursive: true });
    const file = join(dataDir, 'backup-status.json');
    writeFileSync(
      file,
      '{"ok":true,"at":"2026-12-26T23:07:03Z","lastOkAt":"2026-12-26T23:07:03Z","place":"s3","error":null}\n',
    );
    expect(await read()).toMatchObject({ ok: true, place: 's3' });

    // A word it cannot read is a failure, never "all is well".
    writeFileSync(file, '{"ok":tr');
    expect(await read()).toMatchObject({ ok: false, lastOkAt: null });
  });
});
