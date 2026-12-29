// The hand-check map (`pnpm quest`): shows the missions and writes what the author notes into
// tools/quest/results — one small file per note, so notes made here and answers made in the
// repository do not collide — with the screenshots beside them. No dependencies; this computer only.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, FILES } from './missions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};
/** The page's own files; the look and the font are the product's. */
const PAGE = {
  '/': join(HERE, 'index.html'),
  '/style.css': join(HERE, 'style.css'),
  '/app.js': join(HERE, 'app.js'),
  '/missions.js': join(HERE, 'missions.js'),
  '/tokens.css': join(ROOT, 'apps/web/src/styles/tokens.css'),
  '/favicon.svg': join(ROOT, 'apps/web/public/favicon.svg'),
  '/fonts/onest-cyrillic.woff2': join(ROOT, 'apps/web/src/assets/fonts/onest-cyrillic.woff2'),
  '/fonts/onest-latin.woff2': join(ROOT, 'apps/web/src/assets/fonts/onest-latin.woff2'),
};
const MISSIONS = new Map(
  AREAS.flatMap((area) => area.missions.map((m) => [m.id, { ...m, area: area.id }])),
);
const AREA_IDS = new Set(AREAS.map((area) => area.id));
const LEVELS = {
  blocker: 'Мешает работать',
  awkward: 'Неудобно',
  small: 'Мелочь',
  idea: 'Идея',
};
const STATUSES = { open: 'открыто', fixed: 'исправлено, проверьте', confirmed: 'подтверждено' };
const MAX_SHOT = 8 * 1024 * 1024;
const MAX_JSON = 64 * 1024;
const NOTE_ID = /^\d{8}-\d{6}-[a-f0-9]{4}$/;
const SHOT_NAME = /^\d{8}-\d{6}-[a-f0-9]{4}-[a-f0-9]{6}\.(png|jpg|webp)$/;

class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** What a picture is by its first bytes, whatever its name says. */
function pictureType(b) {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP')
    return 'webp';
  return null;
}

function stamp(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-` +
    `${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`
  );
}

const git = (...args) =>
  new Promise((resolve) => {
    execFile('git', args, { cwd: ROOT, windowsHide: true }, (error, out) =>
      resolve(error ? null : out.trim()),
    );
  });

async function body(request, limit) {
  const parts = [];
  let size = 0;
  // Read to the end even when it is too much: a connection cut halfway hides the reason.
  for await (const part of request) {
    size += part.length;
    if (size <= limit) parts.push(part);
    else parts.length = 0;
  }
  if (size > limit) throw new Refusal(413, 'Слишком большой файл: скриншот — до 8 МБ.');
  return Buffer.concat(parts);
}

async function json(request) {
  try {
    const value = JSON.parse((await body(request, MAX_JSON)).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch (error) {
    if (error instanceof Refusal) throw error;
  }
  throw new Refusal(400, 'Запрос не читается.');
}

/** The notes and the marks on disk. Always read anew: `git pull` may have brought answers. */
class Results {
  constructor(dir) {
    this.dir = dir;
    this.notesDir = join(dir, 'notes');
    this.shotsDir = join(dir, 'shots');
    this.progressFile = join(dir, 'progress.json');
    this.turn = Promise.resolve();
  }

  /** One change at a time: two tabs must not write over each other. */
  change(work) {
    const done = this.turn.then(work);
    this.turn = done.catch(() => undefined);
    return done;
  }

  async read(file) {
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    try {
      return JSON.parse(text);
    } catch {
      // Never written over: there may be an hour of notes in it, spoiled by a merge.
      throw new Refusal(500, `Файл не читается, поправьте его или верните из git: ${file}`);
    }
  }

  /** Through a file beside it, so a failure halfway leaves the old one whole. */
  async write(file, value) {
    await mkdir(dirname(file), { recursive: true });
    const next = `${file}.${randomBytes(3).toString('hex')}.tmp`;
    await writeFile(
      next,
      typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`,
    );
    // On Windows an antivirus or an editor may hold the file for a moment.
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await rename(next, file);
      } catch (error) {
        if (attempt === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)));
      }
    }
  }

  async state() {
    const progress = (await this.read(this.progressFile)) ?? {};
    let names = [];
    try {
      names = await readdir(this.notesDir);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const notes = [];
    for (const name of names.sort()) {
      const id = name.replace(/\.json$/, '');
      if (!NOTE_ID.test(id) || name === id) continue;
      const note = await this.read(join(this.notesDir, name));
      if (note) notes.push({ ...note, id, shots: note.shots ?? [] });
    }
    return { missions: progress.missions ?? {}, notes };
  }

  async note(id) {
    if (!NOTE_ID.test(id)) throw new Refusal(404, 'Такого замечания нет.');
    const note = await this.read(join(this.notesDir, `${id}.json`));
    if (!note) throw new Refusal(404, 'Такого замечания нет.');
    return { ...note, id, shots: note.shots ?? [] };
  }

  async save(note) {
    const { id, ...rest } = note;
    await this.write(join(this.notesDir, `${id}.json`), rest);
    return note;
  }
}

