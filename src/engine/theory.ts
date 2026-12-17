import { mod12, pcName } from './pitch';
import type { ChordSpan, Key, NoteEvent } from './types';

// Krumhansl–Kessler key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] } as const;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pearson(a: number[], b: number[]) {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export const keyName = (tonic: number, mode: Key['mode']) => `${pcName(tonic)} ${mode === 'major' ? '大调' : '小调'}`;

export function detectKey(notes: NoteEvent[]): Key {
  const hist = new Array(12).fill(0);
  for (const n of notes) hist[mod12(n.midi)] += n.durBeats;
  const lastPc = notes.length ? mod12(notes[notes.length - 1].midi) : -1;
  let best: { tonic: number; mode: Key['mode']; score: number } = { tonic: 0, mode: 'major', score: -Infinity };
  for (const mode of ['major', 'minor'] as const) {
    const profile = mode === 'major' ? MAJOR_PROFILE : MINOR_PROFILE;
    for (let tonic = 0; tonic < 12; tonic++) {
      const rotated = hist.map((_, i) => hist[mod12(i + tonic)]);
      // melodies tend to end on the tonic: breaks relative major/minor ties
      const score = pearson(rotated, profile) + (lastPc === tonic ? 0.08 : 0);
      if (score > best.score) best = { tonic, mode, score };
    }
  }
  return { tonic: best.tonic, mode: best.mode, name: keyName(best.tonic, best.mode) };
}

type Fn = 'T' | 'S' | 'D' | 'M';
interface Cand {
  deg: number;
  q: 'maj' | 'min';
  fn: Fn;
}
// Diatonic chord palette. fn: T tonic, S subdominant, D dominant, M mediant.
const PALETTE: Record<Key['mode'], Cand[]> = {
  major: [
    { deg: 0, q: 'maj', fn: 'T' }, { deg: 2, q: 'min', fn: 'S' }, { deg: 4, q: 'min', fn: 'M' },
    { deg: 5, q: 'maj', fn: 'S' }, { deg: 7, q: 'maj', fn: 'D' }, { deg: 9, q: 'min', fn: 'M' },
  ],
  minor: [
    { deg: 0, q: 'min', fn: 'T' }, { deg: 3, q: 'maj', fn: 'M' }, { deg: 5, q: 'min', fn: 'S' },
    { deg: 7, q: 'maj', fn: 'D' }, { deg: 8, q: 'maj', fn: 'S' }, { deg: 10, q: 'maj', fn: 'D' },
  ],
};
const PRIOR: Record<Fn, number> = { T: 0.3, S: 0.15, D: 0.1, M: 0 };
const FLOW: Record<string, number> = {
  'S>D': 0.35, 'D>T': 0.45, 'S>T': 0.15, 'M>S': 0.25, 'T>S': 0.15, 'T>D': 0.1, 'T>M': 0.1, 'D>S': -0.25,
};

export const chordPcs = (root: number, quality: 'maj' | 'min') =>
  (quality === 'maj' ? [0, 4, 7] : [0, 3, 7]).map((i) => mod12(root + i));

/** Diatonic seventh above a chord root (dominant 7th on V). */
export function seventhPc(root: number, key: Key): number {
  const scale = SCALES[key.mode].map((d) => mod12(key.tonic + d));
  if (mod12(root - key.tonic) === 7) return mod12(root + 10);
  return scale.includes(mod12(root + 11)) ? mod12(root + 11) : mod12(root + 10);
}

/**
 * One chord per bar via Viterbi over melody fit + functional-harmony transitions.
 * seed 0 = canonical ranking; other seeds perturb scores slightly ("再来一版").
 */
export function harmonize(
  melody: NoteEvent[],
  key: Key,
  bars: number,
  seed = 0,
  beatsPerBar = 4,
  /** > 0 leans toward minor chords (melancholy), < 0 toward major (brighter) */
  minorBias = 0,
): ChordSpan[] {
  const scale = SCALES[key.mode].map((d) => mod12(key.tonic + d));
  const cands = PALETTE[key.mode].map((c) => {
    const root = mod12(key.tonic + c.deg);
    return { ...c, root, pcs: chordPcs(root, c.q) };
  });
  const rand = mulberry32(seed);
  const jitter = Array.from({ length: bars }, () => cands.map(() => (seed ? (rand() - 0.5) * 1.6 : 0)));

  const noteAt = (beat: number) => melody.find((n) => n.startBeat <= beat && beat < n.startBeat + n.durBeats);
  const fit = (bar: number, c: (typeof cands)[number]) => {
    let s = 0;
    for (let step = 0; step < beatsPerBar; step += 0.5) {
      const n = noteAt(bar * beatsPerBar + step);
      if (!n) continue;
      const w = step === 0 ? 2 : step === 2 ? 1.5 : Number.isInteger(step) ? 1 : 0.6;
      const pc = mod12(n.midi);
      s += w * (c.pcs.includes(pc) ? (pc === c.root ? 1.2 : 1) : scale.includes(pc) ? -0.3 : -1);
    }
    return s;
  };
  const local = (bar: number, i: number) => {
    const c = cands[i];
    const edge = c.fn === 'T' && (bar === 0 || bar === bars - 1) ? 0.6 : 0;
    return fit(bar, c) + PRIOR[c.fn] + edge + jitter[bar][i] + (c.q === 'min' ? minorBias : -minorBias / 2);
  };
  const trans = (a: Cand, b: Cand) => (a === b ? -0.15 : (FLOW[`${a.fn}>${b.fn}`] ?? 0)) * 1.5;

  let score = cands.map((_, i) => local(0, i));
  const back: number[][] = [];
  for (let bar = 1; bar < bars; bar++) {
    const ptr: number[] = [];
    score = cands.map((c, j) => {
      let bestI = 0, bestS = -Infinity;
      cands.forEach((p, i) => {
        const s = score[i] + trans(p, c);
        if (s > bestS) [bestS, bestI] = [s, i];
      });
      ptr.push(bestI);
      return bestS + local(bar, j);
    });
    back.push(ptr);
  }
  let idx = score.indexOf(Math.max(...score));
  const path = [idx];
  for (let bar = bars - 1; bar > 0; bar--) path.unshift((idx = back[bar - 1][idx]));

  return path.map((i, bar) => {
    const c = cands[i];
    return {
      startBeat: bar * beatsPerBar,
      durBeats: beatsPerBar,
      root: c.root,
      quality: c.q,
      name: pcName(c.root) + (c.q === 'min' ? 'm' : ''),
    };
  });
}
