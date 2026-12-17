// Full-take recognition off the main thread. Audio is transferred in and dropped after use.
import { transcribe } from '../engine/notes';
import type { TimedNote } from '../engine/types';

self.onmessage = (e: MessageEvent<{ samples: Float32Array; sampleRate: number }>) => {
  const notes: TimedNote[] = transcribe(e.data.samples, e.data.sampleRate);
  (self as unknown as Worker).postMessage(notes);
};
