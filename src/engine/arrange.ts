import { mod12, pcName } from './pitch';
import { chordPcs, detectKey, harmonize, mulberry32, seventhPc } from './theory';
import type { ChordSpan, DrumHit, Key, Motif, MoodId, NoteEvent, Section, SectionName, Song, StyleId } from './types';

const BPB = 4;
const TARGET_SEC = 20;
const MAX_SEC = 25;

/** 0 = lead + keys only, 1 = + bass and light percussion, 2 = full band */
type Level = 0 | 1 | 2;

interface BarCtx {
  t0: number;
  chord: ChordSpan;
  next: ChordSpan;
  key: Key;
  level: Level;
  fill: boolean;
  rand: () => number;
}
interface Out {
  keys: NoteEvent[];
  bass: NoteEvent[];
  drums: DrumHit[];
}
interface Style {
  swing: number;
  sevenths: boolean;
  bar(ctx: BarCtx, out: Out, voicing: number[]): void;
}

const note = (midi: number, startBeat: number, durBeats: number, velocity: number): NoteEvent => ({
  midi, startBeat, durBeats, velocity,
});
/** pitch class → MIDI note in [lo, lo+12) */
const inRange = (pc: number, lo: number) => lo + mod12(pc - lo);
const swingAt = (b: number, amount: number) => (b % 1 === 0.5 ? b + amount : b);

function drums(out: Out, t0: number, swing: number, map: Partial<Record<DrumHit['type'], [number, number][]>>) {
  for (const [type, hits] of Object.entries(map) as [DrumHit['type'], [number, number][]][]) {
    for (const [b, v] of hits) out.drums.push({ type, startBeat: t0 + swingAt(b, swing), velocity: v });
  }
}

function fill(out: Out, t0: number, type: DrumHit['type']) {
  out.drums = out.drums.filter((d) => !(d.startBeat >= t0 + 3 && d.startBeat < t0 + 4 && d.type !== 'kick'));
  [3, 3.25, 3.5, 3.75].forEach((b, i) => out.drums.push({ type, startBeat: t0 + b, velocity: 0.45 + i * 0.12 }));
}

const STYLES: Record<StyleId, Style> = {
  lofi: {
    swing: 0.16,
    sevenths: true,
    bar({ t0, chord, level, fill: f }, out, v) {
      // electric piano: slightly rolled 7th chords on a lazy syncopation
      for (const [s, d, vel] of [[0, 1.5, 0.5], [1.5, 2.3, 0.4]] as const) {
        v.forEach((m, i) => out.keys.push(note(m, t0 + swingAt(s, 0.16) + i * 0.03, d, vel)));
      }
      if (level === 0) return;
      const root = inRange(chord.root, 40);
      out.bass.push(note(root, t0, 2, 0.75), note(root + 7, t0 + 2.5, 1, 0.6), note(root + 12, t0 + 3.66, 0.33, 0.5));
      const hats: [number, number][] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => [b, b % 1 ? 0.25 : 0.38]);
      drums(out, t0, 0.16, level === 1 ? { kick: [[0, 0.8]], hat: hats } : {
        kick: [[0, 0.9], [1.75, 0.6], [2.5, 0.8]], snare: [[1, 0.6], [3, 0.65]], hat: hats,
      });
      if (f && level === 2) fill(out, t0, 'snare');
    },
  },
  guofeng: {
    swing: 0,
    sevenths: false,
    bar({ t0, chord, level, fill: f }, out) {
      // guzheng: open arpeggio of chord tones, answering the flute
      const r = inRange(chord.root, 50);
      const third = chord.quality === 'maj' ? 4 : 3;
      const arp = [r, r + 7, r + 12, r + 12 + third, r + 19, r + 12 + third, r + 12, r + 7];
      arp.forEach((m, i) => out.keys.push(note(m, t0 + i * 0.5, 0.9, i === 0 ? 0.5 : 0.38)));
      if (level === 0) return;
      const root = inRange(chord.root, 38);
      out.bass.push(note(root, t0, 3, 0.7), note(root + 7, t0 + 3, 1, 0.5));
      drums(out, t0, 0, level === 1 ? { tom: [[0, 0.7]] } : {
        tom: [[0, 0.8], [2.5, 0.55], [3, 0.6]], block: [[1, 0.4], [3.5, 0.3]],
      });
      if (f && level === 2) fill(out, t0, 'tom');
    },
  },
  chiptune: {
    swing: 0,
    sevenths: false,
    bar({ t0, chord, level, fill: f }, out, v) {
      // fast pulse arpeggio over the voicing
      const arp = [...v, v[0] + 12];
      for (let i = 0; i < 16; i++) out.keys.push(note(arp[i % arp.length], t0 + i * 0.25, 0.22, 0.32));
      if (level === 0) return;
      const root = inRange(chord.root, 36);
      for (let i = 0; i < 8; i++) out.bass.push(note(i % 2 ? root + 12 : root, t0 + i * 0.5, 0.45, 0.7));
      const hats: [number, number][] = [0.5, 1.5, 2.5, 3.5].map((b) => [b, 0.3]);
      drums(out, t0, 0, level === 1 ? { kick: [[0, 0.8], [2, 0.7]], hat: hats } : {
        kick: [[0, 0.9], [2, 0.8], [2.5, 0.6]], snare: [[1, 0.7], [3, 0.7]], hat: hats,
      });
      if (f && level === 2) fill(out, t0, 'snare');
    },
  },
  jazz: {
    swing: 0.17,
    sevenths: true,
    bar({ t0, chord, next, key, level, fill: f }, out) {
      // shell voicing (3rd + 7th + 9th-ish colour via 5th) comped Charleston-style
      const third = chord.root + (chord.quality === 'maj' ? 4 : 3);
      const shell = [inRange(third, 55), inRange(seventhPc(chord.root, key), 55), inRange(chord.root + 7, 60)].sort(
        (a, b) => a - b,
      );
      for (const [s, d, vel] of [[0, 1.2, 0.45], [1.5, 0.5, 0.4]] as const) {
        for (const m of shell) out.keys.push(note(m, t0 + swingAt(s, 0.17), d, vel));
      }
      if (level === 0) return;
      // walking bass: root, chord tone, fifth, chromatic approach to the next root
      const root = inRange(chord.root, 36);
      const nextRoot = inRange(next.root, 36);
      const approach = nextRoot > root ? nextRoot - 1 : nextRoot + 1;
      [root, inRange(third, root), root + 7, approach].forEach((m, i) => out.bass.push(note(m, t0 + i, 0.9, 0.65)));
      const ride: [number, number][] = [[0, 0.45], [1, 0.5], [1.5, 0.3], [2, 0.45], [3, 0.5], [3.5, 0.3]];
      drums(out, t0, 0.17, level === 1 ? { ride } : {
        ride, hat: [[1, 0.3], [3, 0.3]], brush: [[1, 0.35], [3, 0.35]], kick: [[0, 0.35]],
      });
      if (f && level === 2) fill(out, t0, 'brush');
    },
  },
};

