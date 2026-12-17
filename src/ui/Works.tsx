// 「我的作品」: locally saved songs (score + settings only, never the voice recording).
import { useEffect, useRef, useState } from 'react';
import { session } from '../app/useSession';
import type { WorkSummary } from '../app/works';
import type { StyleId } from '../engine/types';

const STYLE_NAME: Record<StyleId, string> = { lofi: 'Lo-fi', guofeng: '国风', chiptune: '8-bit', jazz: '爵士' };

const when = (ts: number) => {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function Row({ w, current, onOpened }: { w: WorkSummary; current: boolean; onOpened: () => void }) {
  const [armed, setArmed] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <li className="work" data-style={w.style} data-current={current ? '' : undefined}>
      <div className="work__text">
        <b className="work__title">{w.title}{current && <span className="work__now">正在听</span>}</b>
        <small className="work__meta"><span>{STYLE_NAME[w.style]} · {w.key} · {w.bpm} BPM</span> <span>{when(w.updatedAt)}</span></small>
        {failed && <small className="work__err">这首打不开了，已从列表里移除</small>}
      </div>
      <div className="work__actions">
        <button
          type="button"
          className="btn btn--small btn--primary"
          onClick={async () => { if (await session.openWork(w.id)) onOpened(); else setFailed(true); }}
        >
          打开
        </button>
        <button
          type="button"
          className={`btn btn--small${armed ? ' btn--danger' : ' btn--ghost'}`}
          aria-label={armed ? `确认删除「${w.title}」` : `删除「${w.title}」`}
          onClick={() => {
            if (armed) { clearTimeout(timer.current); void session.deleteWork(w.id); return; }
            setArmed(true);
            timer.current = window.setTimeout(() => setArmed(false), 3000);
          }}
        >
          {armed ? '确认删除' : '删除'}
        </button>
      </div>
    </li>
  );
}

export function Works({ works, currentId, onClose }: { works: WorkSummary[]; currentId: string | null; onClose: () => void }) {
  return (
    <div className="works">
      <div className="works__head">
        <p className="works__title">我的作品</p>
        <button type="button" className="btn btn--small btn--ghost" onClick={onClose}>收起</button>
      </div>
      {works.length ? (
        <ul className="works__list">
          {works.map((w) => <Row key={w.id} w={w} current={w.id === currentId} onOpened={onClose} />)}
        </ul>
      ) : (
        <p className="works__empty">还没有作品。哼完一首点「保存」，就会出现在这里。</p>
      )}
      <p className="works__note">只存在这台设备上，只存乐谱，不存你的录音。</p>
    </div>
  );
}
