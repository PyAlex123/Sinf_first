import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import {
  AcademicYearSchema,
  academicYearOf,
  builtChanges,
  courseGrade,
  ktpDueDate,
  ktpPlanned,
  lessonDays,
  QuarterHoursSchema,
  registerDate,
  MAX_KTP_ROWS,
  suggestLesson,
  WeekSlotsSchema,
  type AcademicYear,
  type AddKtpRow,
  type BuiltSlot,
  type CalendarPlanned,
  type CreateBuiltKtp,
  type CreateKtp,
  type KtpBuilt,
  type KtpChanges,
  type KtpGroup,
  type KtpLessonRef,
  type KtpPlan,
  type KtpPlanSummary,
  type KtpRow,
  type Locale,
  type SaveBuiltKtp,
  type SchoolCalendar,
  type MoveKtpRow,
  type SessionKtpResponse,
  type UpdateKtpRow,
} from '@sinf/shared';
import { colleaguesOf } from '../auth/access.js';
import { calendarForClass } from './school-calendar.js';
import { settingsForClass } from './school-settings.js';
import type { ContentStore } from '../content/index.js';
import { schema, type Db } from '../db/index.js';
import { ApiHttpError, notFound } from '../errors.js';
import { buildXlsx, type Cell } from './xlsx.js';

/**
 * The teacher's KTP (PLAN.md 5.2–5.3; stage 4, W10–W11; ADR-020): saved from the import wizard,
 * shown row by row with its lessons and what is done, changed by hand, and given back as an Excel
 * file in the same columns.
 */

type PlanRow = typeof schema.ktpPlans.$inferSelect;
type TopicRow = typeof schema.ktpRows.$inferSelect;

export function createKtp(db: Db, teacherId: string, input: CreateKtp, now = new Date()): string {
  const at = now.toISOString();
  const id = randomUUID();
  db.transaction((tx) => {
    tx.insert(schema.ktpPlans)
      .values({
        id,
        teacherId,
        classId: input.classId,
        title: input.title,
        sourceFile: input.sourceFile,
        createdAt: at,
        updatedAt: at,
      })
      .run();
    input.rows.forEach((row, position) => {
      tx.insert(schema.ktpRows)
        .values({
          id: randomUUID(),
          planId: id,
          position,
          ...row,
          originalTopic: row.topic,
          originalWeekOrDate: row.weekOrDate,
        })
        .run();
    });
  });
  return id;
}

/** The teacher's own plan, or 404: a KTP is nobody else's business. */
export function ownPlan(db: Db, teacherId: string, planId: string): PlanRow {
  const plan = db
    .select()
    .from(schema.ktpPlans)
    .where(and(eq(schema.ktpPlans.id, planId), eq(schema.ktpPlans.teacherId, teacherId)))
    .get();
  if (!plan) throw notFound('KTP');
  return plan;
}

function topicsOf(db: Db, planId: string): TopicRow[] {
  return db
    .select()
    .from(schema.ktpRows)
    .where(and(eq(schema.ktpRows.planId, planId), isNull(schema.ktpRows.deletedAt)))
    .orderBy(asc(schema.ktpRows.position))
    .all();
}

function className(db: Db, classId: string): string {
  return (
    db
      .select({ name: schema.classes.name })
      .from(schema.classes)
      .where(eq(schema.classes.id, classId))
      .get()?.name ?? '—'
  );
}

// ---------- a plan put together on the board (stage 11, Y2; ADR-033)

/** What a built plan has besides its topics, and the day of each topic by the calendar. */
interface BuiltView {
  built: KtpBuilt;
  /** In the topics' order; null — the quarter has no lesson day left for the topic. */
  dates: (string | null)[];
  calendar: SchoolCalendar;
}

/**
 * A built plan's dates are counted here and never kept: the i-th topic of a quarter is on that
 * quarter's i-th lesson day by the calendar of the class and its weekdays. What is stored is read
 * back through its schema — a broken value is "nothing", not an error.
 */
