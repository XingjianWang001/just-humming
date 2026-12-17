// Rehearsal-stage instrument sprites (16×16). Stand-ins until the band artwork is licensed
// and drawn (see docs/assets.md). Light comes from the top-left; outline is always `k`.
import type { Voice } from '../engine/types';
import type { Palette } from './pixel';

/** Signature colour per band seat. Kept away from the companies' exact brand colours. */
export const SEAT_COLOR: Record<Voice, { base: string; shade: string }> = {
  lead: { base: '#4fd1a5', shade: '#2a9a78' }, // GPT
  keys: { base: '#ef8a5f', shade: '#b85a35' }, // Claude
  bass: { base: '#a98bff', shade: '#7156d6' }, // Gemini
  drums: { base: '#4a86ff', shade: '#2b58c4' }, // DeepSeek
};

const COMMON: Palette = {
  k: '#1b1530',
  s: '#ecebf5',
  g: '#a7a3bd',
  d: '#5d5873',
  w: '#f7f5ff',
  y: '#ffd23f',
  Y: '#c99a1c',
  n: '#c98b4a',
  N: '#8a5a2b',
};

export function seatPalette(v: Voice): Palette {
  const { base, shade } = SEAT_COLOR[v];
  return { ...COMMON, c: base, b: base, r: base, B: shade, R: shade };
}

export const SPRITES: Record<Voice, readonly string[]> = {
  // microphone: the lead sings the melody you hummed
  lead: [
    '......kkkk......',
    '....kkssggkk....',
    '...ksgsgggdgk...',
    '...kgsgggdgdk...',
    '...ksgggdgddk...',
    '...kggdgdgddk...',
    '....kddddddk....',
    '....kkkkkkkk....',
    '.....kcccck.....',
    '.....kkkkkk.....',
    '......kgdk......',
    '......kgdk......',
    '......kgdk......',
    '......kgdk......',
    '......kddk......',
    '.......kk.......',
  ],
  keys: [
    '................',
    '................',
    '................',
    '................',
    'kkkkkkkkkkkkkkkk',
    'kcsccscccccyycck',
    'kBBBBBBBBBBBBBBk',
    'kkkkkkkkkkkkkkkk',
    'kwkkwkwkkwkkwkwk',
    'kwkkwkwkkwkkwkwk',
    'kwwkwwkwwkwwkwwk',
    'kwwkwwkwwkwwkwwk',
    'kggkggkggkggkggk',
    'kkkkkkkkkkkkkkkk',
    '.kd..........dk.',
    '.kk..........kk.',
  ],
  bass: [
    '...........kkk..',
    '..........knnsk.',
    '.........knNnk..',
    '........knNk....',
    '.......knNk.....',
    '......knNk......',
    '..kk.knNk.......',
    '.kbbkknk........',
    '.kbbbbwk........',
    'kbbbbwbbk.......',
    'kbbbwbbBk.......',
    'kbbbbbbBk.......',
    '.kbbbbBBk.......',
    '..kbBBBk........',
    '...kkkk.........',
    '................',
  ],
  drums: [
    '................',
    '.yyyyyyy........',
    'kYYYYYYYk.......',
    '....k...........',
    '....k...........',
    '....k.kkkkkkkkk.',
    '....k.kwwwwwwwk.',
    '....k.kkkkkkkkk.',
    '....k.krrrrrrRk.',
    '....k.krsrrsrRk.',
    '....k.krrrrrrRk.',
    '....k.kkkkkkkkk.',
    '....k..k.....k..',
    '...k.k.k.....k..',
    '..k...kk.....kk.',
    '................',
  ],
};
