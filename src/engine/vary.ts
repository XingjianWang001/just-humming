// 「大胆改编」: rewrite part of the motif's notes and rhythm while keeping it recognizable —
// same length, same first and last note, same overall contour. Deterministic per seed.
import { mod12 } from './pitch';
import { detectKey, mulberry32, SCALES } from './theory';
import type { Motif, NoteEvent } from './types';

/** nearest scale tone `steps` scale-steps away from `midi` (steps may be negative) */
function scaleStep(midi: number, steps: number, scale: number[]): number {
  let m = midi;
  const dir = Math.sign(steps);
  for (let k = 0; k < Math.abs(steps); k++) {
    do m += dir;
    while (!scale.includes(mod12(m)));
  }
  return m;
}

export function varyMotif(motif: Motif, seed: number): Motif {
  const notes = motif.notes;
  if (notes.length < 2) return motif;
  const rand = mulberry32(seed * 7919 + 17);
  const key = detectKey(notes);
  const scale = SCALES[key.mode].map((d) => mod12(key.tonic + d));
  const last = notes.length - 1;
  const out: NoteEvent[] = [];

  notes.forEach((n, i) => {
    const edge = i === 0 || i === last;
    const next = notes[i + 1];
    const r = rand();
    // 1) rhythm: split a long note into a dotted pair with an upper/lower neighbour
    if (!edge && n.durBeats >= 1 && r < 0.3) {
      const a = n.durBeats * 0.75;
      out.push({ ...n, durBeats: a });
      out.push({ ...n, midi: scaleStep(n.midi, rand() < 0.5 ? 1 : -1, scale), startBeat: n.startBeat + a, durBeats: n.durBeats - a });
      return;
    }
    // 2) melody: fill a leap of a 4th or more with a passing tone stolen from this note's tail
    if (!edge && next && Math.abs(next.midi - n.midi) >= 5 && n.durBeats >= 1 && r < 0.6) {
      const tail = 0.5;
      out.push({ ...n, durBeats: n.durBeats - tail });
      const mid = scaleStep(n.midi, Math.sign(next.midi - n.midi) * 2, scale);
      out.push({ ...n, midi: mid, startBeat: n.startBeat + n.durBeats - tail, durBeats: tail, velocity: n.velocity * 0.9 });
      return;
    }
    // 3) melody: nudge an inner note by one scale step, in the direction the line is already moving
    if (!edge && r < 0.75) {
      const prev = notes[i - 1];
      const dir = Math.sign(n.midi - prev.midi) || (rand() < 0.5 ? 1 : -1);
      out.push({ ...n, midi: scaleStep(n.midi, dir, scale) });
      return;
    }
    out.push({ ...n });
  });

  // guarantee an audible change (a 2-note motif has no inner notes and is returned as-is)
  const same = out.length === notes.length && out.every((n, i) => n.midi === notes[i].midi && n.durBeats === notes[i].durBeats);
  if (same && last >= 2) {
    const n = out[1 + Math.floor(rand() * (last - 1))];
    n.midi = scaleStep(n.midi, 1, scale);
  }
  return { ...motif, notes: out };
}
