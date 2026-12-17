// 「我的作品」: versioned scores in IndexedDB. Never stores audio, waveforms or pitch tracks — only notes and settings.
import { MOOD_IDS, STYLE_IDS, VOICES, type MoodId, type Motif, type Song, type StyleId, type Voice } from '../engine/types';

export const ENGINE_VERSION = '0.1.0';
const DB = 'just-humming';
const STORE = 'works';
const MAX_NOTES = 2000;

export interface Work {
  id: string;
  formatVersion: 1;
  engineVersion: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  /** recognized theme (pre-arrangement), always the original as hummed */
  motif: Motif;
  /** 「大胆改编」 seed applied on top of motif; null/absent = original */
  remixSeed?: number | null;
  /** absent in works saved before moods existed */
  mood?: MoodId;
  style: StyleId;
  seed: number;
  tempo: number | null;
  muted: Partial<Record<Voice, boolean>>;
  /** final events, so the score replays the same even if the engine changes */
  song: Song;
}
export type WorkSummary = Pick<Work, 'id' | 'title' | 'style' | 'createdAt' | 'updatedAt'> & { key: string; bpm: number };

export const summarize = (w: Work): WorkSummary => ({
  id: w.id, title: w.title, style: w.style, createdAt: w.createdAt, updatedAt: w.updatedAt, key: w.song.key.name, bpm: w.song.bpm,
});

// --- validation on load: version, lengths, tracks, note bounds ---
const isNum = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
function validNotes(list: unknown, maxBeat: number, drums = false): boolean {
  if (!Array.isArray(list) || list.length > MAX_NOTES) return false;
  return list.every(
    (n) =>
      n && isNum(n.startBeat, 0, maxBeat) && isNum(n.velocity, 0, 1) &&
      (drums ? typeof n.type === 'string' : isNum(n.midi, 0, 127) && isNum(n.durBeats, 0, maxBeat)),
  );
}
export function isValidWork(w: unknown): w is Work {
  const x = w as Work;
  if (!x || x.formatVersion !== 1 || typeof x.id !== 'string' || typeof x.title !== 'string') return false;
  if (!STYLE_IDS.includes(x.style) || !isNum(x.seed, -(2 ** 31), 2 ** 32)) return false;
  if (x.remixSeed != null && !isNum(x.remixSeed, -(2 ** 31), 2 ** 32)) return false;
  if (x.mood != null && !MOOD_IDS.includes(x.mood)) return false;
  const s = x.song;
  if (!s || !isNum(s.bpm, 30, 300) || !isNum(s.bars, 1, 64) || !s.tracks) return false;
  const maxBeat = s.bars * 4;
  if (!VOICES.every((v) => validNotes(s.tracks[v], maxBeat, v === 'drums'))) return false;
  return !!x.motif && validNotes(x.motif.notes, 64 * 4) && isNum(x.motif.bpm, 30, 300);
}

// --- preset titles (free text only once platform content checks are available) ---
const MOOD: Record<StyleId, string[]> = {
  lofi: ['雨夜', '台灯下', '慢半拍', '窗边'],
  guofeng: ['月下', '竹影', '水榭', '远山'],
  chiptune: ['投币', '像素', '第一关', '霓虹'],
  jazz: ['微醺', '午夜', '摇摆', '聚光灯'],
};
const NOUN = { major: ['小曲', '散步', '晴天', '口哨'], minor: ['心事', '小调', '回声', '晚风'] };
export function presetTitle(song: Song, rand = Math.random): string {
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  return `${pick(MOOD[song.style])}的${pick(NOUN[song.key.mode])}`;
}

// --- IndexedDB ---
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putWork(w: Work): Promise<void> {
  if (!isValidWork(w)) throw new Error('invalid work');
  await tx('readwrite', (s) => s.put(w));
}
export async function getWork(id: string): Promise<Work | null> {
  const w = await tx('readonly', (s) => s.get(id));
  return isValidWork(w) ? w : null;
}
/** newest first; corrupt records are skipped, not thrown */
export async function listWorks(): Promise<WorkSummary[]> {
  const all = (await tx('readonly', (s) => s.getAll())) as unknown[];
  return all.filter(isValidWork).map(summarize).sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function deleteWork(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}
