// Decorative staff: note heads show the melody's rise and fall, light up as the lead plays them.
// No clef, bar lines, accidentals or true pitch positions (by design, see README).
// While recording it draws a live trail of the hum instead.
import { useEffect, useRef } from 'react';
import { session } from '../app/useSession';
import type { Phase } from '../app/session';
import type { StaffGlyph } from '../engine/types';

interface Props {
  glyphs: StaffGlyph[];
  totalBeats: number;
  phase: Phase;
  livePitch: number | null;
  elapsedSec: number;
  maxSec: number;
}

const HEAD = ['.###.', '#####', '#####', '.###.'];
const HEAD_SMALL = ['.#.', '###', '.#.'];

export function Staff(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  const trail = useRef<{ t: number; midi: number }[]>([]);

  useEffect(() => {
    let raf = 0;
    let colors = { line: '#000', note: '#000', lit: '#000', now: '#000', trail: '#000', bg: '#000' };
    let colorsAt = -1;
    let lastKey = '';

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const c = ref.current;
      if (!c) return;
      const { glyphs, totalBeats, phase, livePitch, elapsedSec, maxSec } = live.current;

      // live trail bookkeeping
      if (phase === 'listening' || phase === 'requesting') trail.current = [];
      if (phase === 'recording' && livePitch != null) {
        const last = trail.current[trail.current.length - 1];
        if (!last || elapsedSec - last.t > 0.03) trail.current.push({ t: elapsedSec, midi: livePitch });
      }

      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(c.clientWidth * dpr);
      const h = Math.round(c.clientHeight * dpr);
      if (!w || !h) return;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; lastKey = ''; }

      if (now - colorsAt > 400) {
        const cs = getComputedStyle(c);
        const v = (n: string) => cs.getPropertyValue(n).trim() || '#888';
        const next = { line: v('--staff-line'), note: v('--staff-note'), lit: v('--staff-lit'), now: v('--staff-now'), trail: v('--staff-trail'), bg: v('--staff-bg') };
        if (JSON.stringify(next) !== JSON.stringify(colors)) lastKey = '';
        colors = next;
        colorsAt = now;
      }

      const pos = session.position();
      const showTrail = phase === 'recording' || phase === 'analyzing' || (phase === 'listening' && trail.current.length > 0);
      const key = `${pos?.toFixed(3)}|${showTrail ? trail.current.length : glyphs.length}|${phase}`;
      if (key === lastKey) return;
      lastKey = key;

      const g = c.getContext('2d')!;
      g.clearRect(0, 0, w, h);
      const p = Math.max(1, Math.round(2 * dpr)); // one art pixel
      const snap = (v: number) => Math.round(v / p) * p;

      // five lines centred vertically
      const gap = Math.max(4 * p, snap((h - 10 * p) / 6));
      const top = snap((h - gap * 4) / 2);
      g.fillStyle = colors.line;
      for (let i = 0; i < 5; i++) g.fillRect(0, top + i * gap, w, p);
      const bottom = top + gap * 4;
      // height 0..1 spans one step below the bottom line to one step above the top line
      const yOf = (t: number) => snap(bottom + gap * 0.5 - t * (gap * 5));
      const padX = 8 * p;

      const sprite = (rows: string[], x: number, y: number, color: string) => {
        g.fillStyle = color;
        const ox = x - Math.floor(rows[0].length / 2) * p;
        const oy = y - Math.floor(rows.length / 2) * p;
        rows.forEach((r, ry) => {
          for (let rx = 0; rx < r.length; rx++) if (r[rx] === '#') g.fillRect(ox + rx * p, oy + ry * p, p, p);
        });
      };

      if (showTrail) {
        const pts = trail.current;
        if (!pts.length) return;
        let lo = Infinity, hi = -Infinity;
        for (const q of pts) { lo = Math.min(lo, q.midi); hi = Math.max(hi, q.midi); }
        lo -= 2; hi += 2;
        const span = Math.max(8, hi - lo);
        g.fillStyle = colors.trail;
        for (const q of pts) {
          const x = snap(padX + (q.t / maxSec) * (w - padX * 2));
          g.fillRect(x, yOf((q.midi - lo) / span), p * 2, p * 2);
        }
        return;
      }

      if (!glyphs.length) return;
      // scrolling window: about 22 CSS px per beat, follow the playhead
      const pxPerBeat = 22 * dpr;
      const visible = Math.max(4, (w - padX * 2) / pxPerBeat);
      const span = Math.max(1, totalBeats);
      const fits = span <= visible;
      const view = fits ? span : visible;
      const start = fits || pos == null ? 0 : Math.min(span - view, Math.max(0, pos - view * 0.3));
      const ppb = (w - padX * 2) / view;
      const small = ppb < 12 * dpr;
      const xOf = (beat: number) => snap(padX + (beat - start) * ppb);

      let current = -1;
      if (pos != null) for (let i = 0; i < glyphs.length; i++) if (glyphs[i].startBeat <= pos) current = i;

      glyphs.forEach((gl, i) => {
        if (gl.startBeat < start - 1 || gl.startBeat > start + view + 1) return;
        const x = xOf(gl.startBeat);
        const isNow = i === current;
        const y = yOf(gl.height) - (isNow ? p : 0);
        const color = isNow ? colors.now : pos != null && i < current ? colors.lit : colors.note;
        sprite(small ? HEAD_SMALL : HEAD, x, y, color);
        if (!small) {
          // hollow head for long notes
          if (gl.durBeats >= 2) { g.fillStyle = colors.bg; g.fillRect(x - p, y - p, p * 3, p * 2); }
          // stem: up on the right for low notes, down on the left for high ones
          g.fillStyle = color;
          if (gl.height < 0.5) g.fillRect(x + 2 * p, y - 8 * p, p, 7 * p);
          else g.fillRect(x - 2 * p, y + p, p, 7 * p);
        }
      });

      if (pos != null) {
        // playhead: a small pixel arrow above the staff
        const x = xOf(pos);
        g.fillStyle = colors.now;
        g.fillRect(x - p, top - 4 * p, p * 3, p);
        g.fillRect(x, top - 3 * p, p, p);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const empty = !props.glyphs.length && !['recording', 'analyzing'].includes(props.phase);
  return (
    <div className="staff">
      <canvas ref={ref} className="staff__canvas" aria-label="旋律走向（装饰性五线谱）" role="img" />
      {empty && <p className="staff__empty">你哼的旋律会出现在这里</p>}
    </div>
  );
}
