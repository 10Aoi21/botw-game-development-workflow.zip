import type { ReactNode } from 'react';

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="mx-[2px] inline-block min-w-[22px] rounded-md border border-white/40 bg-white/90 px-1.5 py-[1px] text-center text-[11px] font-bold text-slate-800 shadow-[0_2px_0_rgba(0,0,0,0.35)]">
      {children}
    </kbd>
  );
}

export function Controls() {
  const rows: [ReactNode, string][] = [
    [<><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key></>, '移動'],
    [<Key>Shift</Key>, 'ダッシュ（スタミナ消費）'],
    [<Key>Space</Key>, 'ジャンプ ／ 空中でもう一度：パラセール ／ 直撃直前にジャンプで見切り'],
    [<span className="text-[11px]">崖・塔に向かって進む</span>, 'よじ登る'],
    [<Key>左クリック</Key>, '攻撃（3連コンボ）'],
    [<><Key>右クリック</Key>/<Key>F</Key></>, 'ガード（直撃直前のガードでパリィ：敵が大きく怯む）'],
    [<Key>E</Key>, '話す・拾う・起動・料理'],
    [<Key>R</Key>, '食べ物で回復'],
    [<><Key>Q</Key>/<Key>1</Key>〜<Key>4</Key></>, '武器の切り替え'],
    [<Key>Tab</Key>, '持ち物（武器・料理）'],
    [<Key>M</Key>, '旅の石版（地図・ピン・記憶）'],
    [<><Key>C</Key> / <Key>Ctrl</Key></>, 'しゃがみ（ステルス）／ 崖では手を離す'],
    [<><Key>B</Key> / <Key>V</Key> / <Key>K</Key></>, '爆弾ルーン ／ 時間停止ルーン ／ 氷柱ルーン'],
    [<><Key>T</Key>長押し+クリック</>, '弓を構えて射る（空中では落下が緩やか）'],
    [<><Key>X</Key> / 馬に近づいて<Key>E</Key></>, '笛で馬を呼ぶ ／ 乗る・下馬（騎乗中E）'], 
    [<Key>O</Key>, '設定（感度・音量・画質）'],
    [<><Key>P</Key><Key>N</Key></>, '一時停止 ／ 音のON・OFF'],
  ];
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 text-left text-[13px] text-white/90">
      {rows.map(([k, d], i) => (
        <div key={i} className="contents">
          <div className="whitespace-nowrap text-right">{k}</div>
          <div>{d}</div>
        </div>
      ))}
    </div>
  );
}

export function StatBar({ label, value, color = '#f0d58a', text }: { label: string; value: number; color?: string; text: string }) {
  return (
    <div className="flex items-center gap-3 text-[12px]">
      <div className="w-[64px] text-white/70">{label}</div>
      <div className="h-[7px] flex-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full" style={{ width: `${Math.max(3, Math.min(100, value * 100))}%`, background: color }} />
      </div>
      <div className="w-[64px] text-right tabular-nums text-white/90">{text}</div>
    </div>
  );
}

export function fmtTime(h: number) {
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
