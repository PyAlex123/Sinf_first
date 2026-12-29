/**
 * Scales a task block to the stage, like the author's `fit()`: zoom between 0.7 and 1.7 so that a 1080×580 layout
 * fills the available area on small and large screens alike.
 *
 * Below 700 px the floor drops to 0.3: at 0.7 the 1080 px layout is wider than a phone, so part of the
 * cards and slots sit outside the stage and the task cannot be finished. Classroom screens keep 0.7.
 *
 * A block taller than 580 px — a cipher table with a word under it — is made smaller still, down to
 * what the stage has: nothing of a task may be cut off.
 */
export function fitZoom(node: HTMLElement): { destroy(): void } {
  const stage = node.closest<HTMLElement>('.stage') ?? node.parentElement;
  const apply = (): void => {
    if (!stage) return;
    const r = stage.getBoundingClientRect();
    const floor = r.width < 700 ? 0.3 : 0.7;
    const zoom = Math.max(floor, Math.min(1.7, r.width / 1080, r.height / 580));
    node.style.zoom = String(zoom);
    const height = node.offsetHeight * zoom;
    if (height > r.height) node.style.zoom = String(Math.max(0.3, (zoom * r.height) / height));
  };
  apply();
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
  if (stage && observer) {
    observer.observe(stage);
    observer.observe(node);
  }
  window.addEventListener('resize', apply);
  return {
    destroy() {
      observer?.disconnect();
      window.removeEventListener('resize', apply);
    },
  };
}

/** Air left above and below a slide that had to be made smaller. */
const SLIDE_ROOM = 0.97;

/**
 * The author's slides are drawn for a whole window (`vh`), and the stage is lower than that by the
 * bars around it: a tall slide lost its top line and the bottom of its picture. Such a slide is made
 * smaller as a whole; one that fits is left as it is.
 */
export function fitSlide(node: HTMLElement): { destroy(): void } {
  const apply = (): void => {
    let zoom = 1;
    node.style.zoom = '';
    // Smaller letters break into other lines, so once is not always enough.
    for (let i = 0; i < 4; i++) {
      const room = node.getBoundingClientRect().height * SLIDE_ROOM;
      let top = Infinity;
      let bottom = -Infinity;
      for (const child of node.children) {
        const r = child.getBoundingClientRect();
        if (r.height === 0) continue;
        top = Math.min(top, r.top);
        bottom = Math.max(bottom, r.bottom);
      }
      if (room <= 0 || bottom - top <= room + 1) return;
      zoom = Math.max(0.3, (zoom * room) / (bottom - top));
      node.style.zoom = String(zoom);
    }
  };
  apply();
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
  observer?.observe(node);
  // A picture takes its place only once it is loaded.
  node.addEventListener('load', apply, true);
  void document.fonts?.ready.then(apply);
  return {
    destroy() {
      observer?.disconnect();
      node.removeEventListener('load', apply, true);
    },
  };
}
