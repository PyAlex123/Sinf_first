import { describe, expect, it } from 'vitest';
import { myPrograms, programsNow, type ProgramsInput } from '../src/lib/my-programs.js';

/** STAGE10 S7: the child's "Мои программы" — what is listed, and which tiles are alive. */

const ROOM = [{ id: 'room-1' as const, name: 'GeoGebra', exe: 'GeoGebra.exe' }];
const base: ProgramsInput = {
  lesson: ['word'],
  inPractice: false,
  given: null,
  allowed: null,
  room: [],
  installed: ['paint', 'notepad', 'word', 'room-1'],
};
const states = (input: ProgramsInput) => myPrograms(input).map((p) => `${p.id}:${p.state}`);

describe('my programs (STAGE10 S7)', () => {
  it('before the practice the lesson’s program is listed, grey: it opens in the practice', () => {
    expect(states(base)).toEqual(['word:practice']);
    expect(programsNow(base)).toEqual([]);
  });

  it('in the practice it is alive', () => {
    expect(states({ ...base, inPractice: true })).toEqual(['word:open']);
  });

  it('what the teacher gave is alive on any stage, and comes first', () => {
    expect(states({ ...base, given: ['notepad'] })).toEqual(['notepad:open', 'word:practice']);
  });

  it('in the practice the teacher’s choice stands in for the lesson’s own', () => {
    // The teacher took Word away for now: it waits for the teacher, not for a stage.
    expect(states({ ...base, inPractice: true, given: ['paint'] })).toEqual([
      'paint:open',
      'word:teacher',
    ]);
    expect(states({ ...base, inPractice: true, given: [] })).toEqual(['word:teacher']);
  });

  it('a classroom program is listed and waits for the teacher', () => {
    expect(states({ ...base, room: ROOM })).toEqual(['word:practice', 'room-1:teacher']);
    expect(states({ ...base, room: ROOM, given: ['room-1'] })).toEqual([
      'room-1:open',
      'word:practice',
    ]);
  });

  it('a program this computer has not is said so, allowed or not yet', () => {
    expect(states({ ...base, installed: ['paint'] })).toEqual(['word:absent']);
    expect(states({ ...base, inPractice: true, installed: [] })).toEqual(['word:absent']);
  });

  it('what the school does not allow is not listed at all', () => {
    expect(states({ ...base, allowed: ['paint'], given: ['word', 'paint'] })).toEqual([
      'paint:open',
    ]);
    // A classroom program the lesson did not start with is nobody's.
    expect(states({ ...base, lesson: [], given: ['room-1'] })).toEqual([]);
  });

  it('a browser lists the programs and opens none', () => {
    expect(states({ ...base, inPractice: true, installed: null })).toEqual(['word:browser']);
    expect(states({ ...base, given: ['paint'], installed: null })).toEqual([
      'paint:browser',
      'word:browser',
    ]);
  });

  it('a lesson without programs has an empty list', () => {
    expect(states({ ...base, lesson: [] })).toEqual([]);
  });
});
