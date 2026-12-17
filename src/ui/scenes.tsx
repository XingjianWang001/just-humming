// Four stage backdrops, one per style. Original pixel rooms on a 160×90 grid; the band stands
// on the floor (y ≥ 62). Solid fills only — light is drawn as stepped lighter shapes, not gradients.
import { memo, type ReactElement } from 'react';
import type { StyleId } from '../engine/types';

type Rect = [x: number, y: number, w: number, h: number, fill: string];
const rects = (list: Rect[], key = '') =>
  list.map(([x, y, w, h, fill], i) => <rect key={key + i} x={x} y={y} width={w} height={h} fill={fill} />);

/** deterministic pseudo-random so scenes are identical on every render */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

/** stepped disc, used for moons, spotlights and rugs */
function disc(cx: number, cy: number, rx: number, ry: number, fill: string, step = 1): Rect[] {
  const out: Rect[] = [];
  for (let y = -ry; y < ry; y += step) {
    const t = (y + step / 2) / ry;
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
    if (half > 0) out.push([cx - half, cy + y, half * 2, step, fill]);
  }
  return out;
}

/* ---------------- Lo-fi：雨夜工作室 ---------------- */
function Lofi() {
  const r = rng(7);
  const rain: Rect[] = [];
  for (let i = 0; i < 46; i++) rain.push([20 + Math.floor(r() * 56), Math.floor(r() * 80) - 40, 1, 3, '#7d8bd6']);
  const lit: Rect[] = [];
  for (let i = 0; i < 18; i++) lit.push([22 + Math.floor(r() * 52), 38 + Math.floor(r() * 8), 1, 1, r() > 0.4 ? '#ffcf6b' : '#ff8aa8']);
  const planks: Rect[] = [];
  for (let y = 66; y < 90; y += 6) planks.push([0, y, 160, 1, '#2f2230']);
  for (let y = 62, o = 0; y < 90; y += 6, o = (o + 23) % 40) for (let x = o; x < 160; x += 40) planks.push([x, y, 1, 6, '#2f2230']);
  return (
    <>
      {rects([
        [0, 0, 160, 62, '#2a2347'],
        // warm lamp pool on the wall, stepped
        [104, 18, 52, 44, '#332b58'],
        [110, 24, 40, 38, '#3b3264'],
        [116, 30, 28, 32, '#443a70'],
        // window
        [16, 6, 64, 46, '#15112a'],
        [19, 9, 58, 40, '#121a3a'],
      ])}
      {rects([
        [22, 34, 8, 15, '#1b2350'], [30, 30, 10, 19, '#19204a'], [40, 37, 7, 12, '#1b2350'],
        [47, 28, 9, 21, '#19204a'], [56, 35, 10, 14, '#1b2350'], [66, 31, 11, 18, '#19204a'],
      ], 'b')}
      {rects(lit, 'l')}
      <clipPath id="lofi-glass"><rect x="19" y="9" width="58" height="40" /></clipPath>
      <g clipPath="url(#lofi-glass)">
        <g className="fx-rain">{rects(rain, 'r')}{rects(rain.map(([x, y, w, h, f]) => [x, y + 80, w, h, f]), 'r2')}</g>
      </g>
      {rects([
        [47, 9, 2, 40, '#15112a'], [19, 28, 58, 2, '#15112a'],
        [14, 50, 68, 3, '#3d3366'], // sill
        // shelf with books and a plant
        [98, 16, 48, 2, '#1a1430'], [100, 8, 4, 8, '#ef8a5f'], [104, 10, 3, 6, '#4fd1a5'], [107, 7, 4, 9, '#a98bff'],
        [112, 11, 6, 5, '#ffd23f'], [134, 11, 8, 5, '#7a4a3a'], [135, 6, 2, 5, '#3fa38a'], [138, 4, 3, 7, '#3fa38a'], [141, 7, 2, 4, '#2f8a73'],
        // desk lamp
        [146, 22, 10, 4, '#1a1430'], [148, 26, 6, 2, '#ffd98a'], [150, 26, 2, 30, '#1a1430'], [146, 56, 10, 2, '#1a1430'],
        // poster
        [88, 26, 12, 16, '#1a1430'], [89, 27, 10, 14, '#6b3a5a'], [91, 30, 6, 6, '#ffcf6b'],
        // floor
        [0, 62, 160, 28, '#3b2b3a'],
        [0, 62, 160, 1, '#4a3848'],
      ], 'f')}
      {rects(planks, 'p')}
      {rects(disc(80, 78, 62, 10, '#4a2d48', 2), 'rug')}
      {rects(disc(80, 78, 56, 8, '#5a3656', 2), 'rug2')}
    </>
  );
}