/** Close voicing near the previous one (smooth voice leading). */
function voice(pcs: number[], prev: number[] | null, lo = 52, hi = 74): number[] {
  const cands: number[][] = [];
  for (let rot = 0; rot < pcs.length; rot++) {
    const order = [...pcs.slice(rot), ...pcs.slice(0, rot)];
    const notes = [inRange(order[0], lo)];
    for (const pc of order.slice(1)) {
      let n = notes[notes.length - 1] + 1;
      while (mod12(n) !== pc) n++;
      notes.push(n);
    }
    if (notes[notes.length - 1] <= hi) cands.push(notes);
  }
  const center = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const target = prev ? center(prev) : 62;
  cands.sort((a, b) => Math.abs(center(a) - target) - Math.abs(center(b) - target));
  return cands[0] ?? pcs.map((pc) => inRange(pc, lo));
}

/** Octave shift that puts the melody's median in C4..C5. */
function leadShift(motif: NoteEvent[]): number {
  const sorted = motif.map((n) => n.midi).sort((a, b) => a - b);
  const med = sorted[sorted.length >> 1];
  let shift = 0;
  while (med + shift < 60) shift += 12;
  while (med + shift > 72) shift -= 12;
  return shift;
}

/** How many times to state the motif so the piece lands in ~15–25 s. */
export function planReps(motifBars: number, bpm: number): number {
  const barSec = (BPB * 60) / bpm;
  let reps = Math.max(1, Math.round(TARGET_SEC / (motifBars * barSec)));
  while (reps > 1 && (reps * motifBars + 1) * barSec > MAX_SEC) reps--;
  return reps;
}

/** How each mood shapes the band. Levels: 0 lead+keys, 1 light band, 2 full. */
const MOODS: Record<MoodId, { minorBias: number; maxLevel: Level; lift: 0 | 1; dynamics: number }> = {
  natural: { minorBias: 0, maxLevel: 2, lift: 0, dynamics: 1 },
  calm: { minorBias: 0.2, maxLevel: 1, lift: 0, dynamics: 0.75 }, // band never goes full, softer
  bright: { minorBias: -0.8, maxLevel: 2, lift: 1, dynamics: 1.12 }, // band arrives sooner, major-leaning
  blue: { minorBias: 1.2, maxLevel: 2, lift: 0, dynamics: 0.88 }, // minor-leaning harmony
};

