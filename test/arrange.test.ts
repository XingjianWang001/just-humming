import { describe, expect, it } from 'vitest';
import { detectKey, harmonize } from '../src/engine/theory';
import { arrange, planReps } from '../src/engine/arrange';
import { songToMidi } from '../src/engine/midi';
import { staffGlyphs } from '../src/engine/staff';
import { STYLE_IDS, type Motif, type NoteEvent } from '../src/engine/types';

const beats = (seq: [number, number][]): NoteEvent[] => {
  let t = 0;
  return seq.map(([midi, dur]) => {
    const n = { midi, startBeat: t, durBeats: dur, velocity: 0.8 };
    t += dur;
    return n;
  });
};
const motifOf = (seq: [number, number][], bpm = 96): Motif => {
  const notes = beats(seq);
  const end = Math.max(...notes.map((n) => n.startBeat + n.durBeats));
  return { notes, bars: Math.ceil(end / 4), bpm, rhythmConfidence: 1 };
};

describe('detectKey', () => {
  it('finds C major', () => {
    const k = detectKey(beats([[60, 1], [64, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 2]]));
    expect([k.tonic, k.mode]).toEqual([0, 'major']);
  });
  it('finds A minor', () => {
    const k = detectKey(beats([[57, 1], [60, 1], [64, 1], [62, 1], [60, 1], [59, 1], [57, 2], [64, 1], [57, 1]]));
    expect([k.tonic, k.mode]).toEqual([9, 'minor']);
  });
});

describe('harmonize', () => {
  const melody = beats([[60, 1], [64, 1], [67, 2], [65, 1], [69, 1], [72, 2], [67, 1], [71, 1], [74, 2], [72, 4]]);
  it('picks I-IV-V-I for an arpeggiated I-IV-V-I melody', () => {
    expect(harmonize(melody, { tonic: 0, mode: 'major', name: '' }, 4).map((c) => c.name)).toEqual(['C', 'F', 'G', 'C']);
  });
  it('is deterministic per seed and varies across seeds where the melody is ambiguous', () => {
    const key = { tonic: 0, mode: 'major' as const, name: '' };
    // sustained E / G fit several chords (C, Em, Am, G…)
    const ambiguous = beats([[64, 4], [64, 4], [67, 4], [64, 4]]);
    const run = (s: number) => harmonize(ambiguous, key, 4, s).map((c) => c.name).join();
    expect(run(7)).toBe(run(7));
    expect(harmonize(melody, key, 4, 7).map((c) => c.name)).toEqual(['C', 'F', 'G', 'C']); // clear melodies stay put
    const variants = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(run));
    expect(variants.size).toBeGreaterThan(1);
  });
});

describe('arrange', () => {
  const twoBar = motifOf([[48, 1], [52, 1], [55, 2], [53, 1], [52, 1], [48, 2]]);

  it.each(STYLE_IDS)('%s: 15–25 s, four voices, starts with the motif alone', (style) => {
    const song = arrange(twoBar, { style });
    const sec = (song.bars * 4 * 60) / song.bpm;
    expect(sec).toBeGreaterThanOrEqual(15);
    expect(sec).toBeLessThanOrEqual(25);
    for (const v of ['lead', 'keys', 'bass', 'drums'] as const) expect(song.tracks[v].length).toBeGreaterThan(0);
    // statement: no bass/drums before the band comes in
    const firstLayer = song.sections[0];
    expect(firstLayer.name).toBe('statement');
    expect(song.tracks.bass.every((n) => n.startBeat >= firstLayer.endBeat)).toBe(true);
    expect(song.sections.at(-1)!.name).toBe('ending');
    const end = song.bars * 4;
    for (const n of [...song.tracks.keys, ...song.tracks.bass, ...song.tracks.lead]) {
      expect(n.startBeat).toBeLessThan(end);
      expect(n.midi).toBeGreaterThanOrEqual(28);
      expect(n.midi).toBeLessThanOrEqual(96);
    }
  });

  it('keeps the motif identical across styles (only accompaniment changes)', () => {
    const leads = STYLE_IDS.map((style) => arrange(twoBar, { style }).tracks.lead.map((n) => [n.midi, n.startBeat]));
    for (const l of leads) expect(l).toEqual(leads[0]);
  });

  it('lifts a low hum into the lead register and ends on the tonic', () => {
    const song = arrange(twoBar, { style: 'lofi' });
    expect(Math.min(...song.tracks.lead.map((n) => n.midi))).toBeGreaterThanOrEqual(55);
    expect(song.tracks.lead.at(-1)!.midi % 12).toBe(song.key.tonic);
  });

  it('keeps a long motif whole instead of cutting it', () => {
    expect(planReps(6, 90)).toBe(1); // 16 s motif
    expect(planReps(2, 96)).toBe(4);
  });

  it('exports a MIDI file with one track per band position', () => {
    const bytes = songToMidi(arrange(twoBar, { style: 'jazz' }));
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('MThd');
    expect((bytes[10] << 8) | bytes[11]).toBe(5);
  });
});

describe('staffGlyphs', () => {
  it('normalizes the melody contour and keeps rests as gaps', () => {
    const g = staffGlyphs([
      { midi: 60, startBeat: 0, durBeats: 1, velocity: 1 },
      { midi: 67, startBeat: 2, durBeats: 1, velocity: 1 },
      { midi: 64, startBeat: 3, durBeats: 1, velocity: 1 },
    ]);
    expect(g.map((x) => x.height)).toEqual([0, 1, 4 / 7]);
    expect(g[1].startBeat).toBe(2);
  });
});
