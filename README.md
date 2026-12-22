# WILD REALM

コード生成の3Dオープンワールド・アドベンチャー（three.js + vanilla TS + Vite）。
Nintendoのアセットや名称は使わず、**メカニクス再現＋オリジナル素材／名称**で作っています。

## 遊び方

```bash
npm install
npm run dev -- --host 0.0.0.0 --port 5173
```

ブラウザで開いて「はじめから」。

### 操作

| 入力 | 動作 |
| --- | --- |
| WASD | 移動 |
| Shift | 疾走（スタミナ消費） |
| Space | ジャンプ |
| F 長押し | 滑空 |
| 崖で W | 崖登り（スタミナ消費） |
| マウス左 / J | 攻撃（3段コンボ・武器は耐久が減る） |
| マウス右 / I 長押し | 弓の照準 → 離して射出 |
| Q / ホイール | 武器切替 |
| 1〜4 / B・V・K・G | ルーン選択・発動（もう一度押すと発動） |
| E | 調べる・開く・塔起動・祠 |
| M | 地図 |
| Esc | ポーズ |

### ルーン

- **B 爆弾** — 投げて爆発。着火すると延焼する
- **V 時間停止** — 敵と飛翔物だけ止まる
- **K 氷柱** — 足元／水上に柱。上昇気流になる
- **G 磁力** — 鉄の箱を掴んで放す

### 世界

- 台地・雪山・砂漠・森・湖の開放世界
- 昼夜サイクル（約7分／日）と雨（雨は火を消す）
- 観測塔4基（起動で地図解放・氷柱ルーン）
- 試練の祠6軒（トーテム破壊 → 心の器 → 磁力・停止ルーン）
- 敵キャンプ5箇所（雑魚＋重戦車型）
- localStorageセーブ（25秒ごと＋手動）

## スクリプト

```bash
npm run tsc     # 型チェック（tsc --noEmit）
npm run smoke   # DOM/WebGLスタブでロジック検証
npm run build   # 単一HTML（dist/index.html）
```

## 構成

```
src/
  core/     noise・input・audio（WebAudio合成SFX/BGM）
  world/    terrain・grass・fx・models・world（配置とコリダー）
  systems/  sky（昼夜雨）・fire（延焼グリッド）・arrows・save
  entities/ player・enemies
  ui/       hud（心/スタミナ/ミニマップ/ルーン/マップ/タイトル/ポーズ）
  game.ts   ゲームループ・ルーン・試練・セーブ統合
scripts/    smoke.ts + stub.ts（Node用DOM/WebGLスタブ）
```