function builtView(
  db: Db,
  plan: PlanRow,
  topics: readonly TopicRow[],
  today: Date,
): BuiltView | null {
  if (plan.kind !== 'built') return null;
  const stored = AcademicYearSchema.safeParse(plan.year);
  const year: AcademicYear = stored.success
    ? stored.data
    : academicYearOf(today.toISOString().slice(0, 10));
  const hours = QuarterHoursSchema.safeParse(plan.hours);
  const week = WeekSlotsSchema.safeParse(plan.week);
  const cls = db
    .select({ schoolId: schema.classes.schoolId })
    .from(schema.classes)
    .where(eq(schema.classes.id, plan.classId))
    .get();
  const { calendar, source } = calendarForClass(
    db,
    { schoolId: cls?.schoolId ?? null },
    plan.teacherId,
    year,
  );
  const days = lessonDays(calendar, week.success ? week.data : []);
  const taken = days.map(() => 0);
  const dates = topics.map((topic) => {
    const q = Math.min(Math.max((topic.quarter ?? 1) - 1, 0), days.length - 1);
    const at = taken[q] ?? 0;
    taken[q] = at + 1;
    return days[q]?.[at] ?? null;
  });
  return {
    built: {
      subject: plan.subject,
      year,
      hours: hours.success ? hours.data : [0, 0, 0, 0],
      week: week.success ? week.data : [],
      version: plan.version,
      days: days.map((d) => d.length),
      calendar: source,
    },
    dates,
    calendar,
  };
}

/** A topic's "week or date" as the table and the Excel file show it: a built plan's is its day. */
function shownDate(topic: TopicRow, date: string | null | undefined, built: boolean): string {
  if (!built) return topic.weekOrDate;
  return date ? registerDate(date) : '';
}

function summaryOf(
  db: Db,
  plan: PlanRow,
  topics: TopicRow[],
  today = new Date(),
  view: BuiltView | null = builtView(db, plan, topics, today),
): KtpPlanSummary {
  return {
    id: plan.id,
    classId: plan.classId,
    className: className(db, plan.classId),
    title: plan.title,
    sourceFile: plan.sourceFile,
    kind: plan.kind,
    rows: topics.length,
    done: topics.filter((t) => t.isDone).length,
    planned: ktpPlanned(
      topics.map((t, i) => ({ weekOrDate: shownDate(t, view?.dates[i], !!view) })),
      today,
    ),
    updatedAt: plan.updatedAt,
  };
}

export function listKtp(db: Db, teacherId: string): KtpPlanSummary[] {
  return db
    .select()
    .from(schema.ktpPlans)
    .where(eq(schema.ktpPlans.teacherId, teacherId))
    .orderBy(desc(schema.ktpPlans.updatedAt))
    .all()
    .map((plan) => summaryOf(db, plan, topicsOf(db, plan.id)));
}

/** The share of KTP changes a school allows (CLAUDE.md §4.10), from its settings (A1). */
function allowedPercent(db: Db, classId: string): number {
  return settingsForClass(db, classId).ktpChangePercent;
}

/**
 * Changed against the imported file: topic or date edited, removed, or added by hand. In a built
 * plan — the lessons that are not of the state programme, of the lessons of the year.
 */
function changesOf(db: Db, plan: PlanRow, view: BuiltView | null, topics: TopicRow[]): KtpChanges {
  if (view) {
    return {
      ...builtChanges(view.built.subject, view.built.hours, topics),
      allowedPercent: allowedPercent(db, plan.classId),
    };
  }
  const all = db.select().from(schema.ktpRows).where(eq(schema.ktpRows.planId, plan.id)).all();
  const base = all.filter((r) => r.originalTopic !== null).length;
  const changed = all.filter((r) =>
    r.originalTopic === null
      ? !r.deletedAt
      : r.deletedAt !== null ||
        r.topic !== r.originalTopic ||
        r.weekOrDate !== (r.originalWeekOrDate ?? ''),
  ).length;
  return { base, changed, allowedPercent: allowedPercent(db, plan.classId) };
}

/**
 * Lessons a topic of the plan can be taught with: the author's for the grade of its class, the
 * teacher's own and their school's shared ones (ADR-019).
 */
