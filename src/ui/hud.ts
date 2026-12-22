import { renderMapCanvas, HALF, type ShrineIcon, type TowerIcon } from "../world/terrain";
import type { WeaponDef } from "../world/world";

export interface RuneDef {
  key: string;
  name: string;
  enabled: boolean;
  active?: boolean;
}

export interface HudData {
  hearts: number;
  heartsMax: number;
  stamina: number;
  staminaMax: boolean;
  arrows: number;
  rupees: number;
  apples: number;
  weapon: { def: WeaponDef; durFrac: number; count: number; idx: number };
  runes: RuneDef[];
  region: string;
  hour: number;
  rain: boolean;
  minimap: { x: number; z: number; yaw: number; revealed: boolean[] };
  shrines: ShrineIcon[];
  towers: TowerIcon[];
  prompt: string | null;
  crosshair: boolean;
  aiming: boolean;
}

export interface HudCallbacks {
  onRune: (i: number) => void;
}

/** HUD・タイトル・ポーズ・設定・マップ・ゲームオーレのDOM構築と更新 */
export class Hud {
  root: HTMLDivElement;
  private heartBox!: HTMLElement;
  private stamArc!: HTMLElement;
  private stamWrap!: HTMLElement;
  private arrowsEl!: HTMLElement;
  private rupeesEl!: HTMLElement;
  private applesEl!: HTMLElement;
  private weaponEl!: HTMLElement;
  private weaponName!: HTMLElement;
  private weaponDur!: HTMLElement;
  private runeRow!: HTMLElement;
  private regionEl!: HTMLElement;
  private clockEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private crossEl!: HTMLElement;
  private aimEl!: HTMLElement;
  private dmgFlash!: HTMLElement;
  private toastEl!: HTMLElement;
  private tipEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private minimapCv!: HTMLCanvasElement;
  private mmCtx!: CanvasRenderingContext2D;
  private mapCv: HTMLCanvasElement | null = null;
  private mapCtx: CanvasRenderingContext2D | null = null;
  private mapPinCv!: HTMLCanvasElement;
  private mapPinCtx!: CanvasRenderingContext2D;
  private mapWrap!: HTMLElement;
  private mapCloseBtn!: HTMLElement;
  private titleWrap!: HTMLElement;
  private pauseWrap!: HTMLElement;
  private deadWrap!: HTMLElement;
  private settingsWrap!: HTMLElement;
  private hudWrap!: HTMLElement;
  private toastTimer = 0;
  private tipTimer = 0;
  private bannerTimer = 0;
  private lastHud = "";
  private onRune: (i: number) => void;
  private opts: { sens: number; vol: number; muted: boolean; resScale: number } = { sens: 1, vol: 0.8, muted: false, resScale: 1 };
  private onOptsChange: (() => void) | null = null;

  constructor(parent: HTMLElement, cb: HudCallbacks) {
    this.onRune = cb.onRune;
    this.root = document.createElement("div");
    this.root.id = "hud";
    parent.appendChild(this.root);
    this.build();
  }

