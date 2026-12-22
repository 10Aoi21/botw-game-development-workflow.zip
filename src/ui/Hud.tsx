import { HeartIcon, WeaponIcon, EffectIcon } from './icons';
import { Key, fmtTime, Controls } from './common';
import { EFFECT_LABEL, EFFECT_COLOR } from '../game/items';
import type { HudState } from '../game/game';

function Hearts({ hp, maxHp }: { hp: number; maxHp: number }) {
  const n = Math.ceil(maxHp / 4);
  return (
    <div className="flex max-w-[360px] flex-wrap gap-[1px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]">
      {Array.from({ length: n }, (_, i) => (
        <HeartIcon key={i} size={25} fill={Math.max(0, Math.min(1, (hp - i * 4) / 4))} />
      ))}
    </div>
  );
}

function durColor(ratio: number) {
  return ratio > 0.5 ? '#8be84f' : ratio > 0.25 ? '#ffb02e' : '#ff4a3a';
}

export function Hud({ h, help }: { h: HudState; help: boolean }) {
  const night = h.hour < 5.5 || h.hour > 19.5;
  const weatherIcon = h.weather > 0.5 ? '🌧' : night ? '🌙' : h.hour < 7.5 || h.hour > 17.5 ? '🌇' : '☀️';
  const shadow = '[text-shadow:0_1px_4px_rgba(0,0,0,0.9)]';
  return (
    <>
      {/* 左上：ハートとバフ */}
      <div className="pointer-events-none absolute left-5 top-4 z-10">
        <Hearts hp={h.hp} maxHp={h.maxHp} />
        <div className="mt-1.5 flex items-center gap-1.5">
          {h.armor.defense > 0 && (
            <span className="glass-soft rounded-full px-2.5 py-0.5 text-[11px] font-bold text-sky-200" title="防御力（受けるダメージ軽減）">🛡 {h.armor.defense}</span>
          )}
          {h.crouching && (
            <span className="rounded-full bg-emerald-500/85 px-2.5 py-0.5 text-[11px] font-bold text-white shadow">しゃがみ中（敵に気づかれにくい）</span>
          )}
          {h.inUpdraft && (
            <span className="animate-pulse rounded-full bg-sky-400/85 px-2.5 py-0.5 text-[11px] font-bold text-white shadow">🌀 上昇気流</span>
          )}
          {h.flow > 0 && (
            <span className="animate-pulse rounded-full bg-cyan-300/95 px-2.5 py-0.5 text-[11px] font-black text-slate-900 shadow">⚡ 見切り連撃中！</span>
          )}
          {h.hasBow && (
            <span className="glass-soft rounded-full px-2.5 py-0.5 text-[11px] font-bold text-amber-100" title="矢の残り（T長押しで構え、クリックで射る）">🏹 ×{h.arrows}</span>
          )}
          {h.riding && (
            <span className="flex items-center gap-2 rounded-full bg-amber-500/85 px-2.5 py-0.5 text-[11px] font-bold text-white shadow">
              🐎 {h.riding.name}
              <span className="h-[5px] w-16 overflow-hidden rounded-full bg-black/40">
                <span className={'block h-full ' + (h.riding.exhausted ? 'bg-red-300' : 'bg-amber-200')} style={{ width: `${Math.round(h.riding.staminaRatio * 100)}%` }} />
              </span>
              {h.riding.exhausted ? '疲労中' : '疾走可'}
            </span>
          )}
        </div>
        {h.buffs.length > 0 && (
          <div className="mt-2 flex gap-2">
            {h.buffs.map((b) => (
              <div
                key={b.effect}
                title={EFFECT_LABEL[b.effect]}
                className="glass-soft relative flex items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3 text-[11px]"
                style={{ borderColor: EFFECT_COLOR[b.effect] + '88' }}
              >
                <EffectIcon effect={b.effect} className="h-5 w-5" />
                <span className="font-semibold" style={{ color: EFFECT_COLOR[b.effect] }}>
                  {'★'.repeat(b.level)}
                </span>
                <span className="tabular-nums text-white/80">
                  {Math.floor(b.t / 60)}:{String(Math.floor(b.t % 60)).padStart(2, '0')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 上部中央：目標 */}
      {h.objective && !h.dialogue && (
        <div className={`pointer-events-none absolute left-1/2 top-[88px] z-10 -translate-x-1/2 text-center ${shadow}`}>
          <div className="flex items-center justify-center gap-2 text-[14px] font-bold tracking-wider">
            <span className={h.objective.trial ? 'text-cyan-300' : 'text-amber-300'}>◆</span>
            <span>{h.objective.title}</span>
            {h.objective.dist !== null && <span className="tabular-nums text-[13px] font-medium text-white/70">{h.objective.dist}m</span>}
          </div>
          <div className={`mt-0.5 text-[12px] ${h.objective.trial ? 'text-cyan-100' : 'text-white/75'}`}>{h.objective.sub}</div>
        </div>
      )}

      {/* 弓の照準 */}
      {h.aiming && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-10 w-10">
            <span className="absolute left-1/2 top-0 h-3 w-[2px] -translate-x-1/2 bg-white/90 shadow" />
            <span className="absolute bottom-0 left-1/2 h-3 w-[2px] -translate-x-1/2 bg-white/90 shadow" />
            <span className="absolute left-0 top-1/2 h-[2px] w-3 -translate-y-1/2 bg-white/90 shadow" />
            <span className="absolute right-0 top-1/2 h-[2px] w-3 -translate-y-1/2 bg-white/90 shadow" />
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" />
          </div>
        </div>
      )}

      {/* ボス体力バー */}
      {h.boss && (
        <div className="pointer-events-none absolute left-1/2 top-[138px] z-10 w-[min(560px,80vw)] -translate-x-1/2">
          <div className="mb-1 text-center text-[13px] font-bold tracking-[0.25em] text-amber-200" style={{ textShadow: '0 1px 6px #000' }}>
            {h.boss.name}{h.boss.phase2 ? ' ― 第2形態' : ''}
          </div>
          <div className="h-[14px] overflow-hidden rounded-full border border-amber-200/70 bg-black/70 shadow-[0_2px_14px_rgba(0,0,0,0.7)]">
            <div
              className={'h-full rounded-full transition-[width] duration-200 ' + (h.boss.phase2 ? 'bg-gradient-to-r from-purple-500 via-fuchsia-400 to-amber-300' : 'bg-gradient-to-r from-red-500 via-orange-400 to-amber-300')}
              style={{ width: `${Math.max(0, Math.min(100, h.boss.ratio * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* 右上：時刻・場所・ルピー */}
      <div className="pointer-events-none absolute right-5 top-4 z-10 flex flex-col items-end gap-1.5">
        <div className="glass-soft flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px]">
          <span>{weatherIcon}</span>
          <span className="tabular-nums">{fmtTime(h.hour)}</span>
          <span className="text-white/35">|</span>
          <span className="max-w-[150px] truncate">{h.region || '—'}</span>
        </div>
        <div className="glass-soft flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold">
          <span className="text-emerald-300">◆</span>
          <span className="tabular-nums">{h.rupees}</span>
        </div>
        {/* 気温 */}
        <div
          className={
            'glass-soft flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-semibold ' +
            (h.tempKind === 'freezing' || h.tempKind === 'scorching'
              ? 'animate-pulse border-red-300/80 text-red-100'
              : h.tempKind === 'cold'
                ? 'text-sky-100'
                : h.tempKind === 'hot'
                  ? 'text-orange-100'
                  : 'text-white/85')
          }
          title={`気温 ${h.temp}℃ ／ 防寒 ${h.armor.coldResist}・耐暑 ${h.armor.heatResist}`}
        >
          <span>{h.tempKind === 'freezing' || h.tempKind === 'cold' ? '❄' : h.tempKind === 'hot' || h.tempKind === 'scorching' ? '☀' : '🌡'}</span>
          <span className="tabular-nums">{h.temp}℃</span>
          <span className="text-white/60">
            {h.tempKind === 'freezing' ? '凍える危険！' : h.tempKind === 'cold' ? '寒い' : h.tempKind === 'scorching' ? '灼熱！' : h.tempKind === 'hot' ? '暑い' : '快適'}
          </span>
          {h.tempSeverity > 0 && (
            <span className="text-[11px] text-white/70">
              対策 {h.tempKind === 'cold' || h.tempKind === 'freezing' ? `防寒${h.armor.coldResist}` : `耐暑${h.armor.heatResist}`}
            </span>
          )}
        </div>
      </div>

      {/* 通知 */}
      <div className="pointer-events-none absolute left-5 top-[96px] z-10 flex w-[320px] flex-col gap-1.5">
        {h.toasts.map((t) => (
          <div
            key={t.id}
            className={
              'animate-[toastIn_0.3s_ease-out] rounded-lg border-l-[3px] px-3 py-1.5 text-[13px] leading-snug shadow-lg backdrop-blur-md ' +
              (t.kind === 'good'
                ? 'border-emerald-300 bg-emerald-950/70'
                : t.kind === 'warn'
                  ? 'border-red-400 bg-red-950/70'
                  : t.kind === 'item'
                    ? 'border-amber-300 bg-amber-950/65'
                    : t.kind === 'tip'
                      ? 'border-cyan-300 bg-slate-900/80 text-cyan-50'
                      : 'border-white/50 bg-slate-950/65')
            }
          >
            {t.kind === 'tip' && <span className="mr-1.5 text-cyan-300">💡</span>}
            {t.text}
          </div>
        ))}
      </div>

      {/* 地名バナー */}
      {h.banner && (
        <div key={h.banner.text} className="pointer-events-none absolute left-0 right-0 top-[26%] z-10 flex animate-[banner_4.5s_ease-in-out_forwards] flex-col items-center">
          <div className="title-font text-4xl font-light tracking-[0.35em] text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)] sm:text-5xl">{h.banner.text}</div>
          <div className="mt-2 h-px w-72 bg-gradient-to-r from-transparent via-amber-200/90 to-transparent" />
          <div className="mt-2 text-sm tracking-[0.3em] text-amber-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">{h.banner.sub}</div>
        </div>
      )}

      {/* プロンプト・ヒント */}
      <div className="pointer-events-none absolute bottom-24 left-0 right-0 z-10 flex flex-col items-center gap-2">
        {/* ルーン */}
        {!h.dialogue && (
          <div className="flex gap-2">
            <div className={'glass-soft flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-bold ' + (h.runes.bombReady >= 1 ? 'text-sky-200' : 'opacity-55')}>
              <span>💣</span><span>爆弾</span><Key>B</Key>
              <span className="h-[5px] w-12 overflow-hidden rounded-full bg-white/20"><span className="block h-full bg-sky-300" style={{ width: `${h.runes.bombReady * 100}%` }} /></span>
              {h.runes.bombs > 0 && <span className="text-white/70">×{h.runes.bombs}</span>}
            </div>
            <div className={'glass-soft flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-bold ' + (h.runes.stasisReady >= 1 ? 'text-cyan-200' : 'opacity-55')}>
              <span>⏱</span><span>時間停止</span><Key>V</Key>
              <span className="h-[5px] w-12 overflow-hidden rounded-full bg-white/20"><span className="block h-full bg-cyan-300" style={{ width: `${h.runes.stasisReady * 100}%` }} /></span>
            </div>
            <div className={'glass-soft flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-bold ' + (h.runes.iceReady >= 1 ? 'text-indigo-200' : 'opacity-55')}>
              <span>🧊</span><span>氷柱</span><Key>K</Key>
              <span className="h-[5px] w-12 overflow-hidden rounded-full bg-white/20"><span className="block h-full bg-indigo-300" style={{ width: `${h.runes.iceReady * 100}%` }} /></span>
              {h.runes.iceCount > 0 && <span className="text-white/70">×{h.runes.iceCount}</span>}
            </div>
          </div>
        )}
        {h.prompt && !h.dialogue && (
          <div className="glass flex items-center gap-3 rounded-full px-6 py-2 text-base font-semibold shadow-xl">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white text-sm font-black text-slate-900">E</span>
            {h.prompt.replace(/^E:\s*/, '')}
          </div>
        )}
        {h.hint && <div className="glass-soft rounded-full px-4 py-1 text-xs text-white/85">{h.hint}</div>}
      </div>

      {/* 会話 */}
      {h.dialogue && (
        <div className="glass absolute bottom-8 left-1/2 z-20 w-[min(780px,92vw)] -translate-x-1/2 rounded-2xl px-7 py-4">
          <div className="mb-1 flex items-center gap-2 text-sm font-bold tracking-widest text-amber-200">
            <span className="inline-block h-2 w-2 rotate-45 bg-amber-300" />
            {h.dialogue.name}
          </div>
          <div className="min-h-[3.4em] text-[15px] leading-relaxed">{h.dialogue.line}</div>
          <div className="mt-1 flex justify-between text-xs text-white/50">
            <span>
              {h.dialogue.idx + 1} / {h.dialogue.total}
            </span>
            <span className="animate-pulse">▼ E / クリックで次へ</span>
          </div>
        </div>
      )}

      {/* 左下：武器バー */}
      <div className="pointer-events-none absolute bottom-10 left-5 z-10 flex flex-col gap-1.5">
        <div className="flex items-end gap-2">
          <div className="glass-soft rounded-lg px-2.5 py-1 text-[12px] font-semibold">
            {h.weapon.name}
            <span className="ml-2 text-white/60">{h.weapon.dur < 0 ? '耐久 —' : `耐久 ${h.weapon.dur}/${h.weapon.max}`}</span>
          </div>
        </div>
        <div className="flex gap-1.5">
          {h.weapon.slots.map((sl, i) => {
            const cur = i === h.weapon.slot;
            const low = sl.id && sl.dur / sl.max < 0.25;
            return (
              <div
                key={i}
                className={
                  'relative flex items-center justify-center rounded-xl border backdrop-blur-md transition-all ' +
                  (cur ? 'h-[54px] w-[54px] border-amber-300 bg-amber-200/20 shadow-[0_0_14px_rgba(255,210,120,0.4)]' : 'h-[44px] w-[44px] translate-y-[5px] border-white/25 bg-slate-950/50') +
                  (low ? ' animate-pulse' : '')
                }
              >
                {sl.id ? <WeaponIcon id={sl.id} className={cur ? 'h-8 w-8' : 'h-6 w-6'} /> : <span className="text-white/25">·</span>}
                <span className="absolute -left-1.5 -top-1.5 rounded bg-black/85 px-1 text-[9px] font-bold text-white/85">{i + 1}</span>
                {sl.id && (
                  <span className="absolute bottom-1 left-1.5 right-1.5 h-[3px] overflow-hidden rounded-full bg-white/25">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(5, Math.round((sl.dur / sl.max) * 100))}%`, background: durColor(sl.dur / sl.max) }} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 右下：ミニマップ下のキー案内 */}
      <div className="pointer-events-none absolute bottom-3 right-5 z-10 flex items-center gap-3 text-[11px] text-white/70">
        <span><Key>Tab</Key> 持ち物</span>
        <span><Key>M</Key> 石版</span>
        <span><Key>R</Key> 食べる</span>
        <span><Key>O</Key> 設定</span>
        <span><Key>H</Key> 操作</span>
        {h.runes.padConnected && <span title="ゲームパッド接続中">🎮</span>}
        <span>{h.muted ? '🔇' : '🔊'}</span>
      </div>

      {help && (
        <div className="glass absolute bottom-24 left-5 z-30 rounded-xl px-5 py-4">
          <Controls />
        </div>
      )}

      {h.dead && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(120,0,0,0.25),rgba(0,0,0,0.88))]">
          <div className="title-font text-5xl font-light tracking-[0.4em] text-red-200">力尽きた…</div>
        </div>
      )}
    </>
  );
}
