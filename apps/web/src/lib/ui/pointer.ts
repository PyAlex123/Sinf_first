/**
 * Where the teacher's pointer is at this moment (S1.17): a fraction of the lesson stage, so the
 * same point lands in the same place on the projector, on a child's screen and in the teacher's
 * own preview. `at` makes every message its own object, so a repeated position still redraws.
 */
export interface PointerAt {
  x: number;
  y: number;
  on: boolean;
  at: number;
}