export function lessonCatalog(
  db: Db,
  content: ContentStore,
  plan: Pick<PlanRow, 'teacherId' | 'classId'>,
): KtpLessonRef[] {
  const { teacherId } = plan;
  const grade = db
    .select({ grade: schema.classes.grade })
    .from(schema.classes)
    .where(eq(schema.classes.id, plan.classId))
    .get()?.grade;
  const authored = db
    .select({ id: schema.authoredLessons.id, title: schema.authoredLessons.title })
    .from(schema.authoredLessons)
    .where(
      and(
        isNull(schema.authoredLessons.deletedAt),
        or(
          eq(schema.authoredLessons.ownerId, teacherId),
          and(
            inArray(schema.authoredLessons.ownerId, colleaguesOf(db, teacherId)),
            ne(schema.authoredLessons.visibility, 'private'),
            isNull(schema.authoredLessons.hiddenAt),
          ),
        ),
      ),
    )
    .all();
  const lessons = content.courses
    .filter((c) => courseGrade(c.id) === grade)
    .flatMap((c) => c.lessons);
  // The page finds a lesson by its title, and a year has more than one "Контрольная работа".
  const author = lessons.map((l) => ({
    id: l.id,
    title: lessons.some((other) => other !== l && other.title === l.title)
      ? `${l.title} (${l.num})`
      : l.title,
  }));
  return [...authored, ...author];
}

/** The last day the class had each lesson, for "held — mark it done?". */
function heldDays(db: Db, classId: string): Map<string, string> {
  const held = new Map<string, string>();
  const rows = db
    .select({ lessonId: schema.sessions.lessonId, startedAt: schema.sessions.startedAt })
    .from(schema.sessions)
    .where(and(eq(schema.sessions.classId, classId), isNotNull(schema.sessions.endedAt)))
    .orderBy(asc(schema.sessions.startedAt))
    .all();
  for (const r of rows) held.set(r.lessonId, r.startedAt);
  return held;
}

export function ktpPlan(db: Db, content: ContentStore, plan: PlanRow, today = new Date()): KtpPlan {
  const topics = topicsOf(db, plan.id);
  const view = builtView(db, plan, topics, today);
  const held = heldDays(db, plan.classId);
  const catalog = lessonCatalog(db, content, plan);
  // A lesson already used for a topic is not offered for another.
  const used = new Set(topics.flatMap((t) => (t.lessonId ? [t.lessonId] : [])));
  const free = catalog.filter((l) => !used.has(l.id));
  return {
    ...summaryOf(db, plan, topics, today, view),
    items: topics.map((t, i): KtpRow => ({
      id: t.id,
      position: t.position,
      // A built plan numbers its lessons itself, in order.
      number: view ? String(i + 1) : t.number,
      topic: t.topic,
      hours: view ? 1 : t.hours,
      weekOrDate: shownDate(t, view?.dates[i], !!view),
      note: t.note,
      lessonId: t.lessonId,
      lessonTitle: t.lessonId ? (content.getLesson(t.lessonId)?.title ?? null) : null,
      isDone: t.isDone,
      doneAt: t.doneAt,
      heldAt: t.lessonId ? (held.get(t.lessonId) ?? null) : null,
      suggestion: t.lessonId || t.isDone ? null : suggestLesson(t.topic, free),
      quarter: view ? (t.quarter ?? 1) : null,
      group: view ? (t.group ?? 'gos') : null,
      date: view?.dates[i] ?? null,
    })),
    changes: changesOf(db, plan, view, topics),
    built: view?.built ?? null,
  };
}

/** What a lesson counts as when it comes to a plan: the author's group, the teacher's — their own. */
function lessonGroup(content: ContentStore, lessonId: string): KtpGroup {
  return content.getLesson(lessonId)?.group ?? 'own';
}

/**
 * The topics of an imported KTP as the lessons of a built one: each in the quarter its date falls
 * into (after the last quarter — the fourth; without a date — with the topic before it), or, when
 * the file has no dates at all, in order by the hours of the quarters.
 */
