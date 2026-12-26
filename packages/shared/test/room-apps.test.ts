import { describe, expect, it } from 'vitest';
import {
  AppIdSchema,
  ClientMessageSchema,
  RoomAppSchema,
  isRoomAppId,
  isRoomExe,
} from '../src/index.js';

describe("the classroom's own programs (K8, ADR-029)", () => {
  it('take a bare program file name only', () => {
    for (const ok of [
      'kumir2.exe',
      'GIMP-2.10.exe',
      'Kumir2 Classic.exe',
      'Lazarus.EXE',
      'кумир.exe',
    ]) {
      expect(isRoomExe(ok), ok).toBe(true);
    }
    for (const bad of [
      'kumir2',
      'kumir2.bat',
      'C:\\Program Files\\Kumir\\kumir2.exe',
      '..\\kumir2.exe',
      'bin/kumir2.exe',
      'D:kumir2.exe',
      '.exe',
      ' kumir2.exe',
      '"kumir2.exe"',
      'kumir2.exe /c',
      'a'.repeat(70) + '.exe',
    ]) {
      expect(isRoomExe(bad), bad).toBe(false);
    }
  });

  it('never a shell, a script host, a system tool or Sinf itself', () => {
    for (const denied of [
      'cmd.exe',
      'CMD.EXE',
      'powershell.exe',
      'pwsh.exe',
      'wscript.exe',
      'mshta.exe',
      'regedit.exe',
      'explorer.exe',
      'taskmgr.exe',
      'rundll32.exe',
      'msiexec.exe',
      'Sinf.exe',
      'Sinf.Updater.exe',
    ]) {
      expect(isRoomExe(denied), denied).toBe(false);
    }
  });

  it('have ids room-1 … room-20', () => {
    expect(isRoomAppId('room-1')).toBe(true);
    expect(isRoomAppId('room-20')).toBe(true);
    for (const bad of ['room-0', 'room-21', 'room-01', 'room-', 'room-1x', 'paint']) {
      expect(isRoomAppId(bad), bad).toBe(false);
    }
    expect(AppIdSchema.safeParse('paint').success).toBe(true);
    expect(AppIdSchema.safeParse('room-3').success).toBe(true);
    expect(AppIdSchema.safeParse('cmd').success).toBe(false);
  });

  it('carry a short name', () => {
    expect(
      RoomAppSchema.safeParse({ id: 'room-1', name: ' Кумир ', exe: 'kumir2.exe' }).data,
    ).toEqual({ id: 'room-1', name: 'Кумир', exe: 'kumir2.exe' });
    expect(RoomAppSchema.safeParse({ id: 'room-1', name: '', exe: 'kumir2.exe' }).success).toBe(
      false,
    );
    expect(
      RoomAppSchema.safeParse({ id: 'room-1', name: 'x'.repeat(41), exe: 'a.exe' }).success,
    ).toBe(false);
    expect(RoomAppSchema.safeParse({ id: 'room-1', name: 'Cmd', exe: 'cmd.exe' }).success).toBe(
      false,
    );
  });

  it('travel in teacher.apps.set', () => {
    const message = { v: 1, type: 'teacher.apps.set', targets: 'all', apps: ['room-2', 'word'] };
    expect(ClientMessageSchema.safeParse(message).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ ...message, apps: ['C:\\x.exe'] }).success).toBe(false);
  });
});
