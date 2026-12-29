/**
 * The bridge between the player and the author's engine inside the frame (ADR-041). The engine is
 * left as the author wrote it: the bridge starts it when the player answers, opens the step the
 * player asks for, and tells the player what the engine told the child.
 *
 * Messages are the ones of `packages/shared/src/frame.ts`. This text runs in the frame, not here,
 * so it is plain browser JavaScript in a string.
 */
export const COMMON = String.raw`
(() => {
  const host = window.parent;
  if (host === window) return;
  const post = (message) => host.postMessage({ sinf: 1, ...message }, '*');
  const kept = new Map();
  let frozen = false;
  let engine = null;

  // The frame has no origin, so the browser gives it no storage: the lesson page keeps it instead.
  const storage = {
    get length() { return kept.size; },
    key: (i) => [...kept.keys()][i] ?? null,
    getItem: (key) => kept.get(String(key)) ?? null,
    setItem: (key, value) => { kept.set(String(key), String(value)); post({ t: 'keep', key: String(key), value: String(value) }); },
    removeItem: (key) => { if (kept.delete(String(key))) post({ t: 'keep', key: String(key), value: null }); },
    clear: () => { for (const key of [...kept.keys()]) storage.removeItem(key); },
  };
  for (const name of ['sessionStorage', 'localStorage']) {
    Object.defineProperty(window, name, { configurable: true, value: storage });
  }

  // Behind the teacher's curtain nothing is typed; this listener stands before the engine's own.
  const hold = (event) => { if (frozen) { event.stopImmediatePropagation(); event.preventDefault(); } };
  for (const type of ['keydown', 'keypress', 'keyup', 'beforeinput', 'pointerdown', 'click']) {
    window.addEventListener(type, hold, true);
  }

  window.addEventListener('message', (event) => {
    const m = event.data;
    if (event.source !== host || !m || m.sinf !== 1) return;
    if (m.t === 'start' && !engine) {
      for (const [key, value] of Object.entries(m.kept)) kept.set(key, value);
      const script = document.createElement('script');
      script.textContent = document.getElementById('engine').textContent;
      document.body.append(script);
      engine = connect({ post, storage, done: m.done });
      post({ t: 'started' });
    } else if (m.t === 'show' && engine) {
      engine.show(m.step);
      document.body.classList.add('shown');
      post({ t: 'shown', step: m.step });
    } else if (m.t === 'freeze') {
      frozen = m.on;
      if (frozen && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
  });
  post({ t: 'ready' });
`;

export const END = String.raw`
})();
`;

/** Engine A: one page of top-level functions (`show`, `next`, `award`…), the lesson is `APPS[0]`. */
const CONNECT_A = String.raw`
  function connect({ post, storage }) {
    const EXAM = 'exam ';
    const screen = () => A.screens[idx];
    window.next = () => post({ t: 'next' });
    window.prev = () => post({ t: 'prev' });
    window.home = () => {};
    const award0 = award;
    window.award = (n) => {
      award0(n);
      if (screen().exam && screen().t === 'quiz') storage.setItem(EXAM + A.id + ':' + idx, String(n));
      post({ t: 'done', step: idx, stars: n });
    };
    // A wrong try is the low beep; "answer all the questions first" beeps too, but is not one.
    let excused = false;
    const beep0 = beep;
    window.beep = (ok) => {
      beep0(ok);
      if (!ok && !excused) post({ t: 'miss', step: idx });
      if (ok) checkSim();
    };
    const bad0 = bad;
    window.bad = (el) => {
      excused = el.matches('.qb, textarea');
      try { bad0(el); } finally { excused = false; }
    };
    // The training browser and mail count each task; for the lesson it is one task, done when all
    // but the hardest (three stars) are.
    function checkSim() {
      const s = screen();
      if (s.t !== 'sim') return;
      const state = SIMS[A.id + ':' + s.kind];
      if (!state) return;
      if (s.tasks.every((t) => t.lv === 3 || state.done[t.id])) {
        post({ t: 'done', step: idx, stars: s.tasks.filter((t) => state.done[t.id]).length });
      }
    }
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key.startsWith(EXAM)) exam[key.slice(EXAM.length)] = Number(storage.getItem(key));
    }
    A = APPS[0];
    stars[A.id] = stars[A.id] || 0;
    document.body.classList.remove('home');
    return {
      show(step) {
        document.querySelectorAll('.win').forEach((w) => w.remove());
        idx = step;
        show();
      },
    };
  }
`;

/** Engine B: `goStep` opens a step, `TYPES` holds the tasks, the field is 1280×720 and scaled. */
const CONNECT_B = String.raw`
  function connect({ post, storage, done }) {
    let current = 0;
    let restoring = false;
    // A control sheet counts right answers (first or second try); anything else gives its stars.
    const earned = (step) => {
      if (step.t !== 'test') return step.stars || 0;
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key.startsWith('urok_')) continue;
        const right = (JSON.parse(storage.getItem(key)).test || { r: {} }).r;
        let count = 0;
        for (let q = step.from; q < step.to; q++) if (right[q] < 3) count++;
        return count;
      }
      return 0;
    };
    for (const type of Object.values(TYPES)) {
      const play = type.play;
      type.play = function (main, step, api) {
        if (restoring) { api.done(); return; }
        const at = current;
        return play.call(this, main, step, {
          ...api,
          bad: (el) => { api.bad(el); if (at === current) post({ t: 'miss', step: at }); },
          done: (text) => {
            const result = api.done(text);
            if (at === current) post({ t: 'done', step: at, stars: earned(step) });
            return result;
          },
        });
      };
    }
    // The player has its own header: the field is moved up by the author's one and grows instead.
    const field = document.getElementById('stage');
    const top = field.querySelector('header').offsetHeight;
    const shown = 720 - top;
    const height = () => document.documentElement.clientHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => (height() * 720) / shown });
    const place = () => {
      const scale = Math.min(innerWidth / 1280, height() / shown);
      field.style.top = 'calc(50% - ' + (top / 2) * scale + 'px)';
    };
    window.addEventListener('resize', place);
    window.dispatchEvent(new Event('resize'));
    window.addEventListener('keydown', (event) => {
      if (event.target.closest?.('input, textarea')) return;
      const turn = { PageDown: 'next', ArrowRight: 'next', PageUp: 'prev', ArrowLeft: 'prev' }[event.key];
      // Some tasks take the arrows for themselves; the step's own listener comes after this one.
      if (turn) setTimeout(() => { if (!event.defaultPrevented) post({ t: turn }); });
    });
    // The page was opened again, or on another computer: the engine learns what is done already, or
    // its diploma would count from nothing. Each step is ended as the engine itself ends it.
    const known = [...Array(storage.length).keys()].some((i) => storage.key(i).startsWith('urok_'));
    if (!known && done.length > 0) {
      const mute = document.getElementById('mute');
      restoring = true;
      mute.click();
      for (const step of done) goStep(step);
      mute.click();
      restoring = false;
    }
    return {
      show(step) {
        current = step;
        goStep(step);
      },
    };
  }
`;

export const BRIDGE_A = COMMON + CONNECT_A + END;
export const BRIDGE_B = COMMON + CONNECT_B + END;
