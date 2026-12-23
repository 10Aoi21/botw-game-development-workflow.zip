import * as THREE from "three";
import { clamp } from "./core/noise";
import { Input } from "./core/input";
import { audio } from "./core/audio";
import { World, WEAPONS, type ShrineInfo, type TowerInfo, type ChestInfo, type MetalBox } from "./world/world";
import { Sky } from "./systems/sky";
import { fireField } from "./systems/fire";
import { Particles } from "./world/fx";
import { ArrowSystem } from "./systems/arrows";
import { saveGame, loadGame, clearSave, type SaveData } from "./systems/save";
import { Player } from "./entities/player";
import { Enemy, spawnCampEnemies } from "./entities/enemies";
import { Hud } from "./ui/hud";
import { HALF, PLATEAU, WATER_LEVEL, type ShrineIcon, type TowerIcon } from "./world/terrain";

export type GameState = "title" | "playing" | "paused" | "map" | "dead" | "settings";

const RUNES = [
  { key: "KeyB", name: "爆弾", enabled: false },
  { key: "KeyV", name: "停止", enabled: false },
  { key: "KeyK", name: "氷柱", enabled: false },
  { key: "KeyG", name: "磁力", enabled: false },
];

export class Game {
  state: GameState = "title";
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private timer = new THREE.Timer();
  private input: Input;
  world: World;
  private sky: Sky;
  private fx: Particles;
  private arrows: ArrowSystem;
  player: Player;
  enemies: Enemy[] = [];
  hud: Hud;

  // 探索グリッド（地図）
  private revealed: boolean[] = [];
  private readonly TILE = 26;
  private readonly COLS = Math.ceil((HALF * 2) / 26);

  // ルーン
  runeUnlocked = [false, false, false, false];
  selectedRune = 0;
  bomb: { mesh: THREE.Mesh; vel: THREE.Vector3; fuse: number; active: boolean; thrown: boolean } | null = null;
  timeStop = 0;
  magnet: { box: MetalBox | null; t: number } = { box: null, t: 0 };

  // ビューア
  private camDist = 4.6;
  private camYaw = 0;
  private camPitch = -0.12;
  private shake = 0;
  private aimT = 0;

  // その他
  private t = 0;
  private autosaveT = 0;
  private deathTimer = 0;
  private interactPrompt: string | null = null;
  private interactAction: (() => void) | null = null;
  trialTimer = 0;
  pendingTrial: import("./world/world").ShrineInfo | null = null;
  private rainFlash = 0;
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private disposed = false;
  private optsChange: (() => void) | null = null;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
    this.scene.fog = new THREE.Fog("#9ec8e0", 60, 700);

    this.input = new Input(this.renderer.domElement);
    this.world = new World(this.scene);
    this.sky = new Sky(this.scene);
    this.fx = new Particles(this.scene);
    this.arrows = new ArrowSystem(this.scene, this.world, this.fx);

    this.hud = new Hud(container, { onRune: (i) => this.trySelectRune(i) });

    this.player = new Player(this.scene, this.world, {
      toast: (m, k) => this.hud.toast(m, k),
      tip: (m) => this.hud.tip(m),
    });

    this.enemies = spawnCampEnemies(this.scene, this.world, this.world.camps, {
      toast: (m, k) => this.hud.toast(m, k),
      onDrop: (kind, x, z, amount) => this.world.spawnPickup(kind, x, z, amount),
    });

    // 探索グリッド初期化
    this.revealed = new Array(this.COLS * Math.ceil((HALF * 2) / this.TILE)).fill(false);

    // ルーンの初期解放（爆弾だけ最初から）
    this.runeUnlocked[0] = true;

    // HUDの設定コールバック
    this.hud.setOptions({}, () => {
      const o = this.hud.getOptions();
      audio.setVolume(o.vol);
      audio.setMuted(o.muted);
      this.input.sensitivity = o.sens;
      this.applyResolution(o.resScale);
      this.optsChange?.();
    });
    // クリックでポインターロック（照準・視点回転）
    this.renderer.domElement.addEventListener("click", () => {
      if (this.state === "playing" && !this.input.locked) this.input.lock();
    });

    // タイトルイベント
    this.hud.root.addEventListener("game-start", ((e: CustomEvent<{ load: boolean }>) => {
      this.startGame(e.detail.load);
    }) as EventListener);
    this.hud.root.addEventListener("game-resume", () => this.setState("playing"));
    this.hud.root.addEventListener("game-map", () => this.setState("map"));
    this.hud.root.addEventListener("game-map-close", () => this.setState("playing"));
    this.hud.root.addEventListener("game-respawn", () => this.respawn());
    this.hud.root.addEventListener("game-title", () => this.toTitle());

