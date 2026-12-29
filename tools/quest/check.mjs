// Part of `pnpm lint`: the missions of the hand-check map name real buttons, pages and files.
// A label in «ёлочки» must be somewhere in the Russian interface (or in the Windows app's strings),
// an address must be a page of the site, a sample and a document must exist.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, FILES, WHERE } from './missions.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const problems = [];

const plain = (text) => text.toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ').trim();
// Lesson titles are the author's, and one mission may send to another by its name.
const titles = [
  'Предыдущий — последующий',
  'Радуга',
  'Оформи документ',
  ...AREAS.flatMap((area) => area.missions.map((m) => m.title)),
].map(plain);
const words = Object.values(JSON.parse(read('apps/web/src/lib/i18n/ru.json'))).map(plain);
const known = (label) => {
  const wanted = plain(label);
  if (titles.includes(wanted)) return true;
  // One letter or a sign is a key or a mark: it must be a label of its own.
  return wanted.length < 3
    ? words.some((w) => w === wanted || w.split(/[^а-яa-z⋯]+/).includes(wanted)) || wanted === '⋯'
    : words.some((w) => w.includes(wanted));
};

const routes = [...read('apps/web/src/routes.ts').matchAll(/pattern: '([^']+)'/g)].map(
  ([, pattern]) => new RegExp(`^${pattern.replace(/:[^/]+/g, '[^/]+')}$`),
);

const ids = new Set();
const all = AREAS.flatMap((area) => area.missions);
for (const m of all) {
  const say = (what) => problems.push(`${m.id}: ${what}`);
  if (ids.has(m.id)) say('this id is taken');
  ids.add(m.id);
  if (!/^[a-z]+(-[a-z0-9]+)+$/.test(m.id)) say('an id is latin words with dashes');
  if (!WHERE[m.where]) say(`unknown place ${m.where}`);
  if (!m.min || !m.steps?.length || !m.expect?.length || !m.docs) say('min, steps, expect or docs');
  if (m.open && !routes.some((route) => route.test(m.open.replace(/[?#].*/, ''))))
    say(`no such page ${m.open}`);
  for (const name of m.files ?? []) if (!FILES[name]) say(`no such sample ${name}`);
  for (const [, path] of m.docs.matchAll(/([\w/-]+\.md)/g)) {
    if (!existsSync(join(ROOT, path))) say(`no such document ${path}`);
  }
  for (const text of [m.title, m.need, m.ask, ...m.steps, ...m.expect].filter(Boolean)) {
    for (const [, label] of text.matchAll(/«([^«»]+)»/g)) {
      if (!known(label)) say(`the interface has no «${label}»`);
    }
  }
}
for (const [name, path] of Object.entries(FILES)) {
  if (!existsSync(join(ROOT, path))) problems.push(`sample ${name}: no file ${path}`);
}

if (problems.length > 0) {
  console.error(`quest: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `quest: ok — ${all.length} missions, ${all.filter((m) => m.fast).length} on the short route`,
);
