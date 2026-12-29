import { COMMON, END } from './bridge.js';

/**
 * The bridges to the author's simulators (stage 14, ADR-042): the 3D workshop and the training
 * Windows. The rules are those of `bridge.ts`: the author's files are left as they are, the bridge
 * opens the step the player asks for and tells what the simulator told the child. Both simulators
 * rewrite the classes of `body`, so the mark of an answered page stands on `html`.
 */

/** What decides whether the page is seen, for `framePage`. */
export const TRAINER_SHOWN = 'html:not(.shown) body';

/** Common to both: typed answers and the page keys. */
const TRAINER = String.raw`
  const root = document.documentElement;

  // A frame may not send forms, and the browser then says nothing to the page about it: Enter and
  // "Проверить" would do nothing. The page is told by hand.
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('button, input');
    if (!button?.form || button.type !== 'submit' || event.defaultPrevented) return;
    event.preventDefault();
    button.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

  // The simulator may take a key for itself; its own listener comes after this one.
  const turnBy = (keys) => {
    window.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target.closest?.('input, textarea, [contenteditable]')) return;
      const turn = keys[event.key];
      if (turn) setTimeout(() => { if (!event.defaultPrevented) post({ t: turn }); });
    });
  };
`;

/**
 * Runs before the workshop: chooses how it draws, stands between it and the page above, and holds
 * its frames while nobody looks. `q` is the workshop's own setting of quality, 3 (everything) to
 * 0 (no shadows); left out, it starts high and goes down by itself — but not on a computer so slow
 * that a frame takes half a second, so a weak one is told at once.
 */
export const WORKSHOP_PRELUDE = String.raw`
window.sinfWorkshop = (() => {
  const quality = () => {
    const cores = navigator.hardwareConcurrency || 2;
    let drawnBy = '';
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      drawnBy = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { /* no WebGL 2: the workshop finds it out itself */ }
    if (cores <= 2 || /swiftshader|software|llvmpipe|basic render/i.test(drawnBy)) return '0';
    return cores <= 4 ? '1' : null;
  };
  const params = new URLSearchParams({ klass: location.hash.slice(1).split('-')[0], mode: 'free' });
  const q = quality();
  if (q !== null) params.set('q', q);

  const ask = window.requestAnimationFrame.bind(window);
  const drop = window.cancelAnimationFrame.bind(window);
  const waiting = new Map();
  const renamed = new Map();
  let paused = false;
  let last = 0;
  window.requestAnimationFrame = (draw) => {
    if (!paused) return ask(draw);
    waiting.set(--last, draw);
    return last;
  };
  window.cancelAnimationFrame = (id) => {
    if (waiting.delete(id)) return;
    drop(renamed.get(id) ?? id);
    renamed.delete(id);
  };
  return {
    search: '?' + params,
    heard: () => {},
    host: { postMessage: (message) => window.sinfWorkshop.heard(message) },
    pause(on) {
      paused = on;
      if (on) return;
      renamed.clear();
      for (const [id, draw] of waiting) renamed.set(id, ask(draw));
      waiting.clear();
    },
    ask,
  };
})();
`;

/**
 * The workshop: `PCLessons.lesson(klass, n)` plays a lesson as a chain of blocks. A step of ours is
 * a lesson of one block; the last one is the workshop itself, with its orders and exam.
 */
