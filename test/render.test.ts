import { describe, expect, it } from 'vitest';
import { encodeWav, normalizePeaks, TARGET_PEAK } from '../src/playback/render';

const maxAbs = (ch: Float32Array) => Math.max(...[...ch].map(Math.abs));

describe('normalizePeaks', () => {
  it('scales hot audio down to the target and zeroes non-finite samples', () => {
    const ch = new Float32Array([0.5, -1.6, NaN, Infinity, 0.2]);
    expect(normalizePeaks(ch)).toBeCloseTo(1.6);
    expect(maxAbs(ch)).toBeCloseTo(TARGET_PEAK, 5);
    expect([...ch].every(Number.isFinite)).toBe(true);
    expect(ch[2]).toBe(0);
  });

  it('raises quiet audio to the same level', () => {
    const ch = new Float32Array([0.1, -0.2]);
    normalizePeaks(ch);
    expect(maxAbs(ch)).toBeCloseTo(TARGET_PEAK, 5);
    expect(ch[0] / ch[1]).toBeCloseTo(-0.5, 5);
  });

  it('leaves silence silent', () => {
    const ch = new Float32Array(4);
    expect(normalizePeaks(ch)).toBe(0);
    expect([...ch]).toEqual([0, 0, 0, 0]);
  });
});

describe('encodeWav', () => {
  it('writes a valid 16-bit mono PCM header and data', () => {
    const bytes = encodeWav(new Float32Array([0, 1, -1]), 44100);
    const dv = new DataView(bytes.buffer);
    const tag = (o: number) => String.fromCharCode(...bytes.slice(o, o + 4));
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(dv.getUint16(22, true)).toBe(1);
    expect(dv.getUint32(24, true)).toBe(44100);
    expect(dv.getUint32(40, true)).toBe(6);
    expect([dv.getInt16(44, true), dv.getInt16(46, true), dv.getInt16(48, true)]).toEqual([0, 32767, -32768]);
  });
});
