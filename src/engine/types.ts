// Shared data contract between engine, playback and UI. See docs/contract.md.

export type StyleId = 'lofi' | 'guofeng' | 'chiptune' | 'jazz';

/** 情绪: changes accompaniment only (harmony colour, density, dynamics); the melody stays as hummed. */
export type MoodId = 'natural' | 'calm' | 'bright' | 'blue';
export const MOOD_IDS: readonly MoodId[] = ['natural', 'calm', 'bright', 'blue'];
export const STYLE_IDS: readonly StyleId[] = ['lofi', 'guofeng', 'chiptune', 'jazz'];

/** Band positions. Member names are art-only; nothing here talks to an LLM. */
export type Voice = 'lead' | 'keys' | 'bass' | 'drums';
export const VOICES: readonly Voice[] = ['lead', 'keys', 'bass', 'drums'];
export const BAND: Record<Voice, { member: 'GPT' | 'Claude' | 'Gemini' | 'DeepSeek'; role: string }> = {
  lead: { member: 'GPT', role: '主奏' },
  keys: { member: 'Claude', role: '键盘与和声' },
  bass: { member: 'Gemini', role: '贝斯' },
  drums: { member: 'DeepSeek', role: '鼓与打击乐' },
};

/** A detected note in seconds (recognizer output, finger input). */
export interface TimedNote {
  start: number;
  end: number;
  midi: number;
}

/** A note on the beat grid. */
export interface NoteEvent {
  midi: number;
  startBeat: number;
  durBeats: number;
  velocity: number; // 0..1
}

export type DrumType = 'kick' | 'snare' | 'hat' | 'ride' | 'tom' | 'block' | 'brush';
export interface DrumHit {
  type: DrumType;
  startBeat: number;
  velocity: number;
}

export interface Key {
  tonic: number; // pitch class 0..11
  mode: 'major' | 'minor';
  name: string; // e.g. "A 小调"
}

export interface ChordSpan {
  startBeat: number;
  durBeats: number;
  root: number;
  quality: 'maj' | 'min';
  name: string;
}

export type SectionName = 'statement' | 'build' | 'full' | 'ending';
export interface Section {
  name: SectionName;
  startBeat: number;
  endBeat: number;
}

/** Quantized theme with the tempo it was read at. Style-independent. */
export interface Motif {
  notes: NoteEvent[];
  bars: number;
  bpm: number;
  /** 0..1, how sure we are of the beat. Low = loose mode, don't show BPM as "measured". */
  rhythmConfidence: number;
}

export interface Song {
  formatVersion: 1;
  style: StyleId;
  /** absent in works saved before moods existed (= natural) */
  mood?: MoodId;
  seed: number;
  bpm: number;
  beatsPerBar: 4;
  bars: number;
  key: Key;
  motif: Motif;
  chords: ChordSpan[];
  sections: Section[];
  tracks: { lead: NoteEvent[]; keys: NoteEvent[]; bass: NoteEvent[]; drums: DrumHit[] };
}

/** Data for the decorative staff: melody contour only (no accidentals, no bar lines). */
export interface StaffGlyph {
  startBeat: number;
  durBeats: number;
  /** 0 (lowest note of the song) .. 1 (highest) */
  height: number;
}