const CONNECT_WORKSHOP = String.raw`
  function connect({ post, storage }) {
    const shop = window.sinfWorkshop;
    const game = window.PCLessons;
    const [klass, number] = location.hash.slice(1).split('-').map(Number);
    const CART = 'cart';
    let current = null;
    let playing = false;
    let warm = 0;

    if (!game) {
      const say = klass === 4 ? 'Позови учителя: он откроет' : 'Позовите учителя: он откроет';
      document.body.className = 'no-webgl';
      document.querySelector('.fallback p').textContent =
        'На этом компьютере трёхмерная мастерская не запустилась. ' + say + ' следующее задание.';
      return { show: () => root.classList.add('shown') };
    }

    const course = game.CLASSES.find((c) => c.id === klass);
    const lesson = course.lessons[number - 1];
    const blocks = lesson.blocks.filter((b) => b.type !== 'rest');

    shop.heard = (m) => {
      if (m.event === 'lesson-start') playing = true;
      if (m.event !== 'lesson-complete') return;
      playing = false;
      if (game.session.cart) storage.setItem(CART, JSON.stringify(game.session.cart));
      if (blocks[current].type !== 'explore') post({ t: 'done', step: current, stars: m.stars });
      post({ t: 'next' });
      // The sheet the workshop now puts up speaks of a lesson; here it is one task of it.
      queueMicrotask(() => {
        const title = document.querySelector('.l-done h2');
        if (title) title.textContent = 'Готово';
      });
    };
    // Every mistake sounds, whatever the task.
    const sound = shop.sfx.error;
    shop.sfx.error = () => {
      sound.call(shop.sfx);
      if (playing) post({ t: 'miss', step: current });
    };

    // Under a slide the workshop draws nothing: 3D is the heaviest thing a weak computer has here.
    // The first frames are let through, so that its first screen does not start from nothing.
    const rest = () => { if (--warm > 0) shop.ask(rest); else if (warm === 0) shop.pause(true); };
    window.addEventListener('message', (event) => {
      if (event.source !== host || event.data?.sinf !== 1 || event.data.t !== 'hide') return;
      shop.sfx.stop();
      warm = 4;
      shop.ask(rest);
    });
    turnBy({ PageDown: 'next', ArrowRight: 'next', PageUp: 'prev', ArrowLeft: 'prev' });

    return {
      show(step) {
        warm = 0;
        shop.pause(false);
        root.classList.add('shown');
        // Back from a slide: the child goes on from where the task was left.
        if (step === current) return;
        if (current === blocks.length) window.PCWorkshop.toMenu();
        else if (playing) game.free();
        current = step;
        playing = false;
        const block = blocks[step];
        // The workshop keeps the way of the last task: a free order begins with the hints on.
        if (!block) { game.free(); window.PCWorkshop.setMode('learn'); return; }
        const cart = block.cart === 'last' && storage.getItem(CART);
        course.lessons = [];
        course.lessons[step] = {
          ...lesson, outcome: '', blocks: [cart ? { ...block, cart: JSON.parse(cart) } : block],
        };
        game.lesson(klass, step + 1);
      },
    };
  }
`;

/** What the workshop shows of a whole lesson and the player shows itself. */
export const WORKSHOP_CHROME =
  '#l-exit,#l-title,#l-dots,#l-home{display:none!important}' +
  '#l-head{justify-content:flex-end}' +
  '.l-done h3,.l-done ul,[data-go="list"],[data-go="next"]{display:none!important}' +
  '.no-webgl .fallback p{font-size:24px;line-height:1.4;max-width:26em}';

/** The training Windows: a topic is `theory(i)`, a page with a question, and `task(i)`. */
const CONNECT_WINDOWS = String.raw`
  function connect({ post }) {
    const topic = MODS.find((m) => m.id === /^#([a-z]+)/.exec(location.hash)?.[1]) ?? MODS[0];
    const pages = topic.th.length;
    let current = null;
    CUR = topic;

    // "Дальше" of the simulator is the player's; so is the way between the tasks.
    window.addEventListener('click', (event) => {
      if (!event.target.closest?.('[data-next], [data-thn]')) return;
      event.stopImmediatePropagation();
      post({ t: 'next' });
    }, true);

    document.addEventListener('click', (event) => {
      const answer = event.target.closest?.('[data-q]');
      if (!answer) return;
      if (answer.classList.contains('good')) post({ t: 'done', step: current, stars: 1 });
      else if (answer.classList.contains('bad')) post({ t: 'miss', step: current });
    });
    document.addEventListener('submit', (event) => {
      const form = event.target;
      if (form.querySelector('input')?.value.trim() && form.querySelector('[role=status]')?.textContent) {
        post({ t: 'miss', step: current });
      }
    });
    window.addEventListener('sim-windows', ({ detail }) => {
      if (detail.type !== 'task_done') return;
      const stars = Math.max(1, 3 - detail.hints);
      const won = document.querySelector('#win .won');
      won.querySelector('b').textContent = 'Готово!';
      won.querySelector('.stars').outerHTML = starH(stars);
      won.querySelector('[data-next]').firstChild.textContent = 'Дальше';
      post({ t: 'done', step: pages + detail.task - 1, stars });
    });
    turnBy({ PageDown: 'next', PageUp: 'prev' });

    return {
      show(step) {
        root.classList.add('shown');
        if (step === current) return;
        current = step;
        document.body.className = 'work';
        if (step < pages) theory(step);
        else task(Math.min(step - pages, topic.tasks.length - 1));
      },
    };
  }
`;

/** The way home, between the topics and to the full screen: the player has its own. */
export const WINDOWS_CHROME = '[data-home],.dots,#fs{display:none!important}';

export const BRIDGE_WORKSHOP = COMMON + TRAINER + CONNECT_WORKSHOP + END;
export const BRIDGE_WINDOWS = COMMON + TRAINER + CONNECT_WINDOWS + END;
