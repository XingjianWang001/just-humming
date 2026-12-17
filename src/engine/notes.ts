import { detectPitch, downsample, freqToMidi, rms } from './pitch';
import type { TimedNote } from './types';

const FRAME = 1024; // at ~16 kHz ≈ 64 ms
const HOP_SEC = 0.01;

export interface Frame {
  t: number;
  midi: number | null;
  rms: number;
}
export interface FrameTrack {
  hopSec: number;
  frames: Frame[];
}

/** Frame-wise pitch track. */
export function analyzeFrames(input: Float32Array, inputSr: number): FrameTrack {
  const { samples, sr } = downsample(input, inputSr);
  const hop = Math.max(1, Math.round(sr * HOP_SEC));
  const frames: Frame[] = [];
  for (let start = 0; start + FRAME <= samples.length; start += hop) {
    const buf = samples.subarray(start, start + FRAME);
    const r = rms(buf);
    const p = r > 1e-4 ? detectPitch(buf, sr) : null;
    frames.push({ t: (start + FRAME / 2) / sr, midi: p ? freqToMidi(p.freq) : null, rms: r });
  }
  return { hopSec: hop / sr, frames };
}

export function median(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function percentile(arr: number[], p: number): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

/** Level above which a frame counts as voice: noise-floor based, capped so a take with no silence still works. */
export function voiceGate(levels: number[]): number {
  const peak = percentile(levels, 0.98);
  return Math.max(0.006, peak * 0.06, Math.min(percentile(levels, 0.1) * 2.5, peak * 0.2));
}

export interface SegmentOptions {
  minNoteSec?: number;
  /** semitones of drift that starts a new note */
  jump?: number;
  maxGapFrames?: number;
}

/** Group voiced frames into discrete notes (seconds, integer MIDI). */
export function segmentNotes(
  { hopSec, frames }: FrameTrack,
  { minNoteSec = 0.09, jump = 0.7, maxGapFrames = 3 }: SegmentOptions = {},
): TimedNote[] {
  if (!frames.length) return [];
  const gate = voiceGate(frames.map((f) => f.rms));

  // voiced pitch per frame, median-smoothed over 5 voiced neighbours (kills single-frame octave jumps)
  const raw = frames.map((f) => (f.midi != null && f.rms >= gate ? f.midi : null));
  const pitch = raw.map((m, i) => {
    if (m == null) return null;
    const win: number[] = [];
    for (let k = i - 2; k <= i + 2; k++) {
      const v = raw[k];
      if (v != null) win.push(v);
    }
    return median(win);
  });

  type Group = { first: number; last: number; pitches: number[] };
  const groups: Group[] = [];
  let cur: Group | null = null;
  let gap = 0;
  for (let i = 0; i < pitch.length; i++) {
    const m = pitch[i];
    if (m == null) {
      if (cur && ++gap > maxGapFrames) {
        groups.push(cur);
        cur = null;
      }
      continue;
    }
    if (cur && Math.abs(m - median(cur.pitches.slice(-4))) > jump) {
      groups.push(cur);
      cur = null;
    }
    if (!cur) cur = { first: i, last: i, pitches: [] };
    cur.last = i;
    cur.pitches.push(m);
    gap = 0;
  }
  if (cur) groups.push(cur);

  const rawNotes = groups
    .map((g) => ({
      start: frames[g.first].t - hopSec / 2,
      end: frames[g.last].t + hopSec / 2,
      pitch: median(g.pitches),
    }))
    .filter((n) => n.end - n.start >= minNoteSec);
  if (!rawNotes.length) return [];

  // Global tuning offset: hummers are rarely at A=440. Duration-weighted circular mean of cents deviation.
  let sx = 0, sy = 0;
  for (const n of rawNotes) {
    const dev = n.pitch - Math.round(n.pitch);
    const w = n.end - n.start;
    sx += w * Math.cos(2 * Math.PI * dev);
    sy += w * Math.sin(2 * Math.PI * dev);
  }
  const offset = Math.atan2(sy, sx) / (2 * Math.PI);

  const notes: TimedNote[] = rawNotes.map((n) => ({ start: n.start, end: n.end, midi: Math.round(n.pitch - offset) }));

  // merge same-pitch fragments split by a tiny dropout
  const merged: TimedNote[] = [notes[0]];
  for (const n of notes.slice(1)) {
    const prev = merged[merged.length - 1];
    if (n.midi === prev.midi && n.start - prev.end < 0.03) prev.end = n.end;
    else merged.push(n);
  }
  return merged;
}

/** Raw audio → notes in seconds. */
export function transcribe(samples: Float32Array, sr: number): TimedNote[] {
  return segmentNotes(analyzeFrames(samples, sr));
}