/** What the page may say about a note; the rest (dates, version, screenshots) is ours. */
function noteFields(value) {
  const text = typeof value.text === 'string' ? value.text.trim() : '';
  if (!text) throw new Refusal(400, 'Напишите пару слов: что не так.');
  if (text.length > 5000) throw new Refusal(400, 'Слишком длинно: до 5000 знаков.');
  if (!Object.hasOwn(LEVELS, value.level)) throw new Refusal(400, 'Неизвестная важность.');
  const mission = MISSIONS.get(value.mission) ?? null;
  const area = mission ? mission.area : AREA_IDS.has(value.area) ? value.area : null;
  return { mission: mission ? value.mission : null, area, level: value.level, text };
}

function report(state, commit) {
  const lines = ['# Замечания с карты проверки', ''];
  const done = Object.values(state.missions).filter((m) => m.state === 'ok').length;
  const open = state.notes.filter((n) => n.status === 'open');
  lines.push(
    `Проверено без замечаний: ${done} из ${MISSIONS.size}. Замечаний: ${state.notes.length}, ` +
      `открытых: ${open.length}. Версия проекта: ${commit ?? 'неизвестна'}.`,
    '',
  );
  for (const [level, title] of Object.entries(LEVELS)) {
    const notes = state.notes.filter((n) => n.level === level);
    if (notes.length === 0) continue;
    lines.push(`## ${title} (${notes.length})`, '');
    for (const note of notes) {
      const mission = MISSIONS.get(note.mission);
      const area = AREAS.find((a) => a.id === note.area);
      const where = mission ? `${area.title} → ${mission.title}` : (area?.title ?? 'Своя находка');
      lines.push(
        `### ${where}${mission ? ` (\`${note.mission}\`)` : ''}`,
        '',
        ...note.text.split('\n').map((line) => `> ${line}`),
        '',
        `- ${STATUSES[note.status] ?? note.status}; ${note.at.slice(0, 10)}; версия ${note.commit ?? '—'}; \`notes/${note.id}.json\``,
        ...note.shots.map((name) => `- скриншот: \`shots/${name}\``),
        ...(note.answer ? [`- ответ: ${note.answer}`] : []),
        '',
      );
    }
  }
  const skipped = Object.entries(state.missions).filter(([, m]) => m.state === 'skip');
  if (skipped.length > 0) {
    lines.push('## Пропущено', '');
    for (const [id] of skipped) lines.push(`- ${MISSIONS.get(id)?.title ?? id}`);
    lines.push('');
  }
  return lines.join('\n');
}

