// Standard MIDI File (type 1) writer: one track per band position, built from final events.
import type { DrumType, NoteEvent, Song, StyleId, Voice } from './types';

const PPQ = 480;
const GM_DRUMS: Record<DrumType, number> = { kick: 36, snare: 38, hat: 42, ride: 51, tom: 45, block: 76, brush: 40 };
// General MIDI programs per style for lead / keys / bass
const PROGRAMS: Record<StyleId, Record<'lead' | 'keys' | 'bass', number>> = {
  lofi: { lead: 11, keys: 4, bass: 32 },
  guofeng: { lead: 73, keys: 107, bass: 32 },
  chiptune: { lead: 80, keys: 81, bass: 38 },
  jazz: { lead: 65, keys: 0, bass: 32 },
};

function vlq(n: number): number[] {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
}
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const vel = (v: number) => Math.max(1, Math.min(127, Math.round(v * 127)));
const tick = (beat: number) => Math.round(beat * PPQ);

interface Ev {
  tick: number;
  order: number;
  bytes: number[];
}

function chunk(events: Ev[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order); // note-offs before note-ons at the same tick
  const data: number[] = [];
  let last = 0;
  for (const e of events) {
    data.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  data.push(0, 0xff, 0x2f, 0);
  return [...ascii('MTrk'), ...u32(data.length), ...data];
}

function noteTrack(name: string, notes: NoteEvent[], ch: number, program: number): number[] {
  const nameBytes = ascii(name);
  const ev: Ev[] = [
    { tick: 0, order: 0, bytes: [0xff, 0x03, nameBytes.length, ...nameBytes] },
    { tick: 0, order: 0, bytes: [0xc0 | ch, program] },
  ];
  for (const n of notes) {
    ev.push({ tick: tick(n.startBeat), order: 2, bytes: [0x90 | ch, n.midi, vel(n.velocity)] });
    ev.push({ tick: tick(n.startBeat + n.durBeats), order: 1, bytes: [0x80 | ch, n.midi, 0] });
  }
  return chunk(ev);
}

export function songToMidi(song: Song, muted: Partial<Record<Voice, boolean>> = {}): Uint8Array {
  const prog = PROGRAMS[song.style];
  const usPerBeat = Math.round(60_000_000 / song.bpm);
  const tracks: number[][] = [
    chunk([
      { tick: 0, order: 0, bytes: [0xff, 0x51, 3, (usPerBeat >> 16) & 255, (usPerBeat >> 8) & 255, usPerBeat & 255] },
      { tick: 0, order: 0, bytes: [0xff, 0x58, 4, song.beatsPerBar, 2, 24, 8] },
    ]),
  ];
  const parts: ['lead' | 'keys' | 'bass', string, number][] = [
    ['lead', 'GPT - Lead', 0],
    ['keys', 'Claude - Keys', 1],
    ['bass', 'Gemini - Bass', 2],
  ];
  for (const [v, name, ch] of parts) if (!muted[v]) tracks.push(noteTrack(name, song.tracks[v], ch, prog[v]));
  if (!muted.drums) {
    const hits = song.tracks.drums.map((d) => ({ midi: GM_DRUMS[d.type], startBeat: d.startBeat, durBeats: 0.25, velocity: d.velocity }));
    tracks.push(noteTrack('DeepSeek - Drums', hits, 9, 0));
  }
  const header = [...ascii('MThd'), ...u32(6), 0, 1, 0, tracks.length, (PPQ >> 8) & 255, PPQ & 255];
  return new Uint8Array([...header, ...tracks.flat()]);
}
