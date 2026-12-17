import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEMOS } from '../src/app/demos';
import { deleteWork, getWork, isValidWork, listWorks, presetTitle, putWork, type Work } from '../src/app/works';
import { arrange } from '../src/engine/arrange';

const make = (id: string, updatedAt: number): Work => {
  const song = arrange(DEMOS[0], { style: 'jazz', seed: 5 });
  return {
    id, formatVersion: 1, engineVersion: 'test', createdAt: 1, updatedAt, title: presetTitle(song, () => 0),
    motif: DEMOS[0], style: 'jazz', seed: 5, tempo: null, muted: { drums: true }, song,
  };
};

describe('works store', () => {
  it('round-trips a work with its final events', async () => {
    const w = make('a', 10);
    await putWork(w);
    const back = await getWork('a');
    expect(back?.song.tracks).toEqual(w.song.tracks);
    expect(back?.title).toBe('微醺的小曲');
  });

  it('lists newest first and deletes', async () => {
    await putWork(make('b', 20));
    expect((await listWorks()).map((s) => s.id)).toEqual(['b', 'a']);
    await deleteWork('a');
    expect((await listWorks()).map((s) => s.id)).toEqual(['b']);
  });

  it('rejects corrupt or out-of-bounds data instead of loading it', () => {
    const w = make('c', 1);
    expect(isValidWork(w)).toBe(true);
    expect(isValidWork({ ...w, formatVersion: 2 })).toBe(false);
    const bad = structuredClone(w);
    bad.song.tracks.lead[0].midi = 300;
    expect(isValidWork(bad)).toBe(false);
    const late = structuredClone(w);
    late.song.tracks.bass[0].startBeat = 9999;
    expect(isValidWork(late)).toBe(false);
  });

  it('never stores audio: a work is plain score data', () => {
    const json = JSON.stringify(make('d', 1));
    expect(json).not.toMatch(/samples|Float32Array|wav/i);
  });
});
