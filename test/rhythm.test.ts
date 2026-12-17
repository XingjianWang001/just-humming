import { describe, expect, it } from 'vitest';
import { estimateRhythm, quantize, readMotif } from '../src/engine/rhythm';
import type { TimedNote } from '../src/engine/types';

/** Lay out [midi, beats] at a tempo, starting at `offset` s, with seeded timing jitter (s). */
function perform(seq: [number, number][], bpm: number, offset = 0.73, jitter = 0.025, seed = 3): TimedNote[] {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const spb = 60 / bpm;
  let beat = 0;
  return seq.map(([midi, beats]) => {
    const start = offset + beat * spb + rand() * jitter;
    beat += beats;
    return { midi, start, end: offset + beat * spb - 0.07 + rand() * jitter };
  });
}

const TWINKLE: [number, number][] = [
  [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
  [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2],
];
const DOTTED: [number, number][] = [
  [64, 1.5], [62, 0.5], [60, 1], [62, 1], [64, 1], [64, 0.5], [64, 0.5], [64, 2], [62, 1], [62, 1], [62, 2],
];

describe('estimateRhythm', () => {
  it.each([72, 90, 100, 118, 132])('recovers %d BPM within 5%% from a jittered performance', (bpm) => {
    const r = estimateRhythm(perform(TWINKLE, bpm));
    expect(Math.abs(r.bpm - bpm) / bpm).toBeLessThan(0.05);
    expect(r.confidence).toBeGreaterThan(0.7);
  });

  it('handles dotted rhythms and eighth notes', () => {
    const r = estimateRhythm(perform(DOTTED, 96));
    expect(Math.abs(r.bpm - 96) / 96).toBeLessThan(0.05);
  });

  it('reports no confidence for a single long note', () => {
    const r = estimateRhythm([{ midi: 60, start: 0.4, end: 3 }]);
    expect(r.confidence).toBe(0);
  });
});

describe('readMotif', () => {
  it('reconstructs note lengths from free humming', () => {
    const m = readMotif(perform(TWINKLE, 100));
    expect(m.notes.map((n) => n.durBeats)).toEqual(TWINKLE.map(([, b]) => b));
    expect(m.notes[0].startBeat).toBe(0);
    expect(m.bars).toBe(4);
  });

  it('keeps a lone long note playable', () => {
    const m = readMotif([{ midi: 62, start: 0.2, end: 2.9 }]);
    expect(m.notes).toHaveLength(1);
    expect(m.notes[0].durBeats).toBeGreaterThanOrEqual(3);
  });
});

describe('quantize', () => {
  it('drops pre-beat noise and resolves overlaps', () => {
    const q = quantize(
      [
        { start: 0.2, end: 0.4, midi: 50 },
        { start: 1.0, end: 1.8, midi: 60 },
        { start: 1.5, end: 2.0, midi: 62 },
      ],
      120,
      1.0,
    );
    expect(q).toEqual([
      { midi: 60, startBeat: 0, durBeats: 1, velocity: 0.8 },
      { midi: 62, startBeat: 1, durBeats: 1, velocity: 0.8 },
    ]);
  });
});
