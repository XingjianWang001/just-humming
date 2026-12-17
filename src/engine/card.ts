// Share-card data. The persona is chosen by local rules from the motif's range, rests and rhythm —
// no model, no network. Attributes we can't estimate reliably are omitted or marked as arrangement values.
import { staffGlyphs } from './staff';
import type { Motif, MoodId, Song, StaffGlyph, StyleId } from './types';

export interface Persona {
  id: string;
  name: string;
  blurb: string;
}

export interface CardData {
  title: string;
  style: StyleId;
  mood: MoodId;
  /** e.g. 「C 大调」 */
  key: string;
  /** playback tempo of the arrangement */
  bpm: number;
  /** true only if the tempo was read from the user's own rhythm with good confidence;
   *  otherwise show it as 编曲速度, not as 「你的速度」 */
  bpmMeasured: boolean;
  seconds: number;
  /** melody contour of what the user hummed (original motif, not the remix) */
  contour: StaffGlyph[];
  persona: Persona;
  /** 1–3 short facts behind the persona, e.g. 「音域 1 个八度」 */
  traits: string[];
}

export interface MotifStats {
  rangeSemitones: number;
  /** share of the motif's span that is silence, 0..1 */
  restRatio: number;
  /** notes per beat */
  density: number;
  longestBeats: number;
  /** longest run of the same pitch */
  repeatRun: number;
  noteCount: number;
}

export function motifStats(m: Motif): MotifStats {
  const n = m.notes;
  if (!n.length) return { rangeSemitones: 0, restRatio: 0, density: 0, longestBeats: 0, repeatRun: 0, noteCount: 0 };
  const pitches = n.map((x) => x.midi);
  const span = n.at(-1)!.startBeat + n.at(-1)!.durBeats - n[0].startBeat;
  const sounding = n.reduce((s, x) => s + x.durBeats, 0);
  let run = 1, best = 1;
  for (let i = 1; i < n.length; i++) {
    run = n[i].midi === n[i - 1].midi ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return {
    rangeSemitones: Math.max(...pitches) - Math.min(...pitches),
    restRatio: span > 0 ? Math.max(0, 1 - sounding / span) : 0,
    density: span > 0 ? n.length / span : 0,
    longestBeats: Math.max(...n.map((x) => x.durBeats)),
    repeatRun: best,
    noteCount: n.length,
  };
}

// Ordered by how distinctive the trait is; the first whose rule matches wins.
const PERSONAS: { p: Persona; when: (s: MotifStats) => boolean }[] = [
  { when: (s) => s.noteCount <= 2 && s.longestBeats >= 3, p: { id: 'drone', name: '一音入魂', blurb: '一个长音撑起整首，乐队在你脚下转圈。' } },
  { when: (s) => s.rangeSemitones >= 12, p: { id: 'explorer', name: '音域探险家', blurb: '一句话跨过一个八度，高低都不怕。' } },
  { when: (s) => s.repeatRun >= 4, p: { id: 'echo', name: '复读机本机', blurb: '同一个音反复敲，越敲越上头。' } },
  { when: (s) => s.restRatio >= 0.3, p: { id: 'space', name: '留白艺术家', blurb: '会停顿的人，最会讲故事。' } },
  { when: (s) => s.density >= 1.6, p: { id: 'chatter', name: '碎碎念歌手', blurb: '音符一个接一个，停不下来。' } },
  { when: (s) => s.longestBeats >= 3, p: { id: 'sustain', name: '长音拿捏者', blurb: '一口气拉得又稳又长。' } },
  { when: (s) => s.rangeSemitones <= 4, p: { id: 'steady', name: '稳稳当当派', blurb: '就在几个音里转，安心又好记。' } },
];
const DEFAULT: Persona = { id: 'freestyle', name: '随性哼唱家', blurb: '想到哪哼到哪，旋律自己会找路。' };

export function pickPersona(s: MotifStats): Persona {
  return PERSONAS.find((x) => x.when(s))?.p ?? DEFAULT;
}

function traits(s: MotifStats): string[] {
  const t: string[] = [];
  if (s.rangeSemitones >= 12) t.push(`音域 ${Math.floor(s.rangeSemitones / 12)} 个八度多`);
  else if (s.rangeSemitones > 0) t.push(`音域 ${s.rangeSemitones} 个半音`);
  t.push(`${s.noteCount} 个音`);
  if (s.restRatio >= 0.2) t.push(`${Math.round(s.restRatio * 100)}% 是留白`);
  return t.slice(0, 3);
}

/** `original` = the motif as hummed (persona describes the user, not a remix). */
export function cardData(song: Song, original: Motif, title: string): CardData {
  const stats = motifStats(original);
  return {
    title,
    style: song.style,
    mood: song.mood ?? 'natural',
    key: song.key.name,
    bpm: song.bpm,
    bpmMeasured: original.rhythmConfidence >= 0.7 && song.bpm === original.bpm,
    seconds: Math.round((song.bars * song.beatsPerBar * 60) / song.bpm),
    contour: staffGlyphs(original.notes),
    persona: pickPersona(stats),
    traits: traits(stats),
  };
}