function slotsFromPlan(
  db: Db,
  content: ContentStore,
  teacherId: string,
  planId: string,
  calendar: SchoolCalendar,
  hours: readonly number[],
): BuiltSlot[] {
  const topics = topicsOf(db, ownPlan(db, teacherId, planId).id);
  const inYear = new Date(`${calendar.quarters[0]?.from ?? '2000-09-01'}T00:00:00Z`);
  const days = topics.map((t) => ktpDueDate(t.weekOrDate, inYear)?.toISOString().slice(0, 10));
  const dated = days.some((d) => d !== undefined);
  let quarter = 1;
  let room = hours[0] ?? 0;
  return topics.map((topic, i): BuiltSlot => {
    const day = days[i];
    if (dated) {
      if (day) {
        const at = calendar.quarters.findIndex((q) => day <= q.to);
        quarter = at === -1 ? calendar.quarters.length : at + 1;
      }
    } else {
      while (room <= 0 && quarter < hours.length) {
        quarter += 1;
        room = hours[quarter - 1] ?? 0;
      }
      room -= 1;
    }
    return {
      id: null,
      quarter,
      lessonId: topic.lessonId,
      topic: topic.topic,
      // A topic of the teacher's own KTP is the state programme unless its lesson says otherwise.
      group: topic.lessonId ? lessonGroup(content, topic.lessonId) : 'gos',
    };
  });
}

export function createBuiltKtp(
  db: Db,
  content: ContentStore,
  teacherId: string,
  cls: { id: string; schoolId: string | null },
  input: CreateBuiltKtp,
  now = new Date(),
): string {
  const slots = input.fromPlanId
    ? slotsFromPlan(
        db,
        content,
        teacherId,
        input.fromPlanId,
        calendarForClass(db, cls, teacherId, input.year).calendar,
        input.hours,
      )
    : input.slots;
  for (const slot of slots) requireLesson(content, slot.lessonId);
  const at = now.toISOString();
  const id = randomUUID();
  db.transaction((tx) => {
    tx.insert(schema.ktpPlans)
      .values({
        id,
        teacherId,
        classId: cls.id,
        title: input.title,
        kind: 'built',
        subject: input.subject,
        year: input.year,
        hours: input.hours,
        week: input.week,
        createdAt: at,
        updatedAt: at,
      })
      .run();
    slots.forEach((slot, position) => {
      tx.insert(schema.ktpRows)
        .values({
          id: randomUUID(),
          planId: id,
          position,
          topic: slot.topic,
          lessonId: slot.lessonId,
          quarter: slot.quarter,
          group: slot.group,
        })
        .run();
    });
  });
  return id;
}

/**
 * The whole board saved at once. A lesson that was on the board keeps its row — and "done" with
 * it; one taken off is removed; the order of the board is the order of the plan, quarter by
 * quarter. A board older than the plan is refused: two tabs do not overwrite each other.
 */
export function saveBuiltKtp(
  db: Db,
  content: ContentStore,
  plan: PlanRow,
  input: SaveBuiltKtp,
  now = new Date(),
): void {
  if (plan.kind !== 'built') {
    throw new ApiHttpError(409, 'not_built', 'This plan was imported from a file');
  }
  if (input.version !== plan.version) {
    throw new ApiHttpError(409, 'version_conflict', 'The plan was changed elsewhere', {
      version: plan.version,
    });
  }
  const ids = input.slots.flatMap((slot) => (slot.id ? [slot.id] : []));
  if (new Set(ids).size !== ids.length) {
    throw new ApiHttpError(400, 'validation', 'A lesson of the plan is on the board twice');
  }
  for (const slot of input.slots) requireLesson(content, slot.lessonId);
  // Quarters in order, and inside a quarter the order of the board.
  const ordered = [1, 2, 3, 4].flatMap((q) => input.slots.filter((slot) => slot.quarter === q));
  const at = now.toISOString();
  db.transaction((tx) => {
    const existing = new Map(
      tx
        .select()
        .from(schema.ktpRows)
        .where(and(eq(schema.ktpRows.planId, plan.id), isNull(schema.ktpRows.deletedAt)))
        .all()
        .map((row) => [row.id, row]),
    );
    const kept = new Set<string>();
    ordered.forEach((slot, position) => {
      const values = {
        position,
        topic: slot.topic,
        lessonId: slot.lessonId,
        quarter: slot.quarter,
        group: slot.group,
      };
      if (slot.id && existing.has(slot.id)) {
        kept.add(slot.id);
        tx.update(schema.ktpRows).set(values).where(eq(schema.ktpRows.id, slot.id)).run();
      } else {
        tx.insert(schema.ktpRows)
          .values({ id: randomUUID(), planId: plan.id, ...values })
          .run();
      }
    });
    for (const id of existing.keys()) {
      if (!kept.has(id)) tx.delete(schema.ktpRows).where(eq(schema.ktpRows.id, id)).run();
    }
    tx.update(schema.ktpPlans)
      .set({
        title: input.title,
        subject: input.subject,
        hours: input.hours,
        week: input.week,
        version: plan.version + 1,
        updatedAt: at,
      })
      .where(eq(schema.ktpPlans.id, plan.id))
      .run();
  });
}

