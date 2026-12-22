import { useState, type RefObject } from 'react';
import type { Game, HudState, SlateTab } from '../game/game';
import { PIN_COLORS } from '../game/beacons';
import { PinGlyph } from './icons';
import { Key } from './common';

const TABS: { id: SlateTab; label: string }[] = [
  { id: 'map', label: '地図' },
  { id: 'memory', label: '記憶' },
  { id: 'quest', label: '冒険記録' },
];

export function Slate({ h, game, bigRef }: { h: HudState | null; game: Game | null; bigRef: RefObject<HTMLCanvasElement | null> }) {
  const [memSel, setMemSel] = useState<string | null>(null);
  // ゲーム生成時に地図キャンバスが必要なので、HUDが届く前から常にDOMへ置いておく
  if (!h) {
    return (
      <div style={{ display: 'none' }}>
        <canvas ref={bigRef} width={1100} height={680} />
      </div>
    );
  }
  const open = h.menu === 'slate';
  const tab = h.slateTab;
  const s = h.slate;

  const mp = (kind: 'down' | 'move' | 'up' | 'wheel' | 'leave', e: React.MouseEvent<HTMLCanvasElement> | React.WheelEvent<HTMLCanvasElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    game?.mapPointer(kind, e.clientX - r.left, e.clientY - r.top, r.width, r.height, 'deltaY' in e ? e.deltaY : 0, 'button' in e ? e.button : 0);
  };

  const mem = s.memories.find((m) => m.id === memSel) ?? null;
  const unlocked = s.memories.filter((m) => m.unlocked).length;

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(8,26,38,0.9),rgba(3,8,14,0.96))] backdrop-blur-md"
      style={{ display: open ? 'flex' : 'none' }}
    >
      <div className="glass flex h-[min(780px,94vh)] w-[min(1320px,97vw)] flex-col overflow-hidden rounded-3xl border-cyan-200/25">
        {/* ヘッダー */}
        <div className="flex items-center justify-between border-b border-cyan-200/15 px-7 py-3">
          <div className="flex items-center gap-5">
            <div className="title-font text-[15px] tracking-[0.35em] text-cyan-200/90">旅の石版</div>
            <div className="flex items-center gap-1">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => game?.setSlateTab(t.id)}
                  className={
                    'relative px-5 py-2 text-[15px] font-bold tracking-widest transition ' +
                    (tab === t.id ? 'text-cyan-200' : 'text-white/50 hover:text-white/90')
                  }
                >
                  {t.label}
                  {tab === t.id && <span className="absolute inset-x-3 -bottom-[13px] h-[3px] rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(110,230,255,0.8)]" />}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-4 text-[12px] text-white/50">
            <span><Key>M</Key>/<Key>Esc</Key> 閉じる　<Key>Tab</Key> 持ち物</span>
            <button onClick={() => game?.closeMenu()} className="rounded-full border border-white/30 px-3 py-1 text-white/80 hover:bg-white/15">✕ 閉じる</button>
          </div>
        </div>

        <div className="min-h-0 flex-1">
          {/* ───── 地図 ───── */}
          <div className="grid h-full grid-cols-[1fr_290px] gap-4 p-4" style={{ display: tab === 'map' ? 'grid' : 'none' }}>
            <div className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-2xl border border-cyan-200/20 bg-[#0a1620]">
              <canvas
                ref={bigRef}
                width={1100}
                height={680}
                className="h-full w-full cursor-crosshair"
                style={{ objectFit: 'contain' }}
                onMouseDown={(e) => mp('down', e)}
                onMouseMove={(e) => mp('move', e)}
                onMouseUp={(e) => mp('up', e)}
                onMouseLeave={(e) => mp('leave', e)}
                onWheel={(e) => mp('wheel', e)}
                onContextMenu={(e) => e.preventDefault()}
              />
              <div className="pointer-events-none absolute bottom-2 left-3 rounded-full bg-black/55 px-3 py-1 text-[11px] text-white/75">
                クリック：ピンを立てる／外す　ドラッグ：移動　ホイール：拡大縮小　右クリック：取り消し
              </div>
            </div>

            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="mb-2 text-[11px] tracking-[0.3em] text-cyan-200/80">マップ切り替え</div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['terrain', '🗺 地形'],
                      ['elev', '⛰ 標高'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      onClick={() => game?.setMapLayer(k)}
                      className={'rounded-lg border px-2 py-2 text-[13px] font-semibold transition ' + (s.layer === k ? 'border-cyan-300 bg-cyan-300/15 text-cyan-100' : 'border-white/15 text-white/70 hover:bg-white/10')}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => game?.toggleMapIcons()}
                  className={'mt-2 w-full rounded-lg border px-2 py-1.5 text-[12px] transition ' + (s.icons ? 'border-white/30 text-white/85' : 'border-white/15 text-white/45')}
                >
                  {s.icons ? '☑' : '☐'} 地名・アイコンを表示
                </button>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-[11px] tracking-[0.3em] text-cyan-200/80">ピン（{s.pins.length}/10）</div>
                  {s.pins.length > 0 && (
                    <button onClick={() => game?.clearPins()} className="text-[11px] text-white/50 underline hover:text-white/80">
                      すべて消す
                    </button>
                  )}
                </div>
                <div className="mb-2 flex gap-2">
                  {PIN_COLORS.map((c, i) => (
                    <button
                      key={c}
                      onClick={() => game?.setPinType(i)}
                      className={'flex h-9 w-9 items-center justify-center rounded-lg border transition ' + (s.pinType === i ? 'border-white bg-white/15' : 'border-white/15 hover:bg-white/10')}
                    >
                      <PinGlyph color={c} size={20} />
                    </button>
                  ))}
                </div>
                {s.pins.length === 0 ? (
                  <div className="text-[12px] leading-relaxed text-white/45">地図をクリックしてピンを立てよう。コンパスと光の柱で場所を追える。</div>
                ) : (
                  <div className="flex max-h-[150px] flex-col gap-1 overflow-y-auto">
                    {s.pins.map((p, i) => (
                      <div key={i} className="flex items-center gap-2 rounded-lg bg-black/20 px-2 py-1 text-[12px]">
                        <PinGlyph color={PIN_COLORS[p.type % PIN_COLORS.length]} size={15} />
                        <button className="flex-1 text-left hover:text-cyan-200" onClick={() => game?.focusPin(i)}>
                          ピン {i + 1}
                        </button>
                        <button className="text-white/40 hover:text-red-300" onClick={() => game?.removePin(i)}>
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="mb-2 text-[11px] tracking-[0.3em] text-cyan-200/80">選んだ場所</div>
                {s.sel ? (
                  <>
                    <div className="text-[14px] font-bold">{s.sel.name}</div>
                    <div className="mt-0.5 text-[12px] text-white/55">{s.sel.kind === 'tower' ? '観測塔' : '祠'}{s.sel.travel ? '（移動できる）' : '（まだ移動できない）'}</div>
                    <button
                      disabled={!s.sel.travel}
                      onClick={() => game?.fastTravel()}
                      className="mt-2 w-full rounded-full bg-cyan-300 py-2 text-[13px] font-bold tracking-widest text-slate-900 shadow-[0_3px_14px_rgba(110,230,255,0.3)] transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      ここへ移動する
                    </button>
                    {!s.sel.travel && <div className="mt-1.5 text-[11px] text-white/45">塔を起動／祠をクリアすると移動できる</div>}
                  </>
                ) : (
                  <div className="text-[12px] leading-relaxed text-white/45">起動した塔やクリアした祠のアイコンをクリックすると、そこへ一瞬で移動できる。</div>
                )}
              </div>

              <div className="mt-auto rounded-2xl border border-white/10 bg-white/5 p-3 text-[11.5px] leading-relaxed text-white/60">
                <div><span className="text-orange-300">◆</span> 観測塔　<span className="text-cyan-300">◆</span> 起動済み・クリア済み</div>
                <div><span className="text-yellow-200">◆</span> 祠　<span className="text-red-400">●</span> 野営地　<span className="text-amber-200">◆</span> 目標</div>
              </div>
            </div>
          </div>

          {/* ───── 記憶 ───── */}
          {tab === 'memory' && (
            <div className="h-full overflow-y-auto p-6">
              {mem && mem.unlocked ? (
                <div className="mx-auto flex max-w-[980px] flex-col gap-4">
                  <button onClick={() => setMemSel(null)} className="self-start text-[13px] text-white/60 hover:text-white">← 記憶の一覧へ</button>
                  <div className="grid grid-cols-[1.25fr_1fr] gap-6">
                    <div className="overflow-hidden rounded-2xl border border-white/20 bg-black/40 shadow-2xl">
                      {mem.thumb ? (
                        <img src={mem.thumb} alt={mem.title} className="aspect-video w-full object-cover" />
                      ) : (
                        <div className="flex aspect-video items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-white/30">写真を現像中…</div>
                      )}
                    </div>
                    <div className="flex flex-col justify-center">
                      <div className="title-font text-[11px] tracking-[0.4em] text-cyan-200/70">MEMORY {String(s.memories.indexOf(mem) + 1).padStart(2, '0')}</div>
                      <div className="mt-1 text-3xl font-bold tracking-widest">{mem.title}</div>
                      <div className="my-3 h-px w-24 bg-gradient-to-r from-cyan-300/80 to-transparent" />
                      <p className="text-[14.5px] leading-[1.9] text-white/85">{mem.text}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-4 flex items-baseline gap-3">
                    <div className="text-[18px] font-bold tracking-widest">思い出したこと</div>
                    <div className="text-[13px] text-white/55">{unlocked} / {s.memories.length}</div>
                  </div>
                  <div className="grid grid-cols-4 gap-4">
                    {s.memories.map((m, i) => (
                      <button
                        key={m.id}
                        disabled={!m.unlocked}
                        onClick={() => setMemSel(m.id)}
                        className={'group overflow-hidden rounded-2xl border text-left transition ' + (m.unlocked ? 'border-white/20 bg-white/5 hover:-translate-y-0.5 hover:border-cyan-300/70 hover:bg-white/10' : 'cursor-default border-white/10 bg-black/20')}
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                          {m.unlocked ? (
                            m.thumb ? (
                              <img src={m.thumb} alt="" className="h-full w-full object-cover transition group-hover:scale-105" />
                            ) : (
                              <div className="flex h-full items-center justify-center text-[11px] text-white/30">現像中…</div>
                            )
                          ) : (
                            <div className="flex h-full items-center justify-center bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.03)_0_8px,transparent_8px_16px)] text-3xl text-white/20">？</div>
                          )}
                          <div className="absolute left-2 top-1.5 text-[10px] font-bold text-white/70 [text-shadow:0_1px_3px_#000]">{String(i + 1).padStart(2, '0')}</div>
                        </div>
                        <div className="px-3 py-2">
                          <div className="text-[13px] font-bold">{m.unlocked ? m.title : '？？？'}</div>
                          <div className="text-[11px] text-white/45">{m.unlocked ? '思い出した' : m.hint}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ───── 冒険記録 ───── */}
          {tab === 'quest' && (
            <div className="grid h-full grid-cols-[1.3fr_1fr] gap-8 overflow-y-auto p-7">
              <div>
                <div className="mb-3 text-[12px] tracking-[0.3em] text-amber-200/80">メインクエスト — 第一章 星のめざめ</div>
                <div className="relative ml-2 flex flex-col gap-3 border-l border-white/15 pl-6">
                  {(() => {
                    const mains = s.quests.filter((q) => q.main);
                    const curId = mains.find((q) => !q.done)?.id;
                    return mains.map((q) => (
                      <div key={q.id} className="relative">
                        <span
                          className={
                            'absolute -left-[33px] top-1 flex h-4 w-4 items-center justify-center rounded-full border text-[9px] ' +
                            (q.done ? 'border-emerald-300 bg-emerald-400 text-slate-900' : q.id === curId ? 'border-amber-300 bg-amber-300/30 shadow-[0_0_10px_rgba(255,210,120,0.7)]' : 'border-white/30 bg-slate-900')
                          }
                        >
                          {q.done ? '✓' : ''}
                        </span>
                        <div className={'rounded-xl border px-4 py-2.5 ' + (q.id === curId ? 'border-amber-300/60 bg-amber-200/10' : 'border-white/10 bg-white/5')}>
                          <div className="flex items-center gap-2">
                            <div className={'text-[14px] font-bold ' + (q.done ? 'text-white/50 line-through' : '')}>{q.title}</div>
                            {q.progress && <span className="text-[12px] text-white/60">{q.progress}</span>}
                            {q.id === curId && <span className="ml-auto rounded-full bg-amber-300 px-2 py-[1px] text-[10px] font-black text-slate-900">追跡中</span>}
                          </div>
                          <div className="mt-0.5 text-[12px] leading-relaxed text-white/60">{q.desc}</div>
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              </div>
              <div>
                <div className="mb-3 text-[12px] tracking-[0.3em] text-cyan-200/80">サブクエスト</div>
                <div className="flex flex-col gap-3">
                  {s.quests
                    .filter((q) => !q.main)
                    .map((q) => (
                      <div key={q.id} className={'rounded-xl border px-4 py-3 ' + (q.done ? 'border-emerald-300/30 bg-emerald-300/5' : 'border-white/10 bg-white/5')}>
                        <div className="flex items-center gap-2">
                          <span className={q.done ? 'text-emerald-300' : 'text-white/30'}>{q.done ? '✓' : '○'}</span>
                          <div className={'text-[14px] font-bold ' + (q.done ? 'text-white/55' : '')}>{q.title}</div>
                          {q.progress && <span className="ml-auto text-[12px] tabular-nums text-white/65">{q.progress}</span>}
                        </div>
                        <div className="mt-0.5 pl-6 text-[12px] text-white/55">{q.desc}</div>
                      </div>
                    ))}
                </div>
                <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4 text-[12px] leading-relaxed text-white/55">
                  金色の光の柱と画面上部のコンパスが、いま追っている目標を指している。地図にピンを立てて、自分だけの目的地も作れる。
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
