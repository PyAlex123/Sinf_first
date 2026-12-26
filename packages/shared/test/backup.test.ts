import { describe, expect, it } from 'vitest';
import { backupHealth, type BackupStatus } from '../src/index.js';

/** Stage 12, Z3: what /admin says about the copies of the site's data. */
const NOW = Date.parse('2026-12-27T12:00:00Z');
const ago = (hours: number): string => new Date(NOW - hours * 3_600_000).toISOString();
const status = (over: Partial<BackupStatus>): BackupStatus => ({
  ok: true,
  at: ago(0.1),
  lastOkAt: ago(0.1),
  place: 's3',
  error: null,
  ...over,
});

describe('backupHealth', () => {
  it('a fresh copy outside the server is fine; one on the server itself is only half a copy', () => {
    expect(backupHealth(status({}), NOW)).toBe('ok');
    expect(backupHealth(status({ place: 'server', lastOkAt: ago(20) }), NOW)).toBe('here-only');
  });

  it('a service that stopped is noticed though its last word was "ok"', () => {
    expect(backupHealth(status({ at: ago(3), lastOkAt: ago(3) }), NOW)).toBe('late');
    expect(backupHealth(status({ place: 'server', lastOkAt: ago(30) }), NOW)).toBe('late');
  });

  it('a failure is a failure even right after a good copy; no word at all is "none"', () => {
    expect(backupHealth(status({ ok: false, error: 'no space' }), NOW)).toBe('failed');
    expect(backupHealth(status({ lastOkAt: null }), NOW)).toBe('failed');
    expect(backupHealth(null, NOW)).toBe('none');
  });
});