    this.setState("title");
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  setOptionsChange(fn: () => void) {
    this.optsChange = fn;
  }

  private applyResolution(scale: number) {
    const pr = Math.min(window.devicePixelRatio, 2) * scale;
    this.renderer.setPixelRatio(pr);
    this.resize();
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setState(s: GameState) {
    const prev = this.state;
    this.state = s;
    if (s === "title") {
      document.exitPointerLock?.();
      this.hud.showTitle();
    } else {
      this.hud.hideTitle();
    }
    this.hud.hidePause();
    this.hud.hideDead();
    if (s === "paused") this.hud.showPause();
    if (s === "dead") this.hud.showDead();
    if (s === "map") this.hud.showMap();
    else if (prev === "map") this.hud.hideMap();
    if (s !== "playing") this.input.releaseAll();
    if (s === "playing") audio.init();
  }

  startGame(load: boolean) {
    audio.init();
    let data: SaveData | null = null;
    if (load) data = loadGame();
    if (data) {
      this.player.deserialize(data.player);
      this.world.deserialize(data.world);
      if (Array.isArray(data.explored)) {
        for (let i = 0; i < this.revealed.length && i < data.explored.length; i++) {
          this.revealed[i] = !!data.explored[i];
        }
      }
      if (typeof data.time === "number") this.sky.hour = data.time;
      // ルーンは塔＆祠の進行から復元
      this.runeUnlocked = [true, false, false, false];
      if (this.world.towers.some((t) => t.active)) this.runeUnlocked[2] = true;
      if (this.world.shrines.some((s) => s.state === "done")) this.runeUnlocked[3] = true;
      if (this.world.shrines.some((s) => s.state !== "idle")) this.runeUnlocked[1] = true;
      this.hud.toast("つづきから再開しました", "good");
    } else {
      clearSave();
      this.player.pos.copy(this.world.spawn);
      this.player.yaw = this.world.spawnYaw;
      this.camYaw = this.world.spawnYaw + Math.PI;
      this.exploreCircle(this.player.pos.x, this.player.pos.z, 90);
      this.hud.banner("風の高地", "旅のはじまり");
    }
    this.camYaw = this.player.yaw + Math.PI;
    this.setState("playing");
    this.autosaveT = 0;
  }

  toTitle() {
    this.saveNow();
    this.setState("title");
    audio.stopBgm();
  }

  saveNow() {
    const data: SaveData = {
      player: this.player.serialize(),
      world: this.world.serialize(),
      explored: this.revealed.map((v) => (v ? 1 : 0)),
      time: this.sky.hour,
      at: Date.now(),
    };
    // exploredを数値配列に正規化
    data.explored = this.revealed.map((v) => (v ? 1 : 0));
    saveGame(data as SaveData);
  }

  respawn() {
    this.player.respawn(this.world.spawn, this.world.spawnYaw);
    this.camYaw = this.player.yaw + Math.PI;
    this.setState("playing");
  }

  // ── 探索 ──
  exploreCircle(x: number, z: number, r: number) {
    const rows = Math.ceil((HALF * 2) / this.TILE);
    const i0 = Math.floor((x - r + HALF) / this.TILE);
    const i1 = Math.floor((x + r + HALF) / this.TILE);
    const j0 = Math.floor((z - r + HALF) / this.TILE);
    const j1 = Math.floor((z + r + HALF) / this.TILE);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (i < 0 || j < 0 || i >= this.COLS || j >= rows) continue;
        const wx = i * this.TILE - HALF + this.TILE / 2;
        const wz = j * this.TILE - HALF + this.TILE / 2;
        if (Math.hypot(wx - x, wz - z) <= r) this.revealed[j * this.COLS + i] = true;
      }
    }
    this.hud.invalidateMap();
  }

  isRevealed(x: number, z: number): boolean {
    const i = Math.floor((x + HALF) / this.TILE);
    const j = Math.floor((z + HALF) / this.TILE);
    if (i < 0 || j < 0 || i >= this.COLS || j >= Math.ceil((HALF * 2) / this.TILE)) return false;
    return this.revealed[j * this.COLS + i];
  }

  // ── ルーン ──
  trySelectRune(i: number) {
    if (this.state !== "playing") return;
    if (!this.runeUnlocked[i]) {
      this.hud.toast("まだ使えないルーンだ", "bad");
      return;
    }
    this.selectedRune = i;
    audio.play("click");
  }

  castRune() {
    const i = this.selectedRune;
    if (!this.runeUnlocked[i]) return;
    if (i === 0) this.throwBomb();
    else if (i === 1) this.castTimeStop();
    else if (i === 2) this.castIce();
    else if (i === 3) this.castMagnet();
  }

  private throwBomb() {
    if (this.bomb?.active) {
      // すでに置いていたら再設置
      this.scene.remove(this.bomb.mesh);
      this.bomb.active = false;
    }
    const dir = this.camDir(this.tmpV);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 10, 8),
      new THREE.MeshLambertMaterial({ color: "#3a3f4a", emissive: "#ff6a20", emissiveIntensity: 0.5 }),
    );
    const p = this.tmpV2.copy(this.player.pos).addScaledVector(dir, 1);
    p.y += 1.4;
    mesh.position.copy(p);
    this.scene.add(mesh);
    this.bomb = {
      mesh,
      vel: dir.clone().multiplyScalar(16).add(new THREE.Vector3(0, 4, 0)),
      fuse: 0,
      active: true,
      thrown: false,
    };
    audio.play("throw");
  }

  private castTimeStop() {
    if (this.timeStop > 0) {
      this.timeStop = 0;
      return;
    }
    this.timeStop = 6;
    this.hud.toast("時間停止！", "good");
    audio.play("time");
  }

  private castIce() {
    // 氷柱：足元（または水面上）に柱を出す
    const px = this.player.pos.x;
    const pz = this.player.pos.z;
    const gy = this.world.groundY(px, pz, this.player.pos.y);
    const inWater = gy < WATER_LEVEL - 0.1 || this.player.swimming;
    if (!inWater && this.player.pos.y - gy > 0.6 && !this.player.onGround) {
      this.hud.toast("地面か水上で使うんだ", "bad");
      return;
    }
    const baseY = inWater ? WATER_LEVEL - 3 : gy - 1.2;
    const h = inWater ? 4.4 : 3.4;
    const topY = baseY + h;
    if (this.player.pos.y + 1.6 > topY + 0.4 && this.player.pos.y < topY) {
      this.hud.toast("頭上に障害がある", "bad");
      return;
    }
    const mat = new THREE.MeshLambertMaterial({
      color: "#9adcff",
      emissive: "#1a6a9a",
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.5), mat);
    mesh.position.set(px, baseY + h / 2, pz);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.world.colliders.dynamic.push({
      x: px,
      z: pz,
      r: 0.85,
      y0: baseY,
      y1: topY,
      kind: "misc",
    });
    this.world.platforms.push({ x: px, z: pz, r: 0.95, y: topY });
    this.fx.burst(mesh.position.clone().setY(topY), 14, 0xbfeaff, 3, 0.6, 0.9);
    audio.play("ice");
    // 上昇気流も発生（氷＋火の化学）
    fireField.ignite(px, pz, 0);
    setTimeout(() => {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mat.dispose();
      const idx = this.world.platforms.findIndex((p) => p.x === px && p.z === pz && p.y === topY);
      if (idx >= 0) this.world.platforms.splice(idx, 1);
      const di = this.world.colliders.dynamic.findIndex((c) => c.x === px && c.z === pz && c.y1 === topY);
      if (di >= 0) this.world.colliders.dynamic.splice(di, 1);
    }, 20000);
  }

  private castMagnet() {
    if (this.magnet.box) {
      this.magnet.box.held = false;
      this.magnet.box = null;
      return;
    }
    // 近くの鉄の箱を探す
    let best: (typeof this.world.metalBoxes)[number] | null = null;
    let bestD = 16;
    const camP = this.camera.position;
    for (const b of this.world.metalBoxes) {
      const d = b.mesh.position.distanceTo(camP);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (!best) {
      this.hud.toast("近くに鉄の箱がない", "bad");
      return;
    }
    best.held = true;
    this.magnet.box = best;
    this.magnet.t = 0;
    audio.play("magnet");
    this.hud.toast("磁力でつかんだ！（もう一度Gで放す）", "normal");
  }

  // ── 矢 ──
  tryShoot() {
    if (this.player.arrows <= 0) {
      this.hud.toast("矢が尽きた", "bad");
      return;
    }
    this.player.arrows--;
    const dir = this.camDir(new THREE.Vector3());
    const origin = this.tmpV.copy(this.player.pos);
    origin.y += 1.5;
    origin.addScaledVector(dir, 0.6);
    this.arrows.shoot(origin, dir, 5);
  }

  camDir(out: THREE.Vector3): THREE.Vector3 {
    return this.camera.getWorldDirection(out);
  }

  // ── 対話・捜索 ──
  updateInteract() {
    this.interactPrompt = null;
    this.interactAction = null;
    const p = this.player.pos;

    // 塔
    for (const tw of this.world.towers) {
      const d = Math.hypot(p.x - tw.x, p.z - tw.z);
      if (d < 6 && Math.abs(p.y - tw.standY) < 3.5) {
        if (!tw.active) {
          this.interactPrompt = "[E] 観測塔を起動して地図を記録";
          this.interactAction = () => this.activateTower(tw);
        } else {
          this.interactPrompt = "記録された観測塔";
        }
        break;
      }
    }

    // 祠
    if (!this.interactPrompt) {
      for (const s of this.world.shrines) {
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        if (d < 5.5 && Math.abs(p.y - s.y) < 4) {
          if (s.state === "idle") {
            this.interactPrompt = "[E] 試練の祠に入る（短い戦闘試練）";
            this.interactAction = () => this.startTrial(s);
          } else if (s.state === "trial") {
            this.interactPrompt = "試練の最中…";
          } else {
            this.interactPrompt = "[E] 心の器を受け取る";
            if (this.player.hearts < this.player.heartsMax) {
              this.interactAction = () => {
                this.player.addHeartContainer();
                this.hud.toast("心の器を手に入れた！", "good");
                this.interactPrompt = null;
              };
            } else {
              this.interactPrompt = "心の器：これ以上心が増やせない";
            }
          }
          break;
        }
      }
    }

    // 宝箱
    if (!this.interactPrompt) {
      for (const c of this.world.chests) {
        if (c.opened) continue;
        const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (d < 2.6 && Math.abs(p.y - c.y) < 2.5) {
          this.interactPrompt = "[E] 宝箱を開ける";
          this.interactAction = () => this.openChest(c);
          break;
        }
      }
    }

    // 武器拾い
    if (!this.interactPrompt) {
      for (const pk of this.world.pickups) {
        if (pk.taken || pk.type !== "weapon") continue;
        const d = Math.hypot(p.x - pk.mesh.position.x, p.z - pk.mesh.position.z);
        if (d < 2.4 && Math.abs(p.y - pk.mesh.position.y) < 2.4) {
          const def = WEAPONS[pk.weaponId ?? "branch"];
          this.interactPrompt = `[E] ${def.name}を拾う`;
          this.interactAction = () => {
            if (this.player.addWeapon(pk.weaponId ?? "branch")) {
              this.world.collect(pk);
              this.hud.toast(`${def.name} を手に入れた`, "good");
              audio.play("pickup");
            }
          };
          break;
        }
      }
    }
  }

  activateTower(tw: import("./world/world").TowerInfo) {
    tw.active = true;
    this.exploreCircle(tw.x, tw.z, 300);
    this.hud.banner("地図を記録した", "周辺が地図に描かれた");
    audio.play("tower");
    this.fx.burst(new THREE.Vector3(tw.x, tw.standY + 2, tw.z), 30, 0x4a9aff, 4, 0.8, 1.3);
    if (!this.runeUnlocked[2]) {
      this.runeUnlocked[2] = true;
      this.hud.toast("ルーン「氷柱」K を覚えた！", "good");
    }
    // 塔から全探索圏内を少し開く
    this.exploreCircle(tw.x, tw.z, 90);
    this.saveNow();
  }

  startTrial(s: import("./world/world").ShrineInfo) {
    s.state = "trial";
    s.trialCount++;
    this.pendingTrial = s;
    this.trialTimer = 0.01; // 次フレームにスポーン
    this.hud.banner("試練", "トーテムを全て破壊せよ");
    audio.play("shrine");
    this.exploreCircle(s.x, s.z, 60);
  }

  private trialEnemies: Enemy[] = [];
  trialTotems: { mesh: THREE.Object3D; pos: THREE.Vector3; hp: number; alive: boolean }[] = [];

  spawnTrial(s: import("./world/world").ShrineInfo) {
    this.trialTotems = [];
    const n = 2 + Math.min(3, s.trialCount);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = s.x + Math.cos(a) * 6;
      const z = s.z + Math.sin(a) * 6;
      const y = s.y + 0.01;
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.4, 2.2, 6),
        new THREE.MeshLambertMaterial({ color: "#8a7440", emissive: "#442a08", emissiveIntensity: 0.4 }),
      );
      mesh.position.set(x, y + 1.1, z);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.trialTotems.push({ mesh, pos: mesh.position.clone(), hp: 3, alive: true });
    }
    // 敵はトーテム護衛として
    this.trialEnemies = [];
    const kinds: ("grunt" | "brute")[] = s.trialCount >= 3 ? ["brute", "grunt"] : ["grunt"];
    for (const kind of kinds) {
      const e = new Enemy(this.scene, this.world, kind, s.x + 5, s.z - 5, {
        toast: (m, k) => this.hud.toast(m, k),
        onDrop: (k2, x, z, amt) => this.world.spawnPickup(k2, x, z, amt),
      });
      this.trialEnemies.push(e);
      this.enemies.push(e);
    }
    this.trialTimer = -1;
  }

  private clearTrial() {
    for (const t of this.trialTotems) {
      if (t.alive) this.scene.remove(t.mesh);
    }
    this.trialEnemies = [];
    this.trialTotems = [];
  }

  finishTrial() {
    const s = this.pendingTrial;
    this.clearTrial();
    if (!s) return;
    s.state = "done";
    this.hud.banner("試練クリア", "心の器が浮かんでいる");
    audio.play("trial");
    if (!this.runeUnlocked[3]) {
      this.runeUnlocked[3] = true;
      this.hud.toast("ルーン「磁力」G を覚えた！", "good");
    }
    if (!this.runeUnlocked[1]) {
      this.runeUnlocked[1] = true;
      this.hud.toast("ルーン「停止」V を覚えた！", "good");
    }
    this.pendingTrial = null;
    this.saveNow();
  }

  openChest(c: import("./world/world").ChestInfo) {
    this.world.openChest(c);
    this.fx.burst(new THREE.Vector3(c.x, c.y + 1, c.z), 16, 0xffd84a, 3, 0.7, 0.9);
    if (c.reward === "weapon" && c.weaponId) {
      const def = WEAPONS[c.weaponId];
      this.player.addWeapon(c.weaponId);
      this.hud.toast(`${def.name} を手に入れた！`, "good");
    } else if (c.reward === "arrows") {
      this.player.arrows += 8;
      this.hud.toast("矢 ×8 を手に入れた", "good");
    } else {
      this.player.apples += 2;
      if (this.player.hearts < this.player.heartsMax) this.player.heal(1);
      this.hud.toast("回復した！（りんご×2）", "good");
    }
    this.saveNow();
  }

  // ── 爆弾 ──
  updateBomb(dt: number) {
    const b = this.bomb;
    if (!b || !b.active) return;
    b.vel.y -= 22 * dt;
    b.mesh.position.addScaledVector(b.vel, dt);
    const g = this.world.groundY(b.mesh.position.x, b.mesh.position.z, b.mesh.position.y);
    if (b.mesh.position.y < g + 0.3) {
      b.mesh.position.y = g + 0.3;
      b.vel.multiplyScalar(0.4);
      b.vel.y = Math.abs(b.vel.y) * 0.35;
      if (b.vel.y < 0.6) b.vel.set(0, 0, 0);
    }
    // 地形接触で着火（火の化学）
    const gi = fireField.burningAt(b.mesh.position.x, b.mesh.position.z);
    if (gi > 0) b.fuse = Math.max(b.fuse, 0.15);
    // 火の近くに置かれたら即発火
    for (const c of this.world.camps) {
      if (Math.hypot(b.mesh.position.x - c.x, b.mesh.position.z - c.z) < 2.4) b.fuse = Math.max(b.fuse, 0.2);
    }
    b.mesh.material = b.mesh.material as THREE.MeshLambertMaterial;
    (b.mesh.material as THREE.MeshLambertMaterial).emissiveIntensity = 0.5 + Math.sin(this.t * 12) * 0.3;
    b.fuse += dt;
    if (b.fuse > 1.6) {
      // 爆発
      const p = b.mesh.position.clone();
      this.explode(p, 6, 34);
      this.scene.remove(b.mesh);
      b.active = false;
    }
  }

  explode(pos: THREE.Vector3, radius: number, dmg: number) {
    this.fx.burst(pos, 30, 0xffb03a, 6, 1.2, 1.1);
    this.fx.burst(pos, 20, 0xff5a20, 5, 1.0, 0.9);
    audio.play("explode");
    this.shake = Math.max(this.shake, 0.7);
    // 着火（火の化学の起点）
    fireField.ignite(pos.x, pos.z, radius * 0.8);
    // 範囲ダメージ
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = e.pos.distanceTo(pos);
      if (d < radius) {
        const f = 1 - d / radius;
        const l = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) || 1;
        e.damage(Math.round(dmg * f), { x: ((e.pos.x - pos.x) / l) * 12 * f, z: ((e.pos.z - pos.z) / l) * 12 * f }, this.player);
        e.burn(true);
      }
    }
    const pd = this.player.pos.distanceTo(pos);
    if (pd < radius) {
      const f = 1 - pd / radius;
      if (this.player.damage(Math.max(1, Math.round(2 * f)))) {
        const l = Math.hypot(this.player.pos.x - pos.x, this.player.pos.z - pos.z) || 1;
        this.player.vel.x += ((this.player.pos.x - pos.x) / l) * 10 * f;
        this.player.vel.z += ((this.player.pos.z - pos.z) / l) * 10 * f;
        this.player.vel.y = Math.max(this.player.vel.y, 6 * f);
      }
    }
    // トーテム破壊
    for (const t of this.trialTotems) {
      if (!t.alive) continue;
      if (t.pos.distanceTo(pos) < radius) {
        t.hp -= 2;
        if (t.hp <= 0) this.breakTotem(t);
      }
    }
  }

  breakTotem(t: (typeof this.trialTotems)[number]) {
    t.alive = false;
    this.scene.remove(t.mesh);
    this.fx.burst(t.pos, 16, 0xffd84a, 4, 0.8, 1.0);
    audio.play("break");
    if (this.trialTotems.every((x) => !x.alive)) this.finishTrial();
  }

  // ── メインループ ──
  start() {
    const loop = (timestamp: number) => {
      if (this.disposed) return;
      this.timer.update(timestamp);
      this.frame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  frame() {
    const rawDt = this.timer.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.t += dt;

    const playing = this.state === "playing";
    const menuLike = this.state === "title" || this.state === "paused" || this.state === "map" || this.state === "dead";

    // 入力のエッジはフレーム末で消費
    if (playing) this.updateGame(dt);
    else if (this.state === "title") this.updateTitle(dt);
    else if (menuLike) {
      // メニューでも世界は静かに動く（雨粒など）
      this.sky.update(dt * 0.01, this.player.pos, this.fx);
      void menuLike;
    }

    // Esc / M の状態遷移
    if (this.input.edge("Escape")) {
      if (this.state === "playing") this.setState("paused");
      else if (this.state === "paused") this.setState("playing");
      else if (this.state === "map") this.hud.hideMap();
      else if (this.state === "settings") {
        /* 設定はボタンで */
      }
    }
    if (this.input.edge("KeyM")) {
      if (this.state === "playing") this.setState("map");
      else if (this.state === "map") this.hud.hideMap();
    }

    this.input.endFrame();
    this.renderer.render(this.scene, this.camera);
  }

  updateTitle(dt: number) {
    // タイトルのカメラをゆっくり旋回
    const a = this.t * 0.06;
    const cx = PLATEAU.x + Math.cos(a) * 40;
    const cz = PLATEAU.z + Math.sin(a) * 40;
    const cy = this.world.groundY(cx, cz, 99) + 18;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(PLATEAU.x, PLATEAU.z + 6, PLATEAU.z);
    this.sky.update(dt * 0.05, this.player.pos, this.fx);
    this.world.update(dt * 0.2, this.t, this.player.pos, this.sky.nightAmount);
    this.fx.update(dt);
  }

  updateGame(dt: number) {
    const inp = this.input;

    // 感度（Input.sensitivityで乗算済み）
    const sens = 0.0022;
    if (inp.mouseActive || document.pointerLockElement === this.renderer.domElement) {
      const m = inp.takeMouseDelta();
      this.camYaw -= m.x * sens;
      this.camPitch = clamp(this.camPitch - m.y * sens, -1.35, 1.1);
    }

    // 時間停止
    const frozen = this.timeStop > 0;
    if (frozen) {
      this.timeStop -= dt;
      if (this.timeStop <= 0) this.hud.toast("時間が動き出した", "normal");
    }

    // プレイヤー
    this.player.update(dt, inp, this.camYaw, this.enemies);

    // ルーン入力
    if (inp.edge("Digit1")) this.trySelectRune(0);
    if (inp.edge("Digit2")) this.trySelectRune(1);
    if (inp.edge("Digit3")) this.trySelectRune(2);
    if (inp.edge("Digit4")) this.trySelectRune(3);
    const runeKeys = ["KeyB", "KeyV", "KeyK", "KeyG"];
    runeKeys.forEach((k, i) => {
      if (inp.edge(k)) {
        if (this.selectedRune === i && this.runeUnlocked[i]) this.castRune();
        else this.trySelectRune(i);
      }
    });

    // 弓（右クリック押し続けで照準→離して射出）
    const aiming = (inp.btn(2) || inp.down("KeyI")) && !this.player.attacking;
    if (aiming) {
      if (this.aimT === 0) audio.play("bowDraw");
      this.aimT = Math.min(1, this.aimT + dt * 2.5);
    } else if (this.aimT > 0) {
      if (this.aimT > 0.3) this.tryShoot();
      this.aimT = 0;
    }

    // 時間停止中は敵と飛翔物だけ止める
    const enemyDt = frozen ? 0 : dt;
    for (const e of this.enemies) {
      e.update(enemyDt, this.t, this.player, (x, y, z) =>
        this.fx.emit(x, y, z, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2, 0xff8a30, 0.8, 0.8, -1),
      );
    }
    // 死んだ敵の除去
    this.enemies = this.enemies.filter((e) => {
      if (e.dead) {
        // フェードアウト後に削除
        e.rig.root.position.y -= dt * 0.2;
        if (e.rig.root.position.y < e.pos.y - 3) {
          this.scene.remove(e.rig.root);
          return false;
        }
      }
      return true;
    });

    // 矢
    this.arrows.update(frozen ? 0 : dt, this.enemies, this.player, (dmg) => {
      if (this.player.damage(dmg)) this.hud.damageFlash();
    });

    // 爆弾
    this.updateBomb(frozen ? 0 : dt);

    // 磁力
    if (this.magnet.box) {
      this.magnet.t += dt;
      const b = this.magnet.box;
      const target = this.tmpV.copy(this.camera.position).addScaledVector(this.camDir(this.tmpV2), 4.5);
      target.y = Math.max(target.y, this.world.groundY(target.x, target.z, target.y) + 1.0);
      b.mesh.position.lerp(target, Math.min(1, dt * 8));
      b.circle.x = b.mesh.position.x;
      b.circle.z = b.mesh.position.z;
      b.circle.y0 = b.mesh.position.y - 0.6;
      b.circle.y1 = b.mesh.position.y + 0.6;
      b.vel.set(0, 0, 0);
      if (Math.random() < dt * 10) {
        this.fx.emit(
          b.mesh.position.x,
          b.mesh.position.y,
          b.mesh.position.z,
          (Math.random() - 0.5) * 2,
          1 + Math.random(),
          (Math.random() - 0.5) * 2,
          0x7ad0ff,
          0.6,
          0.7,
        );
      }
    }

    // 世界更新（時間停止中も地形演出は動く）
    this.world.update(dt, this.t, this.player.pos, this.sky.nightAmount);
    this.sky.update(dt, this.player.pos, this.fx);
    this.fx.update(dt);
    this.fireFieldUpdate(dt);

    // 探索
    this.exploreCircle(this.player.pos.x, this.player.pos.z, 70);

    // 対話
    this.updateInteract();
    if (inp.edge("KeyE") && this.interactAction) {
      this.interactAction();
      audio.play("select");
    }

    // 試練のトーテムへの攻撃（近接）
    if (this.player.attacking) {
      const w = this.player.def;
      for (const t of this.trialTotems) {
        if (!t.alive) continue;
        const d = Math.hypot(t.pos.x - this.player.pos.x, t.pos.z - this.player.pos.z);
        if (d < w.range + 0.5 && Math.abs(t.pos.y - this.player.pos.y) < 2.5) {
          // 1回の攻撃で1回だけ減らすためのクールダウン
          t.hp -= 0; // damageはタイミングで以下で処理
        }
      }
    }
    // トーテムはplayer攻撃のヒットセットとは独立に簡易判定
    this.totemHitCheck(dt);

    // 試練スポーン
    if (this.trialTimer > 0) {
      this.trialTimer -= dt;
      if (this.trialTimer <= 0 && this.pendingTrial) this.spawnTrial(this.pendingTrial);
    }

    // 死亡
    if (this.player.dead) {
      this.deathTimer += dt;
      if (this.deathTimer > 1.2) {
        this.deathTimer = 0;
        this.setState("dead");
      }
    }

    // 雨による足元の火消し
    if (this.sky.rain > 0.4 && Math.random() < dt * 6) {
      // fireField.update内で消火済み。ここでは演出のみ。
      this.rainFlash = 1;
    }
    this.rainFlash = Math.max(0, this.rainFlash - dt);

    // カメラ
    this.updateCamera(dt);

    // HUD
    const shrineIcons: ShrineIcon[] = this.world.shrines.map((s) => ({
      x: s.x,
      z: s.z,
      state: s.state,
      done: s.state === "done",
    }));
    const towerIcons: TowerIcon[] = this.world.towers.map((t) => ({ x: t.x, z: t.z, active: t.active }));
    const region = this.world.regionAt(this.player.pos.x, this.player.pos.z);
    this.hud.update(
      {
        hearts: this.player.hearts,
        heartsMax: this.player.heartsMax,
        stamina: this.player.stamina,
        staminaMax: this.player.stamina >= this.player.staminaMax - 0.01 && !this.player.staminaLock,
        arrows: this.player.arrows,
        rupees: this.player.rupees,
        apples: this.player.apples,
        weapon: {
          def: this.player.def,
          durFrac: this.player.durFrac,
          count: this.player.weapons.length,
          idx: this.player.weaponIdx,
        },
        runes: RUNES.map((r, i) => ({ ...r, enabled: this.runeUnlocked[i], active: this.selectedRune === i })),
        region: region.name,
        hour: this.sky.hour,
        rain: this.sky.rain > 0.3,
        minimap: {
          x: this.player.pos.x,
          z: this.player.pos.z,
          yaw: this.camYaw,
          revealed: this.revealed,
        },
        shrines: shrineIcons,
        towers: towerIcons,
        prompt: this.interactPrompt,
        crosshair: this.aimT > 0 || this.player.attacking,
        aiming: this.aimT > 0,
      },
      dt,
    );

    // セーブ
    this.autosaveT += dt;
    if (this.autosaveT > 25) {
      this.autosaveT = 0;
      this.saveNow();
    }

    // 照準キャンセルは入力フレームで
    void inp;
  }

  private totemHitTimer = 0;
  private totemHitCheck(dt: number) {
    if (!this.player.attacking) return;
    this.totemHitTimer -= dt;
    if (this.totemHitTimer > 0) return;
    const w = this.player.def;
    const fx = Math.sin(this.player.yaw);
    const fz = Math.cos(this.player.yaw);
    for (const t of this.trialTotems) {
      if (!t.alive) continue;
      const ex = t.pos.x - this.player.pos.x;
      const ez = t.pos.z - this.player.pos.z;
      const d = Math.hypot(ex, ez);
      if (d > w.range + 0.6) continue;
      if ((ex * fx + ez * fz) / (d || 1) < 0.2) continue;
      if (Math.abs(t.pos.y - this.player.pos.y) > 2.6) continue;
      t.hp -= 1;
      this.totemHitTimer = 0.35;
      audio.play("hit");
      this.fx.burst(t.pos, 6, 0xffd84a, 2, 0.5, 0.5);
      if (t.hp <= 0) this.breakTotem(t);
      break;
    }
  }

  fireFieldUpdate(dt: number) {
    fireField.update(dt, this.fx, this.player.pos.x, this.player.pos.z, this.player, this.enemies);
    // プレイヤーのバーン
    const onFire = fireField.burningAt(this.player.pos.x, this.player.pos.z) > 0;
    this.player.burnTick(dt, onFire && !this.player.inWater);
    if (onFire && this.player.inWater) {
      // 水で消える
      this.fx.burst(this.player.pos.clone().setY(this.player.pos.y + 0.5), 6, 0xcfe8ff, 2, 0.5, 0.6);
    }
  }

  updateCamera(dt: number) {
    const p = this.player.pos;
    const aim = this.aimT > 0.1;
    const dist = aim ? 1.7 : this.camDist + (this.player.sprinting ? 0.6 : 0);
    const yaw = this.camYaw;
    const pitch = this.camPitch + (aim ? 0.1 : 0);

    // ヘッドの高さを基点に旋回
    const headY = p.y + 1.55;
    const off = this.tmpV.set(
      Math.sin(yaw) * Math.cos(pitch),
      -Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );
    // カメラはプレイヤーの後ろ
    const camPos = this.tmpV2.set(p.x - off.x * dist, headY - off.y * dist, p.z - off.z * dist);

    // 地形にめり込まない
    const gy = this.world.groundY(camPos.x, camPos.z, camPos.y);
    camPos.y = Math.max(camPos.y, gy + 0.35);

    // シェイク
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.2);
      const s = this.shake * this.shake * 0.5;
      camPos.x += (Math.random() - 0.5) * s;
      camPos.y += (Math.random() - 0.5) * s;
      camPos.z += (Math.random() - 0.5) * s;
    }

    this.camera.position.copy(camPos);
    this.camera.lookAt(p.x, headY, p.z);

    // 弓の照準FOV
    const targetFov = aim ? 55 : 70;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 10);
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    this.saveNow();
    this.input.dispose();
    window.removeEventListener("resize", () => this.resize());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
