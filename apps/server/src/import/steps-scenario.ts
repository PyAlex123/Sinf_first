import { parse, parseFragment, serialize, serializeOuter } from 'parse5';
import {
  LessonPrepSchema,
  type LessonPrep,
  type LessonPrepStage,
  type Stage,
  type StageKey,
  type StagePart,
} from '@sinf/shared';
import { adviceForPlatform } from './advice.js';
import {
  childrenOf,
  find,
  findAll,
  getAttr,
  hasClass,
  isElement,
  removeNode,
  textContent,
  type ChildNode,
  type Element,
  type ParentNode,
} from './dom.js';

/**
 * The teacher's file of the second engine (STAGE13). A lesson there is
 *
 *     <header><svg/><div><h1>Урок 1. …</h1><p>Учебник…, теории 8 минут, …</p></div></header>
 *     <div class="tl"><div class="p"><b>12–22</b><span>Практика 1</span></div>…</div>
 *     <div class="g"><div class="c"><h4>Цель</h4><p>…</p></div>…</div>
 *     <section><h2><span>4</span>Практика 1<em>12–22 минута</em></h2><article>…</article>…</section>…
 *
 * with one `<article>` per screen, in the order of the screens: that is where a screen's stage is
 * known from. Two practices with a rest between them become one stage in parts, as in the lessons of
 * the first engine, and the text takes the markup `ScenarioHtml` draws.
 */
export interface StepsScenario {
  /** The author's mascot from the header: the icon of a lesson that has no picture of its own. */
  mascot: string;
  stages: Stage[];
  /** Stage and title of every screen. */
  screens: { stage: StageKey; title: string }[];
  prep: LessonPrep;
}

interface Section {
  key: StageKey;
  rest: boolean;
  title: string;
  startMin: number;
  endMin: number;
  el: Element;
}

const SECTION_STAGES: readonly (readonly [RegExp, StageKey])[] = [
  [/^приветствие/i, 'greeting'],
  [/^(загадка и цель|цель урока|разминка)/i, 'goal'],
  [/^(теория|цель и теория|повторение|правила и повторение)/i, 'theory'],
  [/^(практика|отдых|контрольная|проект)/i, 'practice'],
  [/^(рефлексия|защита)/i, 'reflection'],
  [/^заключение/i, 'summary'],
];

/** As the lessons of the first engine name them: the timeline and the scenario. */
const STAGE_TITLES: Record<StageKey, readonly [string, string]> = {
  greeting: ['приветствие', 'Приветствие'],
  goal: ['цель', 'Постановка цели'],
  theory: ['теория', 'Теоретическая часть'],
  practice: ['практика', 'Практическая часть'],
  reflection: ['рефлексия', 'Рефлексия'],
  summary: ['итог', 'Заключение'],
};

/** Cards of the overview that go beside the facts, by the start of their heading. */
const FACT_CARDS = /^(если урок|связь с кружком|кружок|на кружке|что (добавили|из учебника))/i;

/** The lessons of a teacher's file by number: `#u17` of a quarter, or the only one of grade 4. */
export function stepsScenarios(html: string): Map<number, Element> {
  const doc = parse(html);
  const lessons = findAll(
    doc,
    (el) => hasClass(el, 'les') && /^u[1-9]\d*$/.test(getAttr(el, 'id') ?? ''),
  );
  const roots = lessons.length > 0 ? lessons : findAll(doc, (el) => hasClass(el, 'w0'));
  return new Map(
    roots.map((root) => {
      const heading = find(root, (el) => el.tagName === 'h1');
      const num = /^\s*Урок\s+(\d+)\./.exec(heading ? textContent(heading) : '')?.[1];
      if (!num) throw new Error('Teacher file: a lesson has no "Урок N." heading');
      return [Number(num), root];
    }),
  );
}

