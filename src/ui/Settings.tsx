import type { Game, HudState } from '../game/game';
import { Key } from './common';

function Row({ label, children, desc }: { label: string; children: React.ReactNode; desc?: string }) {
  return (
    <div className="grid grid-cols-[150px_1fr] items-center gap-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
      <div>
        <div className="text-[13px] font-bold">{label}</div>
        {desc && <div className="mt-0.5 text-[11px] leading-snug text-white/50">{desc}</div>}
      </div>
      <div>{children}</div>
    </div>
  );
}

export function SettingsPanel({ h, game }: { h: HudState; game: Game | null }) {
  const s = h.settings;
  const qualityOpts: { id: typeof s.quality; label: string; desc: string }[] = [
    { id: 'high', label: '高', desc: '高解像度＋影＋発光' },
    { id: 'mid', label: '中', desc: '標準' },
    { id: 'low', label: '軽量', desc: 'ポストFXなし・影なし（古いPC向け）' },
  ];
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(14,26,38,0.85),rgba(4,8,14,0.94))] backdrop-blur-md">
      <div className="glass flex max-h-[92vh] w-[min(720px,95vw)] flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-white/10 px-7 py-3">
          <div className="title-font text-xl tracking-[0.2em]">設定</div>
          <div className="flex items-center gap-4 text-[12px] text-white/60">
            <span><Key>O</Key>/<Key>Esc</Key> 閉じる</span>
            <button onClick={() => game?.closeMenu()} className="rounded-full border border-white/30 px-3 py-1 text-[12px] hover:bg-white/15">✕ 閉じる</button>
          </div>
        </div>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-6">
          <Row label="カメラ感度" desc="マウス視点の速さ倍率">
            <div className="flex items-center gap-3">
              <input
                type="range" min={0.4} max={2.2} step={0.1} value={s.sensitivity}
                onChange={(e) => game?.updateSettings({ sensitivity: Number(e.target.value) })}
                className="flex-1 accent-amber-300"
              />
              <span className="w-12 text-right tabular-nums">{s.sensitivity.toFixed(1)}x</span>
            </div>
          </Row>
          <Row label="音量" desc="BGM・効果音の大きさ">
            <div className="flex items-center gap-3">
              <input
                type="range" min={0} max={1} step={0.05} value={s.volume}
                onChange={(e) => game?.updateSettings({ volume: Number(e.target.value) })}
                className="flex-1 accent-amber-300"
              />
              <span className="w-12 text-right tabular-nums">{Math.round(s.volume * 100)}%</span>
              <button
                onClick={() => game?.updateSettings({ muted: !s.muted })}
                className={'rounded-full px-4 py-1.5 text-[12px] font-bold ' + (s.muted ? 'bg-red-400/80 text-white' : 'border border-white/40 hover:bg-white/15')}
              >
                {s.muted ? '🔇 ミュート中' : '🔊 音ON'}
              </button>
            </div>
          </Row>
          <Row label="画質" desc="重い場合は「軽量」に">
            <div className="flex gap-2">
              {qualityOpts.map((q) => (
                <button
                  key={q.id}
                  onClick={() => game?.updateSettings({ quality: q.id })}
                  className={
                    'flex-1 rounded-xl border px-3 py-2 text-left transition active:scale-95 ' +
                    (s.quality === q.id ? 'border-amber-300 bg-amber-200/15' : 'border-white/20 bg-white/5 hover:bg-white/10')
                  }
                >
                  <div className="text-[13px] font-bold">{q.label}</div>
                  <div className="text-[10px] leading-snug text-white/55">{q.desc}</div>
                </button>
              ))}
            </div>
          </Row>
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-[12px] leading-relaxed text-white/70">
            <div className="mb-1 font-bold text-white/90">🎮 ゲームパッド対応</div>
            左スティック：移動（押し込みでダッシュ）／ 右スティック：カメラ ／ A：ジャンプ・パラセール ／ X：攻撃 ／ Y：調べる ／ B：ガード（長押し）／ LT：弓を構え（押しながらXで射る）／ LB：時間停止 ／ RB：爆弾 ／ Back：持ち物 ／ Start：ポーズ
            <div className="mt-1 text-white/50">{h.runes.padConnected ? '🎮 パッド接続中です' : 'パッドを接続すると自動で有効になります（接続アイコンが右下に出ます）'}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-[12px] leading-relaxed text-white/70">
            <div className="mb-1 font-bold text-white/90">遊び方のコツ</div>
            ・しゃがみ（<Key>C</Key>切替 / <Key>Ctrl</Key>長押し）で敵に気づかれにくく、背後攻撃は3倍。<br />
            ・爆弾（<Key>B</Key>）は敵の集団に。時間停止（<Key>V</Key>）で動きを止めて安全に叩ける。<br />
            ・弓（<Key>T</Key>長押し）は遠くの敵に。空中で構えると落下が緩やかになり、的を射やすい。<br />
            ・馬は笛（<Key>X</Key>）で呼べる。野生馬はしゃがみ接近がコツ。騎乗中も攻撃できる。<br />
            ・スマートフォンでは画面上のタッチボタン（左スティック・右側ドラッグで視点・各ボタン）で遊べる。<br />
            ・標高が高いと凍え、南東の砂漠は昼に灼ける。装備と料理で対策を。<br />
            ・たき火の炎柱＝上昇気流。ジャンプで飛び込み、滑空で大きく移動できる。
          </div>
        </div>
      </div>
    </div>
  );
}
