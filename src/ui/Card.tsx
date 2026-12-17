// Share card: the current room + band, the persona, the hummed contour and the music facts,
// drawn on a 960×1400 canvas. Saved as PNG on the device only — never shared automatically.
import { useEffect, useRef, useState } from 'react';
import { session } from '../app/useSession';
import type { CardData } from '../engine/card';
import { VOICES } from '../engine/types';
import { MOODS, STYLES } from './labels';
import { SPRITES, seatPalette } from './sprites';

const W = 960, H = 1400, S = 6; // S = CSS px per art pixel for the scene and sprites
const INK = '#0b0818', PANEL = '#221b3d', PANEL2 = '#2e2652', TEXT = '#f2eefc', MUTED = '#b6acd9';
const CJK = "'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans SC',sans-serif";
const PX = "'Press Start 2P',monospace";

interface SceneText { x: number; y: number; size: number; fill: string; text: string }

/** Rasterize the live scene. <text> is pulled out and redrawn by the canvas, because an SVG
 *  loaded as an image can't use the page's pixel font. */
function sceneImage(): Promise<{ img: HTMLImageElement; texts: SceneText[] } | null> {
  const svg = document.querySelector<SVGSVGElement>('.stage .scene');
  if (!svg) return Promise.resolve(null);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const texts: SceneText[] = [...clone.querySelectorAll('text')].map((t) => {
    const out = { x: +(t.getAttribute('x') ?? 0), y: +(t.getAttribute('y') ?? 0), size: +(t.getAttribute('font-size') ?? 7), fill: t.getAttribute('fill') ?? '#fff', text: t.textContent ?? '' };
    t.remove();
    return out;
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(W));
  clone.setAttribute('height', String((W * 90) / 160));
  clone.setAttribute('preserveAspectRatio', 'none');
  const url = URL.createObjectURL(new Blob([clone.outerHTML], { type: 'image/svg+xml' }));
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res({ img, texts }); };
    img.onerror = () => { URL.revokeObjectURL(url); res(null); };
    img.src = url;
  });
}

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (g.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; } else line += ch;
  }
  if (line) lines.push(line);
  return lines;
}

function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, top?: string) {
  g.fillStyle = INK;
  g.fillRect(x, y, w, h + 12); // drop
  g.fillRect(x, y, w, h);
  g.fillStyle = fill;
  g.fillRect(x + 6, y + 6, w - 12, h - 12);
  if (top) { g.fillStyle = top; g.fillRect(x + 6, y + 6, w - 12, 6); }
}

