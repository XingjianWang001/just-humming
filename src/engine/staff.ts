import type { NoteEvent, Song, StaffGlyph } from './types';

/**
 * Decorative staff data: melody contour only. Heights are normalized over the
 * notes given, so the same motif keeps its shape across styles. Rests are gaps.
 */
export function staffGlyphs(notes: NoteEvent[]): StaffGlyph[] {
  if (!notes.length) return [];
  const lo = Math.min(...notes.map((n) => n.midi));
  const hi = Math.max(...notes.map((n) => n.midi));
  const span = Math.max(1, hi - lo);
  return notes.map((n) => ({ startBeat: n.startBeat, durBeats: n.durBeats, height: hi === lo ? 0.5 : (n.midi - lo) / span }));
}

/** Glyphs for the whole song's lead line (what is actually played). */
export const songStaff = (song: Song) => staffGlyphs(song.tracks.lead);
