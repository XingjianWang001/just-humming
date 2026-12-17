// End-to-end smoke test on the production build. A synthesized free-tempo hum is fed
// to the browser as a fake microphone. Usage: pnpm build && node scripts/e2e.mjs [outDir]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const out = resolve(process.argv[2] ?? 'e2e-out');
mkdirSync(out, { recursive: true });

// --- an original 2-bar phrase hummed low (male range), 30 cents sharp, at 88 BPM, no click track ---
const SR = 48000, BPM = 88, SPB = 60 / BPM;
const PHRASE = [[50, 1], [53, 1], [55, 1.5], [53, 0.5], [52, 1], [50, 1], [48, 2]];
const seq = [{ midi: null, sec: 1.2 }];
for (const [midi, beats] of PHRASE) seq.push({ midi, sec: beats * SPB - 0.09 }, { midi: null, sec: 0.09 });
seq.push({ midi: null, sec: 4 }); // long tail: recorder should auto-stop after ~2 s of silence
const total = seq.reduce((s, n) => s + n.sec, 0);
const pcm = new Int16Array(Math.ceil(total * SR));
let i = 0, phase = 0;
for (const n of seq) {
  const len = Math.round(n.sec * SR);
  const f = n.midi == null ? 0 : 440 * 2 ** ((n.midi - 69 + 0.3) / 12);
  for (let k = 0; k < len; k++, i++) {
    const env = Math.min(1, k / 600, (len - k) / 600);
    phase += (2 * Math.PI * f * (1 + 0.004 * Math.sin(k / 1500))) / SR;
    const s = f ? 0.35 * Math.sin(phase) + 0.12 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase) : 0;
    pcm[i] = Math.round((s * env + (Math.random() - 0.5) * 0.004) * 32767);
  }
}
const wav = Buffer.alloc(44 + pcm.byteLength);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + pcm.byteLength, 4); wav.write('WAVE', 8);
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(pcm.byteLength, 40);
Buffer.from(pcm.buffer).copy(wav, 44);
const wavPath = join(out, 'hum.wav');
writeFileSync(wavPath, wav);

const port = 4179;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: 'pipe' });
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes('Local') && res());
  server.on('exit', rej);
  setTimeout(() => rej(new Error('preview server did not start')), 20000);
});

