/**
 * Where the teacher's pointer is (S1.17, ADR-040). The same slide is laid out differently on every
 * screen — cut and scrolled in the teacher's panel, narrower at a child's desk — so a fraction of
 * the screen would circle another word there. The place is said by the element under the mouse: the
 * way to it from the lesson stage, and a fraction of its box. Every screen draws the same elements.
 */
export interface PointerPlace {
  /** Numbers among the children, level by level, from the stage; empty — the stage itself. */
  path: number[];
  x: number;
  y: number;
}

/** `at` makes every message its own object, so a repeated position still redraws. */
export interface PointerAt extends PointerPlace {
  on: boolean;
  at: number;
}

const DEEPEST = 16;
/** The trail's own canvas lies over the slide and is no part of it. */
const ofLesson = (el: Element): boolean => !el.classList.contains('trail');

/**
 * What is under a point of the screen. By geometry, not `elementFromPoint`: the teacher's stage is
 * `inert` on a task, and an inert element is never "under" the mouse.
 */
export function placeAt(stage: Element, clientX: number, clientY: number): PointerPlace | null {
  const inside = (r: DOMRect): boolean =>
    r.width > 0 &&
    r.height > 0 &&
    clientX >= r.left &&
    clientX <= r.right &&
    clientY >= r.top &&
    clientY <= r.bottom;
  if (!inside(stage.getBoundingClientRect())) return null;
  const path: number[] = [];
  let el = stage;
  // A picture is one thing: its shape is the same everywhere, and its parts need no names.
  while (path.length < DEEPEST && el.tagName !== 'svg' && el.tagName !== 'IMG') {
    const children = [...el.children];
    // The last one drawn is on top.
    const next = children.findLastIndex((c) => ofLesson(c) && inside(c.getBoundingClientRect()));
    if (next < 0 || next > 999) break;
    path.push(next);
    el = children[next] as Element;
  }
  const r = el.getBoundingClientRect();
  return { path, x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height };
}

/** The same place on this screen, as a fraction of its stage; null — not in sight here. */
export function findPlace(stage: Element, place: PointerPlace): { x: number; y: number } | null {
  let el = stage;
  for (const step of place.path) {
    const next = el.children[step];
    // Another state of the screen for a moment: the nearest thing both have will do.
    if (!next) break;
    el = next;
  }
  const r = el.getBoundingClientRect();
  const s = stage.getBoundingClientRect();
  if (s.width === 0 || s.height === 0) return null;
  const x = (r.left + r.width * place.x - s.left) / s.width;
  const y = (r.top + r.height * place.y - s.top) / s.height;
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}
