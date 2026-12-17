// 「我随便哼的」 main screen. Engine/state come from the session (docs/contract.md); this file only
// arranges the room, the staff and the controls for each phase.
import { useEffect, useState } from 'react';
import { DEMOS } from './app/demos';
import { session, useSession } from './app/useSession';
import type { SessionState } from './app/session';
import { midiName } from './engine/pitch';
import { BAND, MOOD_IDS, STYLE_IDS, VOICES } from './engine/types';
import { CardPanel } from './ui/Card';
import { FingerPad } from './ui/FingerPad';
import { MOODS, STYLES } from './ui/labels';
import { Stage } from './ui/Stage';
import { Staff } from './ui/Staff';
import { Works } from './ui/Works';
import './ui/styles.css';


const NOTICE: Record<string, string> = {
  'no-melody': '没听清，靠近一点再试试',
  'mic-denied': '没有麦克风权限。可以用手指弹一句，或者听听示例。',
  'mic-unsupported': '这里用不了麦克风。可以用手指弹一句，或者听听示例。',
};

const fmt = (sec: number) => `0:${String(Math.floor(sec)).padStart(2, '0')}`;

function download(blob: Blob, name: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Meter({ level }: { level: number }) {
  return (
    <ol className="meter" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <li key={i} data-on={level * 12 > i ? '' : undefined} />
      ))}
    </ol>
  );
}

function Recording({ s }: { s: SessionState }) {
  if (s.phase === 'requesting')
    return (
      <div className="status">
        <p className="status__big">请允许使用麦克风</p>
        <p className="status__small">声音只在这台设备上处理，不保存，不上传。</p>
        <div className="row"><button type="button" className="btn btn--ghost" onClick={() => session.cancelRecording()}>取消</button></div>
      </div>
    );
  if (s.phase === 'listening')
    return (
      <div className="status">
        <p className="status__big">在听<span className="dots" aria-hidden="true" />开口就行</p>
        <Meter level={s.level} />
        <div className="row"><button type="button" className="btn btn--ghost" onClick={() => session.cancelRecording()}>取消</button></div>
      </div>
    );
  // recording
  const left = Math.max(0, s.maxSec - s.elapsedSec);
  return (
    <div className="status">
      <div className="readout">
        <span className="readout__note" aria-label="当前音高">{s.livePitch != null ? midiName(s.livePitch) : '—'}</span>
        <span className="readout__time">{fmt(s.elapsedSec)}<small> / {fmt(s.maxSec)}</small></span>
      </div>
      <div className="timebar" aria-hidden="true"><span style={{ width: `${(s.elapsedSec / s.maxSec) * 100}%` }} /></div>
      <Meter level={s.level} />
      <p className="status__small">{left < 4 ? `还能哼 ${Math.ceil(left)} 秒` : '停下来两秒会自动结束'}</p>
      <div className="row">
        <button type="button" className="btn btn--primary btn--wide" onClick={() => session.finishRecording()}>哼完了</button>
        <button type="button" className="btn btn--ghost" onClick={() => session.cancelRecording()}>取消</button>
      </div>
    </div>
  );
}

const saveSig = (s: SessionState) => [s.currentWorkId, s.song?.seed, s.style, s.mood, s.tempo, s.remix, JSON.stringify(s.muted)].join('|');

function SaveButton({ s }: { s: SessionState }) {
  const [savedSig, setSavedSig] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // opening a work (or a fresh save) marks the current state as saved
  useEffect(() => { if (s.currentWorkId) setSavedSig(saveSig(session.getState())); }, [s.currentWorkId]);
  if (!s.worksAvailable) return null;
  const isSaved = !!s.currentWorkId && savedSig === saveSig(s);
  const label = failed ? '没存上，再试' : saving ? '保存中' : isSaved ? '已保存' : s.currentWorkId ? '保存修改' : '保存';
  return (
    <button
      type="button"
      className={`btn btn--small save${isSaved ? ' is-saved' : ''}`}
      disabled={isSaved || saving}
      onClick={async () => {
        setSaving(true);
        const id = await session.saveWork();
        setSaving(false);
        setFailed(!id);
        if (id) setSavedSig(saveSig(session.getState()));
      }}
    >
      {isSaved && <i className="ico ico--check" aria-hidden="true" />}
      {label}
    </button>
  );
}