function questServer({ dir, port }) {
  const results = new Results(dir);
  const mine = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  const shotFile = (name) => join(results.shotsDir, name);

  async function afterChange() {
    const state = await results.state();
    // The same list to read; the note itself is saved by now, whatever happens to this file.
    const text = report(state, await git('rev-parse', '--short', 'HEAD'));
    await results
      .write(join(dir, 'report.md'), text)
      .catch((error) => console.error(error.message));
    return state;
  }

  /** The site being checked, if it runs on this computer: `pnpm dev` first, then `pnpm start`. */
  async function findSite() {
    for (const url of ['http://localhost:5173', 'http://localhost:3000']) {
      try {
        const answer = await fetch(url, { signal: AbortSignal.timeout(700) });
        if (answer.ok && (await answer.text()).includes('<title>Sinf')) return url;
      } catch {
        // Not running: the next one.
      }
    }
    return null;
  }

  async function api(request, url) {
    const path = url.pathname.split('/').slice(2).map(decodeURIComponent);
    const { method } = request;
    if (method === 'GET' && path[0] === 'state') {
      const [state, commit, site] = await Promise.all([
        results.state(),
        git('rev-parse', '--short', 'HEAD'),
        findSite(),
      ]);
      return { ...state, commit, site };
    }
    if (method === 'GET' && path[0] === 'report') {
      return { text: report(await results.state(), await git('rev-parse', '--short', 'HEAD')) };
    }
    if (method === 'GET') throw new Refusal(404, 'Нет такой страницы.');

    // Only the map's own page may write: another site open in the browser could post here too.
    if (
      request.headers['x-quest'] !== '1' ||
      !mine.has((request.headers.origin ?? '').replace('http://', ''))
    )
      throw new Refusal(403, 'Записывать может только сама карта.');

    if (path[0] === 'missions' && method === 'PUT') {
      const id = path[1];
      if (!MISSIONS.has(id)) throw new Refusal(404, 'Такого задания нет.');
      const { state: mark } = await json(request);
      if (![null, 'ok', 'skip'].includes(mark)) throw new Refusal(400, 'Неизвестная отметка.');
      return results.change(async () => {
        const progress = (await results.read(results.progressFile)) ?? {};
        const missions = { ...progress.missions };
        if (mark) missions[id] = { state: mark, at: new Date().toISOString() };
        else delete missions[id];
        await results.write(results.progressFile, { ...progress, missions });
        return afterChange();
      });
    }

    if (path[0] === 'notes' && path.length === 1 && method === 'POST') {
      const fields = noteFields(await json(request));
      return results.change(async () => {
        const id = `${stamp()}-${randomBytes(2).toString('hex')}`;
        const commit = await git('rev-parse', '--short', 'HEAD');
        const at = new Date().toISOString();
        await results.save({ id, ...fields, status: 'open', at, commit, answer: null, shots: [] });
        return { ...(await afterChange()), id };
      });
    }

    if (path[0] === 'notes' && path.length === 2 && method === 'PUT') {
      const value = await json(request);
      return results.change(async () => {
        const note = await results.note(path[1]);
        const next =
          value.text === undefined ? note : { ...note, ...noteFields({ ...note, ...value }) };
        if (value.status !== undefined) {
          if (!Object.hasOwn(STATUSES, value.status))
            throw new Refusal(400, 'Неизвестное состояние.');
          next.status = value.status;
        }
        await results.save({ ...next, id: note.id, shots: note.shots });
        return afterChange();
      });
    }

    if (path[0] === 'notes' && path.length === 2 && method === 'DELETE') {
      return results.change(async () => {
        const note = await results.note(path[1]);
        for (const name of note.shots)
          if (SHOT_NAME.test(name)) await rm(shotFile(name), { force: true });
        await rm(join(results.notesDir, `${note.id}.json`), { force: true });
        return afterChange();
      });
    }

    if (path[0] === 'notes' && path[2] === 'shots' && path.length === 3 && method === 'POST') {
      const bytes = await body(request, MAX_SHOT);
      const type = pictureType(bytes);
      if (!type) throw new Refusal(400, 'Это не картинка: нужен PNG, JPEG или WebP.');
      return results.change(async () => {
        const note = await results.note(path[1]);
        if (note.shots.length >= 10) throw new Refusal(400, 'До 10 скриншотов на замечание.');
        const name = `${note.id}-${randomBytes(3).toString('hex')}.${type}`;
        await mkdir(results.shotsDir, { recursive: true });
        await writeFile(shotFile(name), bytes);
        await results.save({ ...note, shots: [...note.shots, name] });
        return afterChange();
      });
    }

    if (path[0] === 'notes' && path[2] === 'shots' && path.length === 4 && method === 'DELETE') {
      return results.change(async () => {
        const note = await results.note(path[1]);
        const name = path[3];
        if (!note.shots.includes(name) || !SHOT_NAME.test(name))
          throw new Refusal(404, 'Нет такого скриншота.');
        await results.save({ ...note, shots: note.shots.filter((s) => s !== name) });
        await rm(shotFile(name), { force: true });
        return afterChange();
      });
    }
    throw new Refusal(404, 'Нет такого действия.');
  }

  function send(response, file, headers = {}) {
    const stream = createReadStream(file);
    stream.once('error', () => {
      if (!response.headersSent) response.writeHead(404);
      response.end();
    });
    stream.once('open', () => {
      response.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...headers,
      });
      stream.pipe(response);
    });
  }

  return createServer((request, response) => {
    const answer = (status, value) => {
      response.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      response.end(JSON.stringify(value));
    };
    void (async () => {
      // A foreign name that leads to this computer is not us.
      if (!mine.has(request.headers.host ?? ''))
        throw new Refusal(403, 'Откройте http://localhost.');
      const url = new URL(request.url ?? '/', `http://localhost:${port}`);
      if (url.pathname.startsWith('/api/')) return answer(200, await api(request, url));
      if (request.method !== 'GET') throw new Refusal(405, 'Только чтение.');
      if (Object.hasOwn(PAGE, url.pathname)) return send(response, PAGE[url.pathname]);
      const [, kind, name] = url.pathname.split('/').map(decodeURIComponent);
      if (kind === 'shots' && SHOT_NAME.test(name ?? '')) return send(response, shotFile(name));
      if (kind === 'samples' && Object.hasOwn(FILES, name ?? ''))
        return send(response, join(ROOT, FILES[name]), {
          'content-disposition': `attachment; filename="${name}"`,
        });
      throw new Refusal(404, 'Нет такой страницы.');
    })().catch((error) => {
      if (response.headersSent) return response.end();
      if (!(error instanceof Refusal)) console.error(error);
      answer(error.status ?? 500, {
        message: error.status ? error.message : 'Не получилось записать на диск.',
      });
    });
  });
}

function openBrowser(url) {
  const [command, ...args] =
    process.platform === 'win32'
      ? ['cmd', '/c', 'start', '', url]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  spawn(command, args, { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
}

const port = Number(process.env.QUEST_PORT ?? 4100);
const dir = process.env.QUEST_DIR ?? join(HERE, 'results');
const url = `http://localhost:${port}`;
const server = questServer({ dir, port });
server.once('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Порт ${port} занят. Если карта уже запущена — откройте ${url},`);
  console.error('иначе закройте ту программу или выберите другой порт: QUEST_PORT=4200.');
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Карта проверки: ${url}`);
  console.log(`Замечания и скриншоты: ${dir}`);
  console.log('Остановить — Ctrl+C. Записи остаются в папке.');
  if (!process.argv.includes('--no-open')) openBrowser(url);
});
