import { useEffect, useRef, useState } from 'react';
import { Game, type HudState } from './game/game';
import { hasSave, clearSave } from './game/save';
import { Hud } from './ui/Hud';
import { Inventory } from './ui/Inventory';
import { Slate } from './ui/Slate';
import { Shop } from './ui/Shop';
import { SettingsPanel } from './ui/Settings';
import { Controls } from './ui/common';

/** タッチ操作（左スティック＋右側ドラッグ視点＋ボタン群）。タッチ端末でのみ表示 */
function TouchControls({ game }: { game: Game | null }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const stickRef = useRef<HTMLDivElement>(null);
  const joyId = useRef<number | null>(null);
  const lookId = useRef<number | null>(null);
  const lastLook = useRef({ x: 0, y: 0 });

  const joyMove = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = clientX - (r.left + r.width / 2);
    let dy = clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    const max = r.width / 2 - 6;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    setKnob({ x: dx, y: dy });
    game?.setTouchMove(dx / max, dy / max);
  };
  const joyEnd = () => {
    joyId.current = null;
    setKnob({ x: 0, y: 0 });
    game?.setTouchMove(0, 0);
  };
  const btnCls =
    'pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/50 bg-slate-950/55 text-[12px] font-bold text-white backdrop-blur active:bg-amber-300/70 active:text-slate-900 touch-none select-none';

  return (
    <div className="pointer-events-none absolute inset-0 z-[15]">
      {/* 左スティック */}
      <div
        ref={stickRef}
        className="pointer-events-auto absolute bottom-24 left-5 h-[124px] w-[124px] touch-none rounded-full border border-white/40 bg-slate-950/40 backdrop-blur-sm"
        onPointerDown={(e) => {
          joyId.current = e.pointerId;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          joyMove(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => joyId.current === e.pointerId && joyMove(e.clientX, e.clientY)}
        onPointerUp={joyEnd}
        onPointerCancel={joyEnd}
      >
        <div
          className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full border border-white/60 bg-white/25"
          style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        />
      </div>
      {/* 右側ドラッグで視点 */}
      <div
        className="pointer-events-auto absolute bottom-0 right-0 top-0 w-[45%] touch-none"
        onPointerDown={(e) => {
          lookId.current = e.pointerId;
          lastLook.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (lookId.current !== e.pointerId) return;
          game?.touchLook((e.clientX - lastLook.current.x) * 2.2, (e.clientY - lastLook.current.y) * 2.2);
          lastLook.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (lookId.current = null)}
        onPointerCancel={() => (lookId.current = null)}
      />
      {/* ボタン群 */}
      <div className="absolute bottom-28 right-4 flex w-[132px] flex-wrap justify-end gap-2">
        <button className={btnCls} onPointerDown={(e) => { e.preventDefault(); game?.touchPress('KeyJ'); }}>攻撃</button>
        <button className={btnCls} onPointerDown={(e) => { e.preventDefault(); game?.touchPress('Space'); }}>跳ぶ</button>
        <button className={btnCls} onPointerDown={(e) => { e.preventDefault(); game?.touchPress('KeyE'); }}>調べる</button>
        <button
          className={btnCls + ' border-amber-200/70'}
          onPointerDown={(e) => { e.preventDefault(); game?.touchKey('KeyT', true); }}
          onPointerUp={() => game?.touchKey('KeyT', false)}
          onPointerLeave={() => game?.touchKey('KeyT', false)}
          onPointerCancel={() => game?.touchKey('KeyT', false)}
        >
          弓構え
        </button>
        <button
          className={btnCls}
          onPointerDown={(e) => { e.preventDefault(); game?.touchKey('KeyF', true); }}
          onPointerUp={() => game?.touchKey('KeyF', false)}
          onPointerLeave={() => game?.touchKey('KeyF', false)}
          onPointerCancel={() => game?.touchKey('KeyF', false)}
        >
          ガード
        </button>
        <button className={btnCls} onPointerDown={(e) => { e.preventDefault(); game?.touchPress('KeyB'); }}>爆弾</button>
        <button className={btnCls} onPointerDown={(e) => { e.preventDefault(); game?.touchPress('KeyV'); }}>時間停止</button>
        <button className={btnCls} onPointerDown={(e) => { e.preventDefault(); game?.touchPress('KeyK'); }}>氷柱</button>
        <button className={btnCls} onPointerDown={(e) => { e.preventDefault(); game?.touchPress('KeyX'); }}>笛</button>
      </div>
    </div>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const bigRef = useRef<HTMLCanvasElement>(null);
  const wheelRef = useRef<HTMLCanvasElement>(null);
  const markersRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [saveExists, setSaveExists] = useState(false);
  const [game, setGame] = useState<Game | null>(null);

  useEffect(() => {
    let g: Game | null = null;
    const timer = window.setTimeout(() => {
      try {
        g = new Game({
          canvas: canvasRef.current!,
          mini: miniRef.current!,
          big: bigRef,
          wheel: wheelRef.current!,
          markers: markersRef.current!,
          onHud: setHud,
        });
        gameRef.current = g;
        setGame(g);
      } catch (e) {
        console.error(e);
        setError(e instanceof Error ? e.message : String(e));
      }
    }, 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && !e.repeat) setHelp((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    setSaveExists(hasSave());
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      g?.dispose();
      gameRef.current = null;
    };
  }, []);

  const start = () => {
    clearSave();
    setSaveExists(false);
    gameRef.current?.start(false);
  };
  const cont = () => gameRef.current?.start(true);
  const resume = () => gameRef.current?.resume();

  const h = hud;
  const playing = !!h && h.started && !h.paused;

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-[#0b1620] text-white">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
      <canvas ref={markersRef} className="pointer-events-none absolute inset-0 z-[11]" />
      <canvas ref={wheelRef} width={120} height={120} className="pointer-events-none fixed left-0 top-0 z-[12] opacity-0" />
      <canvas
        ref={miniRef}
        width={380}
        height={380}
        className="pointer-events-none absolute bottom-10 right-5 z-10 h-[216px] w-[216px] drop-shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
        style={{ display: playing && !h?.menu ? 'block' : 'none' }}
      />

      {/* 読み込み */}
      {!h && !error && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0b1620]">
          <div className="title-font text-3xl font-light tracking-[0.4em] text-white/90">WILD HORIZON</div>
          <div className="mt-6 h-[3px] w-56 overflow-hidden rounded bg-white/15">
            <div className="h-full w-1/3 animate-[load_1.2s_ease-in-out_infinite] rounded bg-amber-300" />
          </div>
          <div className="mt-4 text-sm text-white/60">世界を生成しています…</div>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#0b1620] p-8 text-center">
          <div className="text-xl font-bold text-red-300">起動に失敗しました</div>
          <div className="max-w-xl text-sm text-white/70">WebGL2が使えるブラウザ（Chrome / Edge / Firefox の最新版）でお試しください。</div>
          <pre className="max-w-xl whitespace-pre-wrap text-xs text-white/40">{error}</pre>
        </div>
      )}

      {/* タイトル */}
      {h && !h.started && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-between bg-gradient-to-b from-black/60 via-transparent to-black/75 px-6 py-10">
          <div className="mt-6 text-center">
            <div className="text-[11px] tracking-[0.6em] text-amber-200/85">OPEN WORLD ADVENTURE — PROTOTYPE v0.7</div>
            <h1 className="title-font mt-3 text-5xl font-light tracking-[0.35em] text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.75)] sm:text-7xl">WILD HORIZON</h1>
            <div className="mt-2 text-lg tracking-[0.5em] text-white/85">ワイルド・ホライズン</div>
          </div>
          <div className="flex flex-col items-center gap-5">
            <div className="glass rounded-2xl px-7 py-5">
              <Controls />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4">
              {saveExists && (
                <button
                  onClick={cont}
                  className="rounded-full bg-amber-300/95 px-10 py-3 text-lg font-bold tracking-[0.3em] text-slate-900 shadow-[0_4px_22px_rgba(255,210,120,0.4)] transition hover:bg-amber-200 active:scale-95"
                >
                  つづきから
                </button>
              )}
              <button
                onClick={start}
                className="rounded-full border border-white/70 bg-white/10 px-10 py-3 text-lg tracking-[0.3em] text-white backdrop-blur transition hover:bg-white/25 active:scale-95"
              >
                はじめから
              </button>
            </div>
            <div className="text-center text-xs text-white/55">
              クリックでマウスを固定します（Escで解除・一時停止）
              <br />
              {saveExists ? '自動セーブ済み。「つづきから」で再開できます' : '進行は自動でセーブされます'}
            </div>
          </div>
        </div>
      )}

      {h && h.started && !h.paused && !h.menu && typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) && <TouchControls game={game} />}
      {h && h.started && <Hud h={h} help={help} />}
      {h && h.menu === 'inv' && <Inventory h={h} game={game} />}
      {h && h.menu === 'shop' && <Shop h={h} game={game} />}
      {h && h.menu === 'settings' && <SettingsPanel h={h} game={game} />}
      <Slate h={h} game={game} bigRef={bigRef} />

      {/* 旅の石版でのワープ演出 */}
      {h && h.warp > 0 && <div key={h.warp} className="pointer-events-none absolute inset-0 z-40 animate-[warp_1s_ease-out_forwards] bg-white" />}

      {/* 一時停止 */}
      {h && h.started && h.paused && (
        <div className="absolute inset-0 z-40 flex cursor-pointer flex-col items-center justify-center gap-6 bg-black/60 backdrop-blur-sm" onClick={resume}>
          <div className="title-font text-4xl font-light tracking-[0.4em]">PAUSE</div>
          <div className="glass rounded-2xl px-7 py-5">
            <Controls />
          </div>
          <button className="rounded-full border border-white/70 bg-white/10 px-10 py-2.5 tracking-[0.3em] hover:bg-white/25">クリックで再開</button>
        </div>
      )}
    </div>
  );
}
