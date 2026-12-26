import { isRoomAppId, type AppId, type RoomApp } from '@sinf/shared';

/**
 * "Мои программы" (STAGE10 S7): the programs of this lesson as the child sees them — from the
 * waiting room on and on every stage. A tile is alive when the program may be opened now; the rest
 * are grey and say when they open. Nothing here opens anything: what may be opened is decided
 * where it always was (CLAUDE.md §4.2), and this only tells the child about it.
 */
export type ProgramState =
  /** May be opened now, and this computer has it. */
  | 'open'
  /** The lesson's own program: it opens when the practice starts. */
  | 'practice'
  /** The teacher has not given it (yet): a classroom program, or one taken away for now. */
  | 'teacher'
  /** This computer does not have the program. */
  | 'absent'
  /** A browser opens no programs: the list is only to look at. */
  | 'browser';

export interface MyProgram {
  id: AppId;
  state: ProgramState;
}

export interface ProgramsInput {
  /** The lesson's own programs: Paint of a club lesson, the program of the practice's task. */
  lesson: readonly AppId[];
  /** The class is in the practice now. */
  inPractice: boolean;
  /** What the teacher gave — to this child, else to everybody; null — nothing, the lesson decides. */
  given: readonly AppId[] | null;
  /** The programs the school allows; null — every one. */
  allowed: readonly string[] | null;
  /** The classroom's own programs this lesson started with. */
  room: readonly RoomApp[];
  /** The programs this computer has; null — a browser, which has none to open. */
  installed: readonly string[] | null;
}

/** What may be opened this moment: the teacher's choice, else the lesson's own in the practice. */
export function programsNow(input: Omit<ProgramsInput, 'installed'>): AppId[] {
  const now = input.given ?? (input.inPractice ? input.lesson : []);
  return [...new Set(now)].filter((app) => permitted(app, input));
}

function permitted(app: AppId, input: Pick<ProgramsInput, 'allowed' | 'room'>): boolean {
  return isRoomAppId(app)
    ? input.room.some((r) => r.id === app)
    : !input.allowed || input.allowed.includes(app);
}

export function myPrograms(input: ProgramsInput): MyProgram[] {
  const now = programsNow(input);
  const all = [...new Set([...now, ...input.lesson, ...input.room.map((r) => r.id)])].filter(
    (app) => permitted(app, input),
  );
  return all.map((id): MyProgram => {
    if (input.installed === null) return { id, state: 'browser' };
    if (!input.installed.includes(id)) return { id, state: 'absent' };
    if (now.includes(id)) return { id, state: 'open' };
    // A new stage brings the lesson's own programs back, whatever the teacher gave before it.
    return { id, state: input.lesson.includes(id) && !input.inPractice ? 'practice' : 'teacher' };
  });
}
