// Test helper: synthesize hum-like audio with known ground truth.
import { midiToFreq } from '../src/engine/pitch';

export const SR = 44100;

export function synth(
  seq: { midi: number | null; sec: number }[],
  { detuneCents = 0, noise = 0.003, sr = SR }: { detuneCents?: number; noise?: number; sr?: number } = {},
): Float32Array {
  const total = seq.reduce((s, n) => s + n.sec, 0);
  const out = new Float32Array(Math.ceil(total * sr));
  let i = 0, phase = 0, seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const n of seq) {
    const len = Math.round(n.sec * sr);
    const f = n.midi == null ? 0 : midiToFreq(n.midi + detuneCents / 100);
    for (let k = 0; k < len; k++, i++) {
      const env = Math.min(1, k / 400, (len - k) / 400);
      phase += (2 * Math.PI * f) / sr;
      const tone = f ? 0.4 * Math.sin(phase) + 0.15 * Math.sin(2 * phase) + 0.07 * Math.sin(3 * phase) : 0;
      out[i] = tone * env + noise * rand();
    }
  }
  return out;
}
