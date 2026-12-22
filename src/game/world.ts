import * as THREE from 'three';
import {
  heightAt, normalY, buildTerrain, findSpot, WATER_LEVEL, HALF, WORLD_SIZE, LAKES, type TerrainBuild,
} from './terrain';
import { mulberry32, fbm, smoothstep } from './noise';
import * as M from './models';
import { GameState } from './state';
import { Particles } from './fx';
import { audio } from './audio';
import { Grass, windTime } from './grass';
import { fireField } from './fire';
import { WEAPONS, type WeaponId } from './weapons';

// ───────────── 当たり判定（円柱） ─────────────
export interface Circle {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
  kind: 'tree' | 'rock' | 'tower' | 'misc';
}

export class Colliders {
  private cell = 8;
  private map = new Map<number, Circle[]>();
  private key(i: number, j: number) {
    return (i + 300) * 1000 + (j + 300);
  }
  add(c: Circle) {
    const s = this.cell;
    const i0 = Math.floor((c.x - c.r) / s);
    const i1 = Math.floor((c.x + c.r) / s);
    const j0 = Math.floor((c.z - c.r) / s);
    const j1 = Math.floor((c.z + c.r) / s);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = this.key(i, j);
        let a = this.map.get(k);
        if (!a) {
          a = [];
          this.map.set(k, a);
        }
        a.push(c);
      }
    }
  }
  /** カメラ位置が木の葉・岩・塔の中に入っているか */
  camBlocked(x: number, y: number, z: number): boolean {
    const s = this.cell;
    const i0 = Math.floor((x - 4) / s);
    const i1 = Math.floor((x + 4) / s);
    const j0 = Math.floor((z - 4) / s);
    const j1 = Math.floor((z + 4) / s);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const a = this.map.get(this.key(i, j));
        if (!a) continue;
        for (const c of a) {
          const dx = x - c.x;
          const dz = z - c.z;
          const d2 = dx * dx + dz * dz;
          if (c.kind === 'tree') {
            const R = c.r * 3.4;
            if (d2 < R * R) {
              const gy = heightAt(c.x, c.z);
              if (y > gy + 0.2 && y < gy + 7) return true;
            }
          } else if (c.kind === 'rock') {
            const R = c.r + 0.5;
            if (d2 < R * R && y < heightAt(c.x, c.z) + c.r * 1.2) return true;
          } else if (c.kind === 'tower') {
            const R = c.r + 0.6;
            if (d2 < R * R && y < c.y1) return true;
          }
        }
      }
    }
    return false;
  }

  /** 円の外へ押し出す。最後に当たった円を返す */
  resolve(p: { x: number; z: number }, radius: number, py: number, height = 1.7): Circle | null {
    const s = this.cell;
    let hit: Circle | null = null;
    const i0 = Math.floor((p.x - radius) / s);
    const i1 = Math.floor((p.x + radius) / s);
    const j0 = Math.floor((p.z - radius) / s);
    const j1 = Math.floor((p.z + radius) / s);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const a = this.map.get(this.key(i, j));
        if (!a) continue;
        for (const c of a) {
          if (py >= c.y1 - 0.3 || py + height <= c.y0) continue;
          let dx = p.x - c.x;
          let dz = p.z - c.z;
          let d = Math.hypot(dx, dz);
          const min = c.r + radius;
          if (d < min) {
            if (d < 1e-4) {
              dx = 1;
              dz = 0;
              d = 1;
            }
            p.x = c.x + (dx / d) * min;
            p.z = c.z + (dz / d) * min;
            hit = c;
          }
        }
      }
    }
    return hit;
  }
}

export interface Platform {
  x: number;
  z: number;
  r: number;
  y: number;
}

export interface Interactable {
  pos: THREE.Vector3;
  radius: number;
  prompt: (p: THREE.Vector3) => string | null;
  action: () => void;
}

export interface TowerInfo {
  x: number;
  z: number;
  baseY: number;
  standY: number;
  R: number;
  active: boolean;
  name: string;
  model: M.TowerModel;
}

export interface ShrineInfo {
  x: number;
  z: number;
  done: boolean;
  trialActive: boolean;
  name: string;
  glow: THREE.MeshLambertMaterial;
}

export type PickupType = 'apple' | 'meat' | 'seed' | 'rupee' | 'weapon' | 'mushroom' | 'herb' | 'honey' | 'pepper' | 'iceberry' | 'bow' | 'arrow';
export interface PickupInfo {
  type: PickupType;
  mesh: THREE.Object3D;
  baseY: number;
  phase: number;
  taken: boolean;
  amount: number;
  auto: boolean;
  weapon?: WeaponId;
}

export interface CampInfo {
  x: number;
  z: number;
  y: number;
}

interface ChestInfo {
  lid: THREE.Group;
  opened: boolean;
  t: number;
}

const REGION_LAKES = ['蒼月の湖', '霧ヶ淵', '星見の池', '翡翠の泉'];

/** 地図に表示する地名 */
export const MAP_LABELS: { name: string; x: number; z: number; size: number }[] = [
  ...LAKES.map((l, i) => ({ name: REGION_LAKES[i], x: l.x, z: l.z, size: 1 })),
  { name: 'はじまりの台地', x: 0, z: 0, size: 1.15 },
  { name: '灰嶺山脈', x: 0, z: -318, size: 1.2 },
  { name: '灰嶺山脈', x: 0, z: 318, size: 1.2 },
  { name: '風待ちの丘', x: -140, z: -70, size: 0.95 },
  { name: '黄金の平原', x: 60, z: -250, size: 0.95 },
  { name: '緑陰の森', x: -150, z: 80, size: 0.95 },
  { name: '夕凪の高原', x: 150, z: 80, size: 0.95 },
  { name: '灼砂の荒野', x: 185, z: 195, size: 1.05 },
  { name: '星喰いの祭壇', x: 0, z: -262, size: 1.1 },
];