/** Reads one lesson; its images are linked and the tree is sanitized already. */
export function parseStepsScenario(root: Element): StepsScenario {
  const sections = findAll(root, (el) => el.tagName === 'section').map((el) => ({
    el,
    ...sectionHead(el),
  }));
  const timed = sections.flatMap((s): Section[] => {
    if (!s.range) return [];
    const key = SECTION_STAGES.find(([pattern]) => pattern.test(s.title))?.[1];
    if (!key) throw new Error(`Unknown part of the lesson "${s.title}"`);
    const [startMin, endMin] = s.range;
    return [{ key, rest: /^отдых/i.test(s.title), title: s.title, startMin, endMin, el: s.el }];
  });
  const other = (title: RegExp): string =>
    sections
      .filter((s) => !s.range && title.test(s.title))
      .map((s) => s.html())
      .join('');

  const grouped: Section[][] = [];
  for (const section of timed) {
    const last = grouped.at(-1);
    if (last?.[0]?.key === section.key) last.push(section);
    else grouped.push([section]);
  }
  const stages = grouped.map((group): Stage => {
    const [first] = group as [Section];
    const stage: Stage = {
      key: first.key,
      title: STAGE_TITLES[first.key][0],
      startMin: first.startMin,
      endMin: (group.at(-1) ?? first).endMin,
      place: placeOf(first.key),
    };
    if (group.length > 1) {
      stage.parts = group.map((s): StagePart => ({
        kind: s.rest ? 'rest' : 'work',
        minutes: s.endMin - s.startMin,
      }));
    }
    return stage;
  });

  const screens: StepsScenario['screens'] = [];
  const prepStages = grouped.map((group, i): LessonPrepStage => {
    const stage = stages[i] as Stage;
    const html = group.map((section) => {
      const body = childrenOf(section.el)
        .filter((node) => !(isElement(node) && node.tagName === 'h2'))
        .map((node) => {
          if (!isElement(node) || node.tagName !== 'article') return block(node);
          const card = articleCard(node, screens.length);
          screens.push({ stage: section.key, title: card.title });
          return card.html;
        })
        .join('');
      return group.length === 1
        ? body
        : `<h4>${section.title} · ${section.startMin}–${section.endMin}</h4>${body}`;
    });
    return {
      n: i + 1,
      title: STAGE_TITLES[stage.key][1],
      minutes: stage.endMin - stage.startMin,
      range: `${stage.startMin}–${stage.endMin}`,
      place: stage.place,
      html: html.join(''),
    };
  });

  const cards = findAll(root, (el) => hasClass(el, 'c')).flatMap((el) => {
    const heading = find(el, (c) => c.tagName === 'h4');
    if (!heading) return [];
    const body = childrenOf(el).filter((c) => c !== heading);
    return [{ el, title: plain(heading), body }];
  });
  const card = (title: RegExp): (typeof cards)[number] | undefined =>
    cards.find((c) => title.test(c.title));

  const goalCard = card(/^цель/i);
  const wordsLine = goalCard?.body.find((n) => /^\s*Слова:/.test(textContent(n)));
  const wordsCard = card(/^новые слова/i);
  const words = wordsCard
    ? wordsCard.body.map(plain).join(' ')
    : (wordsLine ? plain(wordsLine) : '').replace(/^Слова:\s*/, '');
  const beforeCard = card(/^перед уроком/i);
  const lead = find(root, (el) => el.tagName === 'header');
  const leadText = lead && find(lead, (el) => el.tagName === 'p');
  const practice = stages.find((s) => s.key === 'practice');
  const work = (practice?.parts ?? []).filter((p) => p.kind === 'work').map((p) => p.minutes);

  const mascot = lead && find(lead, (el) => el.tagName === 'svg');
  return {
    mascot: mascot ? serializeOuter(mascot) : '',
    stages,
    screens,
    prep: LessonPrepSchema.parse({
      lead: leadText ? serialize(leadText).trim() : '',
      facts: [
        { label: 'Длительность', value: `${stages.at(-1)?.endMin ?? 0} минут` },
        ...(work.length > 0
          ? [
              {
                label: 'За компьютером',
                value: `${work.reduce((a, b) => a + b, 0)} минут: ${work.join(' + ')}`,
              },
            ]
          : []),
        ...cards
          .filter((c) => FACT_CARDS.test(c.title))
          .map((c) => ({ label: c.title, value: c.body.map(plain).join(' ').trim() })),
      ],
      goal: (goalCard?.body ?? [])
        .filter((n) => n !== wordsLine)
        .map(outer)
        .join('')
        .trim(),
      words: words
        .replace(/\.\s*$/, '')
        .split(/[,;]/)
        .map((w) => w.trim())
        .filter(Boolean),
      before: beforeCard
        ? findAll(beforeCard.el, (el) => el.tagName === 'li').flatMap((li) =>
            adviceForPlatform(serialize(li)),
          )
        : [],
      stages: prepStages,
      grading:
        (card(/^(звёзды|отметки)/i)
          ?.body.map(outer)
          .join('')
          .trim() ?? '') + other(/^(ключ|лист учёта)/i),
      mistakes: other(/^что может пойти/i),
    }),
  };
}

