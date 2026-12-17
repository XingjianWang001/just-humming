import { describe, expect, it } from 'vitest';
import { detectPitch, freqToMidi } from '../src/engine/pitch';
import { transcribe } from '../src/engine/notes';
import { readMotif } from '../src/engine/rhythm';
import { SR, synth } from './synth';

describe('detectPitch', () => {
  it.each([110, 196, 261.63, 440, 660])('finds %d Hz within 10 cents', (f) => {
    const buf = new Float32Array(2048).map((_, i) => Math.sin((2 * Math.PI * f * i) / SR));
    const p = detectPitch(buf, SR)!;
    expect(Math.abs(freqToMidi(p.freq) - freqToMidi(f))).toBeLessThan(0.1);
  });

  it('returns null for noise', () => {
    let seed = 7;
    const buf = new Float32Array(2048).map(() => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1);
    expect(detectPitch(buf, SR)).toBeNull();
  });
});

describe('transcribe', () => {
  it('recovers a hummed melody with rests', () => {
    const melody = [57, 59, 60, 62, 64, 62, 60];
    const seq: { midi: number | null; sec: number }[] = [{ midi: null, sec: 0.3 }];
    for (const m of melody) seq.push({ midi: m, sec: 0.35 }, { midi: null, sec: 0.08 });
    const notes = transcribe(synth(seq), SR);
    expect(notes.map((n) => n.midi)).toEqual(melody);
    expect(notes[0].start).toBeCloseTo(0.3, 1);
  });

  it('splits legato pitch changes without silence', () => {
    const notes = transcribe(synth([{ midi: 60, sec: 0.5 }, { midi: 64, sec: 0.5 }, { midi: 67, sec: 0.5 }]), SR);
    expect(notes.map((n) => n.midi)).toEqual([60, 64, 67]);
  });

  it('corrects a globally out-of-tune singer', () => {
    const seq = [60, 62, 64, 65].map((m) => ({ midi: m, sec: 0.4 }));
    const notes = transcribe(synth(seq, { detuneCents: 42 }), SR);
    expect(notes.map((n) => n.midi)).toEqual([60, 62, 64, 65]);
  });

  it('returns nothing for silence', () => {
    expect(transcribe(new Float32Array(SR), SR)).toEqual([]);
  });
});

describe('audio → motif', () => {
  it('reads pitches and note lengths of free humming at an unknown tempo', () => {
    const bpm = 84, spb = 60 / bpm;
    const tune: [number, number][] = [[55, 1], [55, 1], [57, 2], [55, 1], [60, 1], [59, 2]];
    const seq: { midi: number | null; sec: number }[] = [{ midi: null, sec: 0.6 }];
    for (const [m, b] of tune) seq.push({ midi: m, sec: b * spb - 0.09 }, { midi: null, sec: 0.09 });
    const motif = readMotif(transcribe(synth(seq), SR));
    expect(motif.notes.map((n) => n.midi)).toEqual(tune.map(([m]) => m));
    expect(motif.notes.map((n) => n.durBeats)).toEqual(tune.map(([, b]) => b));
    expect(Math.abs(motif.bpm - bpm) / bpm).toBeLessThan(0.05);
  });
});