export class World {
  readonly scene: THREE.Scene;
  readonly gs: GameState;
  readonly fx: Particles;
  readonly colliders = new Colliders();
  readonly platforms: Platform[] = [];
  readonly towers: TowerInfo[] = [];
  readonly shrines: ShrineInfo[] = [];
  readonly pickups: PickupInfo[] = [];
  readonly camps: CampInfo[] = [];
  readonly interactables: Interactable[] = [];
  terrain!: TerrainBuild;
  water!: THREE.Mesh;
  grass!: Grass;
  spawn = new THREE.Vector3();
  spawnYaw = Math.PI / 2;
  onReveal: (x: number, z: number, r: number) => void = () => {};
  onTalk: () => void = () => {};
  /** 祠に入ったとき（試練開始 or クリア判定はゲーム側） */
  onTrial: (s: ShrineInfo) => void = () => {};
  /** 武器を拾ったとき。falseなら持ち帰れない（欄がいっぱい） */
  onWeapon: (id: WeaponId) => boolean = () => false;
  /** たき火で「料理する」を選んだとき */
  onCook: () => void = () => {};
  /** ミナの店を開くとき */
  onShop: () => void = () => {};
  /** ボス祭壇で「挑む」を選んだとき */
  onBoss: () => void = () => {};
  readonly fireSpots: THREE.Vector3[] = [];
  /** ボスの祭壇 */
  bossPos = new THREE.Vector3();
  /** 上昇気流（たき火の炎柱・風の谷） */
  readonly updrafts: { x: number; z: number; r: number; top: number; mesh: THREE.Object3D }[] = [];
  npcPos = new THREE.Vector3();
  npcGroup!: THREE.Group;
  private chests: ChestInfo[] = [];
  private fires: { flame: THREE.Group; phase: number }[] = [];
  private campLight!: THREE.PointLight;
  bossOrb: THREE.Mesh | null = null;
  private waterTex!: THREE.Texture;
  private plateauAvoid: { x: number; z: number; r: number }[] = [];
  private treeSpots: { x: number; z: number; broad: boolean }[] = [];
  private rng = mulberry32(777);

  constructor(scene: THREE.Scene, gs: GameState, fx: Particles) {
    this.scene = scene;
    this.gs = gs;
    this.fx = fx;
    this.build();
  }

  // ───────────── 構築 ─────────────
  private build() {
    this.terrain = buildTerrain();
    this.scene.add(this.terrain.mesh);
    this.buildWater();
    this.buildStructures();
    this.buildBossArena();
    this.buildVegetation();
    this.buildPickups();
    this.grass = new Grass(this.scene);
  }

  private buildWater() {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#e8f4ff';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 128;
      ctx.beginPath();
      ctx.moveTo(x - 10, y);
      ctx.quadraticCurveTo(x, y - 4, x + 10, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 10 - 128, y);
      ctx.quadraticCurveTo(x - 128, y - 4, x + 10 - 128, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(150,190,230,0.35)';
    for (let i = 0; i < 40; i++) ctx.fillRect(Math.random() * 128, Math.random() * 128, 10, 3);
    this.waterTex = new THREE.CanvasTexture(cv);
    this.waterTex.wrapS = this.waterTex.wrapT = THREE.RepeatWrapping;
    this.waterTex.repeat.set(WORLD_SIZE / 14, WORLD_SIZE / 14);
    this.waterTex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
    geo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(
      geo,
      new THREE.MeshPhongMaterial({ color: '#3a9fd0', map: this.waterTex, specular: '#ffffff', shininess: 90, transparent: true, opacity: 0.82 })
    );
    this.water.position.y = WATER_LEVEL;
    this.scene.add(this.water);
  }

  private addCollider(x: number, z: number, r: number, kind: Circle['kind'] = 'misc', y0 = -1e9, y1 = 1e9) {
    this.colliders.add({ x, z, r, y0, y1, kind });
  }

  private addInteractable(pos: THREE.Vector3, radius: number, prompt: Interactable['prompt'], action: () => void) {
    this.interactables.push({ pos, radius, prompt, action });
  }

  private addCookSpot(x: number, z: number) {
    const pos = new THREE.Vector3(x, heightAt(x, z), z);
    this.fireSpots.push(pos);
    this.addUpdraft(x, z, 2.4);
    this.addInteractable(
      new THREE.Vector3(x, pos.y + 0.9, z),
      3.6,
      () => 'E: たき火で料理する',
      () => this.onCook()
    );
  }

  private addUpdraft(x: number, z: number, r: number) {
    const gy = heightAt(x, z);
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.75, r, 30, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: '#bfe8ff', transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
    );
    cyl.position.set(x, gy + 15, z);
    cyl.renderOrder = 5;
    this.scene.add(cyl);
    this.updrafts.push({ x, z, r, top: gy + 30, mesh: cyl });
  }

  /** 上昇気流の強さ。0なら圏外（燃えている草原も上昇気流になる） */
  updraftAt(pos: THREE.Vector3): number {
    for (const u of this.updrafts) {
      const dx = pos.x - u.x;
      const dz = pos.z - u.z;
      if (dx * dx + dz * dz < u.r * u.r && pos.y < u.top && pos.y > heightAt(u.x, u.z) - 2) return 1;
    }
    if (fireField.burningAt(pos.x, pos.z) > 0 && pos.y < heightAt(pos.x, pos.z) + 8) return 1;
    return 0;
  }