/* ---------------- 国风：月下水榭 ---------------- */
function Guofeng() {
  const r = rng(11);
  const stars: Rect[] = [];
  for (let i = 0; i < 22; i++) stars.push([Math.floor(r() * 160), 8 + Math.floor(r() * 30), 1, 1, '#9fc3d8']);
  const ripples: Rect[] = [];
  for (let i = 0; i < 16; i++) ripples.push([Math.floor(r() * 150), 49 + Math.floor(r() * 12), 4 + Math.floor(r() * 8), 1, '#2c5a78']);
  const deck: Rect[] = [];
  for (let x = 0; x < 160; x += 8) deck.push([x, 64, 1, 26, '#4a2f22']);
  const rail: Rect[] = [];
  for (let x = 10; x < 150; x += 10) rail.push([x, 55, 2, 9, '#7a2e2a']);
  return (
    <>
      {rects([[0, 0, 160, 62, '#0f2236'], [0, 26, 160, 22, '#12293f']])}
      {rects(stars, 's')}
      {rects(disc(118, 22, 11, 11, '#f4ecc6'), 'm')}
      {rects([[121, 17, 3, 2, '#d9cf9f'], [113, 25, 4, 2, '#d9cf9f'], [119, 28, 2, 2, '#d9cf9f']], 'mc')}
      {rects([[92, 18, 18, 1, '#2a4a62'], [96, 19, 22, 1, '#2a4a62'], [130, 26, 16, 1, '#2a4a62']], 'cl')}
      {/* mountains, far then near */}
      {rects([[0, 38, 40, 10, '#1a3a52'], [8, 34, 22, 4, '#1a3a52'], [14, 31, 10, 3, '#1a3a52'], [40, 40, 50, 8, '#1a3a52'], [52, 36, 24, 4, '#1a3a52'],
        [96, 39, 64, 9, '#1a3a52'], [110, 35, 30, 4, '#1a3a52']], 'mt')}
      {rects([[0, 43, 60, 5, '#163249'], [70, 44, 50, 4, '#163249'], [124, 42, 36, 6, '#163249']], 'mt2')}
      {/* water with moon path */}
      {rects([[0, 48, 160, 14, '#0f2a40']], 'w')}
      <g className="fx-shimmer">
        {rects(ripples, 'rp')}
        {rects([[112, 50, 12, 1, '#f4ecc6'], [114, 53, 8, 1, '#d9cf9f'], [110, 56, 14, 1, '#f4ecc6'], [115, 59, 6, 1, '#d9cf9f']], 'mp')}
      </g>
      {/* pavilion: eave beam with upturned corners, pillars, lanterns */}
      {rects([
        [0, 0, 160, 5, '#0b1622'], [0, 5, 160, 2, '#b8433a'],
        [0, 7, 10, 2, '#0b1622'], [150, 7, 10, 2, '#0b1622'], [0, 9, 5, 2, '#0b1622'], [155, 9, 5, 2, '#0b1622'],
        [4, 7, 5, 57, '#0b1622'], [151, 7, 5, 57, '#0b1622'], [5, 7, 1, 57, '#1c2a38'], [152, 7, 1, 57, '#1c2a38'],
      ], 'pv')}
      <g className="fx-sway" style={{ transformOrigin: '30px 7px' }}>
        {rects([[30, 7, 1, 5, '#0b1622'], [26, 12, 9, 2, '#0b1622'], [25, 14, 11, 8, '#e04a3c'], [27, 15, 3, 6, '#ff7a5c'], [26, 22, 9, 2, '#0b1622'], [30, 24, 1, 4, '#ffd23f']], 'ln1')}
      </g>
      <g className="fx-sway fx-sway--late" style={{ transformOrigin: '130px 7px' }}>
        {rects([[130, 7, 1, 5, '#0b1622'], [126, 12, 9, 2, '#0b1622'], [125, 14, 11, 8, '#e04a3c'], [127, 15, 3, 6, '#ff7a5c'], [126, 22, 9, 2, '#0b1622'], [130, 24, 1, 4, '#ffd23f']], 'ln2')}
      </g>
      {/* railing and deck */}
      {rects([[0, 54, 160, 2, '#7a2e2a']], 'rt')}
      {rects(rail, 'ra')}
      {rects([[0, 62, 160, 28, '#5a3b2a'], [0, 62, 160, 2, '#6e4a34']], 'dk')}
      {rects(deck, 'dl')}
      {rects(disc(80, 80, 58, 8, '#654431', 2), 'mat')}
    </>
  );
}

