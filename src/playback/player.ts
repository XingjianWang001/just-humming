// Live playback: lookahead scheduler over the shared synth. Loops or plays once with an ending.
import type { Song, StyleId, Voice } from '../engine/types';
import { createBus, createSynth, type Ev } from './synth';

const LOOKAHEAD = 0.12;
const TICK_MS = 25;

export interface Mix {
  muted: Partial<Record<Voice, boolean>>;
  solo: Voice | null;
}
export const audible = (mix: Mix, v: Voice) => (mix.solo ? mix.solo === v : !mix.muted[v]);

export interface Player {
  readonly playing: boolean;
  /** start, or swap the song in place keeping the playhead if already playing with the same length */
  play(song: Song, opts?: { loop?: boolean }): Promise<void>;
  stop(): void;
  setMix(mix: Mix): void;
  setLoop(loop: boolean): void;
  /** playhead in beats, or null when stopped */
  position(): number | null;
  /** one short lead note right now (finger pad feedback) */
  preview(midi: number, style: StyleId): void;
  /** fired when a single (non-loop) play reaches the end */
  onEnded: (() => void) | null;
  /** fired (approximately on time) whenever a voice plays — for band animation */
  onHit: ((voice: Voice, velocity: number) => void) | null;
}

/** All events of a song as one sorted list. */
export function songEvents(s: Song): Ev[] {
  return (Object.entries(s.tracks) as [Voice, Omit<Ev, 'voice'>[]][])
    .flatMap(([voice, list]) => list.map((e) => ({ ...e, voice })))
    .sort((a, b) => a.startBeat - b.startBeat);
}

export function createPlayer(ctx: AudioContext): Player {
  const bus = createBus(ctx);
  bus.out.connect(ctx.destination);
  const out = bus.out;
  const synth = createSynth(ctx, bus.input);

  let song: Song | null = null;
  let events: Ev[] = [];
  let mix: Mix = { muted: {}, solo: null };
  let loop = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let endTimer: ReturnType<typeof setTimeout> | null = null;
  let startTime = 0, loopBeats = 0, cursor = 0, loopIndex = 0;
  let lastAbs = -Infinity;
  const spb = () => 60 / song!.bpm;

  function fire(e: Ev, t: number) {
    if (!audible(mix, e.voice)) return;
    synth.fire(e, t, song!.style, spb());
    const hit = api.onHit;
    if (hit) setTimeout(() => hit(e.voice, e.velocity), Math.max(0, (t - ctx.currentTime) * 1000));
  }

  function schedule() {
    const horizon = ctx.currentTime + LOOKAHEAD;
    for (;;) {
      if (cursor >= events.length) {
        if (!loop) {
          if (timer) clearInterval(timer);
          timer = null;
          const endAt = startTime + (loopIndex + 1) * loopBeats * spb();
          endTimer = setTimeout(() => {
            endTimer = null;
            song = null;
            api.onEnded?.();
          }, Math.max(0, (endAt - ctx.currentTime) * 1000));
          return;
        }
        cursor = 0;
        loopIndex++;
      }
      const e = events[cursor];
      const abs = loopIndex * loopBeats + e.startBeat;
      const t = startTime + abs * spb();
      if (t > horizon) break;
      if (t >= ctx.currentTime - 0.01) fire(e, t);
      lastAbs = abs;
      cursor++;
    }
  }

  function load(s: Song) {
    song = s;
    events = songEvents(s);
    loopBeats = s.bars * s.beatsPerBar;
  }

  const api: Player = {
    get playing() {
      return song != null && (timer != null || endTimer != null);
    },
    onEnded: null,
    onHit: null,
    async play(s, opts = {}) {
      if (opts.loop != null) loop = opts.loop;
      if (timer != null && song && Number.isFinite(lastAbs) && s.bars === song.bars) {
        // style / tempo change: re-anchor tempo at "now", continue after the last scheduled event
        const beatNow = (ctx.currentTime - startTime) / spb();
        load(s);
        startTime = ctx.currentTime - beatNow * spb();
        loopIndex = Math.floor(lastAbs / loopBeats);
        const within = lastAbs - loopIndex * loopBeats;
        const next = events.findIndex((e) => e.startBeat > within);
        cursor = next < 0 ? events.length : next;
        return;
      }
      api.stop();
      load(s);
      if (!events.length) return;
      if (ctx.state === 'suspended') await ctx.resume();
      lastAbs = -Infinity;
      cursor = 0;
      loopIndex = 0;
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setValueAtTime(0.85, ctx.currentTime);
      startTime = ctx.currentTime + 0.08;
      schedule();
      timer = setInterval(schedule, TICK_MS);
    },
    stop() {
      if (timer) clearInterval(timer);
      if (endTimer) clearTimeout(endTimer);
      timer = endTimer = null;
      if (song) out.gain.setTargetAtTime(0, ctx.currentTime, 0.02); // silence already-scheduled notes
      song = null;
    },
    setMix(m) {
      mix = { muted: { ...m.muted }, solo: m.solo };
    },
    setLoop(l) {
      loop = l;
    },
    preview(midi, style) {
      if (ctx.state === 'suspended') void ctx.resume();
      if (!song) {
        // stop() fades the bus to 0; reopen it for a standalone note
        out.gain.cancelScheduledValues(ctx.currentTime);
        out.gain.setValueAtTime(0.85, ctx.currentTime);
      }
      synth.note(midi, ctx.currentTime + 0.005, 0.35, style, 'lead', 0.9);
    },
    position() {
      if (!song) return null;
      const b = (ctx.currentTime - startTime) / spb();
      return b < 0 ? 0 : loop ? b % loopBeats : Math.min(b, loopBeats);
    },
  };
  return api;
}