function Ready({ s, onCard }: { s: SessionState; onCard: () => void }) {
  const song = s.song!;
  const title = s.currentWorkId ? s.works.find((w) => w.id === s.currentWorkId)?.title : null;
  const [tuneOpen, setTuneOpen] = useState(false);
  const bpm = s.tempo ?? song.motif.bpm;
  const [wav, setWav] = useState<'idle' | 'busy' | 'failed'>('idle');
  const exportWav = async () => {
    setWav('busy');
    const blob = await session.exportWav().catch(() => null);
    if (blob) download(blob, 'just-humming.wav');
    setWav(blob ? 'idle' : 'failed');
    if (!blob) setTimeout(() => setWav('idle'), 2500);
  };
  return (
    <div className="ready">
      <div className="ready__head">
        <p className="ready__title">
          {title ? `「${title}」` : '新的一首'}
          {s.remix != null && <span className="tag tag--remix">改编版</span>}
        </p>
        <div className="ready__acts">
          <SaveButton s={s} />
          <button type="button" className="btn btn--small" onClick={onCard}>做卡片</button>
        </div>
      </div>
      <div className="meta">
        <span className="chip chip--key">{song.key.name}</span>
        <span className="chip">{song.bpm} BPM</span>
        <span className="meta__chords">{song.chords.slice(0, 8).map((c) => c.name).join(' · ')}</span>
      </div>

      <div className="row">
        <button type="button" className="btn btn--play" onClick={() => (s.playing ? session.stop() : session.play())}>
          <i className={`ico ${s.playing ? 'ico--stop' : 'ico--play'}`} aria-hidden="true" />
          {s.playing ? '停止' : '再听一次'}
        </button>
        <button type="button" className="btn" onClick={() => session.reroll()}>再来一版</button>
        <button type="button" className="btn btn--icon" onClick={() => session.undoReroll()} disabled={!s.history.length} aria-label="上一版" title="上一版">
          <i className="ico ico--back" aria-hidden="true" />
        </button>
      </div>

      <div className="row row--remix">
        <div className="seg" role="group" aria-label="旋律版本">
          <button type="button" className="seg__opt" aria-pressed={s.remix == null} disabled={s.remix == null} onClick={() => session.useOriginal()}>
            原版
          </button>
          <button
            type="button"
            className="seg__opt"
            aria-pressed={s.remix != null}
            disabled={s.remix != null || s.lastRemix == null}
            title={s.lastRemix == null ? '先点「大胆改编」' : undefined}
            onClick={() => session.useRemix()}
          >
            改编版
          </button>
        </div>
        <button type="button" className="btn btn--remix" onClick={() => session.boldRemix()}>
          <i className="ico ico--spark" aria-hidden="true" />大胆改编
        </button>
      </div>

      <fieldset className="styles">
        <legend>换个场景</legend>
        {STYLE_IDS.map((id) => (
          <label key={id} className={`tile tile--${id}`}>
            <input type="radio" name="style" checked={s.style === id} onChange={() => session.setStyle(id)} />
            <span className="tile__face">
              <b>{STYLES[id].name}</b>
              <small>{STYLES[id].place}</small>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="row row--split">
        <button
          type="button"
          className={`btn btn--ghost switch${s.solo === 'lead' ? ' is-on' : ''}`}
          aria-pressed={s.solo === 'lead'}
          onClick={() => session.toggleSolo('lead')}
        >
          <i className="switch__lamp" aria-hidden="true" />纯旋律
        </button>
        <button type="button" className="btn btn--ghost" aria-expanded={tuneOpen} onClick={() => setTuneOpen((o) => !o)}>
          调一调 <i className={`ico ico--caret${tuneOpen ? ' is-open' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {tuneOpen && (
        <div className="tune">
          <fieldset className="moods">
            <legend>情绪</legend>
            {MOOD_IDS.map((id) => (
              <label key={id} className="mood">
                <input type="radio" name="mood" checked={s.mood === id} onChange={() => session.setMood(id)} />
                <span><b>{MOODS[id].name}</b></span>
              </label>
            ))}
            <p className="moods__hint">{MOODS[s.mood].hint}，旋律不变</p>
          </fieldset>
          <div className="tune__tempo">
            <label htmlFor="tempo">速度 <output htmlFor="tempo">{bpm}</output> BPM</label>
            <div className="row row--tight">
              <input id="tempo" type="range" min={60} max={140} value={bpm} onChange={(e) => session.setTempo(+e.target.value)} />
              <button type="button" className="btn btn--small" disabled={s.tempo == null} onClick={() => session.setTempo(null)}>原速</button>
            </div>
          </div>
          <fieldset className="voices">
            <legend>声部</legend>
            {VOICES.map((v) => (
              <label key={v} className={`toggle toggle--${v}`}>
                <input type="checkbox" checked={!s.muted[v]} onChange={() => session.toggleMute(v)} />
                <span>{BAND[v].member}</span>
              </label>
            ))}
            <label className="toggle toggle--loop">
              <input type="checkbox" checked={s.loop} onChange={(e) => session.setLoop(e.target.checked)} />
              <span>循环</span>
            </label>
          </fieldset>
        </div>
      )}

      <div className="row row--export">
        <button type="button" className="btn btn--teal" disabled={wav === 'busy'} onClick={exportWav}>
          <i className="ico ico--down" aria-hidden="true" />{wav === 'busy' ? '正在导出' : wav === 'failed' ? '没导出来，再试' : '导出 WAV'}
        </button>
        <button type="button" className="btn btn--teal" onClick={() => { const b = session.exportMidi(); if (b) download(b, 'just-humming.mid'); }}>
          <i className="ico ico--down" aria-hidden="true" />导出 MIDI
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const s = useSession();
  const [panel, setPanel] = useState<null | 'finger' | 'works' | 'card'>(null);
  const finger = panel === 'finger';
  const [demo, setDemo] = useState(0);
  const recordingLike = s.phase === 'requesting' || s.phase === 'listening' || s.phase === 'recording';
  const busy = recordingLike || s.phase === 'analyzing';
  const suggestAlt = s.notice === 'mic-denied' || s.notice === 'mic-unsupported';
  const totalBeats = s.song ? s.song.bars * s.song.beatsPerBar : 16;

  return (
    <div className="app" data-phase={s.phase} data-style={s.style} data-playing={s.playing ? '' : undefined}>
      <header className="bar">
        <h1 className="title">我随便哼的</h1>
        <span className="bar__scene">{STYLES[s.style].name} · {STYLES[s.style].place}</span>
      </header>

      <main className="layout">
        <section className="show" aria-label="舞台">
          <Stage style={s.style} song={s.song} solo={s.solo} muted={s.muted} />
          <Staff glyphs={s.staff} totalBeats={totalBeats} phase={s.phase} livePitch={s.livePitch} elapsedSec={s.elapsedSec} maxSec={s.maxSec} />
        </section>

        <section className="console" aria-label="操作">
          {s.notice && (
            <div className="notice" role="alert">
              <p>{NOTICE[s.notice]}</p>
              <button type="button" className="notice__x" aria-label="知道了" onClick={() => session.dismissNotice()}>×</button>
            </div>
          )}

          <div className="live" aria-live="polite">
            {s.phase === 'idle' && !panel && (
              <div className="status status--hero">
                <p className="status__big">随便哼一句，剩下的交给我们</p>
              </div>
            )}
            {recordingLike && <Recording s={s} />}
            {s.phase === 'analyzing' && (
              <div className="status">
                <p className="status__big">乐队在扒谱<span className="dots" aria-hidden="true" /></p>
                <div className="progress" aria-hidden="true"><span /></div>
              </div>
            )}
          </div>

          {s.phase === 'ready' && s.song && !panel && <Ready s={s} onCard={() => setPanel('card')} />}

          {panel === 'card' && !busy && <CardPanel onClose={() => setPanel(null)} />}

          {finger && !busy && (
            <FingerPad onCancel={() => setPanel(null)} onDone={(n) => { setPanel(null); session.submitNotes(n); }} />
          )}

          {panel === 'works' && !busy && (
            <Works works={s.works} currentId={s.currentWorkId} onClose={() => setPanel(null)} />
          )}

          {!busy && !panel && (
            <div className="entry">
              <button type="button" className="btn btn--rec" onClick={() => session.startRecording()}>
                <i className="ico ico--rec" aria-hidden="true" />
                {s.song ? '重新哼唱' : '开始哼唱'}
              </button>
              <div className="row row--alt">
                <button type="button" className={`btn btn--ghost${suggestAlt ? ' is-suggested' : ''}`} onClick={() => setPanel('finger')}>手指弹奏</button>
                <button
                  type="button"
                  className={`btn btn--ghost${suggestAlt ? ' is-suggested' : ''}`}
                  onClick={() => { session.loadDemo(demo % DEMOS.length); setDemo((d) => d + 1); }}
                >
                  试听示例
                </button>
                {s.worksAvailable && (
                  <button type="button" className="btn btn--ghost" onClick={() => { void session.refreshWorks(); setPanel('works'); }}>
                    我的作品{s.works.length > 0 && <span className="count">{s.works.length}</span>}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="foot">原声只在本机处理，不保存、不上传</footer>
    </div>
  );
}
