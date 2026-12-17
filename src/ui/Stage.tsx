// The band room: scene backdrop for the current style + four seats. Tapping a seat solos it.
// Seats bounce on session.onHit and sit out until their section starts (statement → build → full).
import { useEffect, useRef } from 'react';
import { session } from '../app/useSession';
import { BAND, VOICES, type Song, type StyleId, type Voice } from '../engine/types';
import { PixelArt } from './pixel';
import { Scene } from './scenes';
import { SPRITES, seatPalette } from './sprites';

interface Props {
  style: StyleId;
  song: Song | null;
  solo: Voice | null;
  muted: Partial<Record<Voice, boolean>>;
}

const ROLE: Record<Voice, string> = { lead: '主奏', keys: '键盘', bass: '贝斯', drums: '鼓' };
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function Stage({ style, song, solo, muted }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const spriteRefs = useRef<Partial<Record<Voice, HTMLSpanElement | null>>>({});
  const songRef = useRef(song);
  songRef.current = song;

  // bounce on every hit (throttled per seat so drums don't blur into a vibration)
  useEffect(() => {
    const last: Partial<Record<Voice, number>> = {};
    session.onHit = (v) => {
      const el = spriteRefs.current[v];
      const now = performance.now();
      if (!el || reducedMotion() || now - (last[v] ?? 0) < 110) return;
      last[v] = now;
      el.animate([{ translate: '0 0' }, { translate: '0 -6px' }, { translate: '0 0' }], { duration: 180, easing: 'steps(3, end)' });
    };
    return () => { session.onHit = null; };
  }, []);

  // which section is playing → data-section on the stage (no React re-render per frame)
  useEffect(() => {
    let raf = 0;
    let cur = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const pos = session.position();
      const s = songRef.current;
      let name = 'all';
      if (pos != null && s) name = s.sections.find((x) => pos >= x.startBeat && pos < x.endBeat)?.name ?? 'all';
      if (name !== cur && stageRef.current) { cur = name; stageRef.current.dataset.section = name; }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="stage" ref={stageRef} data-section="all">
      <Scene style={style} />
      <div className="band" role="group" aria-label="乐队，点乐手可以单独听">
        {VOICES.map((v) => (
          <button
            key={v}
            type="button"
            className={`seat seat--${v}`}
            aria-pressed={solo === v}
            data-muted={muted[v] ? '' : undefined}
            data-dim={solo && solo !== v ? '' : undefined}
            disabled={!song}
            onClick={() => session.toggleSolo(v)}
          >
            <span className="seat__sprite" ref={(el) => { spriteRefs.current[v] = el; }}>
              <PixelArt rows={SPRITES[v]} palette={seatPalette(v)} scale={3} />
            </span>
            <span className="seat__tag">
              <b>{BAND[v].member}</b>
              <small>{ROLE[v]}</small>
            </span>
            {solo === v && <span className="seat__badge">独听</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
