// App state machine. Framework-agnostic store; React binds via useSession().
import { MAX_TAKE_SEC, MicUnavailableError, startTake, type Recording } from '../audio/recorder';
import { arrange } from '../engine/arrange';
import { songToMidi } from '../engine/midi';
import { readMotif } from '../engine/rhythm';
import { songStaff } from '../engine/staff';
import { varyMotif } from '../engine/vary';
import { cardData, type CardData } from '../engine/card';
import { mulberry32 } from '../engine/theory';
import type { MoodId, Motif, Song, StaffGlyph, StyleId, TimedNote, Voice } from '../engine/types';
import { createPlayer, type Player } from '../playback/player';
import { renderWav } from '../playback/render';
import { DEMOS } from './demos';
import { deleteWork, ENGINE_VERSION, getWork, listWorks, presetTitle, putWork, type Work, type WorkSummary } from './works';

export type Phase =
  | 'idle' //       nothing made yet
  | 'requesting' // waiting for mic permission
  | 'listening' //  mic open, waiting for the first sound (no timer yet)
  | 'recording' //  voice heard, timer running
  | 'analyzing'
  | 'ready'; //     a song exists (playing or not)

export type Notice =
  | null
  | 'no-melody' //       「没听清，靠近一点再试试」 previous song kept
  | 'mic-denied' //      offer finger / demo
  | 'mic-unsupported';

export interface SessionState {
  phase: Phase;
  notice: Notice;
  /** live input meters while listening/recording */
  level: number;
  livePitch: number | null;
  elapsedSec: number;
  maxSec: number;
  song: Song | null;
  staff: StaffGlyph[];
  style: StyleId;
  /** null = tempo the motif was read at */
  tempo: number | null;
  muted: Partial<Record<Voice, boolean>>;
  solo: Voice | null;
  loop: boolean;
  playing: boolean;
  /** previous seeds for 「再来一版」 so the user can go back */
  history: number[];
  /** 「我的作品」, newest first. Empty until loaded. */
  works: WorkSummary[];
  /** false when IndexedDB is unavailable (private mode, blocked storage): hide/disable saving */
  worksAvailable: boolean;
  /** id of the saved work the current song came from / was saved as; null = unsaved */
  currentWorkId: string | null;
  /** 「大胆改编」 version being heard; null = the user's original melody */
  remix: number | null;
  /** most recent remix, kept after switching back to the original so 「改编版」 can return to it */
  lastRemix: number | null;
  /** 情绪 */
  mood: MoodId;
}

type Listener = () => void;

export class HumSession {
  private state: SessionState = {
    phase: 'idle', notice: null, level: 0, livePitch: null, elapsedSec: 0, maxSec: MAX_TAKE_SEC,
    song: null, staff: [], style: 'lofi', tempo: null, muted: {}, solo: null, loop: false, playing: false, history: [],
    works: [], worksAvailable: typeof indexedDB !== 'undefined', currentWorkId: null, remix: null, lastRemix: null, mood: 'natural',
  };
  private listeners = new Set<Listener>();
  private ctx: AudioContext | null = null;
  private player: Player | null = null;
  private rec: Recording | null = null;
  private motif: Motif | null = null;
  private seed = 0;
  private worker: Worker | null = null;

