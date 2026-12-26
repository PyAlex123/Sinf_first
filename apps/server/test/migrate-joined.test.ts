import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseHandle } from '../src/db/index.js';
import { MIGRATIONS_FOLDER, repairJoinedLines, runMigrations } from '../src/db/migrate.js';

/**
 * Two lines of work — `fix_bug` and stage 11 — were made from one commit and joined. Whichever of
 * them a database has seen, it must come to the same tables and columns.
 */

interface Entry {
  idx: number;
  tag: string;
  when: number;
}
const journal = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8')) as {
  entries: Entry[];
};

const dirs: string[] = [];
const handles: DatabaseHandle[] = [];
afterEach(() => {
  for (const h of handles.splice(0)) h.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A database that has run only some of the migrations, as an older build would have. */
function databaseWith(keep: (entry: Entry) => boolean): DatabaseHandle {
  const dir = mkdtempSync(join(tmpdir(), 'sinf-migrate-'));
  dirs.push(dir);
  const folder = join(dir, 'drizzle');
  cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
  writeFileSync(
    join(folder, 'meta/_journal.json'),
    JSON.stringify({ ...journal, entries: journal.entries.filter(keep) }),
  );
  const handle = openDatabase(join(dir, 'sinf.db'));
  handles.push(handle);
  migrate(handle.db, { migrationsFolder: folder });
  return handle;
}

/** Every table with its columns, sorted: what a schema is, whatever order it was made in. */
function shape(handle: DatabaseHandle): Record<string, string[]> {
  const tables = handle.sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_\\_%' ESCAPE '\\'",
    )
    .all() as { name: string }[];
  return Object.fromEntries(
    tables
      .map((t) => t.name)
      .sort()
      .map((name) => [
        name,
        (handle.sqlite.prepare(`PRAGMA table_info(\`${name}\`)`).all() as { name: string }[])
          .map((c) => c.name)
          .sort(),
      ]),
  );
}

const FIX_BUG = ['0025_next_tattoo', '0026_red_sinister_six'];
const STAGE_11 = ['0027_fancy_cloak', '0028_huge_jackpot', '0029_clear_tyrannus'];
const before = (e: Entry): boolean => e.idx <= 24;

describe('databases of the two lines come to one schema', () => {
  const whole = (): Record<string, string[]> => {
    const fresh = databaseWith(() => true);
    return shape(fresh);
  };

  it('the journal holds the two of fix_bug, then the three of stage 11, in the order of their making', () => {
    expect(journal.entries.slice(-5).map((e) => e.tag)).toEqual([...FIX_BUG, ...STAGE_11]);
    const whens = journal.entries.map((e) => e.when);
    expect([...whens].sort((a, b) => a - b)).toEqual(whens);
  });

  it('a database from before both lines', () => {
    const db = databaseWith(before);
    expect(repairJoinedLines(db.db)).toEqual([]);
    runMigrations(db.db);
    expect(shape(db)).toEqual(whole());
  });

  it('a database that ran fix_bug', () => {
    const db = databaseWith((e) => before(e) || FIX_BUG.includes(e.tag));
    expect(repairJoinedLines(db.db)).toEqual([]);
    runMigrations(db.db);
    expect(shape(db)).toEqual(whole());
  });

  it('a database that ran stage 11 alone gets the columns of fix_bug it could never get otherwise', () => {
    const db = databaseWith((e) => before(e) || STAGE_11.includes(e.tag));
    expect(shape(db)['classes']).not.toContain('deleted_at');
    // A mark of absence made before the join keeps its meaning.
    db.sqlite.pragma('foreign_keys = OFF');
    db.sqlite
      .prepare(
        "INSERT INTO grades (id, student_id, class_id, date, absent, source, created_at, updated_at) VALUES ('g1', 's1', 'c1', '2026-12-01', 1, 'manual', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')",
      )
      .run();
    runMigrations(db.db);
    expect(shape(db)).toEqual(whole());
    expect(db.sqlite.prepare("SELECT attendance FROM grades WHERE id = 'g1'").get()).toEqual({
      attendance: 'absent',
    });
    // And a second start changes nothing.
    expect(repairJoinedLines(db.db)).toEqual([]);
    runMigrations(db.db);
  });

  it('an empty database', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sinf-migrate-'));
    dirs.push(dir);
    const db = openDatabase(join(dir, 'sinf.db'));
    handles.push(db);
    expect(repairJoinedLines(db.db)).toEqual([]);
    runMigrations(db.db);
    expect(shape(db)).toEqual(whole());
  });
});