// ---------- changing a KTP by hand (W11)

function ownTopic(db: Db, planId: string, rowId: string): TopicRow {
  const row = db
    .select()
    .from(schema.ktpRows)
    .where(
      and(
        eq(schema.ktpRows.id, rowId),
        eq(schema.ktpRows.planId, planId),
        isNull(schema.ktpRows.deletedAt),
      ),
    )
    .get();
  if (!row) throw notFound('KTP row');
  return row;
}

export function requireLesson(content: ContentStore, lessonId: string | null | undefined): void {
  if (lessonId && !content.getLesson(lessonId)) {
    throw new ApiHttpError(400, 'unknown_lesson', 'No such lesson');
  }
}

function touch(db: Db, planId: string, at: string): void {
  db.update(schema.ktpPlans).set({ updatedAt: at }).where(eq(schema.ktpPlans.id, planId)).run();
}

export function updateKtpRow(
  db: Db,
  content: ContentStore,
  planId: string,
  rowId: string,
  input: UpdateKtpRow,
  now = new Date(),
): void {
  const row = ownTopic(db, planId, rowId);
  requireLesson(content, input.lessonId);
  const at = now.toISOString();
  const doneAt = input.isDone === undefined ? row.doneAt : input.isDone ? (row.doneAt ?? at) : null;
  db.update(schema.ktpRows)
    .set({ ...input, doneAt })
    .where(eq(schema.ktpRows.id, rowId))
    .run();
  touch(db, planId, at);
}

export function linkKtpRows(
  db: Db,
  content: ContentStore,
  planId: string,
  links: readonly { rowId: string; lessonId: string }[],
  now = new Date(),
): void {
  for (const link of links) {
    ownTopic(db, planId, link.rowId);
    requireLesson(content, link.lessonId);
  }
  db.transaction((tx) => {
    for (const link of links) {
      tx.update(schema.ktpRows)
        .set({ lessonId: link.lessonId })
        .where(eq(schema.ktpRows.id, link.rowId))
        .run();
    }
  });
  touch(db, planId, now.toISOString());
}

/** Topics added by hand, after another one; the ones below move down. */
export function addKtpRow(db: Db, planId: string, input: AddKtpRow, now = new Date()): void {
  const rows = input.rows ?? (input.row ? [input.row] : []);
  const above = input.afterId ? ownTopic(db, planId, input.afterId) : null;
  const after = above?.position ?? -1;
  if (topicsOf(db, planId).length + rows.length > MAX_KTP_ROWS) {
    throw new ApiHttpError(400, 'too_many_rows', `A KTP holds at most ${MAX_KTP_ROWS} topics`);
  }
  const plan = db.select().from(schema.ktpPlans).where(eq(schema.ktpPlans.id, planId)).get();
  // In a built plan the new topics are of the quarter of the one above, and of the plan's subject.
  const built = plan?.kind === 'built' ? { quarter: above?.quarter ?? 1, group: plan.subject } : {};
  db.transaction((tx) => {
    const below = tx
      .select()
      .from(schema.ktpRows)
      .where(eq(schema.ktpRows.planId, planId))
      .all()
      .filter((r) => r.position > after);
    for (const r of below) {
      tx.update(schema.ktpRows)
        .set({ position: r.position + rows.length })
        .where(eq(schema.ktpRows.id, r.id))
        .run();
    }
    rows.forEach((row, i) => {
      tx.insert(schema.ktpRows)
        .values({ id: randomUUID(), planId, position: after + 1 + i, ...row, ...built })
        .run();
    });
  });
  touch(db, planId, now.toISOString());
}

/**
 * A topic one place up or down (fix_bug F3): it swaps places with its live neighbour. The first
 * topic going up, or the last going down, stays where it is.
 */
