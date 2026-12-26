import { describe, expect, it } from 'vitest';
import { ClientMessageSchema, ScreenshotUploadSchema } from '@sinf/shared';
import { SHOT, THUMB, canShareScreen, changed, fitWidth } from '../src/lib/screen-share.js';

/** S1.14 (ADR-039): the child's screen from a browser — the parts that need no browser. */

describe('canShareScreen', () => {
  it('only over HTTPS, and only where the browser can show a screen', () => {
    const can = { getDisplayMedia: () => undefined };
    expect(canShareScreen(true, can)).toBe(true);
    expect(canShareScreen(false, can)).toBe(false); // http://192.168.… in a classroom
    expect(canShareScreen(true, {})).toBe(false); // a phone
    expect(canShareScreen(true, undefined)).toBe(false);
  });
});

describe('fitWidth', () => {
  it('makes a large screen smaller, keeps its shape, and enlarges nothing', () => {
    expect(fitWidth(3840, 2160, SHOT.width)).toEqual({ width: 1920, height: 1080 });
    expect(fitWidth(1366, 768, THUMB.width)).toEqual({ width: 320, height: 180 });
    expect(fitWidth(1366, 768, SHOT.width)).toEqual({ width: 1366, height: 768 });
  });
});

describe('changed', () => {
  const screen = (): Uint8ClampedArray => new Uint8ClampedArray(320 * 180 * 4).fill(200);
  const paint = (pixels: number): Uint8ClampedArray => {
    const data = screen();
    for (let i = 0; i < pixels * 4; i += 1) data[i] = 0;
    return data;
  };
  it('the first picture goes; the same one and a blinking caret do not; a drawn line does', () => {
    expect(changed(null, screen())).toBe(true);
    expect(changed(screen(), screen())).toBe(false);
    expect(changed(screen(), paint(12))).toBe(false);
    expect(changed(screen(), paint(400))).toBe(true);
  });
  it('another size of the screen is a change', () => {
    expect(changed(new Uint8ClampedArray(16), screen())).toBe(true);
  });
});

it('the largest pictures it makes are ones the server takes', () => {
  const thumb = { v: 1, type: 'student.thumb', jpeg: 'A'.repeat(THUMB.chars) };
  expect(ClientMessageSchema.safeParse(thumb).success).toBe(true);
  const shot = { jpeg: 'A'.repeat(SHOT.chars), width: 1920, height: 1080, reason: 'done' };
  expect(ScreenshotUploadSchema.safeParse(shot).success).toBe(true);
});
