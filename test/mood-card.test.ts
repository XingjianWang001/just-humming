import { describe, expect, it } from 'vitest';
import { arrange } from '../src/engine/arrange';
import { cardData, motifStats, pickPersona } from '../src/engine/card';
import { MOOD_IDS, STYLE_IDS, type Motif } from '../src/engine/types';

const motif = (seq: [number | null, number][], confidence = 1): Motif => {
  const notes = [];
  let t = 0;
  for (const [midi, d] of seq) {
    if (midi != null) notes.push({ midi, startBeat: t, durBeats: d, velocity: 0.8 });
    t += d;
  }
  return { notes, bars: Math.ceil(t / 4), bpm: 96, rhythmConfidence: confidence };
};
// sustained tones that fit several chords, so mood can steer the harmony
const ambiguous = motif([[64, 4], [67, 4], [64, 4], [60, 4]]);

describe('moods', () => {
  it.each(STYLE_IDS)('%s: every mood keeps the melody and a valid 15–25 s song', (style) => {
    const lead0 = arrange(ambiguous, { style }).tracks.lead;
    for (const mood of MOOD_IDS) {
      const s = arrange(ambiguous, { style, mood });
      expect(s.mood).toBe(mood);
      expect(s.tracks.lead).toEqual(lead0);
      const sec = (s.bars * 240) / s.bpm;
      expect(sec).toBeGreaterThanOrEqual(15);
      expect(sec).toBeLessThanOrEqual(25);
      for (const e of [...s.tracks.keys, ...s.tracks.bass, ...s.tracks.drums]) expect(e.velocity).toBeLessThanOrEqual(1);
    }
  });

  it('blue leans minor, bright leans major', () => {
    const minors = (mood: 'natural' | 'blue' | 'bright') =>
      arrange(ambiguous, { style: 'lofi', mood }).chords.filter((c) => c.quality === 'min').length;
    expect(minors('blue')).toBeGreaterThan(minors('natural'));
    expect(minors('bright')).toBeLessThanOrEqual(minors('natural'));
  });

  it('calm never brings in the full kit and plays softer', () => {
    const calm = arrange(ambiguous, { style: 'lofi', mood: 'calm' });
    const natural = arrange(ambiguous, { style: 'lofi' });
    expect(calm.tracks.drums.some((d) => d.type === 'snare')).toBe(false);
    expect(natural.tracks.drums.some((d) => d.type === 'snare')).toBe(true);
    expect(calm.sections.some((s) => s.name === 'full')).toBe(false);
  });

  it('every mood still opens with the melody alone', () => {
    for (const mood of MOOD_IDS) expect(arrange(ambiguous, { style: 'jazz', mood }).sections[0].name).toBe('statement');
  });
});

describe('card', () => {
  it('derives stats from the motif', () => {
    const s = motifStats(motif([[60, 1], [null, 1], [72, 1], [60, 1]]));
    expect(s.rangeSemitones).toBe(12);
    expect(s.restRatio).toBeCloseTo(0.25);
    expect(s.noteCount).toBe(3);
  });

  it.each([
    [[[60, 4]], 'drone'],
    [[[60, 1], [72, 1], [67, 2]], 'explorer'],
    [[[64, 0.5], [64, 0.5], [64, 0.5], [64, 0.5], [62, 2]], 'echo'],
    [[[60, 1], [null, 2], [62, 1], [null, 1], [64, 1]], 'space'],
    [[[60, 0.5], [62, 0.5], [64, 0.5], [65, 0.5], [67, 0.5], [65, 0.5], [64, 0.5], [62, 0.5]], 'chatter'],
    [[[60, 1], [62, 1], [63, 1]], 'steady'],
    [[[60, 1], [62, 1], [65, 1], [67, 1], [69, 1]], 'freestyle'],
  ] as [[number | null, number][], string][])('persona %#: %s', (seq, id) => {
    expect(pickPersona(motifStats(motif(seq))).id).toBe(id);
  });

  it('only claims a measured tempo when the rhythm reading was confident and unchanged', () => {
    const m = motif([[60, 1], [64, 1], [67, 2]]);
    expect(cardData(arrange(m, { style: 'lofi' }), m, 't').bpmMeasured).toBe(true);
    expect(cardData(arrange(m, { style: 'lofi', bpm: 120 }), m, 't').bpmMeasured).toBe(false);
    const loose = { ...m, rhythmConfidence: 0.3 };
    expect(cardData(arrange(loose, { style: 'lofi' }), loose, 't').bpmMeasured).toBe(false);
  });
});
