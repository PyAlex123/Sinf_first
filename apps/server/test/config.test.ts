import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, readRoomApps } from '../src/config.js';

const required = {
  DEMO_TEACHER_PASSWORD: 'demo1234',
  SESSION_SECRET: 'a-long-enough-secret-value',
};

describe('loadConfig', () => {
  it('applies defaults and resolves relative paths against the base folder', () => {
    const config = loadConfig(required, '/srv/sinf');
    expect(config.port).toBe(3000);
    expect(config.host).toBe('0.0.0.0');
    expect(config.env).toBe('development');
    expect(config.databasePath).toBe('/srv/sinf/data/sinf.db');
    expect(config.contentDir).toBe('/srv/sinf/content');
    expect(config.logLevel).toBe('info');
  });

  it('keeps absolute paths and parses numbers', () => {
    const config = loadConfig(
      { ...required, PORT: '8080', DATABASE_PATH: '/var/lib/sinf.db' },
      '/x',
    );
    expect(config.port).toBe(8080);
    expect(config.databasePath).toBe('/var/lib/sinf.db');
  });

  it('rejects a short SESSION_SECRET and a bad PORT', () => {
    expect(() => loadConfig({ ...required, SESSION_SECRET: 'short' }, '/x')).toThrow(
      /SESSION_SECRET/,
    );
    expect(() => loadConfig({ ...required, PORT: 'abc' }, '/x')).toThrow(/PORT/);
    expect(() => loadConfig({ SESSION_SECRET: required.SESSION_SECRET }, '/x')).toThrow(
      /DEMO_TEACHER_PASSWORD/,
    );
  });

  describe('a site does not start with the secrets of .env.example', () => {
    const example = Object.fromEntries(
      readFileSync(join(import.meta.dirname, '../../../.env.example'), 'utf8')
        .split('\n')
        .filter((line) => /^(SESSION_SECRET|DEMO_TEACHER_PASSWORD)=/.test(line))
        .map((line) => line.split(/=(.*)/s).slice(0, 2)),
    ) as Record<string, string>;
    const own = { SESSION_SECRET: 'f3a9'.repeat(16), DEMO_TEACHER_PASSWORD: 'own-password-77' };

    it('names every one that was left', () => {
      expect(() => loadConfig({ ...example, NODE_ENV: 'production' }, '/x')).toThrow(
        /SESSION_SECRET, DEMO_TEACHER_PASSWORD/,
      );
      expect(() =>
        loadConfig(
          { ...own, SESSION_SECRET: example['SESSION_SECRET'], NODE_ENV: 'production' },
          '/x',
        ),
      ).toThrow(/SESSION_SECRET still/);
      expect(loadConfig({ ...own, NODE_ENV: 'production' }, '/x').env).toBe('production');
    });

    it('a developer and a school computer are not asked', () => {
      expect(loadConfig(example, '/x').env).toBe('development');
      expect(
        loadConfig({ ...example, NODE_ENV: 'production', CLASSROOM_MODE: '1' }, '/x').classroom,
      ).toBe(true);
    });
  });
});

describe("readRoomApps: the classroom's own programs (K8, ADR-029)", () => {
  const withFile = (content: unknown, classroom = '1') => {
    const dir = mkdtempSync(join(tmpdir(), 'sinf-room-'));
    const file = join(dir, 'config.json');
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    return loadConfig({ ...required, PLATFORM_CONFIG_FILE: file, CLASSROOM_MODE: classroom }, dir);
  };

  it('takes the list the teacher window saved, leaving out what breaks the rules', () => {
    const config = withFile({
      SessionSecret: 'x',
      RoomApps: [
        { Id: 'room-1', Name: 'Кумир', Exe: 'kumir2.exe' },
        { Id: 'room-2', Name: 'Shell', Exe: 'cmd.exe' },
        { Id: 'room-3', Name: 'Path', Exe: 'C:\\Tools\\x.exe' },
        { Id: 'room-1', Name: 'Twice', Exe: 'gimp.exe' },
        { Id: 'room-99', Name: 'GIMP', Exe: 'gimp.exe' },
        { Id: 'room-4', Name: 'GIMP', Exe: 'gimp-2.10.exe' },
      ],
    });
    expect(readRoomApps(config)).toEqual([
      { id: 'room-1', name: 'Кумир', exe: 'kumir2.exe' },
      { id: 'room-4', name: 'GIMP', exe: 'gimp-2.10.exe' },
    ]);
  });

  it('is empty without the list, with a broken file, and away from a classroom', () => {
    expect(readRoomApps(withFile({ SessionSecret: 'x' }))).toEqual([]);
    expect(readRoomApps(withFile({ RoomApps: null }))).toEqual([]);
    expect(readRoomApps(withFile('{not json'))).toEqual([]);
    expect(
      readRoomApps(withFile({ RoomApps: [{ Id: 'room-1', Name: 'K', Exe: 'k.exe' }] }, '0')),
    ).toEqual([]);
    expect(readRoomApps(loadConfig({ ...required, CLASSROOM_MODE: '1' }, '/x'))).toEqual([]);
  });
});
