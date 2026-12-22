/**
 * WILD REALM smoke test — DOM/WebGLをスタブしてゲームロジックを回す。
 * `npm run smoke`
 */
import "./stub"; // 最初に環境スタブ

import { Game } from "../src/game";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    console.error(`✗ ${msg}`);
    process.exitCode = 1;
    throw new Error(msg);
  }
}

async function main() {
  const root = document.getElementById("root")!;
  const game = new Game(root);

  // タイトル→新規開始（リスナーはhud.rootに乗っている）
  game.hud.root.dispatchEvent(new CustomEvent("game-start", { detail: { load: false } }));
  const afterStart = game.state as string;
  assert(afterStart === "playing", "タイトルからプレイ中へ遷移");
  assert(Number.isFinite(game.player.pos.y), "プレイヤー位置が有限");

  // 初期状態
  assert(game.player.heartsMax === 3, "初期ハート3");
  assert(game.player.arrows === 8, "初期矢8");
  assert(game.player.weapons.length === 1, "初期武器は素手のみ");

  // フレームを回す
  for (let i = 0; i < 30; i++) {
    (game as unknown as { frame: () => void }).frame();
  }
  assert(game.player.pos.y > -50 && game.player.pos.y < 200, "落下しすぎていない");

  // 武器の付与とコンボ破損
  assert(game.player.addWeapon("rusty"), "武器を追加");
  const rustyIdx = game.player.weapons.findIndex((w) => w.id === "rusty");
  game.player.weaponIdx = rustyIdx;
  const before = game.player.weapons[rustyIdx]!.dur;
  const wCount = Number(game.player.weapons.length);
  assert(wCount === 2, "武器2枠");
  for (let i = 0; i < before; i++) game.player.startAttack();
  assert(
    !game.player.weapons.some((w) => w.id === "rusty") || game.player.weapons[rustyIdx]?.dur < before,
    "耐久が減る（破損）",
  );

  // ダメージ・無敵・死亡
  const dmg1 = game.player.damage(1);
  assert(dmg1 === true, "ダメージが通る");
  const dmg2 = game.player.damage(1);
  assert(dmg2 === false, "無敵時間で無効");
  game.player.invuln = 0;
  game.player.hearts = 1;
  const dmg3 = game.player.damage(2);
  assert(dmg3 === true && game.player.dead, "死亡状態へ");
  game.player.respawn(game.world.spawn, 0);
  assert(!game.player.dead && game.player.hearts >= 1, "リスポーン");

  // ルーン（爆弾は最初から解放）
  assert((game as unknown as { runeUnlocked: boolean[] }).runeUnlocked[0] === true, "爆弾は解放済み");
  (game as unknown as { selectedRune: number }).selectedRune = 0;
  (game as unknown as { castRune: () => void }).castRune();
  assert((game as unknown as { bomb: { active: boolean } | null }).bomb?.active === true, "爆弾が出た");

  // セーブ→ロード
  (game as unknown as { saveNow: () => void }).saveNow();
  const raw = localStorage.getItem("wild-realm-save-v1");
  assert(raw && raw.length > 10, "セーブデータが書かれた");
  const parsed = JSON.parse(raw!);
  assert(Array.isArray(parsed.player.pos), "セーブに座標がある");

  // 塔起動で探索
  const tw = game.world.towers[0];
  (game as unknown as { exploreCircle: (x: number, z: number, r: number) => void }).exploreCircle(tw.x, tw.z, 300);
  (game as unknown as { activateTower: (t: unknown) => void }).activateTower(tw);
  assert(tw.active === true, "塔が起動");
  assert(
    (game as unknown as { runeUnlocked: boolean[] }).runeUnlocked[2] === true,
    "塔起動で氷柱ルーン解放",
  );

  // 祠の試練
  const sh = game.world.shrines[0];
  (game as unknown as { startTrial: (s: unknown) => void }).startTrial(sh);
  assert(sh.state === "trial", "試練開始");
  (game as unknown as { trialTimer: number; pendingTrial: unknown; spawnTrial: (s: unknown) => void }).spawnTrial.call(
    game,
    sh,
  );
  const totems = (game as unknown as { trialTotems: { alive: boolean; hp: number }[] }).trialTotems;
  assert(totems.length >= 2, "トーテムが出現");
  while ((game as unknown as { trialTotems: { alive: boolean }[] }).trialTotems.some((t) => t.alive)) {
    const t = (game as unknown as { trialTotems: { alive: boolean; hp: number }[] }).trialTotems.find((x) => x.alive)!;
    (game as unknown as { breakTotem: (t: unknown) => void }).breakTotem(t);
  }
  const shState = sh.state as string;
  assert(shState === "done", "試練クリアで祠がdone");
  assert(
    (game as unknown as { runeUnlocked: boolean[] }).runeUnlocked[3] === true,
    "磁力ルーン解放",
  );

  // マップ表示
  game.hud.showMap();
  assert(game.hud.mapOpen, "マップが開く");
  game.hud.hideMap();

  // 敵の生成とAI
  assert(game.enemies.length > 0, "敵がいる");
  const e = game.enemies[0];
  const hp0 = e.hp;
  e.damage(5, { x: 3, z: 0 }, game.player);
  assert(e.hp < hp0, "敵にダメージ");

  // 雨・火の化学（fireField）— 台地の草地 (0,0) で着火
  const { fireField } = await import("../src/systems/fire");
  fireField.ignite(0, 0, 4);
  assert(fireField.burningAt(0, 0) > 0, "着火");
  assert(typeof fireField.scorchAt(0, 0) === "number", "焦土値が数値");

  // タイトルへ戻る
  game.hud.root.dispatchEvent(new CustomEvent("game-title"));
  const finalState = game.state as string;
  assert(finalState === "title", "タイトルへ");

  console.log("✓ smoke: all checks passed");
  game.dispose();
  process.exit(process.exitCode ?? 0);
}

main().catch((err) => {
  console.error("✗ smoke failed:", err);
  process.exit(1);
});
