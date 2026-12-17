// Offline render of the arrangement to WAV. Built from the final events only — never contains the user's voice.
import type { Song } from '../engine/types';
import { audible, songEvents, type Mix } from './player';
import { createBus, createSynth } from './synth';

const SR = 44100;
const TAIL_SEC = 1.5;
/** −1 dBFS: loud enough to share, headroom left for lossy re-encoding */
export const TARGET_PEAK = 0.89;

/**
 * Make samples safe to quantize: non-finite → 0, then peak-normalize to TARGET_PEAK
 * (up or down, so every style exports at a comparable level and nothing clips).
 * Returns the peak before scaling.
 */
export function normalizePeaks(ch: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < ch.length; i++) {
    if (!Number.isFinite(ch[i])) ch[i] = 0;
    const a = Math.abs(ch[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0) {
    const k = TARGET_PEAK / peak;
    for (let i = 0; i < ch.length; i++) ch[i] *= k;
  }
  return peak;
}

/** 16-bit PCM mono WAV. */
export function encodeWav(ch: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + ch.length * 2);
  const dv = new DataView(bytes.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  dv.setUint32(4, 36 + ch.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  str(36, 'data');
  dv.setUint32(40, ch.length * 2, true);
  for (let i = 0; i < ch.length; i++) {
    const s = Math.max(-1, Math.min(1, ch[i]));
    dv.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return bytes;
}

export interface RenderResult {
  wav: Blob;
  seconds: number;
  /** mix peak before normalization */
  peak: number;
}

export async function renderWav(song: Song, mix: Mix = { muted: {}, solo: null }): Promise<RenderResult> {
  const spb = 60 / song.bpm;
  const seconds = song.bars * song.beatsPerBar * spb + TAIL_SEC;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  const bus = createBus(ctx);
  bus.out.connect(ctx.destination);
  const synth = createSynth(ctx, bus.input);
  const t0 = 0.05;
  for (const e of songEvents(song)) if (audible(mix, e.voice)) synth.fire(e, t0 + e.startBeat * spb, song.style, spb);
  const buf = await ctx.startRendering();
  const ch = buf.getChannelData(0);
  const peak = normalizePeaks(ch);
  return { wav: new Blob([encodeWav(ch, SR) as BlobPart], { type: 'audio/wav' }), seconds, peak };
}
