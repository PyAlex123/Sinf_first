import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import {
  CalendarQuerySchema,
  CreateSessionSchema,
  type CalendarResponse,
  type SessionResponse,
  type SessionState,
  type Teacher,
} from '@sinf/shared';
import { requireClass, requireSessionClass } from '../auth/access.js';
import { requireTeacher } from '../auth/teacher.js';
import { teacherCalendar } from '../services/calendar.js';
import { requireClassroomLesson } from '../services/licenses.js';
import { isPrepared } from '../services/teaching.js';
import type { SessionStore } from '../realtime/session-store.js';

const Params = z.object({ id: z.string().min(1) });

/** Teacher-side session management (STAGE1 S1.7 slice). */
export const sessionRoutes: FastifyPluginCallback<{ store: SessionStore }> = (app, opts, done) => {
  const { store } = opts;
  const { db, content } = app.ctx;

  app.post('/sessions', { preHandler: requireTeacher }, (request): SessionResponse => {
    const body = CreateSessionSchema.parse(request.body);
    const teacher = request.teacher as Teacher;
    // A lesson may only be started for a class this teacher may see (ADR-009).
    requireClass(db, teacher, body.classId);
    // A lesson on a classroom computer is what a school pays for (stage 6, B2; ADR-022).
    if (app.ctx.config.classroom || app.sync?.link() != null) {
      requireClassroomLesson(db, body.classId);
    }
    const session = store.create({
      ...body,
      teacherId: teacher.id,
      // Kept with the lesson: was its preparation read when it started (stage 9, L2).
      prepared: isPrepared(db, teacher.id, body.lessonId),
    });
    return { session };
  });

  /** "Calendar of lessons" (STAGE7 R7): this teacher's lessons from one day to another. */
  app.get('/sessions', { preHandler: requireTeacher }, (request): CalendarResponse => {
    const { from, to } = CalendarQuerySchema.parse(request.query);
    const teacher = request.teacher as Teacher;
    return { lessons: teacherCalendar(db, content, teacher.id, from, to) };
  });

  app.get(
    '/sessions/:id',
    { preHandler: requireTeacher },
    (request): SessionResponse & { state: SessionState | null } => {
      const { id } = Params.parse(request.params);
      // Proves both that the session exists and that this teacher may see its class.
      requireSessionClass(db, request.teacher as Teacher, id);
      return {
        session: store.summary(id) as SessionResponse['session'],
        state: store.getState(id) ?? null,
      };
    },
  );

  app.post('/sessions/:id/end', { preHandler: requireTeacher }, (request): SessionResponse => {
    const { id } = Params.parse(request.params);
    requireSessionClass(db, request.teacher as Teacher, id);
    store.end(id);
    return { session: store.summary(id) as SessionResponse['session'] };
  });

  /** "Продолжить позже" (stage 9, L1): the lesson is put aside where it stopped. */
  app.post('/sessions/:id/postpone', { preHandler: requireTeacher }, (request): SessionResponse => {
    const { id } = Params.parse(request.params);
    requireSessionClass(db, request.teacher as Teacher, id);
    store.postpone(id);
    return { session: store.summary(id) as SessionResponse['session'] };
  });

  /** A postponed lesson goes on from the same screen, its clock paused (L1). */
  app.post('/sessions/:id/resume', { preHandler: requireTeacher }, (request): SessionResponse => {
    const { id } = Params.parse(request.params);
    const cls = requireSessionClass(db, request.teacher as Teacher, id);
    // The same licence rule as for starting a lesson on a classroom computer (B2).
    if (app.ctx.config.classroom || app.sync?.link() != null) {
      requireClassroomLesson(db, cls.id);
    }
    store.resume(id);
    return { session: store.summary(id) as SessionResponse['session'] };
  });

  done();
};
