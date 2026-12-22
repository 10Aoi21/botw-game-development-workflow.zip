import * as THREE from 'three';
import { Input } from './input';
import { GameState, type Toast, type Pin } from './state';
import { Particles, Environment } from './fx';
import { World, MAP_LABELS, type Interactable, type ShrineInfo } from './world';
import { Player, type PState } from './player';
import { Enemy, Arrows, arrowSystem, type EnemyKind } from './enemies';
import { audio } from './audio';
import { buildMapCanvas, buildElevationCanvas, heightAt, temperatureAt, tempSeverity, findSpot, HALF, WORLD_SIZE } from './terrain';
import { clamp } from './noise';
import { loadSave, writeSave, type SaveData } from './save';
import type { WeaponId } from './weapons';
import { cook, INGREDIENT_IDS, INGREDIENTS, type IngredientId, type Dish, type Effect } from './items';
import { MEMORIES, buildQuests, type QuestView } from './story';
import { PostFX } from './post';
import { Beacons, PIN_COLORS, OBJECTIVE_COLOR } from './beacons';
import type { Enemy as EnemyT } from './enemies';
import { ARMORS, ARMOR_IDS, ARMOR_SLOTS, isArmorId, type ArmorSlot } from './armor';
import { WEAPONS } from './weapons';
import { loadSettings, saveSettings, type Settings } from './settings';
import { Bomb, bombDamageAt, castStasis, findIceSpot, spawnIcePillar, meltIcePillar, type IcePillar } from './runes';
import { fireField } from './fire';
import { Horse } from './horse';

const FONT = '"Zen Kaku Gothic New","Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif';

type TrialKind = 'combat' | 'orbs' | 'timed' | 'elite';
interface TrialOrb {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  taken: boolean;
}
interface TrialState {
  shrine: ShrineInfo;
  kind: TrialKind;
  guardians: Enemy[];
  orbs: TrialOrb[];
  time: number;
}
const TRIAL_KINDS: TrialKind[] = ['combat', 'orbs', 'timed', 'elite'];
const TRIAL_LABEL: Record<TrialKind, string> = {
  combat: '守護者を打ち破れ',
  orbs: '光る台座に触れよう',
  timed: '時間内に守護者を倒せ',
  elite: '主将を打ち破れ',
};
const CAMP_COMPOSE: EnemyKind[][] = [
  ['grunt', 'grunt', 'archer'],
  ['grunt', 'archer', 'grunt'],
  ['grunt', 'grunt', 'brute'],
  ['archer', 'grunt', 'brute'],
];

export type MenuKind = 'inv' | 'slate' | 'shop' | 'settings' | null;
export type SlateTab = 'map' | 'memory' | 'quest';
export type InvTab = 'weapon' | 'food' | 'key' | 'equip';

export interface MemoryView {
  id: string;
  title: string;
  text: string;
  hint: string;
  unlocked: boolean;
  thumb: string;
}

export interface ArmorView {
  id: string;
  slot: ArmorSlot;
  name: string;
  desc: string;
  defense: number;
  cold: number;
  heat: number;
  price: number;
  color: string;
  emoji: string;
  owned: boolean;
  equipped: boolean;
}

export interface HudState {
  started: boolean;
  paused: boolean;
  menu: MenuKind;
  slateTab: SlateTab;
  invTab: InvTab;
  hp: number;
  maxHp: number;
  hearts: number;
  stamina: number;
  exhausted: boolean;
  /** 見切り（連撃）の残り秒 */
  flow: number;
  rupees: number;
  seeds: number;
  orbs: number;
  towers: number;
  shrines: number;
  kills: number;
  totalTowers: number;
  totalShrines: number;
  totalSeeds: number;
  totalEnemies: number;
  prompt: string | null;
  hint: string | null;
  toasts: Toast[];
  banner: { text: string; sub: string } | null;
  dialogue: { name: string; line: string; idx: number; total: number } | null;
  hour: number;
  weather: number;
  state: PState;
  dead: boolean;
  region: string;
  muted: boolean;
  objective: { title: string; sub: string; dist: number | null; trial: boolean } | null;
  weapon: {
    slot: number;
    name: string;
    dur: number;
    max: number;
    slots: { id: WeaponId | null; dur: number; max: number; name: string; dmg: number; atk: number; range: number }[];
  };
  buffs: { effect: Effect; t: number; level: number }[];
  inv: {
    items: Record<IngredientId, number>;
    dishes: Dish[];
    nearFire: boolean;
    seeds: number;
    orbs: number;
    memories: number;
  };
  slate: {
    layer: 'terrain' | 'elev';
    icons: boolean;
    pinType: number;
    pins: Pin[];
    sel: { kind: 'tower' | 'shrine'; name: string; travel: boolean } | null;
    memories: MemoryView[];
    quests: QuestView[];
  };
  warp: number;
  weaponKinds: number;
  temp: number;
  tempSeverity: number;
  tempKind: string;
  crouching: boolean;
  inUpdraft: boolean;
  armor: {
    defense: number;
    coldResist: number;
    heatResist: number;
    owned: ArmorView[];
    equipped: Record<string, string | null>;
    slots: { id: ArmorSlot; label: string }[];
  };
  boss: { name: string; ratio: number; phase2: boolean } | null;
  runes: { bombReady: number; stasisReady: number; iceReady: number; iceCount: number; bombs: number; padConnected: boolean };
  settings: Settings;
  aiming: boolean;
  arrows: number;
  hasBow: boolean;
  riding: { name: string; staminaRatio: number; exhausted: boolean } | null;
}

export interface GameOptions {
  canvas: HTMLCanvasElement;
  mini: HTMLCanvasElement;
  /** 石版の地図キャンバス。Reactが要素を差し替えることがあるので参照オブジェクトで受け取る */
  big: { current: HTMLCanvasElement | null };
  wheel: HTMLCanvasElement;
  markers: HTMLCanvasElement;
  onHud: (s: HudState) => void;
}

export class Game {
  private opts: GameOptions;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private input: Input;
  private gs = new GameState();
  private fx: Particles;
  private env: Environment;
  private world: World;
  private player: Player;
  private enemies: Enemy[] = [];
  private post: PostFX;
  private beacons: Beacons;
  private arrows: Arrows;

  private started = false;
  private paused = true;
  private menu: MenuKind = null;
  private slateTab: SlateTab = 'map';
  private invTab: InvTab = 'weapon';
  private wasLocked = false;
  private raf = 0;
  private last = performance.now();
  private time = 0;
  private playTime = 0;
  private hudTimer = 0;
  private exploreTimer = 0;
  private regionTimer = 0;
  private region = '';
  private pendingRegion = '';
  private nearest: Interactable | null = null;
  private markCtx: CanvasRenderingContext2D;
  private saveTimer = 25;
  private baseCount = 0;
  private trial: TrialState | null = null;
  private storyTimer = 0;
  private questTimer = 0;
  private tipTimer = 0;
  private quests: QuestView[] = [];
  private objective: { x: number; z: number; label: string; title: string; sub: string; trial: boolean } | null = null;
  private shots: { id: string; t: number }[] = [];
  private captureId: string | null = null;
  private warp = 0;
  private settings: Settings = loadSettings();
  private bombs: Bomb[] = [];
  private bombCd = 0;
  private stasisCd = 0;
  private iceCd = 0;
  private icePillars: IcePillar[] = [];
  private tempDmgT = 0;
  private tempWarnT = 0;
  private curTemp = 17;
  private boss: Enemy | null = null;
  private horses: Horse[] = [];

  // 地図の状態
  private mapLayer: 'terrain' | 'elev' = 'terrain';
  private mapIcons = true;
  private pinType = 0;
  private mapView = { cx: 0, cz: 0, range: 230 };
  private mapDrag: { px: number; py: number; cx: number; cz: number; moved: boolean; button: number } | null = null;
  private mapHover: { x: number; z: number } | null = null;
  private mapSel: { kind: 'tower' | 'shrine'; idx: number } | null = null;

  private camYaw = 0;
  private camPitch = 0.28;
  private camDist = 6.5;
  private camDistBase = 6.5;
  private camRatio = 1;
  private camTarget = new THREE.Vector3();
  private fov = 62;
  private tmpV = new THREE.Vector3();

  private mapTerrain: HTMLCanvasElement;
  private mapElev: HTMLCanvasElement;
  private compTerrain: HTMLCanvasElement;
  private compElev: HTMLCanvasElement;
  private explored: HTMLCanvasElement;
  private exCtx: CanvasRenderingContext2D;
  private seen = new Map<object, boolean>();
  private wheelAlpha = 0;
  private onResize = () => this.resize();
  private onVis = () => {
    if (document.hidden) this.pause();
  };
  private onUnload = () => this.save(false);

