import { describe, expect, it } from 'vitest';
import { DEMOS } from '../src/app/demos';
import { mod12 } from '../src/engine/pitch';
import { detectKey, SCALES } from '../src/engine/theory';
import { varyMotif } from '../src/engine/vary';
import type { Motif } from '../src/engine/types';

const twinkle: Motif = {
  notes: [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60].map((midi, i) => ({
    midi, startBeat: i < 7 ? i : i + 1, durBeats: i === 6 || i === 13 ? 2 : 1, velocity: 0.8,
  })),
  bars: 4, bpm: 100, rhythmConfidence: 1,
};
const motifs = [twinkle, ...DEMOS];
const seeds = [1, 2, 3, 42, 99, 1234];

describe('varyMotif', () => {
  it.each(motifs.map((m, i) => [i, m] as const))('motif %i: recognizable but different, for every seed', (_, m) => {
    const scale = SCALES[detectKey(m.notes).mode].map((d) => mod12(detectKey(m.notes).tonic + d));
    for (const seed of seeds) {
      const v = varyMotif(m, seed);
      const n = v.notes;
      // same frame: length, first and last note
      expect(v.bars).toBe(m.bars);
      expect(n[0]).toEqual(m.notes[0]);
      expect(n.at(-1)).toEqual(m.notes.at(-1));
      // actually changed
      expect(JSON.stringify(n)).not.toBe(JSON.stringify(m.notes));
      // monophonic, ordered, nothing vanishingly short, nothing past the end
      const end = m.bars * 4;
      for (let i = 0; i < n.length; i++) {
        expect(n[i].durBeats).toBeGreaterThanOrEqual(0.25);
        expect(n[i].startBeat + n[i].durBeats).toBeLessThanOrEqual(end);
        if (i) expect(n[i].startBeat).toBeGreaterThanOrEqual(n[i - 1].startBeat + n[i - 1].durBeats - 1e-9);
      }
      // new pitches stay in the key; nothing jumps far from the original register
      const orig = new Set(m.notes.map((x) => x.midi));
      for (const x of n) if (!orig.has(x.midi)) expect(scale).toContain(mod12(x.midi));
      const lo = Math.min(...m.notes.map((x) => x.midi)) - 3, hi = Math.max(...m.notes.map((x) => x.midi)) + 3;
      for (const x of n) expect(x.midi >= lo && x.midi <= hi).toBe(true);
    }
  });

  it('is deterministic per seed and varies across seeds', () => {
    expect(varyMotif(twinkle, 5)).toEqual(varyMotif(twinkle, 5));
    const versions = new Set(seeds.map((s) => JSON.stringify(varyMotif(twinkle, s).notes)));
    expect(versions.size).toBeGreaterThan(3);
  });

  it('never touches the input', () => {
    const before = JSON.stringify(twinkle);
    varyMotif(twinkle, 3);
    expect(JSON.stringify(twinkle)).toBe(before);
  });
});