async function draw(c: HTMLCanvasElement, d: CardData) {
  await document.fonts?.load(`24px ${PX}`).catch(() => undefined);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const accent = STYLES[d.style].accent;
  const sceneH = (W * 90) / 160;

  g.fillStyle = '#120e22';
  g.fillRect(0, 0, W, H);

  // room + band
  const scene = await sceneImage();
  if (scene) {
    g.drawImage(scene.img, 0, 0, W, sceneH);
    const k = W / 160;
    g.textAlign = 'center';
    for (const t of scene.texts) {
      g.fillStyle = t.fill;
      g.font = `${Math.round(t.size * k)}px ${PX}`;
      g.fillText(t.text, t.x * k, t.y * k);
    }
    g.textAlign = 'left';
  }
  VOICES.forEach((v, i) => {
    const rows = SPRITES[v];
    const pal = seatPalette(v);
    const ox = (i * 40 + 12) * S, oy = 64 * S;
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(ox + 2 * S, oy + 15 * S, 12 * S, S);
    rows.forEach((r, y) => {
      for (let x = 0; x < r.length; x++) {
        if (r[x] === '.') continue;
        g.fillStyle = pal[r[x]] ?? INK;
        g.fillRect(ox + x * S, oy + y * S, S, S);
      }
    });
  });
  g.fillStyle = INK;
  g.fillRect(0, sceneH, W, 6);

  // panel
  g.fillStyle = PANEL;
  g.fillRect(0, sceneH + 6, W, H - sceneH - 6);
  g.textBaseline = 'alphabetic';

  let y = sceneH + 86;
  g.fillStyle = TEXT;
  g.font = `900 54px ${CJK}`;
  g.fillText(`「${d.title}」`, 44, y);
  y += 50;
  g.fillStyle = MUTED;
  g.font = `600 28px ${CJK}`;
  g.fillText(`${STYLES[d.style].name} · ${STYLES[d.style].place} · ${MOODS[d.mood].name}`, 60, y);

  // persona
  y += 36;
  const blurbFont = `500 30px ${CJK}`;
  g.font = blurbFont;
  const blurb = wrap(g, d.persona.blurb, W - 180);
  const boxH = 168 + blurb.length * 42;
  box(g, 60, y, W - 120, boxH, PANEL2, accent);
  g.fillStyle = MUTED;
  g.font = `700 26px ${CJK}`;
  g.fillText('听完这句，乐队觉得你是', 96, y + 60);
  g.fillStyle = accent;
  g.font = `900 60px ${CJK}`;
  g.fillText(d.persona.name, 96, y + 128);
  g.fillStyle = TEXT;
  g.font = blurbFont;
  blurb.forEach((l, i) => g.fillText(l, 96, y + 176 + i * 42));
  y += boxH + 40;

  // hummed contour on a little staff
  const staffH = 150;
  g.fillStyle = INK;
  g.fillRect(60, y, W - 120, staffH);
  g.fillStyle = '#1a1530';
  g.fillRect(66, y + 6, W - 132, staffH - 12);
  const gap = 22, top = y + (staffH - gap * 4) / 2;
  g.fillStyle = '#3d3566';
  for (let i = 0; i < 5; i++) g.fillRect(66, top + i * gap, W - 132, 3);
  const span = Math.max(1, ...d.contour.map((n) => n.startBeat + n.durBeats));
  const p = 4;
  for (const n of d.contour) {
    const x = Math.round((90 + (n.startBeat / span) * (W - 220)) / p) * p;
    const cy = Math.round((top + gap * 4 + gap * 0.5 - n.height * gap * 5) / p) * p;
    g.fillStyle = accent;
    ['.###.', '#####', '#####', '.###.'].forEach((r, ry) => {
      for (let rx = 0; rx < 5; rx++) if (r[rx] === '#') g.fillRect(x + (rx - 2) * p, cy + (ry - 2) * p, p, p);
    });
    if (n.height < 0.5) g.fillRect(x + 2 * p, cy - 9 * p, p, 8 * p);
    else g.fillRect(x - 2 * p, cy + p, p, 8 * p);
  }
  g.fillStyle = MUTED;
  g.font = `600 22px ${CJK}`;
  g.fillText('你哼的那一句', 80, y + 34);
  y += staffH + 40;

  // facts
  const chips: [string, string][] = [
    ['调', d.key],
    [d.bpmMeasured ? '你的速度' : '编曲速度', `${d.bpm} BPM`],
    ['时长', `${Math.round(d.seconds)} 秒`],
  ];
  let x = 60;
  for (const [label, value] of chips) {
    g.font = `600 24px ${CJK}`;
    const lw = g.measureText(label).width;
    g.font = `900 30px ${CJK}`;
    const vw = g.measureText(value).width;
    const w = lw + vw + 64;
    if (x + w > W - 60) { x = 60; y += 90; }
    box(g, x, y, w, 70, PANEL2);
    g.fillStyle = MUTED;
    g.font = `600 24px ${CJK}`;
    g.fillText(label, x + 22, y + 46);
    g.fillStyle = TEXT;
    g.font = `900 30px ${CJK}`;
    g.fillText(value, x + 42 + lw, y + 47);
    x += w + 16;
  }
  y += 124;
  if (d.traits.length) {
    g.fillStyle = MUTED;
    g.font = `500 26px ${CJK}`;
    g.fillText(d.traits.join(' · '), 60, y);
  }

  // footer
  g.fillStyle = INK;
  g.fillRect(0, H - 96, W, 96);
  g.font = `900 34px ${CJK}`;
  g.fillStyle = '#c9446a';
  g.fillText('我随便哼的', 63, H - 37);
  g.fillStyle = TEXT;
  g.fillText('我随便哼的', 60, H - 40);
  g.fillStyle = MUTED;
  g.font = `500 22px ${CJK}`;
  g.textAlign = 'right';
  g.fillText('原声只在本机处理，不保存、不上传', W - 60, H - 40);
  g.textAlign = 'left';
}

export function CardPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [data] = useState(() => session.cardData());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!data || !ref.current) return;
    let live = true;
    void draw(ref.current, data).then(() => live && setReady(true));
    return () => { live = false; };
  }, [data]);

  const save = () => {
    ref.current?.toBlob((blob) => {
      if (!blob || !data) return;
      const name = `我随便哼的-${data.title.replace(/[\\/:*?"<>|]/g, '')}.png`;
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  };

  return (
    <div className="card">
      <div className="works__head">
        <p className="works__title">分享卡片</p>
        <button type="button" className="btn btn--small btn--ghost" onClick={onClose}>收起</button>
      </div>
      {data ? (
        <>
          <canvas ref={ref} className="card__canvas" width={W} height={H} role="img" aria-label={`分享卡片：${data.title}，${data.persona.name}`} />
          <button type="button" className="btn btn--teal" disabled={!ready} onClick={save}>
            <i className="ico ico--down" aria-hidden="true" />保存图片
          </button>
          <p className="works__note">图片只存到你的设备上，不会自动发出去。</p>
        </>
      ) : (
        <p className="works__empty">先哼一首，才能做卡片。</p>
      )}
    </div>
  );
}