  /** voice → called on every note, for band animation */
  onHit: ((voice: Voice, velocity: number) => void) | null = null;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.cancelRecording();
        this.stop();
      }
    });
    void this.refreshWorks();
  }

  // ---- store plumbing ----
  getState = () => this.state;
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  private set(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private audio() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.player = createPlayer(this.ctx);
      this.player.onEnded = () => this.set({ playing: false });
      this.player.onHit = (v, vel) => this.onHit?.(v, vel);
    }
    return { ctx: this.ctx, player: this.player! };
  }

  /** playhead in beats (for staff highlight / band sync); read it in requestAnimationFrame */
  position = () => this.player?.position() ?? null;

  // ---- input ----
  async startRecording() {
    if (['requesting', 'listening', 'recording', 'analyzing'].includes(this.state.phase)) return;
    const { ctx } = this.audio();
    this.stop();
    const back = this.state.song ? 'ready' : 'idle';
    this.set({ phase: 'requesting', notice: null, elapsedSec: 0, level: 0, livePitch: null });
    try {
      this.rec = await startTake(ctx, {
        onLevel: (level) => this.set({ level }),
        onPitch: (livePitch) => this.set({ livePitch }),
        onVoiceStart: () => this.set({ phase: 'recording' }),
        onElapsed: (elapsedSec) => this.set({ elapsedSec }),
        onAutoStop: () => void this.finishRecording(),
      });
      if (this.state.phase === 'requesting') this.set({ phase: 'listening' });
    } catch (e) {
      this.rec = null;
      const notice = e instanceof MicUnavailableError && e.reason === 'denied' ? 'mic-denied' : 'mic-unsupported';
      this.set({ phase: back, notice });
    }
  }

  async finishRecording() {
    const rec = this.rec;
    if (!rec) return;
    this.rec = null;
    this.set({ phase: 'analyzing', level: 0, livePitch: null });
    const take = await rec.stop();
    const notes = take.samples.length ? await this.recognize(take.samples, take.sampleRate) : [];
    this.useNotes(notes);
  }

  cancelRecording() {
    if (!this.rec) return;
    this.rec.cancel();
    this.rec = null;
    this.set({ phase: this.state.song ? 'ready' : 'idle', level: 0, livePitch: null });
  }

  /** finger pad / any timestamped input: same arrangement path, skips audio recognition */
  submitNotes(notes: TimedNote[]) {
    this.stop();
    this.useNotes(notes);
  }

  loadDemo(index = 0) {
    this.stop();
    this.motif = DEMOS[index % DEMOS.length];
    this.seed = 0;
    this.set({ notice: null, history: [], tempo: null, currentWorkId: null, remix: null, lastRemix: null });
    this.rebuild();
    this.set({ phase: 'ready' });
    void this.play();
  }

  private recognize(samples: Float32Array, sampleRate: number): Promise<TimedNote[]> {
    this.worker ??= new Worker(new URL('../audio/analyze.worker.ts', import.meta.url), { type: 'module' });
    const w = this.worker;
    return new Promise((resolve) => {
      w.onmessage = (e: MessageEvent<TimedNote[]>) => resolve(e.data);
      w.postMessage({ samples, sampleRate }, [samples.buffer]); // transfer: main thread drops the audio
    });
  }

  private useNotes(notes: TimedNote[]) {
    const motif = readMotif(notes);
    if (!motif.notes.length) {
      this.set({ phase: this.state.song ? 'ready' : 'idle', notice: 'no-melody' });
      return;
    }
    this.motif = motif;
    this.seed = 0;
    this.set({ notice: null, history: [], tempo: null, currentWorkId: null, remix: null, lastRemix: null });
    this.rebuild();
    this.set({ phase: 'ready' });
    void this.play();
  }

  // ---- result controls ----
  private rebuild() {
    if (!this.motif) return;
    const s = this.state;
    const motif = s.remix == null ? this.motif : varyMotif(this.motif, s.remix);
    const song = arrange(motif, { style: s.style, mood: s.mood, seed: this.seed, bpm: s.tempo ?? this.motif.bpm });
    this.set({ song, staff: songStaff(song) });
    if (this.player?.playing) void this.player.play(song);
  }

  async play() {
    const song = this.state.song;
    if (!song) return;
    const { player } = this.audio();
    player.setMix({ muted: this.state.muted, solo: this.state.solo });
    await player.play(song, { loop: this.state.loop });
    this.set({ playing: true });
  }

  stop() {
    this.player?.stop();
    if (this.state.playing) this.set({ playing: false });
  }

  setStyle(style: StyleId) {
    this.set({ style });
    this.rebuild();
  }

  /** 「再来一版」: same melody, new chord/drum choices; previous seeds kept in history */
  reroll() {
    this.set({ history: [...this.state.history, this.seed] });
    this.seed = (Math.random() * 2 ** 31) | 0 || 1;
    this.rebuild();
  }

  /** go back to the previous version */
  undoReroll() {
    const h = [...this.state.history];
    if (!h.length) return;
    this.seed = h.pop()!;
    this.set({ history: h });
    this.rebuild();
  }

  /** 「大胆改编」: rewrite some notes and rhythms of the melody (new take on each call). Accompaniment follows. */
  boldRemix(seed?: number) {
    if (!this.motif) return;
    const remix = seed ?? (((Math.random() * 2 ** 31) | 0) || 1);
    this.set({ remix, lastRemix: remix });
    this.rebuild();
  }

  /** back to the most recent remix after listening to the original */
  useRemix() {
    if (this.state.lastRemix == null || this.state.remix === this.state.lastRemix) return;
    this.set({ remix: this.state.lastRemix });
    this.rebuild();
  }

  /** 情绪: re-arranges the accompaniment; melody unchanged */
  setMood(mood: MoodId) {
    this.set({ mood });
    this.rebuild();
  }

  /** data for the share card (Designer renders it; canvas.toBlob gives the PNG) */
  cardData(): CardData | null {
    const { song, works, currentWorkId } = this.state;
    if (!song || !this.motif) return null;
    const saved = works.find((w) => w.id === currentWorkId)?.title;
    // unsaved songs get a stable preset title so the card doesn't change between renders
    const title = saved ?? presetTitle(song, mulberry32(this.motif.notes.length * 131 + this.seed));
    return cardData(song, this.motif, title);
  }

  /** back to the melody exactly as hummed */
  useOriginal() {
    if (this.state.remix == null) return;
    this.set({ remix: null });
    this.rebuild();
  }

  setTempo(bpm: number | null) {
    this.set({ tempo: bpm });
    this.rebuild();
  }

  toggleMute(v: Voice) {
    this.set({ muted: { ...this.state.muted, [v]: !this.state.muted[v] } });
    this.player?.setMix({ muted: this.state.muted, solo: this.state.solo });
  }

  /** tap a band member to hear them alone; tap again to restore */
  toggleSolo(v: Voice) {
    this.set({ solo: this.state.solo === v ? null : v });
    this.player?.setMix({ muted: this.state.muted, solo: this.state.solo });
  }

  setLoop(loop: boolean) {
    this.set({ loop });
    this.player?.setLoop(loop);
  }

  /** render the arrangement (current mix) to WAV offline; ~25 s takes well under a second on desktop */
  async exportWav(): Promise<Blob | null> {
    const song = this.state.song;
    if (!song) return null;
    try {
      return (await renderWav(song, { muted: this.state.muted, solo: this.state.solo })).wav;
    } catch {
      return null;
    }
  }

  exportMidi(): Blob | null {
    const song = this.state.song;
    return song ? new Blob([songToMidi(song, this.state.muted) as BlobPart], { type: 'audio/midi' }) : null;
  }

  dismissNotice() {
    this.set({ notice: null });
  }

  /** finger pad feedback: play one short note in the current style's lead sound */
  previewNote(midi: number) {
    this.audio().player.preview(midi, this.state.style);
  }

  // ---- 「我的作品」 ----
  async refreshWorks() {
    if (!this.state.worksAvailable) return;
    try {
      this.set({ works: await listWorks() });
    } catch {
      this.set({ works: [], worksAvailable: false });
    }
  }

  /** save the current song (updates it if it was already saved). Returns the work id, or null if storage failed. */
  async saveWork(): Promise<string | null> {
    const { song, style, tempo, muted, currentWorkId } = this.state;
    if (!song || !this.motif || !this.state.worksAvailable) return null;
    const now = Date.now();
    const prev = currentWorkId ? await getWork(currentWorkId).catch(() => null) : null;
    const work: Work = {
      id: prev?.id ?? crypto.randomUUID(),
      formatVersion: 1,
      engineVersion: ENGINE_VERSION,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      title: prev?.title ?? presetTitle(song),
      motif: this.motif, remixSeed: this.state.remix, mood: this.state.mood, style, seed: this.seed, tempo, muted, song,
    };
    try {
      await putWork(work);
    } catch {
      return null;
    }
    this.set({ currentWorkId: work.id });
    await this.refreshWorks();
    return work.id;
  }

  /** open a saved work: replays its stored events exactly; further edits re-arrange from its motif */
  async openWork(id: string): Promise<boolean> {
    const w = await getWork(id).catch(() => null);
    if (!w) {
      await this.refreshWorks();
      return false;
    }
    this.stop();
    this.cancelRecording();
    this.motif = w.motif;
    this.seed = w.seed;
    this.set({
      phase: 'ready', notice: null, song: w.song, staff: songStaff(w.song), style: w.style, tempo: w.tempo,
      muted: w.muted, solo: null, history: [], currentWorkId: w.id, remix: w.remixSeed ?? null, lastRemix: w.remixSeed ?? null, mood: w.mood ?? 'natural',
    });
    void this.play();
    return true;
  }

  async deleteWork(id: string) {
    await deleteWork(id).catch(() => undefined);
    if (this.state.currentWorkId === id) this.set({ currentWorkId: null });
    await this.refreshWorks();
  }
}
