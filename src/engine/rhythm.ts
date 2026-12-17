import type { Motif, NoteEvent, TimedNote } from './types';

const BPB = 4;
const DEFAULT_BPM = 90;

/**
 * Seconds → beats on a grid, with beat 0 at `beat0Sec`.
 * Leading empty bars are trimmed so the motif starts in bar 0.
 */
export function quantize(notes: TimedNote[], bpm: number, beat0Sec: number, grid = 0.5): NoteEvent[] {
  const spb = 60 / bpm;
  const snap = (sec: number) => Math.round((sec - beat0Sec) / spb / grid) * grid;
  const placed = notes
    .map((n) => {
      const startBeat = snap(n.start);
      const endBeat = Math.max(snap(n.end), startBeat + grid);
      return { midi: n.midi, startBeat, durBeats: endBeat - startBeat, velocity: 0.8 };
    })
    .filter((n) => n.startBeat >= 0)
    .sort((a, b) => a.startBeat - b.startBeat || b.durBeats - a.durBeats);

  // monophonic: one note per slot, trim overlaps
  const mono: NoteEvent[] = [];
  for (const n of placed) {
    const prev = mono[mono.length - 1];
    if (prev && prev.startBeat === n.startBeat) continue;
    if (prev && prev.startBeat + prev.durBeats > n.startBeat) prev.durBeats = n.startBeat - prev.startBeat;
    mono.push(n);
  }
  if (!mono.length) return [];
  const shift = Math.floor(mono[0].startBeat / BPB) * BPB;
  return mono.map((n) => ({ ...n, startBeat: n.startBeat - shift }));
}

/** Resultant length and phase of onsets wrapped onto a grid of period `p` seconds. */
function phaseFit(onsets: number[], p: number) {
  let x = 0, y = 0;
  for (const t of onsets) {
    const a = (2 * Math.PI * t) / p;
    x += Math.cos(a);
    y += Math.sin(a);
  }
  const r = Math.hypot(x, y) / onsets.length;
  const phase = ((Math.atan2(y, x) / (2 * Math.PI)) * p + p) % p; // seconds, grid point offset
  return { r, phase };
}

export interface RhythmReading {
  bpm: number;
  beat0Sec: number;
  confidence: number;
}

/**
 * Estimate tempo and beat phase of freely hummed notes (no metronome).
 * Searches 60–140 BPM; onsets are scored on the 8th and quarter grids, and a
 * log-tempo prior around 100 BPM breaks half/double-tempo ties.
 */
export function estimateRhythm(notes: TimedNote[]): RhythmReading {
  const t0 = notes[0]?.start ?? 0;
  const onsets = notes.map((n) => n.start - t0);
  if (notes.length < 3 || onsets[onsets.length - 1] < 0.8) {
    return { bpm: DEFAULT_BPM, beat0Sec: t0, confidence: 0 };
  }
  let best = { score: -Infinity, bpm: DEFAULT_BPM, phase: 0, r8: 0 };
  for (let bpm = 60; bpm <= 140; bpm += 0.5) {
    const spb = 60 / bpm;
    const f8 = phaseFit(onsets, spb / 2);
    const f4 = phaseFit(onsets, spb);
    const prior = (Math.log2(bpm / 100) / 0.5) ** 2;
    const score = f8.r + 0.5 * f4.r - 0.15 * prior;
    if (score > best.score) best = { score, bpm, phase: f4.r > 0.5 ? f4.phase : f8.phase, r8: f8.r };
  }
  const spb = 60 / best.bpm;
  // last beat position at or before the first onset (allowing it to round up onto a beat)
  const beatsBack = Math.floor((0 - best.phase + spb / 4) / spb);
  const beat0Sec = t0 + best.phase + beatsBack * spb;
  return { bpm: best.bpm, beat0Sec, confidence: best.r8 };
}

/** Notes in seconds → style-independent motif on the beat grid. */
export function readMotif(notes: TimedNote[]): Motif {
  if (!notes.length) return { notes: [], bars: 0, bpm: DEFAULT_BPM, rhythmConfidence: 0 };
  const { bpm, beat0Sec, confidence } = estimateRhythm(notes);
  // weak beat evidence: finer grid keeps relative lengths and pauses instead of forcing a pattern
  const grid = confidence < 0.5 ? 0.25 : 0.5;
  const q = quantize(notes, Math.round(bpm), beat0Sec, grid);
  const end = Math.max(...q.map((n) => n.startBeat + n.durBeats));
  return { notes: q, bars: Math.max(1, Math.ceil(end / BPB)), bpm: Math.round(bpm), rhythmConfidence: confidence };
}
