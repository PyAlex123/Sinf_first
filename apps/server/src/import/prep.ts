import { serializeOuter } from 'parse5';
import { LessonPrepSchema, type LessonPrep, type LessonPrepStage } from '@sinf/shared';
import {
  childrenOf,
  find,
  findAll,
  hasClass,
  isElement,
  textContent,
  type ChildNode,
  type Element,
  type ParentNode,
} from './dom.js';

/**
 * Reads the author's teacher scenario (already sanitized, images linked) into data for "Подготовка к
 * уроку" (STAGE7 R4). The scenario's own shape (ADR-005):
 *
 *     <h1>…</h1><p class="lead">…</p>
 *     <div class="cards"><div class="card"><div class="k">Длительность</div><div class="v">45 минут</div></div>…</div>
 *     <section class="box"><h3>Цель урока</h3><p>…</p><p class="words"><span>сначала</span>…</p></section>
 *     <section class="box"><h3>Перед уроком</h3><ul class="check"><li>…</li></ul></section>
 *     <h3 class="stage pc" id="stage-4"><span class="st-n">4</span>Практическая часть <span class="mins">22 мин · 15–37</span></h3>
 *     … the stage, up to the next stage or <h2> …
 *     <h2>Рекомендации по оцениванию</h2>…<h2>Типичные ошибки</h2><table class="tbl">…</table><footer>
 *
 * Parts a scenario lacks come out empty; a scenario without stages is an error, as for the timeline.
 */
export function parsePrep(root: ParentNode): LessonPrep {
  const text = (node: ChildNode | Element): string => textContent(node).replace(/\s+/g, ' ').trim();
  const inner = (el: Element): string => childrenOf(el).map(outer).join('');
  const boxes = findAll(root, (el) => el.tagName === 'section' && hasClass(el, 'box'));
  const box = (title: string): Element | undefined =>
    boxes.find((b) => {
      const h = find(b, (el) => el.tagName === 'h3');
      return h !== undefined && text(h).toLowerCase().startsWith(title);
    });

  const lead = find(root, (el) => el.tagName === 'p' && hasClass(el, 'lead'));
  const facts = findAll(root, (el) => hasClass(el, 'card')).flatMap((card) => {
    const k = find(card, (el) => hasClass(el, 'k'));
    const v = find(card, (el) => hasClass(el, 'v'));
    return k && v && text(k) ? [{ label: text(k), value: text(v) }] : [];
  });

  const goalBox = box('цель урока');
  const goal = goalBox
    ? childrenOf(goalBox)
        .filter((n) => !(isElement(n) && (n.tagName === 'h3' || hasClass(n, 'words'))))
        .map(outer)
        .join('')
        .trim()
    : '';
  const words = goalBox
    ? findAll(goalBox, (el) => el.tagName === 'span' && hasClass(el.parentNode as Element, 'words'))
        .map(text)
        .filter(Boolean)
    : [];
  const beforeBox = box('перед уроком');
  const before = beforeBox ? findAll(beforeBox, (el) => el.tagName === 'li').map(inner) : [];

  const stages: LessonPrepStage[] = findAll(
    root,
    (el) => el.tagName === 'h3' && hasClass(el, 'stage'),
  ).map((h) => {
    const n = find(h, (el) => hasClass(el, 'st-n'));
    const mins = find(h, (el) => hasClass(el, 'mins'));
    const title = childrenOf(h)
      .filter((c) => c !== n && c !== mins)
      .map(text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    // "22 мин · 15–37"
    const m = /(\d+)\s*мин\.?\s*·\s*(\d+\s*[–—-]\s*\d+)/.exec(mins ? text(mins) : '');
    if (!n || !m?.[1] || !m[2])
      throw new Error(`Scenario stage "${text(h)}" has no number or minutes`);
    return {
      n: Number(text(n)),
      title,
      minutes: Number(m[1]),
      range: m[2].replace(/\s+/g, ''),
      place: hasClass(h, 'show') ? 'projector' : hasClass(h, 'pc') ? 'computer' : null,
      html: until(h, (el) => (el.tagName === 'h3' && hasClass(el, 'stage')) || el.tagName === 'h2'),
    };
  });

  const section = (title: string): string => {
    const h = find(root, (el) => el.tagName === 'h2' && text(el).toLowerCase().startsWith(title));
    return h ? until(h, (el) => el.tagName === 'h2') : '';
  };

  return LessonPrepSchema.parse({
    lead: lead ? inner(lead) : '',
    facts,
    goal,
    words,
    before,
    stages,
    grading: section('рекомендации по оцениванию'),
    mistakes: section('типичные ошибки'),
  });
}

function outer(node: ChildNode): string {
  return serializeOuter(node);
}

/** The siblings after `start`, up to the first that `stop` accepts or the page's footer. */
function until(start: Element, stop: (el: Element) => boolean): string {
  const parent = start.parentNode;
  if (!parent) return '';
  const siblings = childrenOf(parent);
  const parts: string[] = [];
  for (const node of siblings.slice(siblings.indexOf(start) + 1)) {
    if (isElement(node) && (stop(node) || node.tagName === 'footer')) break;
    parts.push(outer(node));
  }
  return parts.join('').trim();
}
