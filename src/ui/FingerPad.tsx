// Finger input: press, slide and release on a pentatonic row (always sounds fine together).
// Keys are labelled in 简谱; their accessible names are note names (C4…E5).
import { useRef, useState } from 'react';
import { session } from '../app/useSession';
import { midiName } from '../engine/pitch';
import type { TimedNote } from '../engine/types';

const KEYS: { midi: number; num: string; high: boolean }[] = [
  { midi: 60, num: '1', high: false },
  { midi: 62, num: '2', high: false },
  { midi: 64, num: '3', high: false },
  { midi: 67, num: '5', high: false },
  { midi: 69, num: '6', high: false },
  { midi: 72, num: '1', high: true },
  { midi: 74, num: '2', high: true },
  { midi: 76, num: '3', high: true },
];

export function FingerPad({ onDone, onCancel }: { onDone: (n: TimedNote[]) => void; onCancel: () => void }) {
  const notes = useRef<TimedNote[]>([]);
  const cur = useRef<TimedNote | null>(null);
  const [down, setDown] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const now = () => performance.now() / 1000;

  const press = (midi: number) => {
    session.previewNote(midi);
    if (cur.current) cur.current.end = now();
    cur.current = { midi, start: now(), end: now() };
    notes.current.push(cur.current);
    setDown(midi);
    setCount(notes.current.length);
  };
  const release = () => {
    if (cur.current) cur.current.end = now();
    cur.current = null;
    setDown(null);
  };

  return (
    <div className="pad">
      <p className="pad__hint">按住、滑动、松开，弹一句就行{count > 0 && <span className="pad__count"> · 已弹 {count} 个音</span>}</p>
      <div className="pad__keys" onPointerUp={release} onPointerLeave={release} onPointerCancel={release}>
        {KEYS.map((k) => (
          <button
            key={k.midi}
            type="button"
            className="pad__key"
            data-down={down === k.midi ? '' : undefined}
            aria-label={midiName(k.midi)}
            onPointerDown={(e) => {
              (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
              press(k.midi);
            }}
            onPointerEnter={(e) => e.buttons && press(k.midi)}
          >
            {k.high && <i className="pad__dot" aria-hidden="true" />}
            {k.num}
          </button>
        ))}
      </div>
      <div className="pad__actions">
        <button type="button" className="btn btn--primary" disabled={count === 0} onClick={() => { release(); onDone(notes.current.splice(0)); }}>
          弹好了
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => { release(); notes.current = []; onCancel(); }}>
          收起
        </button>
      </div>
    </div>
  );
}
