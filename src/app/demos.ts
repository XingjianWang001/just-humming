// Built-in example motifs. Original melodies written for this project (no third-party rights).
import type { Motif, NoteEvent } from '../engine/types';

function motif(seq: [number | null, number][], bpm: number): Motif {
  const notes: NoteEvent[] = [];
  let t = 0;
  for (const [midi, beats] of seq) {
    if (midi != null) notes.push({ midi, startBeat: t, durBeats: beats, velocity: 0.8 });
    t += beats;
  }
  return { notes, bars: Math.ceil(t / 4), bpm, rhythmConfidence: 1 };
}

export const DEMOS: Motif[] = [
  // 「放学路上」 — major, bouncy
  motif([[64, 1], [67, 0.5], [69, 0.5], [67, 1], [64, 1], [62, 1], [64, 0.5], [62, 0.5], [60, 2]], 96),
  // 「雨天窗边」 — minor, slow
  motif([[57, 1.5], [60, 0.5], [64, 1], [62, 1], [60, 2], [null, 1], [59, 0.5], [57, 0.5], [55, 1.5], [57, 2.5]], 78),
];
