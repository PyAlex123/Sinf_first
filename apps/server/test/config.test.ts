import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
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