export function moveKtpRow(
  db: Db,
  planId: string,
  rowId: string,
  { direction }: MoveKtpRow,
  now = new Date(),
): void {
  const row = ownTopic(db, planId, rowId);
  const live = topicsOf(db, planId);
  const at = live.findIndex((r) => r.id === row.id);
  const other = live[direction === 'up' ? at - 1 : at + 1];
  if (!other) return;
  db.transaction((tx) => {
    tx.update(schema.ktpRows)
      .set({ position: other.position })
      .where(eq(schema.ktpRows.id, row.id))
      .run();
    tx.update(schema.ktpRows)
      .set({ position: row.position })
      .where(eq(schema.ktpRows.id, other.id))
      .run();
  });
  touch(db, planId, now.toISOString());
}

/** «№» as the topics stand now: 1, 2, 3… after topics were added or moved (fix_bug F3). */
export function renumberKtp(db: Db, planId: string, now = new Date()): void {
  const live = topicsOf(db, planId);
  db.transaction((tx) => {
    live.forEach((r, i) => {
      tx.update(schema.ktpRows)
        .set({ number: String(i + 1) })
        .where(eq(schema.ktpRows.id, r.id))
        .run();
    });
  });
  touch(db, planId, now.toISOString());
}

/** A removed topic stays as a row: it counts among the changes of the KTP. */
export function deleteKtpRow(db: Db, planId: string, rowId: string, now = new Date()): void {
  const row = ownTopic(db, planId, rowId);
  const at = now.toISOString();
  if (row.originalTopic === null) {
    db.delete(schema.ktpRows).where(eq(schema.ktpRows.id, rowId)).run();
  } else {
    db.update(schema.ktpRows).set({ deletedAt: at }).where(eq(schema.ktpRows.id, rowId)).run();
  }
  touch(db, planId, at);
}

/**
 * After a lesson: the topic of the class's KTP to mark done — the one linked to this lesson, or the
 * first topic not done yet. Of several KTPs of the class, the one that has this lesson, else the
 * latest.
 */
export function sessionKtp(
  db: Db,
  content: ContentStore,
  teacherId: string,
  session: { classId: string; lessonId: string },
): SessionKtpResponse {
  const plans = db
    .select()
    .from(schema.ktpPlans)
    .where(
      and(eq(schema.ktpPlans.teacherId, teacherId), eq(schema.ktpPlans.classId, session.classId)),
    )
    .orderBy(desc(schema.ktpPlans.updatedAt))
    .all();
  if (plans.length === 0) return { ktp: null };
  const views = plans.map((p) => ktpPlan(db, content, p));
  const withLesson = views.find((v) => v.items.some((i) => i.lessonId === session.lessonId));
  const view = withLesson ?? views[0];
  if (!view) return { ktp: null };
  const linked = view.items.find((i) => i.lessonId === session.lessonId);
  const row = linked ?? view.items.find((i) => !i.isDone) ?? null;
  return { ktp: { planId: view.id, planTitle: view.title, row, linked: !!linked } };
}

// ---------- the plan of the year elsewhere (stage 11, Y4)

/**
 * The teacher's plan of the year for a class, with its lessons in order: the newest built plan of
 * the state programme, or — with none — of a club. The home page takes "the next lesson" from it.
 */
export function yearPlanOf(
  db: Db,
  teacherId: string,
  classId: string,
): { plan: PlanRow; rows: TopicRow[] } | null {
  const plans = db
    .select()
    .from(schema.ktpPlans)
    .where(
      and(
        eq(schema.ktpPlans.teacherId, teacherId),
        eq(schema.ktpPlans.classId, classId),
        eq(schema.ktpPlans.kind, 'built'),
      ),
    )
    .orderBy(desc(schema.ktpPlans.updatedAt))
    .all();
  const plan = plans.find((p) => p.subject === 'gos') ?? plans[0];
  return plan ? { plan, rows: topicsOf(db, plan.id) } : null;
}

/**
 * Lessons of the teacher's plans of the year that fall on the days from `from` to `to` and are
 * still ahead: not marked done, and their ready lesson not held by the class yet.
 */