// Browser: $E2E_BROWSER, else a locally installed Edge/Chrome, else Playwright's own Chromium
// (`npx playwright-core install chromium`).
const candidates = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browser = await chromium.launch({
  executablePath: candidates.find((p) => existsSync(p)),
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wavPath}`, '--autoplay-policy=no-user-gesture-required'],
});
const fails = [];
const check = (ok, msg) => ok || fails.push(msg);
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 860 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(`http://localhost:${port}/?e2e`);
  const state = () => page.evaluate(() => {
    const s = window.__hum.getState();
    return { phase: s.phase, notice: s.notice, playing: s.playing, staff: s.staff.length,
      song: s.song && { key: s.song.key.name, bpm: s.song.bpm, bars: s.song.bars, chords: s.song.chords.map((c) => c.name),
        motif: s.song.motif.notes.map((n) => [n.midi, n.durBeats]), sec: (s.song.bars * 240) / s.song.bpm } };
  });

  // 1) free humming with auto-stop
  await page.getByRole('button', { name: '开始哼唱' }).click();
  await page.waitForFunction(() => window.__hum.getState().phase === 'recording', null, { timeout: 10000 });
  await page.screenshot({ path: join(out, '1-recording.png') });
  await page.waitForFunction(() => window.__hum.getState().phase === 'ready' || window.__hum.getState().notice, null, { timeout: 25000 });
  const s1 = await state();
  console.log('hum →', JSON.stringify(s1.song), s1.notice ?? '');
  check(s1.phase === 'ready' && s1.song, `hum did not produce a song: ${JSON.stringify(s1)}`);
  if (s1.song) {
    const expect = PHRASE.map(([m]) => m);
    // the looping fake mic may start mid-phrase; the recognized motif must be a contiguous run of the phrase
    const got = s1.song.motif.map(([m]) => m);
    const at = expect.join(',').indexOf(got.join(','));
    check(got.length >= 4 && at >= 0, `motif pitches ${got} not a run of ${expect}`);
    check(s1.song.sec >= 15 && s1.song.sec <= 25, `song length ${s1.song.sec}s outside 15–25 s`);
    check(s1.playing, 'did not auto-play after recognition');
  }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, '2-ready.png') });

  // 2) style switch, reroll, solo, export
  for (const label of ['国风', '8-bit', '爵士']) {
    await page.getByRole('radio', { name: label }).check();
    await page.waitForTimeout(400);
  }
  await page.getByRole('button', { name: '再来一版' }).click();
  await page.getByRole('button', { name: /Gemini/ }).click();
  const s2 = await page.evaluate(() => ({ style: window.__hum.getState().style, solo: window.__hum.getState().solo, hist: window.__hum.getState().history.length }));
  check(s2.style === 'jazz' && s2.solo === 'bass' && s2.hist === 1, `controls: ${JSON.stringify(s2)}`);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出 MIDI' }).click()]);
  await dl.saveAs(join(out, 'just-humming.mid'));

  // 3) demo path (no mic)
  await page.getByRole('button', { name: '试听示例' }).click();
  await page.waitForTimeout(500);
  const s3 = await state();
  check(s3.phase === 'ready' && s3.playing && s3.staff > 0, `demo: ${JSON.stringify(s3)}`);

  // 4) finger path
  await page.getByRole('button', { name: '手指弹奏' }).click();
  for (const n of ['C4', 'E4', 'G4', 'A4', 'G4']) {
    const b = page.getByRole('button', { name: n, exact: true });
    await b.dispatchEvent('pointerdown', { buttons: 1, pointerId: 1 });
    await page.waitForTimeout(330);
    await b.dispatchEvent('pointerup', { pointerId: 1 });
    await page.waitForTimeout(40);
  }
  await page.getByRole('button', { name: '弹好了' }).click();
  await page.waitForTimeout(300);
  const s4 = await state();
  console.log('finger →', JSON.stringify(s4.song?.motif));
  check(s4.song?.motif.map(([m]) => m).join() === '60,64,67,69,67', `finger motif: ${JSON.stringify(s4.song?.motif)}`);
  await page.screenshot({ path: join(out, '3-finger.png') });

  // 4b) WAV export for every style: plays back the arrangement, never clips, never silent
  const wavs = await page.evaluate(async () => {
    const h = window.__hum;
    const res = [];
    for (const style of ['lofi', 'guofeng', 'chiptune', 'jazz']) {
      h.setStyle(style);
      const t = performance.now();
      const blob = await h.exportWav();
      const ms = Math.round(performance.now() - t);
      const dv = new DataView(await blob.arrayBuffer());
      let peak = 0, sum = 0;
      const n = (dv.byteLength - 44) / 2;
      for (let i = 0; i < n; i++) {
        const s = Math.abs(dv.getInt16(44 + i * 2, true)) / 32768;
        if (s > peak) peak = s;
        sum += s * s;
      }
      res.push({ style, sec: +(n / 44100).toFixed(1), peak: +peak.toFixed(3), rms: +Math.sqrt(sum / n).toFixed(3), ms });
    }
    h.stop();
    return res;
  });
  console.log('wav →', JSON.stringify(wavs));
  for (const w of wavs) check(w.peak > 0.85 && w.peak < 0.9 && w.rms > 0.05 && w.sec >= 15 && w.sec <= 27, `wav ${w.style}: ${JSON.stringify(w)}`);

  // 4c) 大胆改编: melody changes, original comes back exactly
  const remix = await page.evaluate(() => {
    const h = window.__hum;
    const lead = () => h.getState().song.tracks.lead.map((n) => `${n.midi}@${n.startBeat}`).join();
    const orig = lead();
    h.boldRemix();
    const bold = lead();
    const remixSet = h.getState().remix != null;
    h.useOriginal();
    const back = lead() === orig;
    const cleared = h.getState().remix === null;
    h.useRemix();
    const again = lead() === bold;
    // 情绪: accompaniment changes, melody doesn't
    const keys = () => JSON.stringify(h.getState().song.tracks.drums);
    const k0 = keys();
    h.setMood('calm');
    const moodOk = h.getState().song.mood === 'calm' && lead() === bold && keys() !== k0;
    h.setMood('natural');
    h.useOriginal();
    const card = h.cardData();
    return { changed: bold !== orig, back, remixSet, cleared, again, moodOk, card };
  });
  console.log('remix/mood/card →', JSON.stringify(remix));
  check(remix.changed && remix.back && remix.remixSet && remix.cleared && remix.again && remix.moodOk, `remix/mood: ${JSON.stringify(remix)}`);
  check(remix.card?.persona?.name && remix.card.contour.length > 0 && remix.card.title, `card: ${JSON.stringify(remix.card)}`);

  // 5) 我的作品: save, open after switching away, delete; finger preview makes no error
  const works = await page.evaluate(async () => {
    const h = window.__hum;
    h.previewNote(67);
    const saved = h.getState().song.tracks.lead.map((n) => n.midi).join();
    const id = await h.saveWork();
    h.loadDemo(1);
    const opened = await h.openWork(id);
    const s = h.getState();
    const res = { id, opened, same: s.song.tracks.lead.map((n) => n.midi).join() === saved, current: s.currentWorkId, count: s.works.length };
    await h.deleteWork(id);
    return { ...res, after: h.getState().works.length };
  });
  console.log('works →', JSON.stringify(works));
  check(works.id && works.opened && works.same && works.current === works.id && works.count === 1 && works.after === 0, `works: ${JSON.stringify(works)}`);

  check(!errors.length, 'page errors: ' + errors.join(' | '));
} catch (e) {
  fails.push(String(e));
}
if (fails.length) console.error('E2E FAIL\n- ' + fails.join('\n- '));
else console.log('E2E PASS →', out);
process.on('unhandledRejection', () => {}); // playwright-core may reject internally on teardown
server.kill();
await browser.close().catch(() => {});
process.exit(fails.length ? 1 : 0);
