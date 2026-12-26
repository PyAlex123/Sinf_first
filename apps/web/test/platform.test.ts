import { describe, expect, it } from 'vitest';
import { allowedInKiosk, readPlatform } from '../src/lib/platform.js';

/** The bridge to the Windows app (CLAUDE.md §5.5, ADR-014): what each host may say about itself. */
describe('readPlatform', () => {
  it('is a plain browser when nothing was injected', () => {
    expect(readPlatform(undefined)).toEqual({
      isDesktop: false,
      role: null,
      version: null,
      lanUrl: null,
      pcName: null,
      window: null,
    });
    expect(readPlatform({ role: 'student' }).isDesktop).toBe(false);
  });

  it('reads the teacher window', () => {
    expect(
      readPlatform({
        isDesktop: true,
        role: 'teacher',
        version: '0.1.0.0',
        lanUrl: 'http://192.168.1.15:3000',
        window: 'main',
      }),
    ).toEqual({
      isDesktop: true,
      role: 'teacher',
      version: '0.1.0.0',
      lanUrl: 'http://192.168.1.15:3000',
      pcName: null,
      window: 'main',
    });
    // The projector's own window (K1) says so, and knows the room's address for its QR.
    expect(
      readPlatform({
        isDesktop: true,
        role: 'teacher',
        window: 'projector',
        lanUrl: 'http://10.0.0.2:3000',
      }),
    ).toMatchObject({ window: 'projector', lanUrl: 'http://10.0.0.2:3000' });
  });

  it('reads a student window with its computer name', () => {
    const p = readPlatform({ isDesktop: true, role: 'student', pcName: '  ПК-05 ' });
    expect(p.role).toBe('student');
    expect(p.pcName).toBe('ПК-05');
  });

  it('drops values it does not understand', () => {
    const p = readPlatform({
      isDesktop: true,
      role: 'admin',
      lanUrl: 'javascript:alert(1)',
      pcName: 42,
      window: 'popup',
    });
    expect(p).toMatchObject({
      isDesktop: true,
      role: null,
      lanUrl: null,
      pcName: null,
      window: null,
    });
  });
});

describe('allowedInKiosk', () => {
  it('lets the way in and the lesson open', () => {
    expect(allowedInKiosk('/join')).toBe(true);
    expect(allowedInKiosk('/join?code=1234')).toBe(true);
    expect(allowedInKiosk('/s/43b489a2-bfde-4555-a9cb-01a246d84826')).toBe(true);
  });

  it('keeps every other page shut', () => {
    for (const path of [
      '/',
      '/teacher',
      '/teacher/login',
      '/present/abc',
      '/s/',
      '/s/a/b',
      '/joined',
    ]) {
      expect(allowedInKiosk(path), path).toBe(false);
    }
  });
});
