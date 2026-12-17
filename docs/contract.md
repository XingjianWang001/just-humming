# 前端接口契约 v2

[返回产品规格](../README.md) · 2026-12-16 · 引擎与界面之间的约定。界面（舞台、五线谱、按钮）由 Designer 实现，引擎和状态机由 Architect 维护。改动接口前先在群里对齐。

## 怎么接

```tsx
import { session, useSession } from './app/useSession';
const s = useSession();          // 只读状态，变化时组件重渲染
session.startRecording();        // 所有操作都是 session 上的方法
```

`session.position()` 返回当前播放到第几拍（停止时为 `null`）。它不触发重渲染，请在 `requestAnimationFrame` 里读，用来点亮五线谱和同步舞台。`session.onHit = (voice, velocity) => …` 在每个声部发声时回调，用来让对应乐手跳动。

## 状态机

```
idle ─startRecording─▶ requesting ─授权─▶ listening ─首次发声─▶ recording ─┬─ 约2秒静音（自动）
  ▲                        │拒绝/不支持          │                        ├─ 满15秒（自动）
  │                        ▼                     │                        └─ finishRecording()
  │              回到 idle/ready + notice        │cancelRecording()       ▼
  │              (mic-denied / mic-unsupported)  ▼                    analyzing ──▶ ready（自动播放）
  └──────────── cancelRecording()：有上一首回 ready，否则回 idle       │没听出旋律
                                                                      ▼
                                                    回到 idle/ready + notice = no-melody（保留上一首）
submitNotes(手指)  ─▶ ready      loadDemo(i) ─▶ ready
```

- `listening` 时没有计时器，不显示倒数。进入 `recording` 后 `elapsedSec` 从 0 开始走，`maxSec` = 15。
- 切到后台会自动取消录音并停止播放，麦克风随之释放。
- `notice` 只是提示，不阻断操作。`dismissNotice()` 可关闭。出现 `mic-denied` 或 `mic-unsupported` 时，界面应突出「手指弹奏」和「试听示例」。

## 状态字段（`SessionState`）

| 字段 | 说明 |
| --- | --- |
| `phase` | `idle` / `requesting` / `listening` / `recording` / `analyzing` / `ready` |
| `notice` | `null` / `no-melody` / `mic-denied` / `mic-unsupported` |
| `level` `livePitch` `elapsedSec` `maxSec` | 录音时的电平（0..1）、实时音高（MIDI 或 null）和计时 |
| `song` | 当前作品（见下），没有时为 null |
| `staff` | 五线谱数据 `StaffGlyph[]` |
| `style` | `lofi` / `guofeng` / `chiptune` / `jazz` |
| `tempo` | 用户调过的速度；null 表示用识别出的速度 |
| `muted` `solo` `loop` `playing` | 声部开关、独听的声部、是否循环、是否在播放 |
| `history` | 「再来一版」之前的版本，非空时可以 `undoReroll()` |

## 操作

| 按钮 | 方法 |
| --- | --- |
| 开始哼唱 / 重新哼唱 | `startRecording()`，会先停止当前播放 |
| 哼完了 | `finishRecording()`（不调用也会自动收尾） |
| 取消 | `cancelRecording()` |
| 手指弹奏 | 界面自己收集按下/抬起时间，再调用 `submitNotes([{ midi, start, end }])`，时间单位为秒 |
| 试听示例 | `loadDemo(index)` |
| 再听一次 / 停止 | `play()` / `stop()` |
| 换风格 | `setStyle(id)`，播放中无缝切换 |
| 再来一版 / 上一版 | `reroll()` / `undoReroll()` |
| 调一调 | `setTempo(bpm \| null)`、`toggleMute(voice)`、`setLoop(bool)` |
| 点乐手独听 | `toggleSolo(voice)` |
| 导出 MIDI | `exportMidi()` 返回 `Blob`，界面负责下载 |
| 导出 WAV | `await exportWav()` 返回 `Blob`（音频格式为 `audio/wav`），失败时返回 `null`。导出前会按当前各声部的开关离线渲染，耗时约 0.1～0.2 秒（桌面实测），建议渲染期间禁用按钮。音量统一归一到 −1 dBFS，不会爆音。导出的音频只来自编曲，不含用户原声 |
| 大胆改编 / 听原版 | `boldRemix()` 会改写主旋律里的一部分音符和节奏，开头和结尾的音、长度和整体走向保持不变，伴奏跟着重新配。每次调用都会得到新的一版。`useOriginal()` 回到用户原本哼的旋律。`useRemix()` 回到最近一次的改编版，对应状态 `lastRemix`，非 null 时「改编版」可点。状态字段 `remix` 为 `null` 表示当前是原版，否则是改编版。`boldRemix(seed?)` 可以传入 seed 复现某一版。保存作品时会一起记住当前是哪一版 |
| 情绪 | `setMood(id)`，状态字段为 `mood`。可选值有四个：`natural` 自然；`calm` 平静（乐队不全开，整体更轻）；`bright` 明亮（乐队更早进来，和声偏大调）；`blue` 忧郁（和声偏小调，稍轻）。情绪只改伴奏，主旋律保持不变，开头仍然先单独呈现旋律。切换后自动重新编曲，播放中也能无缝切换，保存作品时会一起记住 |
| 分享卡片数据 | `cardData()` 返回 `CardData`，没有作品时返回 null。字段包括：`title`（已保存的作品用作品名，未保存的给一个稳定的预设名）、`style`、`mood`、`key`、`bpm`、`bpmMeasured`、`seconds`、`contour`（原版旋律轮廓，格式同 StaffGlyph）、`persona { id, name, blurb }` 和 `traits`（1～3 条依据，如「音域 9 个半音」）。`bpmMeasured` 为 false 时，界面应显示「编曲速度」，不要写成「你的速度」。卡片由界面在 canvas 上绘制，用 `canvas.toBlob(cb, 'image/png')` 导出 PNG，不需要引擎接口。按 README，生成卡片后不自动对外分享 |
| 纯旋律对比 | 不需要新接口：调用 `toggleSolo('lead')` 只听主旋律，再调用一次恢复全队 |
| 手指弹奏按键发声 | `previewNote(midi)`：用当前风格的主奏音色立即发出一个短音（约 0.35 秒），按下时调用即可 |

