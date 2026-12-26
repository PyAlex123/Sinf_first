import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import {
  LessonFeedbackSchema,
  PrepVisitSchema,
  SetMoodSchema,
  SetNoteSchema,
  type FeedbackBrief,
  type FeedbackList,
  type LessonFeedbackSummary,
  type LessonNotes,
  type SessionFeedback,
  type SessionPolls,
  type PrepListResponse,
  type PrepState,
  type Teacher,
} from '@sinf/shared';
import { eq } from 'drizzle-orm';
import { requireSessionClass, requireSuperadmin } from '../auth/access.js';
import { requireTeacher } from '../auth/teacher.js';
import { schema } from '../db/index.js';
import { ApiHttpError, notFound } from '../errors.js';
import type { SessionStore } from '../realtime/session-store.js';
import {
  feedbackList,
  lessonFeedbackSummary,
  lessonNotes,
  prepList,
  prepState,
  sessionFeedback,
  sessionPolls,
  setFeedback,
  setMood,
  setNote,
  visitPrep,
} from '../services/teaching.js';

const LessonParams = z.object({ id: z.string().regex(/^[a-z0-9-]+$/) });
const SessionParams = z.object({ id: z.string().min(1).max(64) });
const NoteParams = LessonParams.extend({ screen: z.coerce.number().int().min(0).max(9999) });

/**
 * A teacher's own things about a lesson (stage 9): the preparation read (L2), the notes (L3), and
 * what they and the children thought of a lesson held (L5).
 */