export function plannedLessons(
  db: Db,
  content: ContentStore,
  teacherId: string,
  from: string,
  to: string,
): CalendarPlanned[] {
  const plans = db
    .select()
    .from(schema.ktpPlans)
    .where(and(eq(schema.ktpPlans.teacherId, teacherId), eq(schema.ktpPlans.kind, 'built')))
    .all();
  return plans
    .flatMap((plan) => {
      const view = ktpPlan(db, content, plan);
      return view.items.flatMap((item, i): CalendarPlanned[] =>
        item.date && item.date >= from && item.date <= to && !item.isDone && !item.heldAt
          ? [
              {
                planId: plan.id,
                rowId: item.id,
                classId: plan.classId,
                className: view.className,
                date: item.date,
                number: i + 1,
                topic: item.topic,
                lessonId: item.lessonId,
              },
            ]
          : [],
      );
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.className.localeCompare(b.className));
}

export function deleteKtp(db: Db, teacherId: string, planId: string): void {
  ownPlan(db, teacherId, planId);
  db.transaction((tx) => {
    tx.delete(schema.ktpRows).where(eq(schema.ktpRows.planId, planId)).run();
    tx.delete(schema.ktpPlans).where(eq(schema.ktpPlans.id, planId)).run();
  });
}

// ---------- back to Excel

const LABELS: Record<Locale, string[]> = {
  ru: ['№', 'Тема урока', 'Часы', 'Неделя / дата', 'Примечание', 'Проведено'],
  uz: ['№', 'Dars mavzusi', 'Soat', 'Hafta / sana', 'Izoh', 'O‘tilgan'],
  en: ['No.', 'Lesson topic', 'Hours', 'Week / date', 'Note', 'Done'],
};
const DONE: Record<Locale, string> = { ru: 'да', uz: 'ha', en: 'yes' };

/** Rows of the sheet, apart from the file itself — easy to check in a test. */
export function ktpRows(plan: KtpPlan, locale: Locale): Cell[][] {
  return [
    [{ value: `${plan.title} — ${plan.className}`, style: 'bold' }],
    LABELS[locale].map((value) => ({ value, style: 'boldCenter' as const })),
    ...plan.items.map((t): Cell[] => [
      t.number,
      t.topic,
      t.hours,
      t.weekOrDate,
      t.note,
      t.isDone ? DONE[locale] : '',
    ]),
  ];
}

/** Three rows that show how the template is filled; the teacher writes over them. */
const EXAMPLES: Record<Locale, Cell[][]> = {
  ru: [
    [1, 'Компьютер и его части', 1, '05.09', ''],
    [2, 'Работа с мышью', 1, '12.09', ''],
    [3, 'Клавиатура. Набор текста', 1, '19.09', 'практика в Блокноте'],
  ],
  uz: [
    [1, 'Kompyuter va uning qismlari', 1, '05.09', ''],
    [2, 'Sichqoncha bilan ishlash', 1, '12.09', ''],
    [3, 'Klaviatura. Matn terish', 1, '19.09', 'Bloknotda amaliyot'],
  ],
  en: [
    [1, 'The computer and its parts', 1, '05.09', ''],
    [2, 'Working with the mouse', 1, '12.09', ''],
    [3, 'The keyboard. Typing', 1, '19.09', 'practice in Notepad'],
  ],
};

/**
 * An empty KTP to fill in Excel (fix_bug F2): the columns the import wizard knows by name, so a
 * filled template is read without choosing columns.
 */
export function ktpTemplateRows(locale: Locale): Cell[][] {
  return [
    LABELS[locale].slice(0, 5).map((value) => ({ value, style: 'boldCenter' as const })),
    ...EXAMPLES[locale],
  ];
}

export function ktpTemplateXlsx(locale: Locale): Uint8Array {
  return buildXlsx({
    name: 'КТП',
    rows: ktpTemplateRows(locale),
    widths: [6, 60, 7, 14, 30],
    freeze: { rows: 1, cols: 1 },
  });
}

export function ktpXlsx(plan: KtpPlan, locale: Locale): Uint8Array {
  return buildXlsx({
    name: 'КТП',
    rows: ktpRows(plan, locale),
    widths: [6, 60, 7, 14, 30, 11],
    freeze: { rows: 2, cols: 1 },
  });
}