### 我的作品（v2.1）

| 字段 / 方法 | 说明 |
| --- | --- |
| `works` | `WorkSummary[]`，按修改时间从新到旧：`id`、`title`、`style`、`key`（如「C 大调」）、`bpm`、`createdAt`、`updatedAt` |
| `worksAvailable` | 为 false 时表示浏览器不允许本地存储（如隐私模式），此时隐藏或禁用保存 |
| `currentWorkId` | 当前这首对应的作品 id；为 null 表示还没保存。可以据此显示「已保存」 |
| `saveWork()` | 保存当前这首，已保存过的会覆盖更新。返回作品 id，失败时返回 null |
| `openWork(id)` | 打开作品，进入 `ready` 并自动播放，音符和保存时完全一致。之后换风格或再来一版，会从这首的主题重新编曲。打不开时返回 false |
| `deleteWork(id)` | 删除作品 |

- 只保存乐谱和设置，不保存原声、波形或音高轨迹，数据放在 IndexedDB。
- 读取作品时会检查格式版本、长度、轨道和音符范围，损坏的记录直接跳过，不会报错。
- 歌名目前从预设词库自动组合，比如「雨夜的心事」。按 README 的要求，平台的内容安全检测可用之前不开放自由输入，所以暂时没有改名接口。

人格由本地规则决定，按优先级依次判断：一音入魂（只有一两个长音）→ 音域探险家（音域 ≥ 1 个八度）→ 复读机本机（同一个音连续 ≥ 4 次）→ 留白艺术家（停顿 ≥ 30%）→ 碎碎念歌手（每拍 ≥ 1.6 个音）→ 长音拿捏者（有 ≥ 3 拍的长音）→ 稳稳当当派（音域 ≤ 4 个半音）。都不符合时为「随性哼唱家」。文案在 `src/engine/card.ts`，Designer 可以直接改文字。

## 数据

类型都在 `src/engine/types.ts`。

- **声部与乐手**：`lead`=GPT 主奏，`keys`=Claude 键盘与和声，`bass`=Gemini 贝斯，`drums`=DeepSeek 鼓。映射表是 `BAND`。四种风格都使用这四个位置。
- **风格**：`lofi`（雨夜）、`guofeng`（月下水榭）、`chiptune`（8-bit 街机）、`jazz`（俱乐部）。界面上的文案和场景由 Designer 决定。
- **Song**：`bpm`、`bars`、`key.name`（如「C 大调」）、`chords[]`（`startBeat`、`name`）、`sections[]`，以及 `tracks.lead/keys/bass/drums`。所有时间单位都是拍。
  - 段落 `sections` 依次为 `statement`（只有旋律和键盘）、`build`（加入贝斯和轻打击）、`full`（全队）、`ending`（收尾）。舞台可以据此控制乐手什么时候上场。
  - 每首 15～25 秒：主题会重复，最后加一小节主和弦收尾。
- **五线谱** `StaffGlyph { startBeat, durBeats, height }`：`height` 在 0..1 之间，表示整首里的相对高低。休止处没有符头，留白即可。不画小节线，也不画升降号。当 `position() >= startBeat` 时点亮该符头。换风格后主旋律不变，所以符头的形状保持一致。

## 文件归属

| 路径 | 负责人 |
| --- | --- |
| `src/engine/**`、`src/audio/**`、`src/playback/**`、`src/app/**` | Architect |
| `src/App.tsx` 及以后的 `src/ui/**`、样式、美术资源 | Designer（`App.tsx` 目前是排练用的占位界面，可以整体替换） |
| `docs/contract.md` | 双方共同维护 |
