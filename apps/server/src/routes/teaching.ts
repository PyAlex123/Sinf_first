import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import { PrepVisitSchema, type PrepListResponse, type PrepState, type Teacher } from '@sinf/shared';
import { requireTeacher } from '../auth/teacher.js';
import { notFound } from '../errors.js';
import { prepList, prepState, visitPrep } from '../services/teaching.js';

const LessonParams = z.object({ id: z.string().regex(/^[a-z0-9-]+$/) });

/** A teacher's own things about a lesson (stage 9): the preparation they read (L2). */
export const teachingRoutes: FastifyPluginCallback = (app, _opts, done) => {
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

  done();
};