/* ---------------- 8-bit：街机厅 ---------------- */
function Chiptune() {
  const r = rng(3);
  const stars: Rect[] = [];
  for (let i = 0; i < 26; i++) stars.push([Math.floor(r() * 160), Math.floor(r() * 40), 1, 1, r() > 0.5 ? '#36e2d6' : '#ff3fa4']);
  // perspective floor grid toward a vanishing point at (80, 50)
  const grid: ReactElement[] = [];
  [63, 65, 68, 72, 77, 83, 90].forEach((y, i) => grid.push(<rect key={'h' + i} x={0} y={y} width={160} height={1} fill="#ff3fa4" />));
  for (let i = -8; i <= 8; i++) {
    const x2 = 80 + i * 20;
    grid.push(<line key={'v' + i} x1={80 + i * 4} y1={62} x2={x2} y2={90} stroke="#ff3fa4" strokeWidth={1} />);
  }
  const cabinet = (x: number, flip: boolean, k: string) => {
    const side = flip ? x : x + 20;
    return rects([
      [x, 14, 24, 48, '#2b1f5c'], [side, 14, 4, 48, '#3c2d7a'],
      [x + 2, 14, 20, 7, '#ff3fa4'], [x + 4, 16, 16, 3, '#ffd6ec'],
      [x + 3, 24, 18, 15, '#0d0820'], [x + 5, 26, 14, 11, '#36e2d6'],
      [x + 5, 28, 14, 1, '#20a8a0'], [x + 5, 31, 14, 1, '#20a8a0'], [x + 5, 34, 14, 1, '#20a8a0'],
      [x + 2, 42, 20, 4, '#4a3a8a'], [x + 6, 43, 2, 2, '#ffd23f'], [x + 14, 43, 2, 2, '#ff3fa4'], [x + 17, 43, 2, 2, '#36e2d6'],
    ], k);
  };
  return (
    <>
      {rects([[0, 0, 160, 62, '#0d0820'], [0, 40, 160, 22, '#140b2e']])}
      <g className="fx-twinkle">{rects(stars, 's')}</g>
      {/* neon sign: a square wave */}
      <g className="fx-neon">
        {rects([
          [50, 8, 60, 22, '#ff3fa4'], [52, 10, 56, 18, '#0d0820'],
          [56, 22, 8, 2, '#36e2d6'], [64, 14, 2, 10, '#36e2d6'], [64, 14, 12, 2, '#36e2d6'], [74, 14, 2, 10, '#36e2d6'],
          [74, 22, 12, 2, '#36e2d6'], [84, 14, 2, 10, '#36e2d6'], [84, 14, 12, 2, '#36e2d6'], [94, 14, 2, 10, '#36e2d6'], [94, 22, 10, 2, '#36e2d6'],
        ], 'n')}
      </g>
      {cabinet(4, false, 'c1')}
      {cabinet(132, true, 'c2')}
      {rects([[0, 62, 160, 28, '#140b2e']], 'fl')}
      <g shapeRendering="crispEdges">{grid}</g>
      {rects([[0, 62, 160, 1, '#ff7cc4']], 'hz')}
    </>
  );
}

/* ---------------- 爵士：俱乐部 ---------------- */
function Jazz() {
  const bricks: Rect[] = [];
  for (let y = 0, row = 0; y < 62; y += 4, row++) {
    bricks.push([0, y + 3, 160, 1, '#3a1a1f']);
    for (let x = row % 2 ? -4 : 0; x < 160; x += 8) bricks.push([x + 7, y, 1, 3, '#3a1a1f']);
  }
  const bulbs: Rect[] = [];
  for (let x = 30; x <= 130; x += 10) bulbs.push([x, 4 + Math.round(3 * Math.sin((x - 30) / 32)), 2, 2, '#ffd98a']);
  const folds = (x0: number, w: number, k: string) => {
    const out: Rect[] = [[x0, 0, w, 62, '#8e1f2f']];
    for (let x = x0 + 3; x < x0 + w; x += 6) out.push([x, 0, 2, 62, '#6d1623'], [x - 2, 0, 1, 62, '#b02a3c']);
    return rects(out, k);
  };
  return (
    <>
      {rects([[0, 0, 160, 62, '#4a2328']])}
      {rects(bricks, 'br')}
      {/* spotlight beam, stepped */}
      {rects([[64, 0, 32, 62, '#5a3036'], [58, 20, 44, 42, '#5a3036'], [52, 40, 56, 22, '#5a3036'], [70, 0, 20, 62, '#663a3e']], 'sp')}
      {rects(bulbs, 'bl')}
      {/* neon sign */}
      <g className="fx-neon fx-neon--slow">
        {rects([[60, 12, 40, 14, '#ffb547'], [62, 14, 36, 10, '#2a1418']], 'ns')}
        <text x="80" y="23" textAnchor="middle" fontFamily="'Press Start 2P', monospace" fontSize="7" fill="#ffb547">JAZZ</text>
      </g>
      {folds(0, 22, 'cl')}
      {folds(138, 22, 'cr')}
      {rects([[0, 0, 160, 4, '#6d1623'], [0, 4, 160, 1, '#2a1014']], 'vl')}
      {rects([[0, 62, 160, 28, '#3a2420'], [0, 62, 160, 2, '#5a382e']], 'fl')}
      {rects(disc(80, 76, 54, 10, '#4e3228', 2), 'pool')}
      {rects(disc(80, 76, 40, 7, '#5c3c2e', 2), 'pool2')}
    </>
  );
}

const SCENES: Record<StyleId, () => ReactElement> = { lofi: Lofi, guofeng: Guofeng, chiptune: Chiptune, jazz: Jazz };

export const Scene = memo(function Scene({ style }: { style: StyleId }) {
  const S = SCENES[style];
  return (
    <svg className="scene" viewBox="0 0 160 90" preserveAspectRatio="xMidYMax slice" shapeRendering="crispEdges" aria-hidden="true">
      <S />
    </svg>
  );
});
