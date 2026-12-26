import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import {
  AcademicYearSchema,
  SchoolCalendarSchema,
  type ClassCalendarResponse,
  type SchoolCalendar,
  type SchoolCalendarResponse,
  type Teacher,
} from '@sinf/shared';
import { requireClass, requireSchoolAdmin, requireSchoolMember } from '../auth/access.js';
import { requireTeacher } from '../auth/teacher.js';
import { ApiHttpError } from '../errors.js';
import {
  calendarForClass,
  ownCalendar,
  saveOwnCalendar,
  saveSchoolCalendar,
  schoolCalendar,
} from '../services/school-calendar.js';

/**
 * The school year's calendar (stage 11, Y1; ADR-033).
 * - A school's: every teacher of the school reads it, its administrator changes it.
 * - A teacher's own, for classes without a school: theirs alone.
 * - A class's: the one it follows, always a whole one — the planner of the year counts dates from it.
 * It is set on the website; a school computer keeps none.
 */

const SchoolParams = z.object({ id: z.string().min(1), year: AcademicYearSchema });
const YearParams = z.object({ year: AcademicYearSchema });

export const schoolCalendarRoutes: FastifyPluginCallback = (app, _opts, done) => {
  const { db } = app.ctx;
  const platformOnly = (): void => {
    if (app.sync?.link() != null) {
      throw new ApiHttpError(409, 'edit_on_platform', 'The calendar is set on the website');
    }
  };
  /** The body is the calendar of the year in the address, and of no other. */
  const calendarOf = (body: unknown, year: string): SchoolCalendar => {
    const calendar = SchoolCalendarSchema.parse(body);
    if (calendar.year !== year) {
      throw new ApiHttpError(400, 'validation', 'The calendar is of another school year');
    }
    return calendar;
  };

  app.get(
    '/schools/:id/calendar/:year',
    { preHandler: requireTeacher },
    (request): SchoolCalendarResponse => {
      const { id, year } = SchoolParams.parse(request.params);
      const { role } = requireSchoolMember(db, request.teacher as Teacher, id);
      return { year, calendar: schoolCalendar(db, id, year), editable: role === 'admin' };
    },
  );

  app.put(
    '/schools/:id/calendar/:year',
    { preHandler: requireTeacher },
    (request): SchoolCalendarResponse => {
      const { id, year } = SchoolParams.parse(request.params);
      const teacher = request.teacher as Teacher;
      requireSchoolAdmin(db, teacher, id);
      platformOnly();
      const calendar = calendarOf(request.body, year);
      saveSchoolCalendar(db, id, calendar, teacher.id);
      request.log.info({ schoolId: id, year }, 'school calendar saved');
      return { year, calendar, editable: true };
    },
  );

  app.get(
    '/calendar/own/:year',
    { preHandler: requireTeacher },
    (request): SchoolCalendarResponse => {
      const { year } = YearParams.parse(request.params);
      const teacher = request.teacher as Teacher;
      return { year, calendar: ownCalendar(db, teacher.id, year), editable: true };
    },
  );

  app.put(
    '/calendar/own/:year',
    { preHandler: requireTeacher },
    (request): SchoolCalendarResponse => {
      const { year } = YearParams.parse(request.params);
      const teacher = request.teacher as Teacher;
      platformOnly();
      const calendar = calendarOf(request.body, year);
      saveOwnCalendar(db, teacher.id, calendar);
      return { year, calendar, editable: true };
    },
  );

  app.get(
    '/classes/:id/calendar/:year',
    { preHandler: requireTeacher },
    (request): ClassCalendarResponse => {
      const { id, year } = SchoolParams.parse(request.params);
      const teacher = request.teacher as Teacher;
      const cls = requireClass(db, teacher, id);
      const { calendar, source } = calendarForClass(db, cls, teacher.id, year);
      // The school's calendar is its administrator's to change; a personal one — the teacher's.
      let editable = true;
      if (cls.schoolId) {
        editable = requireSchoolMember(db, teacher, cls.schoolId).role === 'admin';
      }
      return { calendar, source, editable, schoolId: cls.schoolId };
    },
  );

  done();
};
