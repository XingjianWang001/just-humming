// YIN fundamental-frequency estimation (de Cheveigné & Kawahara, 2002).

export const freqToMidi = (f: number) => 69 + 12 * Math.log2(f / 440);
export const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const mod12 = (n: number) => ((n % 12) + 12) % 12;

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const pcName = (pc: number) => NAMES[mod12(pc)];
export const midiName = (m: number) => pcName(m) + (Math.floor(m / 12) - 1);

export interface PitchOptions {
  minFreq?: number;
  maxFreq?: number;
  threshold?: number;
}

export function detectPitch(
  buf: Float32Array,
  sr: number,
  { minFreq = 70, maxFreq = 1100, threshold = 0.15 }: PitchOptions = {},
): { freq: number; clarity: number } | null {
  const maxTau = Math.min(Math.floor(sr / minFreq), Math.floor(buf.length / 2));
  const minTau = Math.max(2, Math.floor(sr / maxFreq));
  const w = buf.length - maxTau;
  const d = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let s = 0;
    for (let i = 0; i < w; i++) {
      const x = buf[i] - buf[i + tau];
      s += x * x;
    }
    d[tau] = s;
  }
  // cumulative mean normalized difference
  const c = new Float32Array(maxTau + 1);
  c[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += d[tau];
    c[tau] = running === 0 ? 1 : (d[tau] * tau) / running;
  }
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) {
    if (c[t] < threshold) {
      while (t + 1 <= maxTau && c[t + 1] < c[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  let est = tau;
  if (tau > 1 && tau < maxTau) {
    const a = c[tau - 1], b = c[tau], e = c[tau + 1];
    const den = a + e - 2 * b;
    if (den !== 0) est = tau + (a - e) / (2 * den);
  }
  return { freq: sr / est, clarity: 1 - c[tau] };
}

export function rms(buf: Float32Array): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

/** Box-filter downsample to roughly 16 kHz to keep YIN cheap. */
export function downsample(samples: Float32Array, sr: number, target = 16000) {
  const factor = Math.max(1, Math.floor(sr / target));
  if (factor === 1) return { samples, sr };
  const out = new Float32Array(Math.floor(samples.length / factor));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let k = 0; k < factor; k++) s += samples[i * factor + k];
    out[i] = s / factor;
  }
  return { samples: out, sr: sr / factor };
}