  constructor(opts: GameOptions) {
    this.opts = opts;
    this.markCtx = opts.markers.getContext('2d')!;
    const r = new THREE.WebGLRenderer({ canvas: opts.canvas, antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    this.renderer = r;
    this.camera = new THREE.PerspectiveCamera(this.fov, 1, 0.2, 2500);
    this.input = new Input(opts.canvas);

    this.fx = new Particles(this.scene);
    this.env = new Environment(this.scene);
    this.world = new World(this.scene, this.gs, this.fx);
    this.player = new Player(this.scene, this.world, this.gs, this.fx);
    this.beacons = new Beacons(this.scene);
    this.arrows = new Arrows(this.scene, this.fx);
    arrowSystem.inst = this.arrows;
    this.post = new PostFX(r, this.scene, this.camera, window.innerWidth, window.innerHeight);
    this.applySettings();

    // 敵を野営地に配置（種類を混ぜる）
    this.world.camps.forEach((c, ci) => {
      const kinds = CAMP_COMPOSE[ci % CAMP_COMPOSE.length];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + ci;
        this.enemies.push(new Enemy(this.scene, this.world, this.gs, this.fx, c.x + Math.cos(a) * 3.8, c.z + Math.sin(a) * 3.8, i + ci, kinds[i]));
      }
    });
    this.baseCount = this.enemies.length;
    this.player.enemies = this.enemies;

    // 馬：調教済み2頭（台地と東の平野）と野生馬1頭
    {
      const s1 = findSpot(-38, 32, { minH: 28, maxH: 48, flat: 2.2, maxR: 70 });
      const s2 = findSpot(185, 20, { minH: 3, maxH: 35, flat: 2.2, maxR: 110 });
      const s3 = findSpot(65, -245, { minH: 4, maxH: 40, flat: 2.5, maxR: 130 });
      this.horses = [
        new Horse(this.scene, this.world, s1.x, s1.z, '白馬ルーメン', true, 1),
        new Horse(this.scene, this.world, s2.x, s2.z, '茶馬ダイチ', true, 0),
        new Horse(this.scene, this.world, s3.x, s3.z, '野生馬', false, 2),
      ];
      for (const h of this.horses) {
        this.world.interactables.push({
          pos: h.pos,
          radius: 3.6,
          prompt: (pp) => {
            if (h.state === 'ridden' || this.player.state === 'ride' || this.player.dead) return null;
            if (h.state === 'flee') return '馬が逃げている…距離を置いてしゃがみ移動でそっと近づこう';
            void pp;
            return 'E: ' + (h.owned ? '乗る' : 'そっと乗る') + ' — ' + h.name;
          },
          action: () => this.tryMount(h),
        });
      }
    }

    // マップ
    this.mapTerrain = buildMapCanvas(this.world.terrain.colors);
    this.mapElev = buildElevationCanvas();
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = this.mapTerrain.width;
      c.height = this.mapTerrain.height;
      return c;
    };
    this.compTerrain = mk();
    this.compElev = mk();
    this.explored = document.createElement('canvas');
    this.explored.width = 128;
    this.explored.height = 128;
    this.exCtx = this.explored.getContext('2d', { willReadFrequently: true })!;
    this.world.onReveal = (x, z, rad) => {
      this.exploreCircle(x, z, rad);
      this.refreshComposite();
    };
    this.world.onTalk = () => audio.play('talk');
    this.world.onTrial = (sh) => this.enterShrine(sh);
    this.world.onWeapon = (id) => this.player.tryAddWeapon(id);
    this.world.onCook = () => {
      this.invTab = 'food';
      this.openMenu('inv');
    };
    this.world.onShop = () => {
      this.openMenu('shop');
    };
    this.world.onBoss = () => this.tryBoss();
    this.player.refreshArmorVisual();
    this.gs.flags.w_sword = true;
    this.exploreCircle(this.world.spawn.x, this.world.spawn.z, 95);
    this.refreshComposite();

    this.camYaw = this.world.spawnYaw + Math.PI;
    this.camTarget.copy(this.player.pos).setY(this.player.pos.y + 1.5);
    this.env.hour = 9;

    this.resize();
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVis);
    window.addEventListener('beforeunload', this.onUnload);
    this.updateQuests();
    this.updateObjective();
    this.loop();
    this.pushHud();
    // 自動テスト用（?dbg=1 のときだけ）
    if (typeof location !== 'undefined' && location.search.indexOf('dbg=1') >= 0) {
      (window as unknown as { __game: Game }).__game = this;
    }
  }

  // ───────────── 外部操作 ─────────────
  start(load = false) {
    audio.init();
    fireField.clear(); // 火は一時状態なので再開時に消える
    if (load) this.applySave();
    this.started = true;
    this.paused = false;
    this.menu = null;
    this.wasLocked = false;
    this.input.enabled = true;
    this.requestLock();
    this.pushHud();
  }

  resume() {
    if (!this.started) return this.start();
    audio.init();
    this.paused = false;
    this.menu = null;
    this.wasLocked = false;
    this.input.enabled = true;
    this.requestLock();
    this.last = performance.now();
    this.pushHud();
  }

  pause() {
    if (!this.started || this.paused) return;
    this.paused = true;
    this.menu = null;
    this.input.enabled = false;
    this.input.releaseAll();
    if (document.pointerLockElement) document.exitPointerLock();
    this.save(true);
    this.pushHud();
  }

  openMenu(kind: Exclude<MenuKind, null>, tab?: SlateTab) {
    if (!this.started || this.paused || this.player.dead || this.gs.dialogue) return;
    if (this.menu === kind && !tab) {
      this.closeMenu();
      return;
    }
    this.menu = kind;
    if (tab) this.slateTab = tab;
    if (kind === 'slate') {
      this.mapView.cx = this.player.pos.x;
      this.mapView.cz = this.player.pos.z;
      this.mapView.range = 210;
      this.mapSel = null;
      this.updateQuests();
    }
    this.wasLocked = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.input.releaseAll();
    this.input.consume();
    audio.play('talk');
    this.hudTimer = 0;
    this.pushHud();
  }

  closeMenu() {
    if (!this.menu) return;
    this.menu = null;
    this.mapSel = null;
    this.mapDrag = null;
    this.input.consume();
    this.requestLock();
    this.last = performance.now();
    audio.play('talk');
    this.pushHud();
  }

  private applySettings() {
    const q = this.settings.quality;
    const pr = q === 'high' ? Math.min(window.devicePixelRatio || 1, 1.75) : q === 'mid' ? Math.min(window.devicePixelRatio || 1, 1.2) : 1;
    this.renderer.setPixelRatio(pr);
    this.post.enabled = q !== 'low';
    this.renderer.shadowMap.enabled = q !== 'low';
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) (m.material as THREE.Material).needsUpdate = true;
    });
    audio.volume = this.settings.volume;
    audio.setMuted(this.settings.muted);
    this.resize();
  }

  // ── タッチ操作用 ──
  setTouchMove(x: number, y: number) {
    this.input.touchX = x;
    this.input.touchY = y;
  }
  touchPress(code: string) {
    this.input.press(code);
  }
  touchKey(code: string, held: boolean) {
    this.input.touchKey(code, held);
  }
  touchLook(dx: number, dy: number) {
    this.input.mouseDX += dx;
    this.input.mouseDY += dy;
  }

  updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.applySettings();
    this.pushHud();
  }

  setSlateTab(t: SlateTab) {
    this.slateTab = t;
    this.pushHud();
  }
  setInvTab(t: InvTab) {
    this.invTab = t;
    this.pushHud();
  }
  setMapLayer(l: 'terrain' | 'elev') {
    this.mapLayer = l;
    this.pushHud();
  }
  toggleMapIcons() {
    this.mapIcons = !this.mapIcons;
    this.pushHud();
  }
  setPinType(n: number) {
    this.pinType = n;
    this.pushHud();
  }
  clearPins() {
    this.gs.pins = [];
    this.beacons.setPins(this.gs.pins);
    this.pushHud();
  }
  removePin(i: number) {
    this.gs.pins.splice(i, 1);
    this.beacons.setPins(this.gs.pins);
    this.pushHud();
  }
  focusPin(i: number) {
    const p = this.gs.pins[i];
    if (!p) return;
    this.mapView.cx = p.x;
    this.mapView.cz = p.z;
    this.pushHud();
  }

  // ── 持ち物 ──
  equipWeapon(i: number) {
    this.player.selectSlot(i);
    this.pushHud();
  }
  discardWeapon(i: number) {
    this.player.discardWeapon(i);
    this.pushHud();
  }
  eatIngredient(id: IngredientId) {
    const msg = this.gs.eatIngredient(id);
    if (msg) {
      this.gs.toast(msg, msg.includes('満タン') ? 'info' : 'good');
      if (!msg.includes('満タン')) this.player.eatEffect();
    }
    this.pushHud();
  }
  eatDish(i: number) {
    const msg = this.gs.eatDish(i);
    if (msg) {
      this.gs.toast(msg, msg.includes('満タン') ? 'info' : 'good');
      if (!msg.includes('満タン')) this.player.eatEffect();
    }
    this.pushHud();
  }

  private nearFire() {
    const p = this.player.pos;
    return this.world.fireSpots.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 6.5);
  }

  /** 鍋に入れた食材（IDの配列）で料理する */
  cookIngredients(ids: IngredientId[]): Dish | null {
    if (!this.nearFire()) {
      this.gs.toast('たき火のそばでしか料理できない', 'warn');
      return null;
    }
    const need: Record<string, number> = {};
    for (const id of ids) need[id] = (need[id] ?? 0) + 1;
    for (const id of Object.keys(need) as IngredientId[]) {
      if (this.gs.items[id] < need[id]) return null;
    }
    const dish = cook(ids);
    if (!dish) return null;
    if (this.gs.dishes.length >= 24) {
      this.gs.toast('料理がいっぱいだ。先に食べよう', 'warn');
      return null;
    }
    for (const id of ids) this.gs.items[id]--;
    this.gs.dishes.push(dish);
    this.gs.flags.cooked = true;
    audio.play('chest');
    this.gs.toast(dish.dubious ? '怪しい料理ができた…' : `${dish.name}ができた！`, dish.dubious ? 'warn' : 'good');
    const f = this.world.fireSpots[0];
    if (f) this.fx.burst(new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.2, this.player.pos.z), 20, 0xffd27a, 3, 0.2, 0.9, -1, 2);
    this.pushHud();
    return dish;
  }

  // ── ミナの店 ──
  private spend(n: number): boolean {
    if (this.gs.rupees < n) {
      this.gs.toast(`ルピーが足りない（必要 ${n}）`, 'warn');
      audio.play('hurt');
      return false;
    }
    this.gs.rupees -= n;
    return true;
  }

  buyIngredient(id: IngredientId) {
    const price = INGREDIENTS[id].price;
    if (!this.spend(price)) { this.pushHud(); return; }
    this.gs.items[id]++;
    this.gs.flags.bought = true;
    audio.play('buy');
    this.gs.toast(`${INGREDIENTS[id].name}を買った`, 'item');
    this.pushHud();
  }
  sellIngredient(id: IngredientId) {
    if (this.gs.items[id] <= 0) return;
    this.gs.items[id]--;
    const v = Math.max(1, Math.floor(INGREDIENTS[id].price / 2));
    this.gs.rupees += v;
    audio.play('rupee');
    this.pushHud();
  }
  sellDish(i: number) {
    const d = this.gs.dishes[i];
    if (!d) return;
    this.gs.dishes.splice(i, 1);
    const v = 8 + d.heal * 2 + (d.effect ? d.level * 14 : 0);
    this.gs.rupees += v;
    audio.play('rupee');
    this.gs.toast(`${d.name}を売って ${v}ルピー`, 'good');
    this.pushHud();
  }
  buyWeapon(id: WeaponId) {
    const price = WEAPONS[id].price;
    if (!this.spend(price)) { this.pushHud(); return; }
    if (!this.player.tryAddWeapon(id)) {
      this.gs.rupees += price;
      this.gs.toast('武器欄がいっぱい（4枠）。売るか手放してから買おう', 'warn');
      this.pushHud();
      return;
    }
    this.gs.flags['w_' + id] = true;
    this.gs.flags.bought = true;
    audio.play('buy');
    this.gs.toast(`${WEAPONS[id].name}を買った`, 'item');
    this.pushHud();
  }
  buyArmor(id: string) {
    if (!isArmorId(id)) return;
    const def = ARMORS[id];
    if (this.gs.armorOwned.includes(id)) {
      this.gs.equipArmor(id);
      this.player.refreshArmorVisual();
      this.gs.toast(`${def.name}を装備した`, 'good');
      this.pushHud();
      return;
    }
    if (!this.spend(def.price)) { this.pushHud(); return; }
    this.gs.addArmor(id);
    this.gs.flags.bought = true;
    this.player.refreshArmorVisual();
    audio.play('buy');
    this.gs.toast(`${def.name}を買って装備した！`, 'item');
    this.pushHud();
  }
  sellArmor(id: string) {
    if (!isArmorId(id) || id === 'traveler') return;
    const def = ARMORS[id];
    if (this.gs.armorEquipped[def.slot] === id) this.gs.unequipArmor(def.slot);
    this.gs.armorOwned = this.gs.armorOwned.filter((x) => x !== id);
    this.gs.rupees += Math.max(1, Math.floor(def.price / 2));
    this.player.refreshArmorVisual();
    audio.play('rupee');
    this.pushHud();
  }
  buyHeart() {
    const price = 200;
    if (this.gs.hearts >= 12) { this.gs.toast('ハートの器はもう十分だ', 'info'); return; }
    if (!this.spend(price)) { this.pushHud(); return; }
    this.gs.hearts++;
    this.gs.hp = this.gs.maxHp;
    this.gs.flags.bought = true;
    audio.play('buy');
    this.gs.showBanner('ハートの器', '命の器が1つ増えた');
    this.pushHud();
  }
  equipArmor(id: string) {
    this.gs.equipArmor(id);
    this.player.refreshArmorVisual();
    audio.play('talk');
    this.pushHud();
  }
  unequipArmor(slot: ArmorSlot) {
    this.gs.unequipArmor(slot);
    this.player.refreshArmorVisual();
    audio.play('talk');
    this.pushHud();
  }

  // ── ルーン（爆弾・時間停止） ──
  private tryMount(h: Horse) {
    if (this.player.state === 'ride') return;
    if (!h.owned && this.player.speed > 4.5 && !this.player.crouching) {
      h.frighten();
      this.gs.toast('馬が驚いて逃げた！ しゃがんでゆっくり、背後から近づこう', 'warn', 6);
      return;
    }
    this.player.mountHorse(h);
    this.gs.toast(`${h.name}に乗った！ Shiftでギャロップ、Spaceでジャンプ、Eで下馬`, 'good', 7);
    this.gs.tip('ride', '騎乗中も攻撃できる。ギャロップは馬のスタミナを消費する。Xキーで笛を吹けば調教済みの馬が寄ってくる', 9);
    this.updateQuests();
    this.pushHud();
  }

  private whistle() {
    const p = this.player.pos;
    let best: Horse | null = null;
    let bd = 85;
    for (const h of this.horses) {
      if (!h.owned || h.state === 'ridden') continue;
      const d = Math.hypot(h.pos.x - p.x, h.pos.z - p.z);
      if (d < bd) { bd = d; best = h; }
    }
    audio.play('whistle');
    if (!best) {
      this.gs.toast('呼べる調教済みの馬が近くにいない', 'info');
      return;
    }
    best.callTo(p.x, p.z);
    this.gs.toast(`${best.name}が寄ってきた！`, 'good');
    this.gs.flags.whistled = true;
  }

  buyBow() {
    if (this.gs.hasBow) { this.gs.toast('もう弓を持っている', 'info'); return; }
    if (!this.spend(150)) { this.pushHud(); return; }
    this.gs.hasBow = true;
    this.gs.flags.hasBow = true;
    this.gs.flags.bought = true;
    audio.play('buy');
    this.gs.toast('弓を買った！ Tキー長押しで構え、クリックで射る', 'item', 7);
    this.pushHud();
  }
  buyArrows() {
    if (!this.spend(30)) { this.pushHud(); return; }
    this.gs.arrows += 10;
    this.gs.flags.bought = true;
    audio.play('buy');
    this.gs.toast('矢 ×10 を買った', 'item');
    this.pushHud();
  }

  private throwBomb() {
    if (this.bombCd > 0 || this.player.dead) return;
    if (this.bombs.length >= 3) {
      this.gs.toast('爆弾は3つまで。爆発を待とう', 'warn');
      return;
    }
    const p = this.player;
    const origin = new THREE.Vector3(p.pos.x + Math.sin(p.yaw) * 0.7, p.pos.y + 1.6, p.pos.z + Math.cos(p.yaw) * 0.7);
    const vel = new THREE.Vector3(Math.sin(p.yaw) * 11 + p.vel.x * 0.25, 5.2, Math.cos(p.yaw) * 11 + p.vel.z * 0.25);
    this.bombs.push(new Bomb(this.scene, origin, vel));
    this.bombCd = 1.1;
    audio.play('swing');
    this.gs.tip('bomb', '爆弾ルーン！ Bで投げる。爆発は敵にも自分にも効く。近づいて逃げよう', 8);
  }

  private castStasisRune() {
    if (this.stasisCd > 0 || this.player.dead) return;
    const p = this.player;
    const target = castStasis(p.pos, p.yaw, this.enemies.filter((e) => this.enemies.includes(e)));
    if (!target) {
      this.gs.toast('時間停止にかけられる相手が近くにいない', 'info');
      this.stasisCd = 0.9;
      return;
    }
    this.stasisCd = target.kind === 'boss' ? 8 : 6;
    audio.play('freeze');
    this.fx.burst(new THREE.Vector3(target.pos.x, target.pos.y + 1.4 * target.baseScale, target.pos.z), 30, 0x7ad8ff, 3.5, 0.22, 0.8, -0.5, 1.5);
    this.gs.toast(`時間を止めた！ (${target.name})`, 'good');
    this.gs.tip('stasis', '凍結中はダメージ1.5倍！背後からの不意打ちも狙える', 7);
  }

  private castIceRune() {
    if (this.iceCd > 0 || this.player.dead) return;
    const p = this.player;
    const spot = findIceSpot(p.pos, p.yaw, this.icePillars);
    if (!spot) {
      this.gs.toast('前方に水面がない。湖や川のそばで使おう', 'info');
      this.iceCd = 0.6;
      return;
    }
    if (this.icePillars.length >= 3) {
      const old = this.icePillars.shift()!;
      this.fx.burst(new THREE.Vector3(old.x, 0.8, old.z), 16, 0xbfeaff, 3, 0.2, 0.6, 3, 1);
      meltIcePillar(this.scene, this.world, old);
    }
    const pillar = spawnIcePillar(this.scene, this.world, spot);
    this.icePillars.push(pillar);
    this.iceCd = 1.2;
    audio.play('freeze');
    this.fx.burst(new THREE.Vector3(spot.x, 1.0, spot.z), 26, 0xbfeaff, 4, 0.2, 0.7, 1, 2);
    this.gs.tip('ice', '氷柱ルーン！ Kで水面に足場ができる。湖を渡ったり高台に登ったりしよう', 8);
  }

  private updateIcePillars(dt: number) {
    this.iceCd = Math.max(0, this.iceCd - dt);
    const pp = this.player.pos;
    for (let i = this.icePillars.length - 1; i >= 0; i--) {
      const ic = this.icePillars[i];
      const far = Math.hypot(ic.x - pp.x, ic.z - pp.z) > 70;
      ic.t -= dt * (far ? 4 : 1);
      if (ic.t < 6) ic.mesh.scale.y = 1 + Math.sin(this.time * 20) * 0.04;
      if (ic.t <= 0) {
        this.fx.burst(new THREE.Vector3(ic.x, 0.8, ic.z), 20, 0xbfeaff, 3.5, 0.2, 0.7, 3, 1.5);
        meltIcePillar(this.scene, this.world, ic);
        this.icePillars.splice(i, 1);
        this.gs.toast('氷柱が融けた', 'info');
      }
    }
  }

  private updateBombs(dt: number) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      const exploded = b.update(dt, this.fx, this.time);
      if (exploded) {
        const c = b.mesh.position;
        // 爆発で草原に火がつき、延焼する
        fireField.ignite(c.x, c.z, 4.2);
        this.player.shake = Math.max(this.player.shake, 0.55);
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const tgt = new THREE.Vector3(e.pos.x, e.pos.y + 1.1 * e.baseScale, e.pos.z);
          const dmg = bombDamageAt(c, tgt, 44, 6.5);
          if (dmg > 0) e.hurt(dmg, c, 15);
        }
        const pd = bombDamageAt(c, new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1, this.player.pos.z), 16, 6.5);
        if (pd > 0 && !this.player.dead) this.player.hurt(pd, c.clone());
        b.dispose(this.scene);
        this.bombs.splice(i, 1);
      }
    }
  }

  // ── ボス戦 ──
  private tryBoss() {
    const gs = this.gs;
    if (gs.flags.bossDown) {
      gs.toast('荒神は倒れた。祭壇は静かだ', 'info');
      return;
    }
    if (gs.towers < 2 || gs.shrines < 4) {
      gs.dialogue = {
        name: '星喰いの祭壇',
        idx: 0,
        lines: [
          '石の環の中心で、星屑の欠片が脈打っている。',
          `（塔の起動 ${gs.towers}/2 ・ 祠の試練 ${gs.shrines}/4）両方が揃うとき、星を食らう荒神が目を覚ますという言い伝えがある。`,
          'まだ早い。力を蓄えてから挑もう。',
        ],
      };
      audio.play('talk');
      return;
    }
    if (this.boss && this.boss.alive) {
      this.gs.toast('荒神との決戦中だ！', 'warn');
      return;
    }
    this.spawnBoss();
  }

  private spawnBoss() {
    const bp = this.world.bossPos;
    const boss = new Enemy(this.scene, this.world, this.gs, this.fx, bp.x + 9, bp.z - 4, 0, 'boss');
    boss.home.set(bp.x, bp.z);
    boss.state = 'alert';
    this.enemies.push(boss);
    this.player.enemies = this.enemies;
    this.boss = boss;
    this.gs.showBanner('星喰いの荒神', 'ヴェルドラが目を覚ました！');
    this.gs.toast('決戦開始！ 叩きつけをかわし、爆弾と時間停止も使おう', 'warn');
    audio.play('boom');
    this.fx.burst(new THREE.Vector3(bp.x, bp.y + 4, bp.z), 50, 0xffd36a, 6, 0.35, 1.4, -1, 3);
    this.player.shake = 0.7;
    this.updateObjective();
    this.pushHud();
  }

  private updateBoss() {
    const b = this.boss;
    if (!b) return;
    if (!b.alive) {
      if (!this.gs.flags.bossDown) {
        this.gs.flags.bossDown = true;
        this.gs.rupees += 300;
        this.gs.hearts = Math.min(20, this.gs.hearts + 1);
        this.gs.hp = this.gs.maxHp;
        this.gs.showBanner('荒神を倒した！', '第一章 完 ― 星のかけらが満ちた');
        this.gs.toast('報酬：ルピー×300、ハートの器+1、体力全回復！', 'good', 8);
        audio.play('tower');
        this.unlockMemory('boss');
        this.updateQuests();
        this.updateObjective();
      }
      return;
    }
    // 第2形態：半分以下で取り巻きを呼ぶ
    if (!b.phase2 && b.hp < b.maxHp / 2) {
      b.phase2 = true;
      const bp = this.world.bossPos;
      const kinds: EnemyKind[] = ['grunt', 'archer'];
      kinds.forEach((k, i) => {
        const a = 0.8 + i * 2.4;
        const e = new Enemy(this.scene, this.world, this.gs, this.fx, bp.x + Math.cos(a) * 10, bp.z + Math.sin(a) * 10, i + 1, k);
        e.home.set(bp.x, bp.z);
        this.enemies.push(e);
      });
      this.player.enemies = this.enemies;
      this.gs.showBanner('荒神が怒り狂う！', '取り巻きが現れた。第2形態だ');
      audio.play('boom');
      this.fx.burst(new THREE.Vector3(b.pos.x, b.pos.y + 3, b.pos.z), 40, 0xc9a0ff, 6, 0.3, 1.2, -1, 2);
      this.player.shake = 0.6;
    }
  }

  // ── 気温 ──
  private updateTemperature(dt: number) {
    const p = this.player;
    const temp = temperatureAt(p.pos.x, p.pos.z, this.env.hour, this.env.weather);
    this.curTemp = temp;
    const sev = tempSeverity(temp);
    this.tempWarnT = Math.max(0, this.tempWarnT - dt);
    if (sev.severity === 0 || p.dead || p.state === 'dead') {
      this.tempDmgT = 0;
      return;
    }
    const nearFire = this.nearFire() || this.world.fireSpots.some((f) => Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 5);
    if (nearFire && sev.kind !== 'hot' && sev.kind !== 'scorching') return;
    const resist = sev.kind === 'cold' || sev.kind === 'freezing' ? this.gs.coldResist : this.gs.heatResist;
    if (resist >= sev.severity) {
      this.tempDmgT = 0;
      return;
    }
    if (this.tempWarnT <= 0) {
      this.tempWarnT = 18;
      if (sev.kind === 'freezing') this.gs.toast('凍える！防寒の装備か、温かい料理（唐辛子スープ）が要る。たき火のそばは安全だ', 'warn', 7);
      else if (sev.kind === 'cold') this.gs.tip('cold', '寒い！標高が高いと凍える。防寒具か温かい料理を。HUDの温度計を確認', 8);
      else if (sev.kind === 'scorching') this.gs.toast('灼けるような暑さ！日陰…ではなく装束と氷結の実のシャーベットを', 'warn', 7);
      else this.gs.tip('hot', '暑い！灼砂の荒野は昼が危険。耐暑の装備か氷結の料理を', 8);
    }
    this.tempDmgT += dt;
    const interval = sev.severity >= 2 ? 1.3 : 2.4;
    if (this.tempDmgT >= interval) {
      this.tempDmgT = 0;
      p.envDamage(1);
      if (sev.kind === 'cold' || sev.kind === 'freezing') this.fx.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1.2, p.pos.z), 8, 0xbfe8ff, 1.5, 0.16, 0.6, 0, 0.5);
      else this.fx.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1.6, p.pos.z), 8, 0xff9a4a, 1.5, 0.16, 0.6, 0, 1);
    }
  }

  // ── 地図の操作 ──
  mapPointer(kind: 'down' | 'move' | 'up' | 'wheel' | 'leave', cssX: number, cssY: number, rectW: number, rectH: number, delta = 0, button = 0) {
    const cv = this.opts.big.current;
    if (!cv) return;
    const W = cv.width;
    const H = cv.height;
    const px = (cssX / rectW) * W;
    const py = (cssY / rectH) * H;
    const v = this.mapView;
    const scale = () => H / (2 * v.range);
    const toWorld = (x: number, y: number) => ({ x: v.cx + (x - W / 2) / scale(), z: v.cz + (y - H / 2) / scale() });

    if (kind === 'leave') {
      this.mapHover = null;
      this.mapDrag = null;
      return;
    }
    if (kind === 'wheel') {
      const before = toWorld(px, py);
      v.range = clamp(v.range * Math.exp(delta * 0.0013), 55, HALF * 1.1);
      const sc = scale();
      v.cx = before.x - (px - W / 2) / sc;
      v.cz = before.z - (py - H / 2) / sc;
    } else if (kind === 'down') {
      this.mapDrag = { px, py, cx: v.cx, cz: v.cz, moved: false, button };
    } else if (kind === 'move') {
      this.mapHover = toWorld(px, py);
      const d = this.mapDrag;
      if (d) {
        const dx = px - d.px;
        const dy = py - d.py;
        if (Math.hypot(dx, dy) > 6) d.moved = true;
        if (d.moved) {
          v.cx = d.cx - dx / scale();
          v.cz = d.cz - dy / scale();
        }
      }
    } else if (kind === 'up') {
      const d = this.mapDrag;
      this.mapDrag = null;
      if (d && !d.moved) this.mapClick(toWorld(px, py), 18 / scale(), d.button);
    }
    v.cx = clamp(v.cx, -HALF, HALF);
    v.cz = clamp(v.cz, -HALF, HALF);
  }

  private mapClick(w: { x: number; z: number }, hit: number, button: number) {
    const gs = this.gs;
    if (button === 2) {
      const i = gs.pins.findIndex((p) => Math.hypot(p.x - w.x, p.z - w.z) < hit);
      if (i >= 0) this.removePin(i);
      else this.mapSel = null;
      this.pushHud();
      return;
    }
    // ピンの取り消し
    const pi = gs.pins.findIndex((p) => Math.hypot(p.x - w.x, p.z - w.z) < hit * 0.9);
    if (pi >= 0) {
      this.removePin(pi);
      audio.play('talk');
      return;
    }
    // 塔・祠の選択
    let best: { kind: 'tower' | 'shrine'; idx: number; d: number } | null = null;
    this.world.towers.forEach((t, idx) => {
      const d = Math.hypot(t.x - w.x, t.z - w.z);
      if (d < hit * 1.2 && (!best || d < best.d)) best = { kind: 'tower', idx, d };
    });
    this.world.shrines.forEach((s, idx) => {
      if (!s.done && !this.isExplored(s)) return;
      const d = Math.hypot(s.x - w.x, s.z - w.z);
      if (d < hit * 1.2 && (!best || d < best.d)) best = { kind: 'shrine', idx, d };
    });
    if (best) {
      const b = best as { kind: 'tower' | 'shrine'; idx: number };
      this.mapSel = { kind: b.kind, idx: b.idx };
      audio.play('talk');
      this.pushHud();
      return;
    }
    this.mapSel = null;
    if (gs.pins.length >= 10) {
      gs.toast('ピンは10個まで。クリックで外せる', 'warn');
    } else {
      gs.pins.push({ x: w.x, z: w.z, type: this.pinType });
      this.beacons.setPins(gs.pins);
      audio.play('pickup');
      gs.tip('pin', 'ピンを立てた！ 画面上部のコンパスと光の柱で場所を追える', 6);
    }
    this.pushHud();
  }

  fastTravel() {
    const sel = this.mapSel;
    if (!sel) return;
    let x: number;
    let z: number;
    if (sel.kind === 'tower') {
      const t = this.world.towers[sel.idx];
      if (!t.active) return;
      x = t.x + 7;
      z = t.z;
    } else {
      const s = this.world.shrines[sel.idx];
      if (!s.done) return;
      const d = Math.hypot(s.x, s.z) || 1;
      x = s.x + (-s.x / d) * 7;
      z = s.z + (-s.z / d) * 7;
    }
    const pl = this.player;
    pl.pos.set(x, this.world.groundY(x, z, 400), z);
    pl.vel.set(0, 0, 0);
    pl.state = 'ground';
    pl.invuln = 1.2;
    this.camTarget.set(pl.pos.x, pl.pos.y + 1.5, pl.pos.z);
    this.warp++;
    this.mapSel = null;
    audio.play('tower');
    this.menu = null;
    this.input.consume();
    this.requestLock();
    this.last = performance.now();
    this.gs.toast('旅の石版で移動した', 'good');
    this.pushHud();
  }

  private requestLock() {
    try {
      const res = this.opts.canvas.requestPointerLock() as unknown;
      if (res && typeof (res as Promise<void>).catch === 'function') (res as Promise<void>).catch(() => {});
    } catch {
      /* ロック不可の環境ではドラッグ操作にフォールバック */
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVis);
    window.removeEventListener('beforeunload', this.onUnload);
    this.input.dispose();
    this.renderer.dispose();
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, pr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * pr, this.fov);
    const mc = this.opts.markers;
    mc.width = Math.max(1, Math.floor(w * pr));
    mc.height = Math.max(1, Math.floor(h * pr));
    mc.style.width = w + 'px';
    mc.style.height = h + 'px';
    this.markCtx = mc.getContext('2d')!;
  }

  // ───────────── 地図 ─────────────
  private exploreCircle(x: number, z: number, r: number) {
    const ctx = this.exCtx;
    const k = 128 / WORLD_SIZE;
    const ex = (x + HALF) * k;
    const ey = (z + HALF) * k;
    const er = r * k;
    const g = ctx.createRadialGradient(ex, ey, er * 0.6, ex, ey, er);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(ex - er, ey - er, er * 2, er * 2);
  }

  private refreshComposite() {
    const pairs: [HTMLCanvasElement, HTMLCanvasElement][] = [
      [this.mapTerrain, this.compTerrain],
      [this.mapElev, this.compElev],
    ];
    for (const [src, dst] of pairs) {
      const ctx = dst.getContext('2d')!;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(src, 0, 0);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.explored, 0, 0, dst.width, dst.height);
      ctx.globalCompositeOperation = 'source-over';
    }
    for (const s of this.world.shrines) this.seen.set(s, this.probe(s.x, s.z));
    for (const c of this.world.camps) this.seen.set(c, this.probe(c.x, c.z));
  }

  private probe(x: number, z: number) {
    const k = 128 / WORLD_SIZE;
    const d = this.exCtx.getImageData(clamp(Math.floor((x + HALF) * k), 0, 127), clamp(Math.floor((z + HALF) * k), 0, 127), 1, 1).data;
    return d[3] > 80;
  }

  private isExplored(o: object) {
    return this.seen.get(o) === true;
  }

  private drawMap(cv: HTMLCanvasElement, cx: number, cz: number, range: number, rot: number, mini: boolean, img: HTMLCanvasElement) {
    const ctx = cv.getContext('2d')!;
    const W = cv.width;
    const H = cv.height;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (mini) {
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, W / 2 - 3, 0, Math.PI * 2);
      ctx.clip();
    }
    ctx.fillStyle = mini ? '#0c1822' : '#0a1620';
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2);
    ctx.rotate(rot);
    const sc = H / (2 * range);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cz);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -HALF, -HALF, WORLD_SIZE, WORLD_SIZE);
    const k = 1 / sc;
    const gs = this.gs;

    if (!mini) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = k;
      for (let g = -HALF; g <= HALF; g += 90) {
        ctx.beginPath();
        ctx.moveTo(g, -HALF);
        ctx.lineTo(g, HALF);
        ctx.moveTo(-HALF, g);
        ctx.lineTo(HALF, g);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(240,213,138,0.55)';
      ctx.lineWidth = 2 * k;
      ctx.strokeRect(-HALF, -HALF, WORLD_SIZE, WORLD_SIZE);
    }

    const text = (t: string, x: number, z: number, size: number, color = '#fff', weight = 600) => {
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = size * 0.28;
      ctx.strokeStyle = 'rgba(8,14,20,0.85)';
      ctx.strokeText(t, x, z);
      ctx.fillStyle = color;
      ctx.fillText(t, x, z);
    };
    const diamond = (x: number, z: number, s: number, fill: string, inner = true) => {
      ctx.beginPath();
      ctx.moveTo(x, z - s);
      ctx.lineTo(x + s, z);
      ctx.lineTo(x, z + s);
      ctx.lineTo(x - s, z);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = k * 1.6;
      ctx.strokeStyle = '#0b1218';
      ctx.stroke();
      if (inner) {
        ctx.beginPath();
        ctx.arc(x, z, s * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fill();
      }
    };
    const pin = (x: number, z: number, s: number, color: string, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, z - s * 1.1, s * 0.8, Math.PI * 0.82, Math.PI * 2.18);
      ctx.lineTo(x, z);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = k * 1.6;
      ctx.strokeStyle = '#0b1218';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, z - s * 1.1, s * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
    };

    // 地名
    if (!mini && this.mapIcons && range < 300) {
      for (const l of MAP_LABELS) text(l.name, l.x, l.z, 13 * k * l.size, 'rgba(255,255,255,0.88)', 500);
    }

    const is = (mini ? 6 : 10) * k;
    if (this.mapIcons || mini) {
      this.world.towers.forEach((t) => {
        diamond(t.x, t.z, is * 1.25, t.active ? '#52e4ff' : '#ff9a3c');
        if (!mini && range < 300) text(t.name, t.x, t.z + is * 2.5, 12 * k, '#fff', 600);
      });
      this.world.shrines.forEach((s) => {
        if (!s.done && !this.isExplored(s)) return;
        diamond(s.x, s.z, is, s.done ? '#52e4ff' : '#ffd36a');
        if (!mini && range < 260) text(s.name, s.x, s.z + is * 2.3, 11 * k, 'rgba(255,255,255,0.92)', 500);
      });
      for (const c of this.world.camps) {
        if (!this.isExplored(c)) continue;
        ctx.beginPath();
        ctx.arc(c.x, c.z, is * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = '#e0453a';
        ctx.fill();
        ctx.lineWidth = k * 1.6;
        ctx.strokeStyle = '#2a0b09';
        ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = k * 1.4;
        ctx.beginPath();
        ctx.moveTo(c.x - is * 0.35, c.z - is * 0.35);
        ctx.lineTo(c.x + is * 0.35, c.z + is * 0.35);
        ctx.moveTo(c.x + is * 0.35, c.z - is * 0.35);
        ctx.lineTo(c.x - is * 0.35, c.z + is * 0.35);
        ctx.stroke();
      }
    }
    if (mini) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.pos.x - cx, e.pos.z - cz) > range) continue;
        ctx.beginPath();
        ctx.arc(e.pos.x, e.pos.z, 3 * k, 0, Math.PI * 2);
        ctx.fillStyle = '#ff5a4a';
        ctx.fill();
      }
    }

    // ピン
    gs.pins.forEach((p, i) => {
      const col = PIN_COLORS[p.type % PIN_COLORS.length];
      if (mini) {
        ctx.beginPath();
        ctx.arc(p.x, p.z, 4.5 * k, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = k * 1.5;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
      } else {
        pin(p.x, p.z, 11 * k, col);
        text(String(i + 1), p.x, p.z - 12.5 * k, 8.5 * k, '#10202c', 800);
      }
    });

    // 目標
    if (this.objective) {
      const o = this.objective;
      const pulse = 1 + Math.sin(this.time * 3.2) * 0.12;
      diamond(o.x, o.z, (mini ? 7 : 12) * k * pulse, OBJECTIVE_COLOR, false);
      ctx.beginPath();
      ctx.arc(o.x, o.z, (mini ? 12 : 20) * k * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,226,122,0.6)';
      ctx.lineWidth = k * 1.6;
      ctx.stroke();
    }

    // 選択中の祠・塔
    if (!mini && this.mapSel) {
      const s = this.mapSel;
      const tgt = s.kind === 'tower' ? this.world.towers[s.idx] : this.world.shrines[s.idx];
      ctx.beginPath();
      ctx.arc(tgt.x, tgt.z, 17 * k, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.2 * k;
      ctx.setLineDash([5 * k, 4 * k]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ホバー中の仮ピン
    if (!mini && this.mapHover && !this.mapDrag?.moved) {
      pin(this.mapHover.x, this.mapHover.z, 11 * k, PIN_COLORS[this.pinType % PIN_COLORS.length], 0.45);
    }

    // プレイヤー
    ctx.save();
    ctx.translate(this.player.pos.x, this.player.pos.z);
    ctx.rotate(-this.player.yaw);
    const a = (mini ? 8 : 12) * k;
    ctx.beginPath();
    ctx.moveTo(0, a);
    ctx.lineTo(-a * 0.65, -a * 0.7);
    ctx.lineTo(0, -a * 0.35);
    ctx.lineTo(a * 0.65, -a * 0.7);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = k * 1.6;
    ctx.strokeStyle = '#0b1218';
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    if (mini) {
      // 範囲外の目標は縁に矢印で示す
      if (this.objective) {
        const o = this.objective;
        const rx = o.x - cx;
        const rz = o.z - cz;
        const px = (rx * Math.cos(rot) - rz * Math.sin(rot)) * sc;
        const py = (rx * Math.sin(rot) + rz * Math.cos(rot)) * sc;
        const R = W / 2 - 13;
        const dd = Math.hypot(px, py);
        if (dd > R) {
          const ax = (px / dd) * R + W / 2;
          const ay = (py / dd) * R + H / 2;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(Math.atan2(py, px) + Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -9);
          ctx.lineTo(7, 6);
          ctx.lineTo(0, 2);
          ctx.lineTo(-7, 6);
          ctx.closePath();
          ctx.fillStyle = OBJECTIVE_COLOR;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#0b1218';
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, W / 2 - 3, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(8,14,20,0.8)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, W / 2 - 3, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(240,213,138,0.9)';
      ctx.stroke();
      for (let i = 0; i < 24; i++) {
        const an = (i / 24) * Math.PI * 2;
        const long = i % 6 === 0;
        ctx.beginPath();
        ctx.moveTo(W / 2 + Math.cos(an) * (W / 2 - 4), H / 2 + Math.sin(an) * (H / 2 - 4));
        ctx.lineTo(W / 2 + Math.cos(an) * (W / 2 - (long ? 14 : 9)), H / 2 + Math.sin(an) * (H / 2 - (long ? 14 : 9)));
        ctx.strokeStyle = long ? 'rgba(240,213,138,0.9)' : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = long ? 2 : 1;
        ctx.stroke();
      }
      ctx.restore();
      const nx = W / 2 + Math.sin(rot) * (W / 2 - 24);
      const ny = H / 2 - Math.cos(rot) * (H / 2 - 24);
      ctx.fillStyle = '#ffd36a';
      ctx.font = `700 14px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', nx, ny);
    }
  }

  private drawBig() {
    const cv = this.opts.big.current;
    if (!cv) return;
    const v = this.mapView;
    this.drawMap(cv, v.cx, v.cz, v.range, 0, false, this.mapLayer === 'elev' ? this.compElev : this.compTerrain);
  }

  // ───────────── ループ ─────────────
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.input.pollPad();
    const now = performance.now();
    let dt = (now - this.last) / 1000;
    this.last = now;
    dt = Math.min(dt, 0.05);
    if (this.started && !this.paused) {
      if (this.menu) this.menuTick(dt);
      else this.tick(dt);
    } else this.idle(dt);
    const e = this.env;
    const dusk = clamp(1 - Math.abs(e.hour - 18.2) / 1.7, 0, 1) * 0.7 + clamp(1 - Math.abs(e.hour - 6.3) / 1.3, 0, 1) * 0.5;
    const low = this.gs.hp <= 4 && this.started && !this.player.dead ? 0.16 + Math.sin(this.time * 5) * 0.06 : 0;
    this.post.update(this.time, Math.max(this.player.hurtFx * 0.8, low), clamp(dusk, 0, 1));
    this.post.render(dt);
    if (this.captureId) this.capture();
  };

  private capture() {
    const id = this.captureId;
    this.captureId = null;
    if (!id) return;
    try {
      const src = this.renderer.domElement;
      const cv = document.createElement('canvas');
      cv.width = 360;
      cv.height = 202;
      const ctx = cv.getContext('2d')!;
      const ar = cv.width / cv.height;
      let cw = src.width;
      let ch = cw / ar;
      if (ch > src.height) {
        ch = src.height;
        cw = ch * ar;
      }
      ctx.drawImage(src, (src.width - cw) / 2, (src.height - ch) / 2, cw, ch, 0, 0, cv.width, cv.height);
      this.gs.memories[id] = cv.toDataURL('image/jpeg', 0.7);
    } catch {
      this.gs.memories[id] = '';
    }
  }

  /** タイトル・ポーズ中：世界は少しだけ動かし、カメラをゆっくり回す */
  private idle(dt: number) {
    this.time += dt;
    if (!this.started) this.camYaw += dt * 0.06;
    this.env.update(dt * (this.started ? 0 : 1), this.camera, this.player.pos);
    this.world.update(dt * (this.started ? 0 : 1), this.time, this.player.pos, this.env.night);
    this.fx.update(dt * (this.started ? 0 : 1));
    this.updateCamera(dt, true);
    this.markCtx.clearRect(0, 0, this.opts.markers.width, this.opts.markers.height);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.2;
      this.pushHud();
    }
  }

  private menuTick(dt: number) {
    const inp = this.input;
    this.time += dt;
    const m = this.menu;
    if (inp.edge('Escape') || (m === 'settings' && inp.edge('KeyO')) || (m === 'inv' && (inp.edge('Tab') || inp.edge('KeyI'))) || (m === 'slate' && inp.edge('KeyM'))) {
      this.closeMenu();
      inp.endFrame();
      return;
    }
    if (m === 'inv' && inp.edge('KeyM')) this.openMenu('slate', this.slateTab);
    else if (m === 'slate' && (inp.edge('Tab') || inp.edge('KeyI'))) this.openMenu('inv');
    if (inp.edge('KeyN')) {
      audio.setMuted(!audio.muted);
    }
    this.markCtx.clearRect(0, 0, this.opts.markers.width, this.opts.markers.height);
    this.opts.wheel.style.opacity = '0';
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.06;
      if (this.menu === 'slate' && this.slateTab === 'map') this.drawBig();
      this.pushHud();
    }
    inp.endFrame();
  }

  private tick(dt: number) {
    const inp = this.input;
    const gs = this.gs;

    if (this.wasLocked && !inp.locked) {
      this.wasLocked = false;
      this.pause();
      return;
    }
    this.wasLocked = inp.locked;

    if (!gs.dialogue && !this.player.dead) {
      if (inp.edge('Tab') || inp.edge('KeyI')) {
        this.openMenu('inv');
        inp.endFrame();
        return;
      }
      if (inp.edge('KeyM')) {
        this.openMenu('slate', 'map');
        inp.endFrame();
        return;
      }
      if (inp.edge('KeyO')) {
        this.openMenu('settings');
        inp.endFrame();
        return;
      }
    }
    if (inp.edge('KeyN')) {
      audio.setMuted(!audio.muted);
      this.pushHud();
    }
    if (inp.edge('KeyP')) {
      this.pause();
      return;
    }

    if (this.player.hitStop > 0) {
      this.player.hitStop -= dt;
      dt *= 0.15;
    }
    this.time += dt;
    this.playTime += dt;

    // カメラ入力
    const sens = 0.0024 * this.settings.sensitivity;
    this.camYaw -= inp.padRX * 2.3 * dt;
    this.camPitch += inp.padRY * 1.7 * dt;
    this.camYaw -= inp.mouseDX * sens;
    this.camPitch += inp.mouseDY * sens;
    const key = 2.0 * dt;
    if (inp.down('ArrowLeft')) this.camYaw += key;
    if (inp.down('ArrowRight')) this.camYaw -= key;
    if (inp.down('ArrowUp')) this.camPitch -= key * 0.7;
    if (inp.down('ArrowDown')) this.camPitch += key * 0.7;
    this.camPitch = clamp(this.camPitch, -0.55, 1.35);
    if (inp.wheel !== 0) this.camDistBase = clamp(this.camDistBase + inp.wheel * 0.005, 3.2, 12);

    if (this.player.state === 'ride' && inp.edge('KeyE') && !this.gs.dialogue) {
      this.player.dismountHorse();
      audio.play('talk');
      inp.consume();
    }
    if (!this.gs.dialogue && !this.player.dead && inp.edge('KeyX')) this.whistle();

    this.handleInteract();

    const p = this.player;
    p.weather = this.env.weather;
    fireField.weather = this.env.weather;
    this.bombCd = Math.max(0, this.bombCd - dt);
    this.stasisCd = Math.max(0, this.stasisCd - dt);
    if (!this.gs.dialogue && !p.dead) {
      if (inp.edge('KeyB')) this.throwBomb();
      if (inp.edge('KeyV')) this.castStasisRune();
      if (inp.edge('KeyK')) this.castIceRune();
    }
    p.update(dt, inp, this.camYaw);
    this.updateBombs(dt);
    this.updateBoss();
    this.updateTemperature(dt);
    for (const e of this.enemies) e.update(dt, p, this.time, this.enemies);
    for (const h of this.horses) h.update(dt, p);
    this.arrows.update(dt, p, this.enemies);
    this.updateTrial(dt);
    this.updateIcePillars(dt);
    // 火の化学反応：延焼・炎・火傷DOT（game.ts と smoke.ts が同じ経路で呼ぶ）
    fireField.update(dt, this.fx, p.pos.x, p.pos.z, p, this.enemies);
    if (!p.dead && fireField.burningAt(p.pos.x, p.pos.z) > 0) {
      this.gs.tip('burn', '燃えている草原！ 火の中はダメージを受ける。上昇気流で飛べるけど危険', 7);
    }

    this.world.update(dt, this.time, p.pos, this.env.night);
    this.env.update(dt, this.camera, p.pos);
    this.fx.update(dt);
    gs.update(dt);
    this.beacons.update(this.time, p.pos);
    this.updateCamera(dt, false);
    this.drawWheel(dt);
    this.drawMap(this.opts.mini, p.pos.x, p.pos.z, 85, this.camYaw, true, this.compTerrain);
    this.drawHudCanvas();

    this.saveTimer -= dt;
    if (this.saveTimer <= 0) {
      this.saveTimer = 30;
      this.save(false);
    }

    this.exploreTimer -= dt;
    if (this.exploreTimer <= 0) {
      this.exploreTimer = 0.5;
      this.exploreCircle(p.pos.x, p.pos.z, 55);
      this.refreshComposite();
    }
    this.regionTimer -= dt;
    if (this.regionTimer <= 0) {
      this.regionTimer = 0.6;
      this.checkRegion();
    }
    this.questTimer -= dt;
    if (this.questTimer <= 0) {
      this.questTimer = 0.4;
      this.updateQuests();
      this.updateObjective();
    }
    this.storyTimer -= dt;
    if (this.storyTimer <= 0) {
      this.storyTimer = 0.5;
      this.checkStory();
    }
    this.tipTimer -= dt;
    if (this.tipTimer <= 0) {
      this.tipTimer = 0.6;
      this.checkTips();
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      this.shots[i].t -= dt;
      if (this.shots[i].t <= 0) {
        this.captureId = this.shots[i].id;
        this.shots.splice(i, 1);
      }
    }

    const wind = 0.05 + clamp(p.pos.y / 90, 0, 0.35) + (p.state === 'glide' ? 0.5 : 0) + p.speed * 0.02;
    audio.update(dt, wind, this.env.weather, this.env.night);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.pushHud();
    }
    inp.endFrame();
  }

  // ───────────── ストーリー・チュートリアル ─────────────
  private unlockMemory(id: string) {
    if (id in this.gs.memories) return;
    this.gs.memories[id] = '';
    const def = MEMORIES.find((m) => m.id === id);
    this.shots.push({ id, t: id === 'wake' ? 1.6 : 0.9 });
    if (id !== 'wake') {
      this.gs.toast(`記憶を思い出した：${def?.title ?? ''}`, 'good', 5);
      audio.play('seed');
    }
    if (id === 'final') this.gs.showBanner('第一章 完', '星のかけらは、胸の光と響き合った');
  }

  private checkStory() {
    const gs = this.gs;
    const p0 = this.player;
    const f = gs.flags;
    if (this.playTime > 1.2) this.unlockMemory('wake');
    if (f.metMina) this.unlockMemory('mina');
    if (f.glided) this.unlockMemory('glide');
    if (gs.kills >= 3) this.unlockMemory('fight');
    if (gs.towers >= 1) this.unlockMemory('tower1');
    if (gs.shrines >= 1) this.unlockMemory('shrine1');
    if (gs.seeds >= 6) this.unlockMemory('seeds');
    if (f.cooked) this.unlockMemory('cook');
    if (gs.towers >= 2) this.unlockMemory('tower2');
    if (gs.towers >= 2 && gs.shrines >= 4) this.unlockMemory('final');
    if (f.bossDown) this.unlockMemory('boss');
    if (f.rodeHorse) this.unlockMemory('horse');
    if (f.hasBow) this.unlockMemory('bowmem');
    if (f.visitedDesert) this.unlockMemory('desert');
    if (f.visitedSnow) this.unlockMemory('snow');
    if (p0.crouching) gs.tip('stealth', 'しゃがみステルス中。敵に気づかれにくく、背後の一撃は3倍ダメージ！', 8);
  }

  private checkTips() {
    const gs = this.gs;
    const p = this.player;
    if (this.playTime > 2.5) gs.tip('move', 'WASDで移動、マウスで視点、Shiftでダッシュ。Spaceでジャンプ', 8);
    if (this.playTime > 14 && !gs.flags.metMina) gs.tip('mina', 'たき火のそばのミナに近づいて E で話しかけよう（金色の光の柱が目印）', 9);
    if (this.playTime > 40) gs.tip('menu', 'Tab：持ち物（武器・料理）／ M：旅の石版（地図・ピン・記憶）を開ける', 9);
    if (p.state === 'climb') gs.tip('climb', '崖をよじ登り中。動くとスタミナ（丸いゲージ）が減る。Spaceで壁を蹴って跳べる', 8);
    if (p.exhausted) gs.tip('exh', 'スタミナ切れ！ 休むと回復する。無理は禁物', 6);
    if (gs.hp <= 4 && gs.hp > 0) gs.tip('lowhp', 'ハートが少ない！ R で食べ物を食べて回復しよう', 7);
    if (this.nearFire() && INGREDIENT_IDS.some((i) => gs.items[i] > 0)) gs.tip('cookhint', '食材を持ってたき火で E → 料理ができる。組み合わせで効果が変わるよ', 9);
    if (gs.shrines === 0 && this.playTime > 70) gs.tip('shrine', '祠の入口で E を押すと試練が始まる。クリアでハートの器が増える', 9);
    if (p.crouching) gs.tip('stealth2', 'しゃがみ中は敵の視界が狭くなる。背後からの攻撃は3倍！', 8);
    if (p.inUpdraft && p.state !== 'ground') gs.tip('updraft', '上昇気流に乗った！風に押されて高く舞い上がる', 7);
    if (gs.hasBow) gs.tip('bow', '弓：Tキー長押しで構え、クリックで射る。落下中は時間の流れが緩やかになる', 8);
    if (p.state === 'ride') gs.tip('ride2', '騎乗中：Shiftギャロップ（馬スタミナ消費）/ Spaceジャンプ / Eで下馬 / Xで笛', 8);
    if (gs.towers === 0 && p.pos.y > 20 && p.state === 'air') gs.tip('air', '空中でSpaceをもう一度押すとパラセールが開く', 6);
  }

  // ───────────── クエスト・目標 ─────────────
  private updateQuests() {
    const gs = this.gs;
    const kinds = Object.keys(gs.flags).filter((k) => k.startsWith('w_') && gs.flags[k]).length;
    this.quests = buildQuests({
      gs,
      towers: this.world.towers,
      shrines: this.world.shrines,
      npc: { x: this.world.npcPos.x, z: this.world.npcPos.z },
      boss: { x: this.world.bossPos.x, z: this.world.bossPos.z },
      horses: this.horses.map((h) => ({ x: h.pos.x, z: h.pos.z, owned: h.owned })),
      from: { x: this.player.pos.x, z: this.player.pos.z },
      weaponKinds: kinds,
    });
  }

  private trialText(t: TrialState): string {
    if (t.kind === 'orbs') return `光る台座に触れよう（${t.orbs.filter((o) => o.taken).length}/${t.orbs.length}）`;
    const left = t.guardians.filter((e) => e.alive).length;
    if (t.kind === 'timed') return `守護者を倒せ  残り${Math.max(0, Math.ceil(t.time))}秒（${left}体）`;
    return `${TRIAL_LABEL[t.kind]}（残り${left}体）`;
  }

  private updateObjective() {
    const p = this.player.pos;
    let obj: typeof this.objective = null;
    const t = this.trial;
    if (this.boss && this.boss.alive) {
      obj = { x: this.boss.pos.x, z: this.boss.pos.z, label: this.boss.name, title: '決戦：星喰いの荒神', sub: this.boss.phase2 ? '第2形態 ― 取り巻きがいる' : '叩きつけをかわして反撃！', trial: true };
    } else if (t) {
      let tx = t.shrine.x;
      let tz = t.shrine.z;
      if (t.kind === 'orbs') {
        const o = t.orbs
          .filter((q) => !q.taken)
          .sort((a, b) => Math.hypot(a.pos.x - p.x, a.pos.z - p.z) - Math.hypot(b.pos.x - p.x, b.pos.z - p.z))[0];
        if (o) {
          tx = o.pos.x;
          tz = o.pos.z;
        }
      } else {
        const e = t.guardians.filter((q) => q.alive)[0];
        if (e) {
          tx = e.pos.x;
          tz = e.pos.z;
        }
      }
      obj = { x: tx, z: tz, label: t.shrine.name, title: '試練：' + t.shrine.name, sub: this.trialText(t), trial: true };
    } else {
      const q = this.quests.find((m) => m.main && !m.done);
      if (q) {
        obj = q.target
          ? { x: q.target.x, z: q.target.z, label: q.target.label, title: q.title, sub: q.target.label, trial: false }
          : null;
      }
    }
    this.objective = obj;
    this.beacons.setObjective(obj ? { x: obj.x, z: obj.z } : null);
  }

  // ───────────── セーブ／ロード ─────────────
  private makeSave(): SaveData {
    const gs = this.gs;
    const p = this.player.pos;
    return {
      v: 3,
      gs: {
        hearts: gs.hearts,
        hp: gs.hp,
        rupees: gs.rupees,
        arrows: gs.arrows,
        hasBow: gs.hasBow,
        seeds: gs.seeds,
        orbs: gs.orbs,
        towers: gs.towers,
        shrines: gs.shrines,
        kills: gs.kills,
      },
      items: { ...gs.items },
      dishes: gs.dishes.map((d) => ({ ...d, ings: [...d.ings] })),
      flags: { ...gs.flags },
      memories: { ...gs.memories },
      pins: gs.pins.map((q) => ({ ...q })),
      checkpoint: { x: gs.checkpoint.x, y: gs.checkpoint.y, z: gs.checkpoint.z },
      player: { x: p.x, y: p.y, z: p.z, yaw: this.player.yaw },
      enemies: this.enemies.slice(0, this.baseCount).map((e) => e.saveState()),
      weapons: this.player.weaponSave(),
      armor: { owned: [...gs.armorOwned], equipped: { ...gs.armorEquipped } },
      horses: this.horses.map((h) => h.saveState()),
      world: this.world.serialize(),
      explored: this.explored.toDataURL('image/png'),
      hour: this.env.hour,
      savedAt: Date.now(),
    };
  }

  private save(notify: boolean) {
    if (!this.started || this.player.dead) return;
    const ok = writeSave(this.makeSave());
    if (notify) this.gs.toast(ok ? 'セーブしました' : 'セーブに失敗しました', ok ? 'good' : 'warn');
  }

  private applySave() {
    const d = loadSave();
    if (!d) return;
    try {
      const gs = this.gs;
      this.clearTrial(false);
      for (let i = this.baseCount; i < this.enemies.length; i++) this.enemies[i].remove();
      this.enemies = this.enemies.slice(0, this.baseCount);
      this.arrows.clear();

      for (const b of this.bombs) b.dispose(this.scene);
      this.bombs = [];
      this.boss = null;
      this.player.weaponLoad(d.weapons);
      this.world.deserialize(d.world);
      d.enemies.slice(0, this.baseCount).forEach((st, i) => this.enemies[i]?.loadState(st));

      gs.hearts = d.gs.hearts;
      gs.hp = Math.min(d.gs.hp, gs.maxHp);
      gs.rupees = d.gs.rupees;
      gs.arrows = d.gs.arrows ?? 10;
      gs.hasBow = !!d.gs.hasBow || !!gs.flags.hasBow;
      if (d.horses) {
        d.horses.forEach((hs, i) => {
          this.horses[i]?.loadState(hs.x, hs.z, hs.yaw, hs.owned);
        });
      }
      if (this.player.state === 'ride') this.player.dismountHorse();
      gs.seeds = d.gs.seeds;
      gs.orbs = d.gs.orbs;
      gs.towers = d.gs.towers;
      gs.shrines = d.gs.shrines;
      gs.kills = d.gs.kills;
      for (const id of INGREDIENT_IDS) gs.items[id] = d.items?.[id] ?? 0;
      gs.dishes = (d.dishes ?? []) as Dish[];
      gs.flags = { ...(d.flags ?? {}) };
      gs.memories = { ...(d.memories ?? {}) };
      gs.pins = (d.pins ?? []).map((q) => ({ ...q }));
      if (d.armor) {
        gs.armorOwned = (d.armor.owned ?? []).filter((id) => isArmorId(id));
        if (!gs.armorOwned.includes('traveler')) gs.armorOwned.unshift('traveler');
        const eq = d.armor.equipped ?? {};
        (Object.keys(gs.armorEquipped) as ArmorSlot[]).forEach((slot) => {
          const id = eq[slot];
          gs.armorEquipped[slot] = id && isArmorId(id) && ARMORS[id].slot === slot && gs.armorOwned.includes(id) ? id : slot === 'body' ? 'traveler' : null;
        });
      }
      this.player.refreshArmorVisual();
      this.beacons.setPins(gs.pins);
      gs.checkpoint.set(d.checkpoint.x, d.checkpoint.y, d.checkpoint.z);
      if (gs.hp <= 0) gs.hp = gs.maxHp;

      const pl = this.player;
      pl.pos.set(d.player.x, d.player.y, d.player.z);
      pl.yaw = d.player.yaw;
      pl.state = 'ground';
      pl.vel.set(0, 0, 0);
      pl.stamina = pl.maxStamina;
      pl.exhausted = false;
      pl.invuln = 1.5;
      this.camYaw = pl.yaw + Math.PI;
      this.camTarget.set(pl.pos.x, pl.pos.y + 1.5, pl.pos.z);
      this.env.hour = d.hour ?? 9;

      if (d.explored) {
        const img = new Image();
        img.onload = () => {
          this.exCtx.clearRect(0, 0, 128, 128);
          this.exCtx.drawImage(img, 0, 0, 128, 128);
          this.refreshComposite();
        };
        img.src = d.explored;
      }
      this.region = this.world.regionAt(pl.pos.x, pl.pos.z).name;
      this.updateQuests();
      this.updateObjective();
      gs.toast('セーブを読み込みました', 'good');
    } catch (e) {
      console.error('save load failed', e);
      this.gs.toast('セーブの読み込みに失敗しました', 'warn');
    }
  }

  // ───────────── 祠の試練 ─────────────
  private enterShrine(s: ShrineInfo) {
    if (s.done) return;
    if (this.trial && this.trial.shrine !== s) this.clearTrial(false);
    if (!this.trial) {
      const idx = Math.max(0, this.world.shrines.indexOf(s));
      this.startTrial(s, TRIAL_KINDS[idx % TRIAL_KINDS.length]);
    } else {
      this.gs.showBanner(s.name, TRIAL_LABEL[this.trial.kind]);
      audio.play('talk');
    }
    this.player.vel.set(0, 0, 0);
  }

  private startTrial(s: ShrineInfo, kind: TrialKind) {
    s.trialActive = true;
    const t: TrialState = { shrine: s, kind, guardians: [], orbs: [], time: kind === 'timed' ? 90 : 0 };
    const spawn = (kinds: EnemyKind[], spread: number, hp?: number) => {
      kinds.forEach((k, i) => {
        const a = (i / Math.max(1, kinds.length)) * Math.PI * 2 + 0.7 + t.guardians.length;
        const e = new Enemy(this.scene, this.world, this.gs, this.fx, s.x + Math.cos(a) * spread, s.z + Math.sin(a) * spread, i, k, hp);
        e.home.set(s.x, s.z);
        this.enemies.push(e);
        t.guardians.push(e);
      });
    };
    if (kind === 'combat') spawn(['grunt', 'grunt', 'archer'], 10);
    else if (kind === 'elite') {
      spawn(['brute'], 8);
      spawn(['grunt', 'archer'], 12);
    } else if (kind === 'timed') spawn(['grunt', 'grunt', 'archer', 'archer'], 11, 36);
    else {
      spawn(['archer', 'grunt'], 12);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 1.9;
        const r = 26 + i * 6;
        const ox = s.x + Math.cos(a) * r;
        const oz = s.z + Math.sin(a) * r;
        const mesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.55, 0),
          new THREE.MeshLambertMaterial({ color: '#9ff4ff', emissive: '#2ad4ff', emissiveIntensity: 1 })
        );
        mesh.position.set(ox, heightAt(ox, oz) + 1.4, oz);
        this.scene.add(mesh);
        t.orbs.push({ mesh, pos: mesh.position.clone(), taken: false });
      }
    }
    this.trial = t;
    this.player.enemies = this.enemies;
    this.gs.showBanner(s.name, '試練：' + TRIAL_LABEL[kind]);
    this.gs.toast(kind === 'orbs' ? '3つの光る台座を探そう' : '祠の守護者が目を覚ました！', 'warn');
    audio.play('orb');
    this.fx.burst(new THREE.Vector3(s.x, heightAt(s.x, s.z) + 3, s.z), 30, 0x7df0ff, 5, 0.3, 1.2, -1, 2);
    this.updateObjective();
  }

  private clearTrial(keepShrine: boolean) {
    const t = this.trial;
    if (!t) return;
    for (const o of t.orbs) this.scene.remove(o.mesh);
    for (const e of t.guardians) {
      e.remove();
      const i = this.enemies.indexOf(e);
      if (i >= 0) this.enemies.splice(i, 1);
    }
    this.trial = null;
    this.player.enemies = this.enemies;
    if (!keepShrine) t.shrine.trialActive = false;
  }

  private updateTrial(dt: number) {
    const t = this.trial;
    if (!t) return;
    const p = this.player.pos;
    if (t.kind === 'timed') {
      t.time -= dt;
      if (t.time <= 0) {
        this.clearTrial(false);
        this.gs.toast('時間切れだ。もう一度挑戦できる', 'warn');
        this.gs.showBanner('時間切れ', '祠にもう一度入れます');
        audio.play('hurt');
        this.updateObjective();
        return;
      }
    }
    if (t.kind === 'orbs') {
      for (const o of t.orbs) {
        if (o.taken) continue;
        o.mesh.rotation.y += dt * 2.2;
        o.mesh.position.y = o.pos.y + Math.sin(this.time * 3 + o.pos.x) * 0.2;
        if (Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 2.8 && Math.abs(o.pos.y - p.y - 1) < 3.4) {
          o.taken = true;
          o.mesh.visible = false;
          audio.play('seed');
          this.fx.burst(o.pos, 26, 0x9ff4ff, 3, 0.22, 1, -1, 1.5);
          this.gs.toast(`光る台座に触れた（${t.orbs.filter((q) => q.taken).length}/3）`, 'good');
        }
      }
    }
    const done =
      t.kind === 'orbs'
        ? t.orbs.length > 0 && t.orbs.every((o) => o.taken)
        : t.guardians.length > 0 && t.guardians.every((e) => !e.alive);
    if (done) {
      const shrine = t.shrine;
      this.clearTrial(true);
      shrine.trialActive = false;
      this.world.clearShrine(shrine);
      this.updateObjective();
    }
  }

  // ───────────── 画面上のマーカー／コンパス ─────────────
  private drawHudCanvas() {
    const ctx = this.markCtx;
    const W = this.opts.markers.width;
    const H = this.opts.markers.height;
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    const pr = this.renderer.getPixelRatio();
    const cam = this.camera;
    const pp = this.player.pos;
    const v = new THREE.Vector3();

    // ── コンパス ──
    {
      const barW = Math.min(640 * pr, W * 0.5);
      const cx = W / 2;
      const y = 30 * pr;
      const half = barW / 2;
      const heading = -this.camYaw;
      const wrapA = (a: number) => {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
      };
      const xAt = (bearing: number) => {
        const rel = wrapA(bearing - heading);
        return { x: cx + (rel / (Math.PI / 2)) * half, rel };
      };
      ctx.save();
      // ベース線
      const grad = ctx.createLinearGradient(cx - half, 0, cx + half, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.2, 'rgba(255,255,255,0.5)');
      grad.addColorStop(0.8, 'rgba(255,255,255,0.5)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.5 * pr;
      ctx.beginPath();
      ctx.moveTo(cx - half, y + 11 * pr);
      ctx.lineTo(cx + half, y + 11 * pr);
      ctx.stroke();
      // 目盛り
      for (let deg = 0; deg < 360; deg += 5) {
        const { x, rel } = xAt((deg * Math.PI) / 180);
        if (Math.abs(rel) > Math.PI / 2) continue;
        const a = 1 - Math.pow(Math.abs(rel) / (Math.PI / 2), 2.2);
        const major = deg % 45 === 0;
        const mid = deg % 15 === 0;
        ctx.strokeStyle = `rgba(255,255,255,${(major ? 0.95 : mid ? 0.6 : 0.3) * a})`;
        ctx.lineWidth = (major ? 2 : 1) * pr;
        ctx.beginPath();
        ctx.moveTo(x, y + 11 * pr);
        ctx.lineTo(x, y + (11 - (major ? 8 : mid ? 5 : 3)) * pr);
        ctx.stroke();
        if (major) {
          const label = { 0: '北', 90: '東', 180: '南', 270: '西', 45: '北東', 135: '南東', 225: '南西', 315: '北西' }[deg] ?? '';
          ctx.font = `${deg % 90 === 0 ? 700 : 500} ${(deg % 90 === 0 ? 14 : 10) * pr}px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = deg === 0 ? `rgba(255,211,106,${a})` : `rgba(255,255,255,${0.9 * a})`;
          ctx.fillText(label, x, y - 2 * pr);
        }
      }
      // 中央マーク
      ctx.fillStyle = '#ffd36a';
      ctx.beginPath();
      ctx.moveTo(cx, y + 15 * pr);
      ctx.lineTo(cx - 5 * pr, y + 23 * pr);
      ctx.lineTo(cx + 5 * pr, y + 23 * pr);
      ctx.closePath();
      ctx.fill();

      const mark = (wx: number, wz: number, color: string, label: string | null, size: number) => {
        const bearing = Math.atan2(wx - pp.x, -(wz - pp.z));
        const { x, rel } = xAt(bearing);
        if (Math.abs(rel) > Math.PI / 2) return;
        const a = 1 - Math.pow(Math.abs(rel) / (Math.PI / 2), 3);
        ctx.globalAlpha = a;
        const s = size * pr;
        ctx.beginPath();
        ctx.moveTo(x, y + 11 * pr - s);
        ctx.lineTo(x + s, y + 11 * pr);
        ctx.lineTo(x, y + 11 * pr + s);
        ctx.lineTo(x - s, y + 11 * pr);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.5 * pr;
        ctx.strokeStyle = 'rgba(8,14,20,0.9)';
        ctx.stroke();
        if (label) {
          ctx.font = `600 ${11 * pr}px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.lineWidth = 3 * pr;
          ctx.strokeStyle = 'rgba(8,14,20,0.85)';
          ctx.strokeText(label, x, y + 24 * pr);
          ctx.fillStyle = color;
          ctx.fillText(label, x, y + 24 * pr);
        }
        ctx.globalAlpha = 1;
      };
      this.gs.pins.forEach((pn) => {
        const d = Math.round(Math.hypot(pn.x - pp.x, pn.z - pp.z));
        mark(pn.x, pn.z, PIN_COLORS[pn.type % PIN_COLORS.length], `${d}m`, 6);
      });
      if (this.objective) {
        const o = this.objective;
        mark(o.x, o.z, OBJECTIVE_COLOR, `${Math.round(Math.hypot(o.x - pp.x, o.z - pp.z))}m`, 8);
      }
      ctx.restore();
    }

    // ── 画面内の目標／ピン表示 ──
    const projectBeam = (x: number, z: number, color: string, label: string, big: boolean) => {
      v.set(x, heightAt(x, z) + 9, z).project(cam);
      if (v.z > 1 || v.x < -1.05 || v.x > 1.05 || v.y < -1.05 || v.y > 1.05) return;
      const sx = (v.x * 0.5 + 0.5) * W;
      const sy = (-v.y * 0.5 + 0.5) * H;
      const d = Math.hypot(x - pp.x, z - pp.z);
      if (d < 9) return;
      const r = (big ? 9 : 7) * pr;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2 * pr;
      ctx.strokeStyle = 'rgba(8,14,20,0.9)';
      ctx.stroke();
      ctx.font = `700 ${12 * pr}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineWidth = 3.5 * pr;
      ctx.strokeStyle = 'rgba(8,14,20,0.9)';
      const txt = `${label}  ${Math.round(d)}m`;
      ctx.strokeText(txt, 0, r + 4 * pr);
      ctx.fillStyle = '#fff';
      ctx.fillText(txt, 0, r + 4 * pr);
      ctx.restore();
    };
    this.gs.pins.forEach((pn, i) => projectBeam(pn.x, pn.z, PIN_COLORS[pn.type % PIN_COLORS.length], `ピン${i + 1}`, false));
    if (this.objective) projectBeam(this.objective.x, this.objective.z, OBJECTIVE_COLOR, this.objective.label, true);

    // ── 敵の体力ゲージ ──
    for (const e of this.enemies as EnemyT[]) {
      if (!e.alive || e.showT <= 0) continue;
      const d = Math.hypot(e.pos.x - pp.x, e.pos.z - pp.z);
      if (d > 48) continue;
      v.copy(e.headPos).project(cam);
      if (v.z > 1) continue;
      const sx = (v.x * 0.5 + 0.5) * W;
      const sy = (-v.y * 0.5 + 0.5) * H;
      const bw = (e.kind === 'brute' ? 92 : 56) * pr;
      const bh = (e.kind === 'brute' ? 8 : 6) * pr;
      const a = clamp(e.showT / 0.8, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(sx - bw / 2, sy - 18 * pr);
      ctx.fillStyle = 'rgba(8,14,20,0.7)';
      ctx.beginPath();
      ctx.roundRect(-2 * pr, -2 * pr, bw + 4 * pr, bh + 4 * pr, 5 * pr);
      ctx.fill();
      const ratio = clamp(e.hp / e.maxHp, 0, 1);
      const g = ctx.createLinearGradient(0, 0, bw, 0);
      g.addColorStop(0, '#ff7a5a');
      g.addColorStop(1, '#ffb25a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(0, 0, Math.max(2 * pr, bw * ratio), bh, 3.5 * pr);
      ctx.fill();
      ctx.font = `600 ${10.5 * pr}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3 * pr;
      ctx.strokeStyle = 'rgba(8,14,20,0.85)';
      ctx.strokeText(e.name, bw / 2, -5 * pr);
      ctx.fillStyle = '#fff';
      ctx.fillText(e.name, bw / 2, -5 * pr);
      ctx.restore();
    }

    // ── 調べられるもの ──
    if (this.gs.dialogue) return;
    const items: { x: number; y: number; d: number }[] = [];
    for (const it of this.world.interactables) {
      const d = Math.hypot(it.pos.x - pp.x, it.pos.z - pp.z);
      if (d > 55) continue;
      if (!it.prompt(pp)) continue;
      v.copy(it.pos).project(cam);
      if (v.z > 1) continue;
      items.push({ x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, d });
    }
    items.sort((a, b) => a.d - b.d);
    ctx.lineWidth = 2 * pr;
    for (let i = 0; i < items.length && i < 8; i++) {
      const m = items[i];
      if (m.x < -50 || m.x > W + 50 || m.y < -50 || m.y > H + 50) continue;
      const near = i === 0;
      const r = (near ? 9 : 6.5) * pr;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fillStyle = near ? 'rgba(12,18,26,0.5)' : 'rgba(12,18,26,0.3)';
      ctx.fill();
      ctx.strokeStyle = near ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)';
      ctx.stroke();
      if (near) {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.font = `bold ${12 * pr}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('E', 0, 0.5 * pr);
      }
      ctx.restore();
    }
  }

  private checkRegion() {
    const p = this.player.pos;
    const r = this.world.regionAt(p.x, p.z).name;
    if (r === this.region) {
      this.pendingRegion = '';
      return;
    }
    if (this.pendingRegion === r) {
      this.region = r;
      this.pendingRegion = '';
      const reg = this.world.regionAt(p.x, p.z);
      this.gs.showBanner(reg.name, reg.sub);
      if (reg.name === '灼砂の荒野') this.gs.flags.visitedDesert = true;
      if (reg.name === '灰嶺山脈' && p.y > 52) this.gs.flags.visitedSnow = true;
    } else this.pendingRegion = r;
  }

  // ───────────── 操作（話す・拾う） ─────────────
  private handleInteract() {
    const gs = this.gs;
    const inp = this.input;
    const pp = this.player.pos;
    const eye = this.tmpV.set(pp.x, pp.y + 0.9, pp.z);

    if (gs.dialogue) {
      this.nearest = null;
      if (inp.edge('KeyE') || inp.clicked(0) || inp.edge('Space') || inp.edge('Enter')) {
        gs.dialogue.idx++;
        audio.play('talk');
        if (gs.dialogue.idx >= gs.dialogue.lines.length) gs.dialogue = null;
        inp.consume();
      }
      return;
    }
    let best: Interactable | null = null;
    let bd = 1e9;
    if (!this.player.dead && this.player.state !== 'swim') {
      for (const it of this.world.interactables) {
        const d = it.pos.distanceTo(eye);
        if (d > it.radius) continue;
        if (it.prompt(pp) === null) continue;
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
    }
    this.nearest = best;
    if (best && inp.edge('KeyE')) best.action();
  }

  // ───────────── カメラ ─────────────
  private updateCamera(dt: number, idle: boolean) {
    const p = this.player;
    const f = p.focus;
    const kxz = 1 - Math.exp(-20 * dt);
    const ky = 1 - Math.exp(-9 * dt);
    this.camTarget.x += (f.x - this.camTarget.x) * kxz;
    this.camTarget.z += (f.z - this.camTarget.z) * kxz;
    this.camTarget.y += (f.y - this.camTarget.y) * ky;

    let want = this.camDistBase;
    if (!idle) {
      if (p.state === 'glide') want += 2.5;
      else if (p.state === 'climb' || p.state === 'tower') want += 1.2;
      else if (p.speed > 7) want += 0.6;
    } else if (!this.started) want = 9;
    this.camDist += (want - this.camDist) * (1 - Math.exp(-4 * dt));

    const cp = Math.cos(this.camPitch);
    const dx = Math.sin(this.camYaw) * cp;
    const dy = Math.sin(this.camPitch);
    const dz = Math.cos(this.camYaw) * cp;
    let d = this.camDist;
    const t = this.camTarget;
    for (let i = 0; i < 16; i++) {
      const x = t.x + dx * d;
      const y = t.y + dy * d;
      const z = t.z + dz * d;
      if (y > heightAt(x, z) + 0.55 && !this.world.colliders.camBlocked(x, y, z)) break;
      d *= 0.86;
    }
    // 近づくときは即座に、離れるときはゆっくり戻す（カメラがチラつかないように）
    const ratio = d / Math.max(0.01, this.camDist);
    if (ratio < this.camRatio) this.camRatio = ratio;
    else this.camRatio += (ratio - this.camRatio) * (1 - Math.exp(-2.5 * dt));
    d = Math.max(this.camDist * this.camRatio, Math.min(1.9, this.camDist));
    let cx = t.x + dx * d;
    let cy = t.y + dy * d;
    let cz = t.z + dz * d;
    const gh = heightAt(cx, cz) + 0.5;
    if (cy < gh) cy = gh;
    if (p.shake > 0 && !idle) {
      cx += (Math.random() - 0.5) * p.shake * 0.25;
      cy += (Math.random() - 0.5) * p.shake * 0.25;
      cz += (Math.random() - 0.5) * p.shake * 0.25;
    }
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(t.x, t.y + 0.1, t.z);

    const targetFov = 62 + (idle ? 0 : p.state === 'glide' ? 8 : p.speed > 7.5 ? 6 : 0);
    if (Math.abs(targetFov - this.fov) > 0.01) {
      this.fov += (targetFov - this.fov) * (1 - Math.exp(-5 * dt));
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  // ───────────── HUD ─────────────
  private drawWheel(dt: number) {
    const cv = this.opts.wheel;
    const p = this.player;
    const climbing = p.state === 'climb' || p.state === 'tower' || p.state === 'swim';
    const show = p.stamina < p.maxStamina - 0.5 || (climbing && p.stamina < p.maxStamina);
    this.wheelAlpha += ((show ? 1 : 0) - this.wheelAlpha) * (1 - Math.exp(-10 * dt));
    if (this.wheelAlpha < 0.03) {
      cv.style.opacity = '0';
      return;
    }
    const v = this.tmpV.set(p.pos.x, p.pos.y + 1.0, p.pos.z).project(this.camera);
    if (v.z > 1) {
      cv.style.opacity = '0';
      return;
    }
    const W = window.innerWidth;
    const H = window.innerHeight;
    const x = (v.x * 0.5 + 0.5) * W;
    const y = (-v.y * 0.5 + 0.5) * H;
    cv.style.transform = `translate(${x - 60}px, ${y - 60}px)`;
    cv.style.opacity = String(this.wheelAlpha);
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, 120, 120);
    const ratio = clamp(p.stamina / p.maxStamina, 0, 1);
    const low = ratio < 0.3;
    ctx.lineCap = 'round';
    // 外側の細い輪
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(60, 60, 41, 0, Math.PI * 2);
    ctx.stroke();
    // 溝
    ctx.lineWidth = 11;
    ctx.strokeStyle = 'rgba(8,14,20,0.6)';
    ctx.beginPath();
    ctx.arc(60, 60, 34, 0, Math.PI * 2);
    ctx.stroke();
    // 本体
    const pulse = p.exhausted ? 0.65 + Math.sin(this.time * 14) * 0.35 : 1;
    ctx.globalAlpha = pulse;
    const g = ctx.createLinearGradient(20, 100, 100, 20);
    if (p.exhausted) {
      g.addColorStop(0, '#ff4a3a');
      g.addColorStop(1, '#ff8a5a');
    } else if (low) {
      g.addColorStop(0, '#ff9a2e');
      g.addColorStop(1, '#ffd35a');
    } else {
      g.addColorStop(0, '#6fe05a');
      g.addColorStop(1, '#d6f56a');
    }
    ctx.strokeStyle = g;
    ctx.shadowColor = p.exhausted ? 'rgba(255,74,58,0.8)' : 'rgba(150,240,90,0.7)';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(60, 60, 34, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  private hintText(): string | null {
    const p = this.player;
    switch (p.state) {
      case 'air':
        return p.pos.y - heightAt(p.pos.x, p.pos.z) > 2 ? 'Space：パラセールを開く' : null;
      case 'glide':
        return 'WASD：旋回　Shift：急降下　Space：閉じる';
      case 'climb':
        return 'W/A/S/D：登る　Space：壁を蹴って跳ぶ　C：手を離す';
      case 'tower':
        return 'W：登る　S：降りる　Space：跳ぶ　C：手を離す';
      case 'swim':
        return 'Shift：速く泳ぐ（スタミナ消費）　Space：岸へ跳ぶ';
      default:
        return null;
    }
  }

  private pushHud() {
    const gs = this.gs;
    const p = this.player;
    const prompt = this.nearest ? this.nearest.prompt(p.pos) : null;
    const dl = gs.dialogue;
    const obj = this.objective;
    const kinds = Object.keys(gs.flags).filter((k) => k.startsWith('w_') && gs.flags[k]).length;
    const sel = this.mapSel;
    let selView: HudState['slate']['sel'] = null;
    if (sel) {
      const tg = sel.kind === 'tower' ? this.world.towers[sel.idx] : this.world.shrines[sel.idx];
      const ok = sel.kind === 'tower' ? this.world.towers[sel.idx].active : this.world.shrines[sel.idx].done;
      selView = { kind: sel.kind, name: tg.name, travel: ok };
    }
    this.opts.onHud({
      started: this.started,
      paused: this.paused,
      menu: this.menu,
      slateTab: this.slateTab,
      invTab: this.invTab,
      hp: gs.hp,
      maxHp: gs.maxHp,
      hearts: gs.hearts,
      stamina: p.stamina,
      exhausted: p.exhausted,
      flow: p.flowT,
      rupees: gs.rupees,
      seeds: gs.seeds,
      orbs: gs.orbs,
      towers: gs.towers,
      shrines: gs.shrines,
      kills: gs.kills,
      totalTowers: gs.totalTowers,
      totalShrines: gs.totalShrines,
      totalSeeds: gs.totalSeeds,
      totalEnemies: gs.totalEnemies,
      prompt,
      hint: prompt ? null : this.hintText(),
      toasts: gs.toasts.slice(),
      banner: gs.banner ? { text: gs.banner.text, sub: gs.banner.sub } : null,
      dialogue: dl ? { name: dl.name, line: dl.lines[Math.min(dl.idx, dl.lines.length - 1)], idx: dl.idx, total: dl.lines.length } : null,
      hour: this.env.hour,
      weather: this.env.weather,
      state: p.state,
      dead: p.dead,
      region: this.region,
      muted: audio.muted,
      objective: obj
        ? {
            title: obj.title,
            sub: obj.trial && this.trial ? this.trialText(this.trial) : obj.sub,
            dist: Math.round(Math.hypot(obj.x - p.pos.x, obj.z - p.pos.z)),
            trial: obj.trial,
          }
        : this.quests.every((q) => !q.main || q.done)
          ? { title: gs.flags.bossDown ? '第二章 完 ― 星の旅人' : '第一章 完', sub: '光る綿毛や野営地…まだ見ぬ世界を歩こう', dist: null, trial: false }
          : null,
      weapon: this.player.weaponInfo(),
      buffs: (Object.keys(gs.buffs) as Effect[]).map((e) => ({ effect: e, t: gs.buffs[e]!.t, level: gs.buffs[e]!.level })),
      inv: {
        items: { ...gs.items },
        dishes: gs.dishes.slice(),
        nearFire: this.nearFire(),
        seeds: gs.seeds,
        orbs: gs.orbs,
        memories: Object.keys(gs.memories).length,
      },
      slate: {
        layer: this.mapLayer,
        icons: this.mapIcons,
        pinType: this.pinType,
        pins: gs.pins.slice(),
        sel: selView,
        memories: MEMORIES.map((m) => ({
          id: m.id,
          title: m.title,
          text: m.text,
          hint: m.hint,
          unlocked: m.id in gs.memories,
          thumb: gs.memories[m.id] ?? '',
        })),
        quests: this.quests,
      },
      warp: this.warp,
      weaponKinds: kinds,
      temp: Math.round(this.curTemp),
      tempSeverity: tempSeverity(this.curTemp).severity,
      tempKind: tempSeverity(this.curTemp).kind,
      crouching: p.crouching,
      inUpdraft: p.inUpdraft,
      armor: {
        defense: gs.defense,
        coldResist: gs.coldResist,
        heatResist: gs.heatResist,
        owned: ARMOR_IDS.map((id) => {
          const a = ARMORS[id];
          return { ...a, owned: gs.armorOwned.includes(id), equipped: gs.armorEquipped[a.slot] === id };
        }),
        equipped: { ...gs.armorEquipped },
        slots: ARMOR_SLOTS,
      },
      boss: this.boss && this.boss.alive ? { name: this.boss.name, ratio: Math.max(0, this.boss.hp / this.boss.maxHp), phase2: this.boss.phase2 } : null,
      runes: {
        bombReady: clamp(1 - this.bombCd / 1.1, 0, 1),
        stasisReady: clamp(1 - this.stasisCd / 6, 0, 1),
        iceReady: clamp(1 - this.iceCd / 1.2, 0, 1),
        iceCount: this.icePillars.length,
        bombs: this.bombs.length,
        padConnected: this.input.padConnected,
      },
      settings: { ...this.settings },
      aiming: p.aiming,
      arrows: gs.arrows,
      hasBow: gs.hasBow,
      riding: p.horse ? { name: p.horse.name, staminaRatio: p.horse.stamina / p.horse.maxStamina, exhausted: p.horse.exhausted } : null,
    });
  }
}

void INGREDIENTS;