/** Heading of a part: "4 · Практика 1 · 12–22 минута"; extras such as "Ещё" have no minutes. */
function sectionHead(el: Element): {
  title: string;
  range?: [number, number];
  html: () => string;
} {
  const h2 = find(el, (c) => c.tagName === 'h2');
  if (!h2) throw new Error('Teacher file: a part of the lesson has no heading');
  const time = find(h2, (c) => c.tagName === 'em');
  const mark = find(h2, (c) => c.tagName === 'span');
  const title = childrenOf(h2)
    .filter((c) => c !== time && c !== mark)
    .map(plain)
    .join(' ')
    .trim();
  const minutes = /^\s*(\d+)\s*[–—-]\s*(\d+)/.exec(time ? textContent(time) : '');
  return {
    title,
    ...(minutes ? { range: [Number(minutes[1]), Number(minutes[2])] } : {}),
    html: () =>
      childrenOf(el)
        .filter((c) => c !== h2)
        .map(block)
        .join('')
        .trim(),
  };
}

const placeOf = (key: StageKey): Stage['place'] =>
  key === 'practice' ? 'computer' : key === 'theory' ? 'projector' : null;

const plain = (node: ChildNode | Element): string => textContent(node).replace(/\s+/g, ' ').trim();
const outer = (node: ChildNode): string => serializeOuter(node);

/** One screen of the scenario as a card with the button that opens it. */
function articleCard(article: Element, screen: number): { title: string; html: string } {
  const heading = find(article, (el) => el.tagName === 'h3');
  if (!heading) throw new Error('Teacher file: a screen has no title');
  const mark = find(heading, (el) => el.tagName === 'i');
  const stars = mark ? plain(mark) : '';
  if (mark) removeNode(mark);
  const title = plain(heading);
  const image = find(article, (el) => el.tagName === 'img');
  const text = heading.parentNode as ParentNode;
  const body = childrenOf(text)
    .filter((node) => node !== heading)
    .map(block)
    .join('');
  return {
    title,
    html:
      `<div class="stepcard"><div class="sc-head"><h4>${serialize(heading).trim()}</h4>` +
      (stars ? `<span class="stars">${stars}</span>` : '') +
      `<button type="button" data-open="${screen}">на экран</button></div>` +
      (image ? `<figure class="fig">${serializeOuter(image)}</figure>` : '') +
      `${body}</div>`,
  };
}

/** A paragraph, a table or a box of the scenario in the markup of the first engine's scenarios. */
function block(node: ChildNode): string {
  if (!isElement(node)) return textContent(node).trim() === '' ? '' : outer(node);
  if (node.tagName === 'div') return childrenOf(node).map(block).join('');
  if (node.tagName === 'table') {
    const copy = parseFragment(serializeOuter(node)).childNodes[0] as Element;
    copy.attrs = [{ name: 'class', value: 'tbl' }];
    return serializeOuter(copy);
  }
  if (node.tagName !== 'p') return outer(node);
  if (hasClass(node, 'src') || hasClass(node, 'nb')) {
    return `<p class="note">${serialize(node)}</p>`;
  }
  if (hasClass(node, 'w')) return `<p><b>${serialize(node)}</b></p>`;
  const [first, ...rest] = childrenOf(node).filter(
    (c, i) => i > 0 || isElement(c) || textContent(c).trim() !== '',
  );
  const speaker = first && isElement(first) && first.tagName === 'b' ? plain(first) : '';
  const said = rest.map(outer).join('').trim();
  if (speaker === 'Учитель:') {
    return `<blockquote class="say"><span>Учитель:</span> <i>${said}</i></blockquote>`;
  }
  if (speaker === 'Дети:' || /^Ответы?:$/.test(speaker)) {
    return `<p class="kids"><span>${speaker}</span> ${said}</p>`;
  }
  return `<p>${serialize(node)}</p>`;
}