export const teachingRoutes: FastifyPluginCallback<{ store: SessionStore }> = (app, opts, done) => {
  const { db, content } = app.ctx;

  const lessonOf = (params: unknown): string => {
    const { id } = LessonParams.parse(params);
    if (!content.getLesson(id)) throw notFound(`Lesson "${id}" not found`);
    return id;
  };

  /** The marks in the lists of lessons: what this teacher has read. */
  app.get('/prep-states', { preHandler: requireTeacher }, (request): PrepListResponse => {
    return prepList(db, (request.teacher as Teacher).id);
  });

  app.get('/lessons/:id/prep-state', { preHandler: requireTeacher }, (request): PrepState => {
    return prepState(db, (request.teacher as Teacher).id, lessonOf(request.params));
  });

  /** A step of "Подготовка к уроку" was opened. */
  app.put('/lessons/:id/prep-state', { preHandler: requireTeacher }, (request): PrepState => {
    const lessonId = lessonOf(request.params);
    const { step } = PrepVisitSchema.parse(request.body);
    return visitPrep(db, (request.teacher as Teacher).id, lessonId, step);
  });

  /** This teacher's notes to the lesson's screens (L3). */
  app.get('/lessons/:id/notes', { preHandler: requireTeacher }, (request): LessonNotes => {
    return lessonNotes(db, (request.teacher as Teacher).id, lessonOf(request.params));
  });

  app.put('/lessons/:id/notes/:screen', { preHandler: requireTeacher }, (request): LessonNotes => {
    const { id, screen } = NoteParams.parse(request.params);
    const lesson = content.getLesson(id);
    if (!lesson || screen >= lesson.screens.length) throw notFound('No such screen in the lesson');
    const { text } = SetNoteSchema.parse(request.body);
    return setNote(db, (request.teacher as Teacher).id, id, screen, text);
  });

  // ---------- what was thought of a lesson (L5)

  const sessionOf = (id: string) => {
    const row = db
      .select({
        id: schema.sessions.id,
        teacherId: schema.sessions.teacherId,
        lessonId: schema.sessions.lessonId,
        status: schema.sessions.status,
      })
      .from(schema.sessions)
      .where(eq(schema.sessions.id, id))
      .get();
    if (!row) throw notFound('Session');
    return row;
  };

  /** The lesson's feedback for its results page: whoever may see the results may see it. */
  app.get('/sessions/:id/feedback', { preHandler: requireTeacher }, (request): SessionFeedback => {
    const { id } = SessionParams.parse(request.params);
    const teacher = request.teacher as Teacher;
    requireSessionClass(db, teacher, id);
    return sessionFeedback(db, sessionOf(id), teacher.id);
  });

  /** The reflections of a lesson held, with names: for the teachers of its class (ADR-034). */
  app.get('/sessions/:id/polls', { preHandler: requireTeacher }, (request): SessionPolls => {
    const { id } = SessionParams.parse(request.params);
    requireSessionClass(db, request.teacher as Teacher, id);
    return sessionPolls(db, id);
  });

  /** The teacher's word, once the lesson is over; only the teacher who held it gives it. */
  app.put('/sessions/:id/feedback', { preHandler: requireTeacher }, (request): SessionFeedback => {
    const { id } = SessionParams.parse(request.params);
    const teacher = request.teacher as Teacher;
    requireSessionClass(db, teacher, id);
    const session = sessionOf(id);
    if (session.teacherId !== teacher.id) {
      throw new ApiHttpError(
        403,
        'forbidden',
        'Only the teacher who held the lesson says how it went',
      );
    }
    if (session.status !== 'ended') {
      throw new ApiHttpError(409, 'lesson_running', 'Feedback is given when the lesson is over');
    }
    setFeedback(db, session, LessonFeedbackSchema.parse(request.body));
    return sessionFeedback(db, session, teacher.id);
  });

  /**
   * "Как тебе урок?": a child's answer when the lesson has ended. Their lesson token says who they
   * are; it lives a short while after the end (`FILES_AFTER_END_MS`), which is when this is asked.
   */
  app.post('/sessions/:id/mood', (request): { ok: true } => {
    const { id } = SessionParams.parse(request.params);
    const { token, mood } = SetMoodSchema.parse(request.body);
    const studentId = opts.store.studentByToken(id, token);
    if (!studentId) throw new ApiHttpError(401, 'unauthorized', 'Not a participant of this lesson');
    if (sessionOf(id).status !== 'ended') {
      throw new ApiHttpError(409, 'lesson_running', 'Asked when the lesson is over');
    }
    setMood(db, id, studentId, mood);
    return { ok: true };
  });

  /** May this teacher read what was said of the lesson — its author's and the platform's right. */
  const mayReadFeedback = (teacher: Teacher, lessonId: string): boolean => {
    const own = db
      .select({ ownerId: schema.authoredLessons.ownerId })
      .from(schema.authoredLessons)
      .where(eq(schema.authoredLessons.id, lessonId))
      .get();
    if (own?.ownerId === teacher.id) return true;
    const user = db.select().from(schema.users).where(eq(schema.users.id, teacher.id)).get();
    return user?.role === 'superadmin';
  };

  /** For the link on a lesson's page: is there feedback this teacher may read, and how much. */
  app.get(
    '/lessons/:id/feedback-brief',
    { preHandler: requireTeacher },
    (request): FeedbackBrief => {
      const teacher = request.teacher as Teacher;
      const id = lessonOf(request.params);
      if (!mayReadFeedback(teacher, id)) return { visible: false, count: 0, rating: null };
      const summary = lessonFeedbackSummary(db, id, id);
      return { visible: true, count: summary.count, rating: summary.rating };
    },
  );

  /** Everything said about a lesson: for the author of their own lesson, and for the platform. */
  app.get(
    '/lessons/:id/feedback',
    { preHandler: requireTeacher },
    (request): LessonFeedbackSummary => {
      const teacher = request.teacher as Teacher;
      const { id } = LessonParams.parse(request.params);
      const lesson = content.getLesson(id);
      // Somebody else's lesson, or a platform lesson asked by a teacher: as if it were not there.
      if (!lesson || !mayReadFeedback(teacher, id)) throw notFound(`Lesson "${id}" not found`);
      return lessonFeedbackSummary(db, id, lesson.title);
    },
  );

  app.get('/admin/feedback', { preHandler: requireTeacher }, (request): FeedbackList => {
    requireSuperadmin(db, request.teacher as Teacher);
    return feedbackList(db, (id) => content.getLesson(id)?.title ?? id);
  });

  done();
};
