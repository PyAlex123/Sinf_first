import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PREP_STEPS, type TeachingNoteRow } from '@sinf/shared';
import { schema, type DatabaseHandle } from '../src/db/index.js';
import { DEMO } from '../src/db/seed.js';
import { mergeTeaching, schoolTeacherIds, teachingChanges } from '../src/sync/teaching.js';
import { testDatabase } from './helpers.js';

/** Stage 9, ADR-030: merging what a teacher keeps for themself, the same on both sides. */

let handle: DatabaseHandle;
const mine = new Set([DEMO.teacherId]);
const note = (screen: number, text: string, updatedAt: string): TeachingNoteRow => ({
  teacherId: DEMO.teacherId,
  lessonId: 'g10',
  screen,
  text,
  updatedAt,
});
const notes = () =>
  handle.db
    .select()
    .from(schema.screenNotes)
    .all()
    .map((n) => [n.screen, n.text, n.updatedAt]);

beforeEach(() => {
  handle = testDatabase();
});
afterEach(() => handle.close());

describe('mergeTeaching', () => {
  it('takes the newer note, whichever side it comes from, and an empty one as "taken away"', () => {
    mergeTeaching(
      handle.db,
      { prep: [], notes: [note(0, 'первая', '2026-12-01T10:00:00.000Z')] },
      mine,
    );
    // Older: left out. The same moment: left out too, so two sides never trade a note for ever.
    expect(
      mergeTeaching(
        handle.db,
        {
          prep: [],
          notes: [
            note(0, 'старая', '2026-12-01T09:00:00.000Z'),
            note(0, 'та же минута', '2026-12-01T10:00:00.000Z'),
          ],
        },
        mine,
      ).notes,
    ).toBe(0);
    mergeTeaching(handle.db, { prep: [], notes: [note(0, '', '2026-12-01T11:00:00.000Z')] }, mine);
    expect(notes()).toEqual([[0, '', '2026-12-01T11:00:00.000Z']]);
  });

  it('joins the steps read on both sides; the preparation is done when all are there', () => {
    const row = (steps: string[], updatedAt: string) => ({
      teacherId: DEMO.teacherId,
      lessonId: 'g10',
      steps: PREP_STEPS.filter((s) => steps.includes(s)),
      doneAt: null,
      updatedAt,
    });
    mergeTeaching(
      handle.db,
      { prep: [row(['overview', 'quiz'], '2026-12-01T10:00:00.000Z')], notes: [] },
      mine,
    );
    expect(
      mergeTeaching(
        handle.db,
        { prep: [row(['scenario', 'screens', 'grading'], '2026-12-02T08:00:00.000Z')], notes: [] },
        mine,
      ).prep,
    ).toBe(1);
    const kept = handle.db.select().from(schema.lessonPrep).get();
    expect(kept?.steps).toEqual([...PREP_STEPS]);
    expect(kept?.doneAt).toBe('2026-12-02T08:00:00.000Z');
    // Nothing new in it: nothing written.
    expect(
      mergeTeaching(
        handle.db,
        { prep: [row(['overview'], '2026-12-03T08:00:00.000Z')], notes: [] },
        mine,
      ).prep,
    ).toBe(0);
  });

  it('leaves out the rows of teachers it was not told to speak for', () => {
    const foreign = { ...note(0, 'чужая', '2026-12-01T10:00:00.000Z'), teacherId: 'someone-else' };
    expect(mergeTeaching(handle.db, { prep: [], notes: [foreign] }, mine).notes).toBe(0);
    expect(notes()).toEqual([]);
    expect(schoolTeacherIds(handle.db, DEMO.schoolId)).toContain(DEMO.teacherId);
    expect(schoolTeacherIds(handle.db, 'no-such-school')).toEqual([]);
  });
});

describe('teachingChanges', () => {
  it('gives what changed since, page by page, and nothing of other teachers', () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      note(i, `заметка ${i}`, `2026-12-01T10:00:0${i}.000Z`),
    );
    mergeTeaching(handle.db, { prep: [], notes: rows }, mine);
    const now = new Date('2026-12-02T00:00:00.000Z');

    const first = teachingChanges(handle.db, [DEMO.teacherId], '', now, 2);
    expect(first.notes.map((n) => n.screen)).toEqual([0, 1]);
    expect(first.more).toBe(true);
    // The next question starts just before the last row given: it comes again, nothing is missed.
    const second = teachingChanges(handle.db, [DEMO.teacherId], first.until, now, 3);
    expect(second.notes.map((n) => n.screen)).toEqual([1, 2, 3]);
    const third = teachingChanges(handle.db, [DEMO.teacherId], second.until, now, 3);
    expect(third.notes.map((n) => n.screen)).toEqual([3, 4]);
    expect(third.more).toBe(false);
    expect(third.until).toBe('2026-12-01T23:59:59.999Z');
    expect(teachingChanges(handle.db, [DEMO.teacherId], third.until, now).notes).toEqual([]);

    expect(teachingChanges(handle.db, ['someone-else'], '', now).notes).toEqual([]);
    expect(teachingChanges(handle.db, [], '', now)).toMatchObject({ notes: [], more: false });
    // A school computer sends everything it has.
    expect(teachingChanges(handle.db, null, '', now).notes).toHaveLength(5);
  });
});