  private el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls: string,
    parent: HTMLElement,
    html = "",
  ): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.innerHTML = html;
    parent.appendChild(e);
    return e;
  }

  private build() {
    const r = this.root;

    // 上部：心・スタミナ・矢・ルピー
    const top = this.el("div", "hud-top", r);
    this.heartBox = this.el("div", "hearts", top);
    const stam = this.el("div", "stamina", top);
    this.stamWrap = stam;
    this.stamArc = this.el("div", "stamina-arc", stam);
    this.el("div", "stamina-peg", stam);
    const inv = this.el("div", "inventory", top);
    this.arrowsEl = this.el("span", "inv-item", inv, "");
    this.rupeesEl = this.el("span", "inv-item", inv, "");
    this.applesEl = this.el("span", "inv-item", inv, "");

    // 武器
    const wBox = this.el("div", "weapon-box", r);
    this.weaponName = this.el("div", "weapon-name", wBox, "素手");
    this.weaponDur = this.el("div", "weapon-dur", wBox, "");
    this.weaponEl = wBox;

    // ルーン行
    this.runeRow = this.el("div", "rune-row", r);
    for (let i = 0; i < 4; i++) {
      const b = this.el("button", "rune", this.runeRow, "");
      b.addEventListener("click", () => this.onRune(i));
    }

    // ミニマップ
    const mm = this.el("div", "minimap", r);
    this.minimapCv = document.createElement("canvas");
    this.minimapCv.width = 176;
    this.minimapCv.height = 176;
    mm.appendChild(this.minimapCv);
    this.mmCtx = this.minimapCv.getContext("2d")!;
    this.regionEl = this.el("div", "region", mm, "");
    this.clockEl = this.el("div", "clock", mm, "");

    // 中央
    this.crossEl = this.el("div", "crosshair", r, "＋");
    this.aimEl = this.el("div", "aim-charge", r, "");
    this.promptEl = this.el("div", "prompt", r, "");
    this.toastEl = this.el("div", "toast", r, "");
    this.tipEl = this.el("div", "tip", r, "");
    this.bannerEl = this.el("div", "banner", r, "");
    this.dmgFlash = this.el("div", "dmg-flash", r);

    // マップ画面
    this.mapWrap = this.el("div", "overlay map-screen hidden", r);
    const mapCard = this.el("div", "map-card", this.mapWrap);
    this.el("h2", "", mapCard, "地図");
    const mapBox = this.el("div", "map-box", mapCard);
    this.mapCv = document.createElement("canvas");
    this.mapCv.width = 640;
    this.mapCv.height = 640;
    mapBox.appendChild(this.mapCv);
    this.mapPinCv = document.createElement("canvas");
    this.mapPinCv.width = 640;
    this.mapPinCv.height = 640;
    this.mapPinCv.className = "map-pins";
    mapBox.appendChild(this.mapPinCv);
    this.mapCtx = this.mapCv.getContext("2d")!;
    this.mapPinCtx = this.mapPinCv.getContext("2d")!;
    this.mapCloseBtn = this.el("button", "btn", mapCard, "閉じる (M)");
    this.mapWrap.addEventListener("click", (e) => {
      if (e.target === this.mapWrap) this.hideMap();
    });

    // タイトル
    this.titleWrap = this.el("div", "overlay title-screen", r);
    const tc = this.el("div", "title-card", this.titleWrap);
    this.el("div", "title-logo", tc, "WILD<br>REALM");
    this.el("div", "title-sub", tc, "風と火と磁力の大地");
    this.el("div", "title-controls", tc,
      "WASD 移動 / Shift 疾走 / Space ジャンプ / F 滑空(長押し) / 崖で登る<br>" +
      "マウス左クリック 攻撃 / 右クリック 弓(押し続け照準) / Q・E 武器切替<br>" +
      "1〜4 ルーン / E 開く・調べる / M マップ / Esc ポーズ");
    const btns = this.el("div", "title-btns", tc);
    const bStart = this.el("button", "btn primary", btns, "はじめから");
    const bCont = this.el("button", "btn", btns, "つづきから");
    const bSet = this.el("button", "btn", btns, "設定");
    this.titleWrap.dataset.start = "";
    bStart.onclick = () => this.titleWrap.dispatchEvent(
  new CustomEvent("game-start", {
    bubbles: true,
    detail: { load: false }
  })
);
    bCont.onclick = () => this.titleWrap.dispatchEvent(new CustomEvent("game-start", { detail: { load: true } }));
    bSet.onclick = () => this.showSettings("title");
    this.refreshContinue(bCont);

    // ポーズ
    this.pauseWrap = this.el("div", "overlay hidden", r);
    const pc = this.el("div", "pause-card", this.pauseWrap);
    this.el("h2", "", pc, "ポーズ");
    const pb = this.el("div", "title-btns", pc);
    const bResume = this.el("button", "btn primary", pb, "再開");
    const bMap = this.el("button", "btn", pb, "マップ (M)");
    const bSet2 = this.el("button", "btn", pb, "設定");
    const bTitle = this.el("button", "btn", pb, "タイトルへ");
    bResume.onclick = () => this.pauseWrap.dispatchEvent(new CustomEvent("game-resume"));
    bMap.onclick = () => this.pauseWrap.dispatchEvent(new CustomEvent("game-map"));
    bSet2.onclick = () => this.showSettings("pause");
    bTitle.onclick = () => this.pauseWrap.dispatchEvent(new CustomEvent("game-title"));

    // 設定
    this.settingsWrap = this.el("div", "overlay hidden", r);
    const sc = this.el("div", "pause-card", this.settingsWrap);
    this.el("h2", "", sc, "設定");
    const mkSlider = (label: string, min: number, max: number, step: number, val: number, on: (v: number) => void) => {
      const row = this.el("label", "setting-row", sc, `<span>${label}</span>`);
      const inp = document.createElement("input");
      inp.type = "range";
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.value = String(val);
      inp.oninput = () => on(parseFloat(inp.value));
      row.appendChild(inp);
      return inp;
    };
    mkSlider("感度", 0.3, 3, 0.1, this.opts.sens, (v) => {
      this.opts.sens = v;
      this.onOptsChange?.();
    });
    mkSlider("音量", 0, 1, 0.05, this.opts.vol, (v) => {
      this.opts.vol = v;
      this.onOptsChange?.();
    });
    const muteRow = this.el("label", "setting-row", sc, "<span>ミュート</span>");
    const mute = document.createElement("input");
    mute.type = "checkbox";
    mute.checked = this.opts.muted;
    mute.onchange = () => {
      this.opts.muted = mute.checked;
      this.onOptsChange?.();
    };
    muteRow.appendChild(mute);
    mkSlider("描画解像度", 0.5, 1, 0.1, this.opts.resScale, (v) => {
      this.opts.resScale = v;
      this.onOptsChange?.();
    });
    const bBack = this.el("button", "btn primary", sc, "戻る");
    bBack.onclick = () => this.hideSettings();

    // ゲームオーバー
    this.deadWrap = this.el("div", "overlay hidden", r);
    const dc = this.el("div", "pause-card", this.deadWrap);
    this.el("h2", "red", dc, "力尽きた…");
    const db = this.el("div", "title-btns", dc);
    const bResp = this.el("button", "btn primary", db, "復活する");
    const bTitle2 = this.el("button", "btn", db, "タイトルへ");
    bResp.onclick = () => this.deadWrap.dispatchEvent(new CustomEvent("game-respawn"));
    bTitle2.onclick = () => this.deadWrap.dispatchEvent(new CustomEvent("game-title"));

    // ダメージフラッシュ用のCSSはstyles.cssに記述
    this.hudWrap = this.el("div", "", r);
    this.hudWrap.style.display = "none";
  }

  setOptions(o: Partial<typeof this.opts>, change: () => void) {
    Object.assign(this.opts, o);
    this.onOptsChange = change;
  }
  getOptions() {
    return { ...this.opts };
  }

  refreshContinue(btn: HTMLElement) {
    let has = false;
    try {
      has = !!localStorage.getItem("wild-realm-save-v1");
    } catch {
      /* noop */
    }
    if (btn) btn.style.display = has ? "" : "none";
  }

  // ── 表示制御 ──
  showTitle() {
    this.titleWrap.classList.remove("hidden");
    this.pauseWrap.classList.add("hidden");
    this.deadWrap.classList.add("hidden");
    this.hudWrap.style.display = "none";
    this.refreshContinue(this.titleWrap.querySelector(".title-btns .btn:nth-child(2)") as HTMLElement);
  }
  hideTitle() {
    this.titleWrap.classList.add("hidden");
    this.hudWrap.style.display = "";
  }
  showPause() {
    this.pauseWrap.classList.remove("hidden");
  }
  hidePause() {
    this.pauseWrap.classList.add("hidden");
  }
  showDead() {
    this.deadWrap.classList.remove("hidden");
  }
  hideDead() {
    this.deadWrap.classList.add("hidden");
  }
  showSettings(from: "title" | "pause") {
    this.settingsWrap.classList.remove("hidden");
    this.settingsWrap.dataset.from = from;
    if (from === "title") this.titleWrap.classList.add("dim");
  }
  hideSettings() {
    this.settingsWrap.classList.add("hidden");
    const from = this.settingsWrap.dataset.from;
    if (from === "title") this.titleWrap.classList.remove("dim");
    this.onOptsChange?.();
  }
  get settingsOpen() {
    return !this.settingsWrap.classList.contains("hidden");
  }
  get titleOpen() {
    return !this.titleWrap.classList.contains("hidden");
  }
  get pauseOpen() {
    return !this.pauseWrap.classList.contains("hidden");
  }

  showMap() {
    this.mapWrap.classList.remove("hidden");
    this.drawMapFull();
  }
  hideMap() {
    this.mapWrap.classList.add("hidden");
    this.mapWrap.dispatchEvent(new CustomEvent("game-map-close"));
  }
  get mapOpen() {
    return !this.mapWrap.classList.contains("hidden");
  }

  // ── 毎フレーム ──
  update(d: HudData, dt: number) {
    // 心
    const key = `${d.hearts}|${d.heartsMax}`;
    if (key !== this.lastHud) {
      this.lastHud = key;
      let html = "";
      for (let i = 0; i < d.heartsMax; i++) {
        const full = i < Math.ceil(d.hearts);
        const half = !full && i < d.hearts + 0.5;
        html += `<span class="heart ${full ? "full" : half ? "half" : ""}">♥</span>`;
      }
      this.heartBox.innerHTML = html;
    }

    // スタミナリング
    if (d.staminaMax) {
      this.stamWrap.classList.add("hidden");
    } else {
      this.stamWrap.classList.remove("hidden");
      const frac = Math.max(0, Math.min(1, d.stamina / 100));
      this.stamArc.style.setProperty("--frac", String(frac));
    }

    this.arrowsEl.textContent = `矢 ×${d.arrows}`;
    this.rupeesEl.textContent = `◇ ${d.rupees}`;
    this.applesEl.textContent = `● ${d.apples}`;

    this.weaponName.textContent = d.weapon.def.name + (d.weapon.count > 1 ? ` (${d.weapon.idx + 1}/${d.weapon.count})` : "");
    if (d.weapon.def.dur <= 0) {
      this.weaponDur.textContent = "";
      this.weaponDur.style.width = "0%";
    } else {
      this.weaponDur.textContent = "";
      this.weaponDur.style.width = `${Math.round(d.weapon.durFrac * 100)}%`;
      this.weaponDur.style.background = d.weapon.durFrac < 0.25 ? "#e05a4a" : d.weapon.durFrac < 0.5 ? "#e0b04a" : "#5ad07a";
    }

    // ルーン
    const runes = this.runeRow.children;
    d.runes.forEach((rn, i) => {
      const b = runes[i] as HTMLElement;
      const label = ["B", "V", "K", "G"][i];
      b.innerHTML = `<span class="rune-key">${label}</span><span class="rune-name">${rn.name}</span>`;
      b.classList.toggle("off", !rn.enabled);
      b.classList.toggle("active", rn.active);
    });

    this.regionEl.textContent = d.region;
    const hh = Math.floor(d.hour);
    const mm = Math.floor((d.hour % 1) * 60);
    this.clockEl.textContent = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}${d.rain ? " ☂" : ""}`;

    this.drawMinimap(d);
    this.crossEl.classList.toggle("hidden", !d.crosshair);
    this.crossEl.classList.toggle("aiming", d.aiming);
    this.promptEl.textContent = d.prompt ?? "";
    this.promptEl.classList.toggle("hidden", !d.prompt);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.add("hidden");
    }
    if (this.tipTimer > 0) {
      this.tipTimer -= dt;
      if (this.tipTimer <= 0) this.tipEl.classList.add("hidden");
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.add("hidden");
    }
    if (this.mapOpen) this.drawPins(d);
  }

  toast(msg: string, kind: "normal" | "good" | "bad" = "normal") {
    this.toastEl.textContent = msg;
    this.toastEl.className = `toast ${kind}`;
    this.toastTimer = 3;
  }
  tip(msg: string) {
    this.tipEl.textContent = msg;
    this.tipEl.classList.remove("hidden");
    this.tipTimer = 4;
  }
  banner(title: string, sub = "") {
    this.bannerEl.innerHTML = `<div class="banner-title">${title}</div>${sub ? `<div class="banner-sub">${sub}</div>` : ""}`;
    this.bannerEl.classList.remove("hidden");
    this.bannerTimer = 3.2;
  }
  damageFlash() {
    this.dmgFlash.classList.remove("on");
    void this.dmgFlash.offsetWidth;
    this.dmgFlash.classList.add("on");
  }

  // ── ミニマップ ──
  private drawMinimap(d: HudData) {
    const ctx = this.mmCtx;
    const W = this.minimapCv.width;
    const R = W / 2;
    const zoom = 0.16; // 1px ≈ 6m
    const { x, z, yaw, revealed } = d.minimap;

    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath();
    ctx.arc(R, R, R - 2, 0, Math.PI * 2);
    ctx.clip();

    // 世界を少し回転させて描く
    ctx.translate(R, R);
    ctx.rotate(yaw);
    ctx.translate(-x * zoom, -z * zoom);

    // 探索済みの地図をタイル描き
    const tile = 26; // px
    const worldPerPx = 1 / zoom;
    const rangePx = R / zoom;
    const i0 = Math.floor((x - rangePx) / tile);
    const i1 = Math.ceil((x + rangePx) / tile);
    const j0 = Math.floor((z - rangePx) / tile);
    const j1 = Math.ceil((z + rangePx) / tile);
    const COLS = Math.ceil((HALF * 2) / tile);
    const base = renderMapCanvas();
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const wx = i * tile;
        const wz = j * tile;
        if (wx < -HALF || wx > HALF || wz < -HALF || wz > HALF) continue;
        const gi = (Math.floor((wz + HALF) / tile) * COLS + Math.floor((wx + HALF) / tile));
        if (!revealed[gi]) continue;
        const sx = Math.floor(((wx + HALF) / (HALF * 2)) * base.width);
        const sy = Math.floor(((wz + HALF) / (HALF * 2)) * base.height);
        const sw = Math.max(1, Math.floor((tile / (HALF * 2)) * base.width));
        ctx.drawImage(base, sx, sy, sw, sw, wx, wz, tile + 0.5, tile + 0.5);
      }
    }

    // シンボル（プレイヤー座標系なので固定）
    const sym = (wx: number, wz: number, color: string, size: number, kind: "circle" | "square" | "tri") => {
      ctx.fillStyle = color;
      ctx.beginPath();
      if (kind === "circle") ctx.arc(wx, wz, size, 0, Math.PI * 2);
      else if (kind === "square") ctx.rect(wx - size, wz - size, size * 2, size * 2);
      else {
        ctx.moveTo(wx, wz - size);
        ctx.lineTo(wx + size, wz + size);
        ctx.lineTo(wx - size, wz + size);
        ctx.closePath();
      }
      ctx.fill();
      ctx.strokeStyle = "#0008";
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    for (const t of d.towers) {
      const idx = Math.floor((t.z + HALF) / tile) * COLS + Math.floor((t.x + HALF) / tile);
      if (revealed[idx]) sym(t.x, t.z, t.active ? "#4a9aff" : "#8a94a0", 4, "square");
    }
    for (const s of d.shrines) {
      const idx = Math.floor((s.z + HALF) / tile) * COLS + Math.floor((s.x + HALF) / tile);
      if (!revealed[idx]) continue;
      sym(s.x, s.z, s.done ? "#3de0ff" : s.state === "trial" ? "#ff9a3a" : "#c8ccd4", 3.4, "tri");
    }

    ctx.restore();

    // プレイヤー（常に中央・上向き）
    ctx.save();
    ctx.translate(R, R);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 枠
    ctx.strokeStyle = "#000a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(R, R, R - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  // ── 大マップ ──
  private mapBase: HTMLCanvasElement | null = null;
  private mapBaseKey = "";

  drawMapFull() {
    if (!this.mapCtx || !this.mapCv) return;
    const ctx = this.mapCtx;
    const W = this.mapCv.width;
    const key = Array.from(this.lastRevealed).join("").length > 0 ? String(this.lastRevealedLen) : "0";
    if (!this.mapBase || this.mapBaseKey !== key) {
      const base = document.createElement("canvas");
      base.width = W;
      base.height = W;
      const bctx = base.getContext("2d")!;
      const full = renderMapCanvas();
      // 未探索は暗く
      bctx.fillStyle = "#0c1016";
      bctx.fillRect(0, 0, W, W);
      const COLS = Math.ceil((HALF * 2) / 26);
      const tile = 26;
      const src = full;
      for (let gy = 0; gy < Math.ceil((HALF * 2) / tile); gy++) {
        for (let gx = 0; gx < COLS; gx++) {
          const idx = gy * COLS + gx;
          if (!this.lastRevealed[idx]) continue;
          const sx = Math.floor((gx * tile + HALF) / (HALF * 2) * src.width);
          const sy = Math.floor((gy * tile + HALF) / (HALF * 2) * src.height);
          const sw = Math.max(1, Math.floor(tile / (HALF * 2) * src.width));
          bctx.drawImage(src, sx, sy, sw, sw, gx * tile, gy * tile, tile + 0.5, tile + 0.5);
        }
      }
      this.mapBase = base;
      this.mapBaseKey = key;
    }
    ctx.clearRect(0, 0, W, W);
    ctx.drawImage(this.mapBase, 0, 0);
    void this.mapPinCv;
  }

  private lastRevealed: boolean[] = [];
  private lastRevealedLen = 0;
  setRevealed(r: boolean[]) {
    this.lastRevealed = r;
    this.lastRevealedLen = r.reduce((n, v) => (v ? n + 1 : n), 0);
    this.mapBaseKey = ""; // 再描画
  }

  private drawPins(d: HudData) {
    const ctx = this.mapPinCtx;
    const W = this.mapPinCv.width;
    ctx.clearRect(0, 0, W, W);
    const toPx = (wx: number, wz: number) => [((wx + HALF) / (HALF * 2)) * W, ((wz + HALF) / (HALF * 2)) * W];
    for (const t of d.towers) {
      const [px, py] = toPx(t.x, t.z);
      ctx.fillStyle = t.active ? "#4a9aff" : "#8a94a0";
      ctx.fillRect(px - 5, py - 5, 10, 10);
      ctx.strokeStyle = "#000";
      ctx.strokeRect(px - 5, py - 5, 10, 10);
    }
    for (const s of d.shrines) {
      const [px, py] = toPx(s.x, s.z);
      ctx.fillStyle = s.done ? "#3de0ff" : s.state === "trial" ? "#ff9a3a" : "#c8ccd4";
      ctx.beginPath();
      ctx.moveTo(px, py - 6);
      ctx.lineTo(px + 6, py + 5);
      ctx.lineTo(px - 6, py + 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.stroke();
    }
    // プレイヤー
    const [px, py] = toPx(d.minimap.x, d.minimap.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(d.minimap.yaw);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#000";
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    void this.mapCloseBtn;
  }

  invalidateMap() {
    this.mapBaseKey = "";
  }
}