export interface ArrangeOptions {
  style: StyleId;
  mood?: MoodId;
  seed?: number;
  /** override playback tempo (调一调); defaults to the tempo the motif was read at */
  bpm?: number;
}

export function arrange(motif: Motif, { style, mood = 'natural', seed = 0, bpm = motif.bpm }: ArrangeOptions): Song {
  const st = STYLES[style];
  const md = MOODS[mood];
  const m = motif.bars;
  const key = detectKey(motif.notes);
  const motifChords = harmonize(motif.notes, key, m, seed, BPB, md.minorBias);
  const reps = planReps(m, bpm);
  const musicBars = reps * m;
  const bars = musicBars + 1; // + ending bar
  const rand = mulberry32(seed + 1);

  const baseLevel = (bar: number): Level => {
    const rep = Math.floor(bar / m);
    if (reps >= 2) return rep === 0 ? 0 : rep === 1 && reps >= 3 ? 1 : 2;
    return bar < 2 && m >= 4 ? 0 : bar < 4 && m >= 6 ? 1 : 2;
  };
  // the opening statement always stays bare so people hear their own melody first
  const levelOf = (bar: number): Level => {
    const b = baseLevel(bar);
    return b === 0 ? 0 : (Math.min(md.maxLevel, b + md.lift) as Level);
  };

  const tonic: ChordSpan = {
    startBeat: musicBars * BPB, durBeats: BPB, root: key.tonic, quality: key.mode === 'major' ? 'maj' : 'min',
    name: pcName(key.tonic) + (key.mode === 'minor' ? 'm' : ''),
  };
  const chords: ChordSpan[] = [];
  for (let r = 0; r < reps; r++) {
    for (const c of motifChords) chords.push({ ...c, startBeat: c.startBeat + r * m * BPB });
  }
  chords.push(tonic);

  const shift = leadShift(motif.notes);
  const lead: NoteEvent[] = [];
  for (let r = 0; r < reps; r++) {
    for (const n of motif.notes) {
      lead.push({ ...n, midi: n.midi + shift, startBeat: n.startBeat + r * m * BPB, velocity: r === 0 ? 0.85 : 0.8 });
    }
  }
  const last = lead[lead.length - 1];
  lead.push(note(last.midi + ((mod12(key.tonic - last.midi) + 6) % 12) - 6, musicBars * BPB, BPB, 0.7));

  const out: Out = { keys: [], bass: [], drums: [] };
  let prev: number[] | null = null;
  for (let bar = 0; bar < musicBars; bar++) {
    const chord = chords[bar];
    let pcs = chordPcs(chord.root, chord.quality);
    if (st.sevenths) pcs = [...pcs, seventhPc(chord.root, key)];
    prev = voice(pcs, prev);
    const level = levelOf(bar);
    const isFill = bar === musicBars - 1 || (level === 2 && (bar + 1) % m === 0 && reps > 1 && rand() < 0.5);
    st.bar({ t0: bar * BPB, chord, next: chords[bar + 1], key, level, fill: isFill, rand }, out, prev);
  }
  // ending: held tonic chord, low tonic, single hit
  const endT = musicBars * BPB;
  for (const midi of voice(chordPcs(tonic.root, tonic.quality), prev)) out.keys.push(note(midi, endT, BPB, 0.5));
  out.bass.push(note(inRange(key.tonic, 36), endT, BPB, 0.7));
  const endHit: DrumHit['type'] = style === 'guofeng' ? 'tom' : style === 'jazz' ? 'ride' : 'kick';
  out.drums.push({ type: endHit, startBeat: endT, velocity: 0.8 });

  const sections: Section[] = [];
  for (let bar = 0; bar < musicBars; bar++) {
    const name: SectionName = (['statement', 'build', 'full'] as const)[levelOf(bar)];
    const prevSec = sections[sections.length - 1];
    if (prevSec?.name === name) prevSec.endBeat += BPB;
    else sections.push({ name, startBeat: bar * BPB, endBeat: (bar + 1) * BPB });
  }
  sections.push({ name: 'ending', startBeat: endT, endBeat: endT + BPB });

  if (md.dynamics !== 1) {
    const scale = <T extends { velocity: number }>(e: T) => (e.velocity = Math.min(1, e.velocity * md.dynamics));
    out.keys.forEach(scale);
    out.bass.forEach(scale);
    out.drums.forEach(scale);
  }

  const byStart = <T extends { startBeat: number }>(a: T, b: T) => a.startBeat - b.startBeat;
  return {
    formatVersion: 1,
    style, mood, seed, bpm, beatsPerBar: BPB, bars, key, motif, chords, sections,
    tracks: { lead, keys: out.keys.sort(byStart), bass: out.bass.sort(byStart), drums: out.drums.sort(byStart) },
  };
}
