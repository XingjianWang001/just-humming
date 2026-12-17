// Pixel-art helper: author sprites as character grids, render as crisp SVG paths
// (horizontal runs merged per colour, so a 12×12 sprite is a handful of <path>s).
import { memo } from 'react';

export type Palette = Record<string, string>;

export interface PixelArtProps {
  rows: readonly string[];
  palette: Palette;
  /** CSS px per art pixel; keep it an integer so edges stay sharp */
  scale?: number;
  className?: string;
}

function toPaths(rows: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      if (c === '.') { x++; continue; }
      let w = 1;
      while (row[x + w] === c) w++;
      out.set(c, (out.get(c) ?? '') + `M${x} ${y}h${w}v1h-${w}z`);
      x += w;
    }
  });
  return out;
}

export const PixelArt = memo(function PixelArt({ rows, palette, scale = 4, className }: PixelArtProps) {
  const w = rows[0]?.length ?? 0;
  const h = rows.length;
  const paths = toPaths(rows);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${h}`}
      width={w * scale}
      height={h * scale}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {[...paths].map(([c, d]) => (
        <path key={c} d={d} fill={palette[c] ?? 'currentColor'} />
      ))}
    </svg>
  );
});
