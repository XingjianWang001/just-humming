// Small subtractive synths shared by live playback and offline (WAV) rendering.
// Test timbres only — sampled instruments come in P2.
import { midiToFreq } from '../engine/pitch';
import type { DrumType, StyleId, Voice } from '../engine/types';

type Env = 'hold' | 'pluck';
interface Patch {
  wave: OscillatorType;
  cutoff: number;
  gain: number;
  env: Env;
  attack?: number;
  vibrato?: number;
}
const PATCHES: Record<StyleId, Record<'lead' | 'keys' | 'bass', Patch>> = {
  lofi: {
    lead: { wave: 'triangle', cutoff: 2000, gain: 0.2, env: 'hold', vibrato: 4 },
    keys: { wave: 'sine', cutoff: 2400, gain: 0.1, env: 'pluck', attack: 0.01 },
    bass: { wave: 'sine', cutoff: 600, gain: 0.32, env: 'hold' },
  },
  guofeng: {
    lead: { wave: 'sine', cutoff: 3500, gain: 0.22, env: 'hold', attack: 0.04, vibrato: 6 },
    keys: { wave: 'triangle', cutoff: 3000, gain: 0.12, env: 'pluck' },
    bass: { wave: 'sine', cutoff: 500, gain: 0.25, env: 'pluck' },
  },
  chiptune: {
    lead: { wave: 'square', cutoff: 6000, gain: 0.1, env: 'hold' },
    keys: { wave: 'square', cutoff: 4000, gain: 0.04, env: 'hold' },
    bass: { wave: 'triangle', cutoff: 3000, gain: 0.3, env: 'hold' },
  },
  jazz: {
    lead: { wave: 'sawtooth', cutoff: 1600, gain: 0.12, env: 'hold', attack: 0.03, vibrato: 5 },
    keys: { wave: 'triangle', cutoff: 2600, gain: 0.1, env: 'pluck' },
    bass: { wave: 'sine', cutoff: 700, gain: 0.34, env: 'pluck' },
  },
};

/** One scheduled event of any voice. Times in beats. */
export type Ev = { voice: Voice; startBeat: number; velocity: number; midi?: number; durBeats?: number; type?: DrumType };

export interface Synth {
  /** play `e` at context time `t` (seconds); spb = seconds per beat */
  fire(e: Ev, t: number, style: StyleId, spb: number): void;
  note(midi: number, t: number, durSec: number, style: StyleId, voice: 'lead' | 'keys' | 'bass', velocity: number): void;
}

/** Deterministic noise so offline renders are reproducible. */
function noiseBuffer(ctx: BaseAudioContext) {
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < d.length; i++) d[i] = ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  return buf;
}

export function createSynth(ctx: BaseAudioContext, dest: AudioNode): Synth {
  const noise = noiseBuffer(ctx);
  let noiseOffset = 0;

  function tone(t: number, dur: number, freq: number, p: Patch, vel: number) {
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = p.wave;
    o.frequency.value = freq;
    if (p.vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = p.vibrato;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(freq * 0.006, t + Math.min(0.4, dur));
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.2);
    }
    f.type = 'lowpass';
    f.frequency.value = p.cutoff;
    const a = p.attack ?? 0.008;
    const peak = p.gain * vel;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    let end: number;
    if (p.env === 'pluck') {
      end = t + Math.max(dur, 0.25) + 0.4;
      g.gain.setTargetAtTime(0, t + a, Math.max(0.12, dur * 0.45));
    } else {
      end = t + dur + 0.1;
      g.gain.setValueAtTime(peak, Math.max(t + a, t + dur - 0.05));
      g.gain.linearRampToValueAtTime(0, end);
    }
    o.connect(f).connect(g).connect(dest);
    o.start(t);
    o.stop(end + 0.05);
  }

  function noiseHit(t: number, type: BiquadFilterType, freq: number, len: number, gain: number, attack = 0.001) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f).connect(g).connect(dest);
    noiseOffset = (noiseOffset + 0.137) % 0.5;
    src.start(t, noiseOffset);
    src.stop(t + len + 0.02);
  }

  function pitched(t: number, f0: number, f1: number, len: number, gain: number) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.5);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  function drum(t: number, type: DrumType, v: number) {
    switch (type) {
      case 'kick': return pitched(t, 140, 42, 0.3, v);
      case 'tom': return pitched(t, 130, 85, 0.45, v * 0.8);
      case 'block': return pitched(t, 900, 850, 0.06, v * 0.5);
      case 'snare': return noiseHit(t, 'bandpass', 1800, 0.18, v * 0.7);
      case 'hat': return noiseHit(t, 'highpass', 7000, 0.05, v * 0.3);
      case 'ride': return noiseHit(t, 'highpass', 5000, 0.35, v * 0.18);
      case 'brush': return noiseHit(t, 'bandpass', 2500, 0.25, v * 0.35, 0.03);
    }
  }

  return {
    fire(e, t, style, spb) {
      if (e.voice === 'drums') drum(t, e.type!, e.velocity);
      else tone(t, e.durBeats! * spb, midiToFreq(e.midi!), PATCHES[style][e.voice], e.velocity);
    },
    note(midi, t, durSec, style, voice, velocity) {
      tone(t, durSec, midiToFreq(midi), PATCHES[style][voice], velocity);
    },
  };
}

/** Bus: compressor → output gain. Same settings live and offline so renders sound like playback. */
export function createBus(ctx: BaseAudioContext) {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.ratio.value = 4;
  const out = ctx.createGain();
  out.gain.value = 0.85;
  comp.connect(out);
  return { input: comp as AudioNode, out };
}
