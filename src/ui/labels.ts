// UI copy for engine ids, shared by the console, works list and share card.
import type { MoodId, StyleId } from '../engine/types';

export const STYLES: Record<StyleId, { name: string; place: string; accent: string }> = {
  lofi: { name: 'Lo-fi', place: '雨夜工作室', accent: '#8fa2ff' },
  guofeng: { name: '国风', place: '月下水榭', accent: '#f4ecc6' },
  chiptune: { name: '8-bit', place: '街机厅', accent: '#36e2d6' },
  jazz: { name: '爵士', place: '俱乐部', accent: '#ffb547' },
};

export const MOODS: Record<MoodId, { name: string; hint: string }> = {
  natural: { name: '自然', hint: '照原样配' },
  calm: { name: '平静', hint: '更轻，乐队不全开' },
  bright: { name: '明亮', hint: '更早热闹，偏大调' },
  blue: { name: '忧郁', hint: '偏小调，稍轻' },
};
