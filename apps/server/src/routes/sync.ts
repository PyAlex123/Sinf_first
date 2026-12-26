import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import {
  LessonSyncBundleSchema,
  ScreenshotSyncSchema,
  TeachingSyncSchema,
  type LessonSyncResponse,
  type ScreenshotSyncResponse,
  type SchoolSnapshot,
  type SyncStatus,
  type TeachingPull,
  type TeachingSyncResponse,
} from '@sinf/shared';
import { requireDevice } from '../auth/access.js';
import { requireTeacher } from '../auth/teacher.js';
import { notFound } from '../errors.js';
import { buildSchoolSnapshot } from '../sync/snapshot.js';
import { receiveLessonBundle, receiveScreenshot } from '../sync/receive.js';
import { mergeTeaching, schoolTeacherIds, teachingChanges } from '../sync/teaching.js';
import type { SyncWorker } from '../sync/worker.js';

/**
 * The two sides of S2.6 in one file, because they are two halves of one conversation (ADR-011):
 *
 * — the platform answers a paired school computer: here is your school's roster, and yes, I have
 *   this lesson;
 * — the school computer answers its own teacher: everything is sent, or N lessons are waiting.
 *
 * Both platform routes go through `requireDevice`, the way the lesson material does (S2.5).
 */
/** `since` — the `until` of the last answer; empty or absent — everything. */
const TeachingQuery = z.object({ since: z.string().max(40).default('') });

export const syncRoutes: FastifyPluginCallback<{ worker: SyncWorker | null }> = (
  app,
  opts,
  done,
) => {
  const { db } = app.ctx;
  const { worker } = opts;

  app.get('/sync/snapshot', async (request): Promise<SchoolSnapshot> => {
    const device = await requireDevice(db, request.headers.authorization);
    const snapshot = buildSchoolSnapshot(db, device.schoolId);
    if (!snapshot) throw notFound('School');
    return snapshot;
  });

  app.post('/sync/lesson', async (request): Promise<LessonSyncResponse> => {
    const device = await requireDevice(db, request.headers.authorization);
    const bundle = LessonSyncBundleSchema.parse(request.body);
    return receiveLessonBundle(db, device, bundle);
  });

  /**
   * What the school's teachers keep for themselves — the preparation read, the notes to the screens
   * (stage 9; ADR-030): what changed on the platform since the computer last asked.
   */
  app.get('/sync/teaching', async (request): Promise<TeachingPull> => {
    const device = await requireDevice(db, request.headers.authorization);
    const { since } = TeachingQuery.parse(request.query);
    return teachingChanges(db, schoolTeacherIds(db, device.schoolId), since);
  });

  /** The same, the other way: what changed on the school computer. */
  app.post('/sync/teaching', async (request): Promise<TeachingSyncResponse> => {
    const device = await requireDevice(db, request.headers.authorization);
    const data = TeachingSyncSchema.parse(request.body);
    const merged = mergeTeaching(db, data, new Set(schoolTeacherIds(db, device.schoolId)));
    return { ok: true, ...merged };
  });

  /** A screenshot of a lesson this platform already has (H10). */
  app.post(
    '/sync/screenshot',
    { bodyLimit: 1024 * 1024 },
    async (request): Promise<ScreenshotSyncResponse> => {
      const device = await requireDevice(db, request.headers.authorization);
      const shot = ScreenshotSyncSchema.parse(request.body);
      return receiveScreenshot(db, app.ctx.config.dataDir, device, shot);
    },
  );

  /** What the teacher sees on a school computer; on the platform it simply says so. */
  app.get('/sync/status', { preHandler: requireTeacher }, (): SyncStatus => {
    return (
      worker?.status() ?? {
        mode: 'platform',
        pending: 0,
        pendingShots: 0,
        pendingFiles: 0,
        lastSyncAt: null,
        lastError: null,
        rosterAt: null,
      }
    );
  });

  /** "Send now": the teacher saw that something is waiting and has just plugged the cable back in. */
  app.post('/sync/now', { preHandler: requireTeacher }, async (): Promise<SyncStatus> => {
    if (worker) await worker.syncNow();
    return (
      worker?.status() ?? {
        mode: 'platform',
        pending: 0,
        pendingShots: 0,
        pendingFiles: 0,
        lastSyncAt: null,
        lastError: null,
        rosterAt: null,
      }
    );
  });

  done();
};