  /** その位置の足場（氷柱・祠の台座など）。水面上なら水から這い上がるのに使える */
  platformAt(x: number, z: number): Platform | null {
    let best: Platform | null = null;
    for (const p of this.platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < p.r * p.r && (!best || p.y > best.y)) best = p;
    }
    return best;
  }

  private place(obj: THREE.Object3D, x: number, z: number, yOff = 0, ry = 0) {
    obj.position.set(x, heightAt(x, z) + yOff, z);
    obj.rotation.y = ry;
    this.scene.add(obj);
  }

  private buildStructures() {
    const gs = this.gs;

    // ── スタート台地 ──
    this.spawn.set(-5, heightAt(-5, 10) + 0.05, 10);
    this.spawnYaw = Math.PI / 2;
    gs.checkpoint.copy(this.spawn);
    this.plateauAvoid.push({ x: 0, z: 8, r: 26 }, { x: -22, z: -14, r: 15 }, { x: 26, z: -30, r: 12 });

    // たき火
    const fire = M.createCampfire();
    this.place(fire.group, 3.2, 15);
    this.fires.push({ flame: fire.flame, phase: 0 });
    this.addCollider(3.2, 15, 0.9);
    this.addCookSpot(3.2, 15);
    this.campLight = new THREE.PointLight('#ff9a50', 0, 26, 2);
    this.campLight.position.set(3.2, heightAt(3.2, 15) + 1.2, 15);
    this.scene.add(this.campLight);

    // 地図売りの老婆
    this.npcGroup = M.createMapper();
    this.place(this.npcGroup, 6.5, 13.5, 0, -2.2);
    this.npcPos.set(6.5, heightAt(6.5, 13.5) + 1, 13.5);
    this.addCollider(6.5, 13.5, 0.5);
    let talked = 0;
    this.addInteractable(
      this.npcPos,
      3.2,
      () => (gs.dialogue ? null : 'E: 話しかける — 地図売りのミナ'),
      () => {
        talked++;
        gs.flags.metMina = true;
        if (talked === 1) {
          gs.dialogue = {
            name: '地図売りのミナ',
            idx: 0,
            lines: [
              'おや、目が覚めたかい。ここは「はじまりの台地」。四方を断崖に囲まれた、空に浮かぶような場所さ。',
              'お前さんにこの“パラセール”を貸してやろう。崖から飛び降りて、空中でもう一度スペースキーを押してごらん。風をつかんで滑空できるよ。',
              '地上に降りたら、遠くにそびえる「観測塔」を目指すといい。てっぺんまで登って起動すれば、周りの地図がぱあっと開ける。',
              '森には光る綿毛、遺跡には祠、野営地には荒くれコボルド……世界は広い。腹が減ったら R キーでごはんを食べるんだよ。',
              '隣の屋台では買い物も売ることもできるよ。弓と矢もある。Tキー長押しで構えて、射るんだ。',
              '馬が欲しいかい？ 台地の西の広場に大人しい馬がいる。乗ったら Xキーで笛を吹けば、どこからでも寄ってくるよ。野生馬は、しゃがんでそっと近づくのがコツさ。',
              'さあ、行っておいで。空はいつだって、お前さんの味方さ。',
            ],
          };
          gs.toast('目標：観測塔を起動しよう', 'good');
        } else {
          gs.dialogue = {
            name: '地図売りのミナ',
            idx: 0,
            lines: gs.flags.bossDown
              ? [
                  '荒神を倒したのかい。世界の色が戻ってきたね。',
                  'でも旅はまだ続くよ。灼砂の荒野は昼が灼けるし、雪の山は凍える。装備と料理で備えて、第二章を歩くんだ。',
                  '馬の笛（X）は使いこなしてるかい？ 遠くの馬も寄ってくる、旅人の頼れる友だよ。',
                ]
              : gs.towers >= 2 && gs.shrines >= 4
                ? [
                    '塔と祠の光が揃ったね。北の祭壇で星喰いの荒神が目を覚ましている頃だよ。',
                    '決戦の前に、店で装備を整えていくといい。爆弾（B）と時間停止（V）も忘れずに。',
                  ]
                : talked % 2
                  ? ['崖を登るときは、スタミナ（丸いゲージ）に気をつけるんだよ。雨の日は滑るから無理は禁物さ。弓兵のコボルドは矢と弓を落とすことがあるよ。']
                  : ['塔は２つ、祠は４つ。全部まわったら、きっとこの世界の見え方が変わるよ。山が高いほど寒くなるから、防寒具も忘れずにね。'], 
          };
        }
        this.onTalk();
      }
    );

    // ミナの店（屋台）
    const stall = M.createShopStall();
    this.place(stall, 10.5, 17.5, 0, -0.5);
    this.addCollider(10.5, 17.5, 1.4);
    this.addInteractable(
      new THREE.Vector3(10.5, heightAt(10.5, 17.5) + 1, 17.5),
      3.4,
      () => (gs.dialogue ? null : 'E: ミナの店で買い物・売る'),
      () => this.onShop()
    );

    // 台地の遺跡（柱の輪）
    const ruinMat = M.lam('#cfc9b6');
    const rr = this.rng;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const x = -22 + Math.cos(a) * 8.5;
      const z = -14 + Math.sin(a) * 8.5;
      const broken = rr() < 0.45;
      const h = broken ? 1.2 + rr() * 1.4 : 4 + rr() * 1.2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, h, 8), ruinMat);
      col.castShadow = true;
      col.receiveShadow = true;
      col.position.set(x, heightAt(x, z) + h / 2 - 0.1, z);
      this.scene.add(col);
      this.addCollider(x, z, 0.7);
      if (broken) {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.9, 8), ruinMat);
        drum.castShadow = true;
        drum.position.set(x + 1.1, heightAt(x + 1.1, z + 0.6) + 0.35, z + 0.6);
        drum.rotation.z = 1.4;
        this.scene.add(drum);
      }
    }
    const altar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 2.0), M.lam('#a9a38f'));
    altar.castShadow = true;
    altar.position.set(-22, heightAt(-22, -14) + 0.35, -14);
    this.scene.add(altar);
    this.addCollider(-22, -14, 1.9);

    // 台地の宝箱
    this.spawnChest(-30, 22, 1.3, 30, true);
    // 台地のアイテム
    this.spawnPickup('apple', 1.5, 17.5);
    this.spawnPickup('apple', 2.4, 18.4);
    this.spawnPickup('apple', 4.6, 18.0);
    this.spawnPickup('seed', 36, 32);
    this.spawnPickup('seed', -38, -34);
    this.spawnWeapon('greatsword', -19, -10);
    this.spawnWeapon('spear', 27, 7);

    // ── 観測塔 ──
    const H = 56;
    const towerCenters = [
      { x: -160, z: 120, name: '西の観測塔' },
      { x: 165, z: 75, name: '東の観測塔' },
    ];
    for (const tc of towerCenters) {
      const s = findSpot(tc.x, tc.z, { minH: 3, maxH: 30, flat: 1.2, maxR: 130 });
      const baseY = heightAt(s.x, s.z) - 0.8;
      const model = M.createTower(H);
      model.group.position.set(s.x, baseY, s.z);
      this.scene.add(model.group);
      const standY = baseY + H + 0.45;
      const info: TowerInfo = { x: s.x, z: s.z, baseY, standY, R: 3, active: false, name: tc.name, model };
      this.towers.push(info);
      this.addCollider(s.x, s.z, 3.0, 'tower', -1e9, standY);
      this.platforms.push({ x: s.x, z: s.z, r: 5.9, y: standY });
      this.plateauAvoid.push({ x: s.x, z: s.z, r: 12 });
      this.addInteractable(
        new THREE.Vector3(s.x, standY, s.z),
        9,
        (p) => (!info.active && p.y > standY - 1.5 ? 'E: ' + info.name + 'を起動する' : null),
        () => this.activateTower(info)
      );
    }

    // ── 祠 ──
    const shrineSpots = [
      { x: 26, z: -30, name: '始まりの祠' },
      { x: 100, z: 110, name: '風鳴りの祠' },
      { x: -225, z: -60, name: '月影の祠' },
      { x: 20, z: -215, name: '砂時計の祠' },
    ];
    for (const sp of shrineSpots) {
      const s = findSpot(sp.x, sp.z, { minH: 3, maxH: 45, flat: 1.4, maxR: 110 });
      const model = M.createShrine();
      const ry = Math.atan2(-s.x, -s.z);
      this.place(model.group, s.x, s.z, -0.25, ry);
      const info: ShrineInfo = { x: s.x, z: s.z, done: false, trialActive: false, name: sp.name, glow: model.glow };
      this.shrines.push(info);
      const tw = (lx: number, lz: number) => ({
        x: s.x + lx * Math.cos(ry) + lz * Math.sin(ry),
        z: s.z - lx * Math.sin(ry) + lz * Math.cos(ry),
      });
      const p1 = tw(1.7, 0.4);
      const p2 = tw(-1.7, 0.4);
      const pm = tw(0, -2.4);
      this.addCollider(p1.x, p1.z, 0.6);
      this.addCollider(p2.x, p2.z, 0.6);
      this.addCollider(pm.x, pm.z, 3.3);
      this.plateauAvoid.push({ x: s.x, z: s.z, r: 9 });
      const ent = tw(0, 3.4);
      const entry = new THREE.Vector3(ent.x, heightAt(ent.x, ent.z) + 1, ent.z);
      this.addInteractable(
        entry,
        4.2,
        () => (info.done || info.trialActive ? null : 'E: ' + info.name + 'に入る'),
        () => this.onTrial(info)
      );
    }

    // ── コボルドの野営地 ──
    const campSpots = [
      { x: -95, z: -80 },
      { x: 120, z: 15 },
      { x: -190, z: 175 },
      { x: 205, z: -35 },
    ];
    for (const cs of campSpots) {
      const s = findSpot(cs.x, cs.z, { minH: 3, maxH: 35, flat: 1.4, maxR: 110 });
      const y = heightAt(s.x, s.z);
      this.camps.push({ x: s.x, z: s.z, y });
      const f = M.createCampfire();
      this.place(f.group, s.x, s.z);
      this.fires.push({ flame: f.flame, phase: Math.random() * 6 });
      this.addCollider(s.x, s.z, 0.9);
      this.addCookSpot(s.x, s.z);
      for (let k = 0; k < 2; k++) {
        const a = k * 2.4 + 0.8;
        const tx = s.x + Math.cos(a) * 6.5;
        const tz = s.z + Math.sin(a) * 6.5;
        this.place(M.createTent(), tx, tz, -0.1, a * 3);
        this.addCollider(tx, tz, 1.7);
      }
      const bx = s.x + Math.cos(4.6) * 7;
      const bz = s.z + Math.sin(4.6) * 7;
      this.place(M.createBanner(), bx, bz);
      this.addCollider(bx, bz, 0.3);
      this.spawnWeapon(campSpots.indexOf(cs) % 2 ? 'club' : 'axe', s.x + Math.cos(2.0) * 5, s.z + Math.sin(2.0) * 5);
      const cxp = s.x + Math.cos(3.4) * 4.2;
      const czp = s.z + Math.sin(3.4) * 4.2;
      this.spawnChest(cxp, czp, Math.atan2(s.x - cxp, s.z - czp), 20 + Math.floor(Math.random() * 3) * 10, false);
      this.plateauAvoid.push({ x: s.x, z: s.z, r: 14 });
    }
  }

  /** 星喰いの祭壇（ボス戦場） */
  private buildBossArena() {
    const s = findSpot(0, -262, { minH: 6, maxH: 55, flat: 3.2, maxR: 170 });
    this.bossPos.set(s.x, heightAt(s.x, s.z), s.z);
    const g = new THREE.Group();
    const stone = M.lam('#cfc9b6');
    const dark = M.lam('#8b8576');
    // 石柱の環
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const x = s.x + Math.cos(a) * 16;
      const z = s.z + Math.sin(a) * 16;
      const h = 4.5 + (i % 3);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, h, 8), stone);
      col.castShadow = true; col.receiveShadow = true;
      col.position.set(x, heightAt(x, z) + h / 2 - 0.1, z);
      g.add(col);
      this.addCollider(x, z, 0.9);
    }
    const altar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 2.6), dark);
    altar.castShadow = true;
    altar.position.set(s.x, heightAt(s.x, s.z) + 0.4, s.z);
    g.add(altar);
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.8, 0),
      M.lam('#ffd36a', { emissive: '#a87a10', emissiveIntensity: 1.2 })
    );
    orb.position.set(s.x, heightAt(s.x, s.z) + 2.2, s.z);
    orb.name = 'bossOrb';
    g.add(orb);
    this.bossOrb = orb;
    this.scene.add(g);
    this.addUpdraft(s.x + 10, s.z + 8, 2.6);
    this.addInteractable(
      new THREE.Vector3(s.x, heightAt(s.x, s.z) + 1.2, s.z),
      5.0,
      () => {
        if (this.gs.flags.bossDown) return null;
        if (this.gs.towers >= 2 && this.gs.shrines >= 4) return 'E: 星喰いの荒神に挑む';
        return 'E: 祭壇（星のかけらが4つ揃うと何かが目を覚ます…）';
      },
      () => this.onBoss()
    );
    this.plateauAvoid.push({ x: s.x, z: s.z, r: 20 });
  }

  private spawnChest(x: number, z: number, ry: number, rupees: number, bonusMeat: boolean) {
    const c = M.createChest();
    this.place(c.group, x, z, 0, ry);
    this.addCollider(x, z, 0.75);
    const info: ChestInfo = { lid: c.lid, opened: false, t: 0 };
    this.chests.push(info);
    const pos = new THREE.Vector3(x, heightAt(x, z) + 0.6, z);
    this.addInteractable(
      pos,
      2.6,
      () => (info.opened ? null : 'E: 宝箱を開ける'),
      () => {
        info.opened = true;
        audio.play('chest');
        this.gs.rupees += rupees;
        this.gs.toast(`ルピー ×${rupees} を手に入れた！`, 'item');
        this.fx.burst(pos, 22, 0xffe27a, 3.5, 0.18, 0.9, 2, 2);
        if (bonusMeat) {
          this.spawnPickup('meat', x + 1.2, z + 0.8);
          this.gs.toast('おいしそうな肉が転がり出た', 'info');
        }
      }
    );
  }

  spawnPickup(type: PickupType, x: number, z: number, amount = 1, y?: number) {
    let mesh: THREE.Object3D;
    switch (type) {
      case 'apple':
        mesh = M.createApple();
        break;
      case 'meat':
        mesh = M.createMeat();
        break;
      case 'seed':
        mesh = M.createFluff();
        break;
      case 'mushroom':
        mesh = M.createMushroom();
        break;
      case 'herb':
        mesh = M.createHerb();
        break;
      case 'honey':
        mesh = M.createHoney();
        break;
      case 'pepper':
        mesh = M.createPepper();
        break;
      case 'iceberry':
        mesh = M.createIceberry();
        break;
      case 'bow':
        mesh = M.createBow();
        mesh.rotation.z = 0.5;
        break;
      case 'arrow':
        mesh = M.createArrowPickup();
        break;
      default:
        mesh = M.createRupee(amount >= 20 ? '#d13f3f' : amount >= 5 ? '#3f7bd1' : '#3fd16b');
    }
    const baseY = (y ?? heightAt(x, z)) + 0.05;
    mesh.position.set(x, baseY, z);
    this.scene.add(mesh);
    const info: PickupInfo = { type, mesh, baseY, phase: Math.random() * 6, taken: false, amount, auto: type === 'rupee' || type === 'arrow' };
    this.pickups.push(info);
    if (!info.auto) {
      const names = { apple: 'リンゴ', meat: '肉', seed: '光る綿毛', rupee: 'ルピー', weapon: '武器', mushroom: 'きのこ', herb: '活力草', honey: 'はちみつ', pepper: '太陽唐辛子', iceberry: '氷結の実', bow: '弓', arrow: '矢' };
      this.addInteractable(
        new THREE.Vector3(x, baseY + 0.3, z),
        2.3,
        () => (info.taken ? null : `E: ${type === 'seed' ? '触れる' : '拾う'} — ${names[type]}`),
        () => this.collect(info)
      );
    }
    return info;
  }

  collect(p: PickupInfo) {
    if (p.taken) return;
    p.taken = true;
    p.mesh.visible = false;
    const pos = p.mesh.position.clone();
    pos.y += 0.4;
    const gs = this.gs;
    switch (p.type) {
      case 'apple':
        gs.apples++;
        gs.toast('リンゴを拾った', 'item');
        audio.play('pickup');
        break;
      case 'meat':
        gs.meat++;
        gs.toast('肉を拾った', 'item');
        audio.play('pickup');
        break;
      case 'mushroom':
      case 'herb':
      case 'honey':
      case 'pepper':
      case 'iceberry':
        gs.items[p.type]++;
        gs.toast(`${{ mushroom: 'きのこ', herb: '活力草', honey: 'はちみつ', pepper: '太陽唐辛子', iceberry: '氷結の実' }[p.type]}を拾った`, 'item');
        audio.play('pickup');
        break;
      case 'rupee':
        gs.rupees += p.amount;
        audio.play('rupee');
        break;
      case 'arrow':
        gs.arrows += Math.max(1, p.amount);
        audio.play('pickup');
        break;
      case 'bow':
        gs.hasBow = true;
        gs.flags.hasBow = true;
        gs.toast('弓を手に入れた！ Tキー長押しで構え、離す前にクリックで射る', 'item', 7);
        audio.play('pickup');
        break;
      case 'weapon':
        audio.play('pickup');
        break;
      case 'seed':
        gs.seeds++;
        gs.toast(`光る綿毛を見つけた！ (${gs.seeds}/${gs.totalSeeds})`, 'good');
        audio.play('seed');
        this.fx.burst(pos, 26, 0xfff2a0, 2.5, 0.2, 1.4, -0.5, 1.5);
        break;
    }
    if (p.type !== 'seed') this.fx.burst(pos, 8, 0xffffff, 1.5, 0.12, 0.5);
  }

  /** 地上に落ちている武器。Eで拾う */
  spawnWeapon(id: WeaponId, x: number, z: number) {
    const holder = new THREE.Group();
    const w = M.buildWeaponGroup(id);
    w.position.set(0, 0.5, 0);
    w.rotation.set(0, 0, Math.PI / 2);
    holder.add(w);
    const baseY = heightAt(x, z) + 0.05;
    holder.position.set(x, baseY, z);
    this.scene.add(holder);
    const info: PickupInfo = { type: 'weapon', mesh: holder, baseY, phase: Math.random() * 6, taken: false, amount: 1, auto: false, weapon: id };
    this.pickups.push(info);
    const name = WEAPONS[id].name;
    this.addInteractable(
      new THREE.Vector3(x, baseY + 0.55, z),
      2.6,
      () => (info.taken ? null : `E: 武器を拾う — ${name}`),
      () => {
        if (!this.onWeapon(id)) {
          this.gs.toast('武器欄がいっぱい（4枠）', 'warn');
          return;
        }
        this.gs.flags['w_' + id] = true;
        this.collect(info);
        audio.play('pickup');
        this.gs.toast(`${name}を手に入れた`, 'item');
      }
    );
    return info;
  }

  private activateTower(t: TowerInfo) {
    if (t.active) return;
    t.active = true;
    this.applyTowerVisual(t);
    this.gs.towers++;
    this.gs.toast(`${t.name}を起動した！`, 'good');
    this.gs.showBanner(t.name, '周辺の地図が明らかになった');
    audio.play('tower');
    this.onReveal(t.x, t.z, 270);
    this.gs.checkpoint.set(t.x + 7, heightAt(t.x + 7, t.z), t.z);
    this.fx.burst(new THREE.Vector3(t.x, t.standY + 1, t.z), 60, 0x52e4ff, 7, 0.4, 1.6, 0, 3);
  }

  private applyTowerVisual(t: TowerInfo) {
    t.model.accent.color.set('#3de0ff');
    t.model.accent.emissive.set('#12a6d4');
    t.model.beam.visible = true;
  }

  /** 試練をクリアしたときの報酬 */
  clearShrine(s: ShrineInfo) {
    if (s.done) return;
    s.done = true;
    s.trialActive = false;
    this.applyShrineVisual(s);
    const gs = this.gs;
    gs.shrines++;
    gs.orbs++;
    gs.hearts = Math.min(20, gs.hearts + 1);
    gs.hp = gs.maxHp;
    audio.play('orb');
    gs.showBanner(s.name + ' クリア', 'ハートの器が増えた！');
    gs.toast('星のかけらを手に入れた。ハート +1', 'good');
    this.fx.burst(new THREE.Vector3(s.x, heightAt(s.x, s.z) + 2.5, s.z), 50, 0x7df0ff, 5, 0.3, 1.5, -1, 2);
  }

  private applyShrineVisual(s: ShrineInfo) {
    s.glow.color.set('#3de0ff');
    s.glow.emissive.set('#12a6d4');
  }

  // ───────────── セーブ ─────────────
  serialize() {
    return {
      towers: this.towers.map((t) => t.active),
      shrines: this.shrines.map((s) => s.done),
      chests: this.chests.map((c) => c.opened),
      pickups: this.pickups.reduce<number[]>((acc, p, i) => (p.taken ? (acc.push(i), acc) : acc), []),
    };
  }

  deserialize(d: { towers: boolean[]; shrines: boolean[]; chests: boolean[]; pickups: number[] }) {
    d.towers?.forEach((on, i) => {
      const t = this.towers[i];
      if (!t || t.active === on) return;
      t.active = on;
      if (on) {
        this.applyTowerVisual(t);
        this.exploreAround(t.x, t.z, 270);
      }
    });
    d.shrines?.forEach((on, i) => {
      const s = this.shrines[i];
      if (!s || !on || s.done) return;
      s.done = true;
      s.trialActive = false;
      this.applyShrineVisual(s);
    });
    d.chests?.forEach((on, i) => {
      const c = this.chests[i];
      if (!c || !on || c.opened) return;
      c.opened = true;
      c.t = 1;
      c.lid.rotation.x = -1.9;
    });
    if (Array.isArray(d.pickups)) {
      for (const i of d.pickups) {
        const p = this.pickups[i];
        if (!p || p.taken) continue;
        p.taken = true;
        p.mesh.visible = false;
      }
    }
  }

  /** 読み込んだ地図の探索範囲は別途復元する */
  private exploreAround(x: number, z: number, r: number) {
    this.onReveal(x, z, r);
  }

  // ───────────── 植生 ─────────────
  private buildVegetation() {
    const rng = this.rng;
    const avoid = this.plateauAvoid;
    const blocked = (x: number, z: number) => {
      for (const a of avoid) {
        const dx = x - a.x;
        const dz = z - a.z;
        if (dx * dx + dz * dz < a.r * a.r) return true;
      }
      return false;
    };
    type TreeT = { x: number; y: number; z: number; s: number; ry: number; v: number };
    const broad: TreeT[] = [];
    const pine: TreeT[] = [];
    for (let i = 0; i < 16000 && broad.length + pine.length < 1500; i++) {
      const x = (rng() * 2 - 1) * (HALF - 25);
      const z = (rng() * 2 - 1) * (HALF - 25);
      const h = heightAt(x, z);
      if (h < 2.2 || h > 62) continue;
      if (normalY(x, z) < 0.86) continue;
      const forest = fbm(x * 0.012 + 50, z * 0.012 - 20, 3);
      const dens = smoothstep(-0.02, 0.22, forest);
      if (rng() > dens * 0.92 + 0.02) continue;
      if (blocked(x, z)) continue;
      const usePine = h > 32 || (forest > 0.3 && rng() < 0.5);
      const t: TreeT = { x, y: h - 0.1, z, s: 0.8 + rng() * 0.9, ry: rng() * 6.28, v: 0.88 + rng() * 0.24 };
      (usePine ? pine : broad).push(t);
      this.addCollider(x, z, 0.5 * t.s, 'tree');
      this.treeSpots.push({ x, z, broad: !usePine });
    }
    const geos = M.createTreeGeos();
    const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    treeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = windTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
          float sw = sin(uTime * 1.3 + instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17);
          transformed.x += sw * 0.006 * transformed.y * transformed.y;
          transformed.z += cos(uTime * 1.1 + instanceMatrix[3].z * 0.19) * 0.005 * transformed.y * transformed.y;
          #endif`
        );
    };
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    const mk = (geo: THREE.BufferGeometry, arr: TreeT[]) => {
      const im = new THREE.InstancedMesh(geo, treeMat, Math.max(1, arr.length));
      arr.forEach((t, i) => {
        e.set(0, t.ry, 0);
        q.setFromEuler(e);
        m4.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.s, t.s * (0.9 + (t.v - 0.88) * 1.2), t.s));
        im.setMatrixAt(i, m4);
        col.setRGB(t.v, t.v * (0.96 + (t.ry % 1) * 0.08), t.v * 0.97);
        im.setColorAt(i, col);
      });
      im.count = arr.length;
      im.castShadow = true;
      im.receiveShadow = true;
      this.scene.add(im);
    };
    mk(geos.broad, broad);
    mk(geos.pine, pine);

    // 岩
    const rocks: { x: number; y: number; z: number; s: number; ry: number; v: number }[] = [];
    for (let i = 0; i < 9000 && rocks.length < 520; i++) {
      const x = (rng() * 2 - 1) * (HALF - 15);
      const z = (rng() * 2 - 1) * (HALF - 15);
      const h = heightAt(x, z);
      if (h < 1.0) continue;
      const ny = normalY(x, z);
      const want = ny < 0.88 || h > 40 ? 0.35 : 0.06;
      if (rng() > want) continue;
      if (blocked(x, z)) continue;
      const s = 0.7 + Math.pow(rng(), 2.2) * 3.6;
      rocks.push({ x, y: h + s * 0.05, z, s, ry: rng() * 6.28, v: 0.8 + rng() * 0.35 });
      if (s > 1.1) this.addCollider(x, z, s * 0.85, 'rock');
    }
    const rockMat = new THREE.MeshLambertMaterial({ color: '#8d887a', flatShading: true });
    const rim = new THREE.InstancedMesh(M.createRockGeo(), rockMat, rocks.length);
    rocks.forEach((r, i) => {
      e.set(rng() * 0.3, r.ry, rng() * 0.3);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(r.x, r.y, r.z), q, new THREE.Vector3(r.s * (0.9 + rng() * 0.4), r.s, r.s * (0.9 + rng() * 0.4)));
      rim.setMatrixAt(i, m4);
      col.setRGB(r.v, r.v * 0.98, r.v * 0.94);
      rim.setColorAt(i, col);
    });
    rim.castShadow = true;
    rim.receiveShadow = true;
    this.scene.add(rim);
  }

  private buildPickups() {
    const rng = this.rng;
    const spots = this.treeSpots;
    // 光る綿毛（木のそば）
    let seeds = 0;
    let guard = 0;
    while (seeds < this.gs.totalSeeds - 2 && guard++ < 400 && spots.length) {
      const t = spots[Math.floor(rng() * spots.length)];
      const a = rng() * 6.28;
      const x = t.x + Math.cos(a) * 1.8;
      const z = t.z + Math.sin(a) * 1.8;
      if (heightAt(x, z) < 2.5 || Math.hypot(x, z) < 70) continue;
      this.spawnPickup('seed', x, z);
      seeds++;
    }
    // リンゴ
    let apples = 0;
    guard = 0;
    while (apples < 42 && guard++ < 600 && spots.length) {
      const t = spots[Math.floor(rng() * spots.length)];
      if (!t.broad) continue;
      const a = rng() * 6.28;
      const x = t.x + Math.cos(a) * 1.6;
      const z = t.z + Math.sin(a) * 1.6;
      if (heightAt(x, z) < 2.2) continue;
      this.spawnPickup('apple', x, z);
      apples++;
    }
    // きのこ（木陰）・活力草（草原）・はちみつ（広葉樹のそば）
    const place = (type: 'mushroom' | 'herb' | 'honey', n: number, nearTrees: boolean, broadOnly: boolean) => {
      let c = 0;
      let g = 0;
      while (c < n && g++ < 900) {
        let x: number;
        let z: number;
        if (nearTrees && spots.length) {
          const t = spots[Math.floor(rng() * spots.length)];
          if (broadOnly && !t.broad) continue;
          const a = rng() * 6.28;
          x = t.x + Math.cos(a) * 1.5;
          z = t.z + Math.sin(a) * 1.5;
        } else {
          x = (rng() * 2 - 1) * 270;
          z = (rng() * 2 - 1) * 270;
        }
        const h = heightAt(x, z);
        if (h < 2.2 || h > 58 || normalY(x, z) < 0.85) continue;
        this.spawnPickup(type, x, z);
        c++;
      }
    };
    // 太陽唐辛子（南東の灼けた低地）・氷結の実（高地の雪際）
    {
      let c = 0; let g2 = 0;
      while (c < 14 && g2++ < 800) {
        const x = 185 + (rng() * 2 - 1) * 90;
        const z = 195 + (rng() * 2 - 1) * 90;
        const h = heightAt(x, z);
        if (h < 2.2 || h > 22 || normalY(x, z) < 0.82) continue;
        this.spawnPickup('pepper', x, z); c++;
      }
      c = 0; g2 = 0;
      while (c < 12 && g2++ < 900) {
        const x = (rng() * 2 - 1) * 300;
        const z = (rng() * 2 - 1) * 300;
        const h = heightAt(x, z);
        if (h < 42 || h > 95 || normalY(x, z) < 0.8) continue;
        this.spawnPickup('iceberry', x, z); c++;
      }
    }
    place('mushroom', 30, true, false);
    place('herb', 32, false, false);
    place('honey', 8, true, true);

    // 野外の武器
    const wild: [WeaponId, number, number][] = [
      ['axe', -130, -30],
      ['spear', 120, -120],
      ['greatsword', -60, 190],
      ['club', 210, 175],
      ['axe', 40, -170],
    ];
    for (const [id, wx, wz] of wild) {
      const spot = findSpot(wx, wz, { minH: 3, maxH: 55, flat: 2.5, maxR: 70 });
      this.spawnWeapon(id, spot.x, spot.z);
    }

    // ルピー
    for (let i = 0; i < 40; i++) {
      const x = (rng() * 2 - 1) * 280;
      const z = (rng() * 2 - 1) * 280;
      if (heightAt(x, z) < 2.2) continue;
      const amt = rng() < 0.7 ? 1 : 5;
      this.spawnPickup('rupee', x, z, amt);
    }
  }

  // ───────────── 参照系 ─────────────
  groundY(x: number, z: number, py: number): number {
    let h = heightAt(x, z);
    for (const p of this.platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < p.r * p.r && py >= p.y - 0.7 && p.y > h) h = p.y;
    }
    return h;
  }

  regionAt(x: number, z: number): { name: string; sub: string } {
    for (let i = 0; i < LAKES.length; i++) {
      const L = LAKES[i];
      if (Math.hypot(x - L.x, z - L.z) < L.r * 0.85) return { name: REGION_LAKES[i], sub: '水辺' };
    }
    if (Math.hypot(x, z) < 72 && heightAt(x, z) > 25) return { name: 'はじまりの台地', sub: '旅立ちの地' };
    if (heightAt(x, z) > 46) return { name: '灰嶺山脈', sub: '険しい高地' };
    if (Math.hypot(x - 185, z - 195) < 105 && heightAt(x, z) < 26) return { name: '灼砂の荒野', sub: '昼は灼ける砂漠' };
    if (Math.hypot(x - this.bossPos.x, z - this.bossPos.z) < 34) return { name: '星喰いの祭壇', sub: '荒神の眠る地' };
    if (x < 0 && z < 0) return { name: '風待ちの丘', sub: '北西の草原' };
    if (x >= 0 && z < 0) return { name: '黄金の平原', sub: '北東の草原' };
    if (x < 0 && z >= 0) return { name: '緑陰の森', sub: '南西の森' };
    return { name: '夕凪の高原', sub: '南東の高原' };
  }

  // ───────────── 毎フレーム ─────────────
  update(dt: number, t: number, player: THREE.Vector3, night: number) {
    this.grass.update(player.x, player.z, t);
    this.waterTex.offset.set(t * 0.012, t * 0.007);

    for (const p of this.pickups) {
      if (p.taken) continue;
      p.mesh.rotation.y += dt * 1.6;
      p.mesh.position.y = p.baseY + Math.sin(t * 2.4 + p.phase) * 0.06;
      if (p.type === 'seed' && Math.random() < dt * 2.2) {
        const m = p.mesh.position;
        this.fx.emit(m.x + (Math.random() - 0.5) * 0.4, m.y + 0.4, m.z + (Math.random() - 0.5) * 0.4, 0, 0.5, 0, 0xfff2a0, 0.12, 1.2);
      }
      if (p.auto) {
        const dx = p.mesh.position.x - player.x;
        const dz = p.mesh.position.z - player.z;
        if (dx * dx + dz * dz < 1.7 && Math.abs(p.mesh.position.y - player.y) < 2.2) this.collect(p);
      }
    }

    for (const f of this.fires) {
      const k = 1 + Math.sin(t * 13 + f.phase) * 0.12 + Math.sin(t * 7.3 + f.phase * 2) * 0.1;
      f.flame.scale.set(1 + (k - 1) * 0.5, k, 1 + (k - 1) * 0.5);
    }
    this.campLight.intensity = (0.15 + night * 0.85) * 55 * (0.9 + Math.sin(t * 11) * 0.06);

    for (const c of this.chests) {
      if (c.opened && c.t < 1) {
        c.t = Math.min(1, c.t + dt * 2.5);
        c.lid.rotation.x = -c.t * 1.9;
      }
    }

    for (const tw of this.towers) {
      tw.model.core.rotation.y += dt * (tw.active ? 2.2 : 0.8);
      tw.model.core.position.y = tw.standY - tw.baseY + 4.05 + Math.sin(t * 1.6) * 0.3;
    }
    for (const s of this.shrines) {
      s.glow.emissiveIntensity = s.done ? 0.9 : 0.7 + Math.sin(t * 2.4) * 0.3;
    }
    this.npcGroup.position.y = heightAt(6.5, 13.5) + Math.sin(t * 1.6) * 0.012;
    for (let i = 0; i < this.updrafts.length; i++) {
      const u = this.updrafts[i];
      u.mesh.rotation.y += dt * (0.7 + i * 0.05);
      const nearU = Math.hypot(player.x - u.x, player.z - u.z) < 26;
      (u.mesh as THREE.Mesh).visible = nearU || Math.random() < 0.2;
      if (nearU && Math.random() < dt * 6) {
        const a = Math.random() * Math.PI * 2;
        this.fx.emit(u.x + Math.cos(a) * u.r * 0.7, heightAt(u.x, u.z) + 0.4, u.z + Math.sin(a) * u.r * 0.7, Math.cos(a) * 0.4, 3.2, Math.sin(a) * 0.4, 0xbfe8ff, 0.16, 0.9);
      }
    }
    if (this.bossOrb) {
      this.bossOrb.rotation.y += dt * 1.4;
      this.bossOrb.position.y = this.bossPos.y + 2.2 + Math.sin(t * 1.8) * 0.18;
    }
  }
}
