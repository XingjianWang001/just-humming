import { detectPitch, downsample, freqToMidi, rms } from '../engine/pitch';
import workletUrl from './capture.worklet.ts?worker&url';

export const MAX_TAKE_SEC = 15;
const SILENCE_STOP_SEC = 2;
const NO_VOICE_GIVE_UP_SEC = 10;
const TICK_MS = 30;
const PAD_SEC = 0.25;

export interface TakeCallbacks {
  onLevel?(level: number): void;
  onPitch?(midi: number | null): void;
  /** first sustained voice detected — start the visible timer */
  onVoiceStart?(): void;
  onElapsed?(sec: number): void;
  /** recorder decided to stop by itself (silence after voice, 15 s cap, or no voice at all) */
  onAutoStop?(reason: 'silence' | 'max' | 'no-voice'): void;
}

export interface Take {
  samples: Float32Array;
  sampleRate: number;
}

export interface Recording {
  /** finish and return the trimmed take (empty if no voice was heard) */
  stop(): Promise<Take>;
  /** release everything and discard audio */
  cancel(): void;
}

const loaded = new WeakMap<AudioContext, Promise<void>>();

export class MicUnavailableError extends Error {
  constructor(readonly reason: 'denied' | 'unsupported', cause?: unknown) {
    super(reason, { cause });
  }
}

/** Free-start recording: no count-in; the take starts at the first voice and ends ~2 s after the last. */
export async function startTake(ctx: AudioContext, cb: TakeCallbacks = {}): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || !ctx.audioWorklet) throw new MicUnavailableError('unsupported');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    throw new MicUnavailableError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unsupported', e);
  }
  if (ctx.state === 'suspended') await ctx.resume();
  if (!loaded.has(ctx)) loaded.set(ctx, ctx.audioWorklet.addModule(workletUrl));
  await loaded.get(ctx);

  const sr = ctx.sampleRate;
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'capture');
  const sink = ctx.createGain();
  sink.gain.value = 0;
  src.connect(node).connect(sink).connect(ctx.destination); // keep the graph pulled

  const chunks: Float32Array[] = [];
  let total = 0;
  const tail = new Float32Array(1024);
  node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
    chunks.push(data);
    total += data.length;
    tail.copyWithin(0, data.length);
    tail.set(data, tail.length - data.length);
  };

  // live voice tracking
  let floor = Infinity;
  let voicedRun = 0;
  let voiceStartSample: number | null = null;
  let lastVoiceSample = 0;
  const startedAt = performance.now();
  let done = false;

  const timer = setInterval(() => {
    const level = rms(tail);
    cb.onLevel?.(Math.min(1, level * 6));
    const elapsed = (performance.now() - startedAt) / 1000;
    if (elapsed < 0.3) floor = Math.min(floor, level); // ambient estimate before people start
    const ds = downsample(tail, sr);
    const p = level > Math.max(0.01, (Number.isFinite(floor) ? floor : 0) * 3) ? detectPitch(ds.samples, ds.sr) : null;
    cb.onPitch?.(p ? Math.round(freqToMidi(p.freq)) : null);

    voicedRun = p ? voicedRun + 1 : 0;
    if (p) lastVoiceSample = total;
    if (voiceStartSample == null && voicedRun >= 3) {
      voiceStartSample = Math.max(0, total - Math.round(sr * (3 * TICK_MS) / 1000));
      cb.onVoiceStart?.();
    }
    if (voiceStartSample == null) {
      if (elapsed > NO_VOICE_GIVE_UP_SEC) auto('no-voice');
      return;
    }
    const sinceVoice = (total - voiceStartSample) / sr;
    cb.onElapsed?.(Math.min(MAX_TAKE_SEC, sinceVoice));
    if (sinceVoice >= MAX_TAKE_SEC) auto('max');
    else if ((total - lastVoiceSample) / sr >= SILENCE_STOP_SEC) auto('silence');
  }, TICK_MS);

  function auto(reason: 'silence' | 'max' | 'no-voice') {
    if (done) return;
    clearInterval(timer);
    cb.onAutoStop?.(reason);
  }

  function release() {
    done = true;
    clearInterval(timer);
    node.port.onmessage = null;
    src.disconnect();
    node.disconnect();
    sink.disconnect();
    stream.getTracks().forEach((t) => t.stop());
  }

  return {
    async stop() {
      release();
      if (voiceStartSample == null) {
        chunks.length = 0;
        return { samples: new Float32Array(0), sampleRate: sr };
      }
      const from = Math.max(0, voiceStartSample - Math.round(PAD_SEC * sr));
      const to = Math.min(total, lastVoiceSample + Math.round(PAD_SEC * sr), from + Math.round((MAX_TAKE_SEC + PAD_SEC) * sr));
      const samples = new Float32Array(Math.max(0, to - from));
      let off = 0;
      for (const c of chunks) {
        const a = Math.max(from - off, 0), b = Math.min(to - off, c.length);
        if (b > a) samples.set(c.subarray(a, b), off + a - from);
        off += c.length;
      }
      chunks.length = 0;
      return { samples, sampleRate: sr };
    },
    cancel() {
      release();
      chunks.length = 0;
    },
  };
}
