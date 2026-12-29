import { describe, expect, it } from 'vitest';
import { FRAME_KEEP_MAX, readFrameMessage } from '../src/index.js';

/** The frame runs the author's code and children's: nothing it says is taken on trust (ADR-041). */
describe('readFrameMessage', () => {
  it('reads the messages of the bridge and drops everything else in them', () => {
    expect(readFrameMessage({ sinf: 1, t: 'ready', extra: 'x' })).toEqual({ t: 'ready' });
    expect(readFrameMessage({ sinf: 1, t: 'done', step: 7, stars: 2 })).toEqual({
      t: 'done',
      step: 7,
      stars: 2,
    });
    expect(readFrameMessage({ sinf: 1, t: 'keep', key: 'site', value: null })).toEqual({
      t: 'keep',
      key: 'site',
      value: null,
    });
  });

  it('refuses strangers, wrong numbers and unknown words', () => {
    for (const data of [
      null,
      'done',
      { t: 'ready' },
      { sinf: 2, t: 'ready' },
      { sinf: 1, t: 'eval', code: 'alert(1)' },
      { sinf: 1, t: 'done', step: 7 },
      { sinf: 1, t: 'done', step: -1, stars: 1 },
      { sinf: 1, t: 'done', step: 1.5, stars: 1 },
      { sinf: 1, t: 'done', step: 7, stars: 1000 },
      { sinf: 1, t: 'miss', step: '7' },
      { sinf: 1, t: 'keep', key: 5, value: 'x' },
      { sinf: 1, t: 'keep', key: 'a'.repeat(500), value: 'x' },
      { sinf: 1, t: 'keep', key: 'a', value: 'x'.repeat(FRAME_KEEP_MAX + 1) },
    ]) {
      expect(readFrameMessage(data)).toBeNull();
    }
  });
});
