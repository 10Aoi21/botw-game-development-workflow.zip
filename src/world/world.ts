import * as THREE from "three";
import {
  heightAt, normalY, buildTerrainMesh, findSpot, WATER_LEVEL, HALF, WORLD, LAKES, PLATEAU,
  regionAt,
} from "./terrain";
import { mulberry32, clamp } from "../core/noise";
import * as M from "./models";
import { Grass } from "./grass";
import { fireField } from "../systems/fire";
import { audio } from "../core/audio";
import type { Particles } from "./fx";

// ───────────── 当たり判定（円柱） ─────────────
export interface Circle {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
  kind: "tree" | "rock" | "tower" | "misc" | "shrine";
}

export class Colliders {
  private cell = 8;
  private map = new Map<number, Circle[]>();
  /** 動的オブジェクト（鉄の箱など）は線形走査 */
  dynamic: Circle[] = [];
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
  /** 円の外へ押し出す。最後に当たった円を返す */
  resolve(p: { x: number; z: number }, radius: number, py: number, height = 1.7): Circle | null {
    let hit: Circle | null = null;
    const s = this.cell;
    const i0 = Math.floor((p.x - radius) / s);
    const i1 = Math.floor((p.x + radius) / s);
    const j0 = Math.floor((p.z - radius) / s);
    const j1 = Math.floor((p.z + radius) / s);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const a = this.map.get(this.key(i, j));
        if (a) for (const c of a) hit = this.pushOut(p, radius, py, height, c) || hit;
      }
    }
    for (const c of this.dynamic) hit = this.pushOut(p, radius, py, height, c) || hit;
    return hit;
  }
  private pushOut(p: { x: number; z: number }, radius: number, py: number, height: number, c: Circle): Circle | null {
    if (py >= c.y1 - 0.3 || py + height <= c.y0) return null;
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
      return c;
    }
    return null;
  }
}

export interface Platform {
  x: number;
  z: number;
  r: number;
  y: number;
}

// ───────────── インタラクト ─────────────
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
  active: boolean;
  model: THREE.Group;
}
export interface ShrineInfo {
  x: number;
  z: number;
  y: number;
  state: "idle" | "trial" | "done";
  model: THREE.Group;
  glow: THREE.Mesh;
  trialCount: number;
}
export interface ChestInfo {
  x: number;
  z: number;
  y: number;
  opened: boolean;
  lid: THREE.Group;
  reward: "weapon" | "arrows" | "heart";
  weaponId?: string;
}
export type PickupType = "apple" | "rupee" | "arrow" | "weapon";
export interface PickupInfo {
  type: PickupType;
  mesh: THREE.Object3D;
  baseY: number;
  phase: number;
  taken: boolean;
  auto: boolean;
  amount: number;
  weaponId?: string;
}
/** 鉄の箱（磁力ルーンの対象） */
export interface MetalBox {
  mesh: THREE.Mesh;
  circle: Circle;
  vel: THREE.Vector3;
  held: boolean;
}

export interface CampInfo {
  x: number;
  z: number;
  y: number;
  fire: THREE.Group;
}

// ───────────── 武器定義 ─────────────
export interface WeaponDef {
  id: string;
  name: string;
  dmg: number;
  dur: number;
  range: number;
  durSec: number; // 攻撃所要時間
  knock: number;
  speedMul: number;
}
export const WEAPONS: Record<string, WeaponDef> = {
  fists: { id: "fists", name: "素手", dmg: 3, dur: -1, range: 1.9, durSec: 0.4, knock: 3, speedMul: 1 },
  branch: { id: "branch", name: "枝の剣", dmg: 4, dur: 14, range: 2.1, durSec: 0.42, knock: 4, speedMul: 1 },
  rusty: { id: "rusty", name: "錆びた剣", dmg: 6, dur: 26, range: 2.3, durSec: 0.44, knock: 5, speedMul: 1 },
  spear: { id: "spear", name: "長槍", dmg: 5, dur: 30, range: 3.2, durSec: 0.5, knock: 5, speedMul: 0.95 },
  great: { id: "great", name: "大剣", dmg: 11, dur: 36, range: 2.9, durSec: 0.7, knock: 10, speedMul: 0.82 },
  bone: { id: "bone", name: "骨の棍棒", dmg: 7, dur: 20, range: 2.2, durSec: 0.5, knock: 7, speedMul: 0.95 },
};

// ───────────── ワールド ─────────────
export class World {
  scene: THREE.Scene;
  colliders = new Colliders();
  interactables: Interactable[] = [];
  platforms: Platform[] = [];
  towers: TowerInfo[] = [];
  shrines: ShrineInfo[] = [];
  chests: ChestInfo[] = [];
  pickups: PickupInfo[] = [];
  camps: CampInfo[] = [];
  metalBoxes: MetalBox[] = [];
  spawn = new THREE.Vector3();
  spawnYaw = 0;
  grass: Grass;
  /** 祠の試練開始/クリアのフック（Gameが設定） */
  onTrial: ((s: ShrineInfo) => void) | null = null;
  private water!: THREE.Mesh;
  private waterTex!: THREE.Texture;
  private terrain: THREE.Mesh;
  private treeTrunks!: THREE.InstancedMesh;
  private treeLeaves!: THREE.InstancedMesh;
  private rocks!: THREE.InstancedMesh;
  private fireLights: { flame: THREE.Group; phase: number }[] = [];
  private tmpC: [number, number, number] = [0, 0, 0];
  private tmpCol = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.terrain = buildTerrainMesh();
    scene.add(this.terrain);
    this.buildWater();
    this.grass = new Grass(scene);
    this.buildScatter();
    this.buildPlaces();
  }

  // ── 水面 ──
  private buildWater() {
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext("2d")!;
    const grd = ctx.createLinearGradient(0, 0, 128, 128);
    grd.addColorStop(0, "#2f7fbf");
    grd.addColorStop(0.5, "#3a93cf");
    grd.addColorStop(1, "#2f7fbf");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(Math.random() * 128, Math.random() * 128);
      ctx.lineTo(Math.random() * 128, Math.random() * 128);
      ctx.stroke();
    }
    this.waterTex = new THREE.CanvasTexture(cv);
    this.waterTex.wrapS = this.waterTex.wrapT = THREE.RepeatWrapping;
    this.waterTex.repeat.set(WORLD / 14, WORLD / 14);
    this.waterTex.colorSpace = THREE.SRGBColorSpace;
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD + 400, WORLD + 400),
      new THREE.MeshPhongMaterial({
        color: "#3a9fd0",
        map: this.waterTex,
        specular: "#ffffff",
        shininess: 90,
        transparent: true,
        opacity: 0.82,
      }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = WATER_LEVEL;
    this.scene.add(this.water);
  }

  // ── 木・岩の散布 ──
  private buildScatter() {
    const rng = mulberry32(1234);
    const oaks: { x: number; z: number; s: number; ry: number }[] = [];
    const pines: { x: number; z: number; s: number; ry: number }[] = [];
    const rocks: { x: number; z: number; s: number; ry: number }[] = [];

    for (let i = 0; i < 4200; i++) {
      const x = (rng() * 2 - 1) * (HALF - 40);
      const z = (rng() * 2 - 1) * (HALF - 40);
      const h = heightAt(x, z);
      const ny = normalY(x, z);
      if (h < WATER_LEVEL + 1.2 || ny < 0.82 || h > 62) continue;
      // 台地上の建物位置は避ける
      if (Math.hypot(x - PLATEAU.x, z - PLATEAU.z) < 30) continue;
      const n = Math.sin(x * 0.05 + 3) * Math.cos(z * 0.045) + Math.sin(x * 0.013 - z * 0.011) * 0.7;
      const desert = x > 235 && h < 40;
      const snowy = (z < -210 && h > 24) || h > 58;
      if (desert || snowy) {
        // 砂漠・雪帯は岩のみ
        if (n > 0.55 && rng() < 0.5) rocks.push({ x, z, s: 0.6 + rng() * 2.4, ry: rng() * 6.28 });
        continue;
      }
      const forest = x < -200 && z > -170;
      const treeDense = forest ? 0.75 : 0.42 + n * 0.2;
      if (n > -0.1 && rng() < treeDense) {
        const snowyPine = z < -160 || h > 34;
        const t = { x, z, s: 0.8 + rng() * 0.7, ry: rng() * 6.28 };
        (snowyPine ? pines : oaks).push(t);
        this.colliders.add({ x, z, r: 0.42, y0: h - 1, y1: h + 3.4, kind: "tree" });
      } else if (rng() < 0.16) {
        const s = 0.5 + rng() * 2.2;
        rocks.push({ x, z, s, ry: rng() * 6.28 });
        if (s > 1.2) this.colliders.add({ x, z, r: s * 0.9, y0: h - 1, y1: h + s * 1.1, kind: "rock" });
      }
    }

    const mkInst = (geo: THREE.BufferGeometry, color: string | number, list: { x: number; z: number; s: number; ry: number }[], yOff = 0) => {
      const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color }), list.length);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      list.forEach((t, i) => {
        e.set(0, t.ry, 0);
        q.setFromEuler(e);
        p.set(t.x, heightAt(t.x, t.z) + yOff, t.z);
        sc.set(t.s, t.s * (0.9 + ((i * 37) % 10) * 0.03), t.s);
        m4.compose(p, q, sc);
        im.setMatrixAt(i, m4);
      });
      im.castShadow = true;
      im.receiveShadow = true;
      this.scene.add(im);
      return im;
    };

    const oak = M.buildTree("oak");
    const pine = M.buildTree("pine");
    this.treeTrunks = mkInst(oak.trunk, "#6a4a30", [...oaks, ...pines]);
    this.treeLeaves = mkInst(oak.leaves, "#3f8a3a", oaks);
    const pineLeaves = mkInst(pine.leaves, "#2f6a4a", pines);
    void pineLeaves;
    this.rocks = mkInst(M.buildRock(), "#8a8478", rocks);
    void this.treeTrunks;
    void this.treeLeaves;
    void this.rocks;
  }

  // ── 塔・祠・キャンプ・宝箱・ピックアップ ──
  private buildPlaces() {
    const gsRng = mulberry32(777);

    // 4つの観測塔（方位ごとに遠く）
    const towerSpots: { x: number; z: number }[] = [
      { x: -40, z: -240 },
      { x: 300, z: -60 },
      { x: -300, z: 60 },
      { x: 60, z: 300 },
    ];
    for (const s of towerSpots) {
      const spot = findSpot(gsRng, (x, z, h, ny) => Math.hypot(x - s.x, z - s.z) < 130 && h > 3 && h < 50 && ny > 0.8, 4000) ?? s;
      const y = heightAt(spot.x, spot.z);
      const model = M.buildTower();
      model.position.set(spot.x, y, spot.z);
      this.scene.add(model);
      this.colliders.add({ x: spot.x, z: spot.z, r: 3.4, y0: y - 2, y1: y + 30, kind: "tower" });
      const standY = y + 30.2;
      this.towers.push({ x: spot.x, z: spot.z, baseY: y, standY, active: false, model });
    }

    // 6つの試練の祠
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.4;
      const dist = 140 + (i % 3) * 70;
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      const spot = findSpot(
        gsRng,
        (x, z, h, ny) => Math.hypot(x - cx, z - cz) < 110 && h > 2 && h < 46 && ny > 0.86 && Math.hypot(x, z) > 90,
        4000,
      );
      if (!spot) continue;
      const y = heightAt(spot.x, spot.z);
      const model = M.buildShrine();
      model.position.set(spot.x, y, spot.z);
      model.rotation.y = Math.atan2(-spot.x, -spot.z);
      this.scene.add(model);
      this.colliders.add({ x: spot.x, z: spot.z, r: 3.6, y0: y - 2, y1: y + 6, kind: "shrine" });
      const glow = model.getObjectByName("glow") as THREE.Mesh;
      this.shrines.push({ x: spot.x, z: spot.z, y, state: "idle", model, glow, trialCount: 0 });
    }

    // キャンプ（火＋敵の巣）5つ
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 - 0.8;
      const dist = 110 + (i % 2) * 80;
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      const spot = findSpot(
        gsRng,
        (x, z, h, ny) => Math.hypot(x - cx, z - cz) < 90 && h > 2 && h < 44 && ny > 0.88,
        3000,
      );
      if (!spot) continue;
      const y = heightAt(spot.x, spot.z);
      const fire = M.buildCampfire();
      fire.position.set(spot.x, y, spot.z);
      this.scene.add(fire);
      this.fireLights.push({ flame: fire.getObjectByName("flame") as THREE.Group, phase: Math.random() * 6 });
      this.camps.push({ x: spot.x, z: spot.z, y, fire });
    }

    // 台地上のスタート用たき火
    {
      const fx = PLATEAU.x + 8;
      const fz = PLATEAU.z + 6;
      const y = heightAt(fx, fz);
      const fire = M.buildCampfire();
      fire.position.set(fx, y, fz);
      this.scene.add(fire);
      this.fireLights.push({ flame: fire.getObjectByName("flame") as THREE.Group, phase: 0 });
      this.camps.push({ x: fx, z: fz, y, fire });
    }

    // 宝箱8つ
    const chestRewards: { reward: ChestInfo["reward"]; weaponId?: string }[] = [
      { reward: "weapon", weaponId: "rusty" },
      { reward: "arrows" },
      { reward: "weapon", weaponId: "spear" },
      { reward: "heart" },
      { reward: "weapon", weaponId: "great" },
      { reward: "arrows" },
      { reward: "weapon", weaponId: "bone" },
      { reward: "heart" },
    ];
    for (let i = 0; i < 8; i++) {
      const spot = findSpot(gsRng, (x, z, h, ny) => h > 2 && h < 55 && ny > 0.85 && Math.hypot(x, z) > 70, 3000);
      if (!spot) continue;
      const y = heightAt(spot.x, spot.z);
      const { root, lid } = M.buildChest();
      root.position.set(spot.x, y, spot.z);
      root.rotation.y = gsRng() * 6.28;
      this.scene.add(root);
      const rw = chestRewards[i];
      this.chests.push({ x: spot.x, z: spot.z, y, opened: false, lid, reward: rw.reward, weaponId: rw.weaponId });
    }

    // ピックアップ（りんご・ルピー・矢）
    for (let i = 0; i < 46; i++) {
      const spot = findSpot(gsRng, (x, z, h, ny) => h > 2 && h < 60 && ny > 0.8, 2000);
      if (!spot) continue;
      const type: PickupType = i % 3 === 0 ? "apple" : i % 3 === 1 ? "rupee" : "arrow";
      this.spawnPickup(type, spot.x, spot.z, type === "rupee" ? (i % 2 ? 1 : 5) : type === "arrow" ? 4 : 1);
    }

    // 鉄の箱（磁力ルーンの対象）8つ
    for (let i = 0; i < 8; i++) {
      const spot = findSpot(gsRng, (x, z, h, ny) => h > 2 && h < 50 && ny > 0.88 && Math.hypot(x, z) > 60, 2500);
      if (!spot) continue;
      const y = heightAt(spot.x, spot.z);
      const mesh = M.buildMetalBox();
      mesh.position.set(spot.x, y + 0.6, spot.z);
      this.scene.add(mesh);
      const circle: Circle = { x: spot.x, z: spot.z, r: 0.85, y0: y, y1: y + 1.2, kind: "misc" };
      this.colliders.dynamic.push(circle);
      this.metalBoxes.push({ mesh, circle, vel: new THREE.Vector3(), held: false });
    }

    // スポーン（台地）
    this.spawn.set(PLATEAU.x, heightAt(PLATEAU.x, PLATEAU.z + 14), PLATEAU.z + 14);
    this.spawnYaw = Math.PI;
  }

  spawnPickup(type: PickupType, x: number, z: number, amount = 1, weaponId?: string) {
    let mesh: THREE.Object3D;
    if (type === "apple") {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshLambertMaterial({ color: "#e04030", emissive: "#501008", emissiveIntensity: 0.4 }),
      );
    } else if (type === "rupee") {
      mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshLambertMaterial({ color: "#30d070", emissive: "#0a5028", emissiveIntensity: 0.6 }),
      );
    } else if (type === "arrow") {
      mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.7, 5),
        new THREE.MeshLambertMaterial({ color: "#d8c890" }),
      );
      (mesh as THREE.Mesh).rotation.z = Math.PI / 2.4;
    } else {
      mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.9, 0.14),
        new THREE.MeshLambertMaterial({ color: "#c8ccd4", emissive: "#22262c" }),
      );
    }
    const y = heightAt(x, z);
    mesh.position.set(x, y + 0.5, z);
    this.scene.add(mesh);
    this.pickups.push({
      type,
      mesh,
      baseY: y + 0.5,
      phase: Math.random() * 6,
      taken: false,
      auto: type !== "weapon",
      amount,
      weaponId,
    });
  }

  // ── 参照系 ──
  groundY(x: number, z: number, py: number): number {
    let h = heightAt(x, z);
    for (const p of this.platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < p.r * p.r && py >= p.y - 0.7 && p.y > h) h = p.y;
    }
    return h;
  }

  /** その位置の足場（氷柱など）。水面上なら水から這い上がるのに使える */
  platformAt(x: number, z: number): Platform | null {
    let best: Platform | null = null;
    for (const p of this.platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < p.r * p.r && (!best || p.y > best.y)) best = p;
    }
    return best;
  }

  regionAt(x: number, z: number) {
    return regionAt(x, z);
  }

  /** 上昇気流（たき火＋燃えている草原） */
  updraftAt(pos: THREE.Vector3): number {
    for (const c of this.camps) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      if (dx * dx + dz * dz < 2.6 * 2.6 && pos.y < c.y + 30 && pos.y > c.y - 2) return 1;
    }
    return fireField.updraftAt(pos);
  }

  // ── 毎フレーム ──
  update(dt: number, t: number, player: THREE.Vector3, night: number) {
    this.grass.update(player.x, player.z, t);
    this.waterTex.offset.set(t * 0.012, t * 0.007);

    for (const p of this.pickups) {
      if (p.taken) continue;
      p.mesh.rotation.y += dt * 1.6;
      p.mesh.position.y = p.baseY + Math.sin(t * 2.4 + p.phase) * 0.06;
      if (p.type === "rupee" && Math.random() < dt * 2.2) {
        const m = p.mesh.position;
        this.emitPickupSparkle(m);
      }
      if (p.auto) {
        const dx = p.mesh.position.x - player.x;
        const dz = p.mesh.position.z - player.z;
        if (dx * dx + dz * dz < 1.7 && Math.abs(p.mesh.position.y - player.y) < 2.2) this.collect(p);
      }
    }

    for (const f of this.fireLights) {
      const k = 1 + Math.sin(t * 13 + f.phase) * 0.12 + Math.sin(t * 7.3 + f.phase * 2) * 0.1;
      f.flame.scale.set(1 + (k - 1) * 0.5, k, 1 + (k - 1) * 0.5);
    }

    for (const c of this.chests) {
      if (c.opened && c.lid.rotation.x > -1.9) {
        c.lid.rotation.x = Math.max(-1.9, c.lid.rotation.x - dt * 3.4);
      }
    }

    for (const tw of this.towers) {
      const core = tw.model.getObjectByName("core");
      if (core instanceof THREE.Mesh) {
        core.rotation.y += dt * (tw.active ? 2.2 : 0.8);
        core.position.y = 31.4 + Math.sin(t * 1.6) * 0.3;
        const m = core.material as THREE.MeshLambertMaterial;
        m.emissiveIntensity = tw.active ? 1.3 : 0.6;
      }
    }
    for (const s of this.shrines) {
      s.glow.rotation.y += dt * 1.4;
      const m = s.glow.material as THREE.MeshLambertMaterial;
      if (s.state === "done") {
        m.color.set("#3de0ff");
        m.emissive.set("#12a6d4");
        m.emissiveIntensity = 0.9;
      } else if (s.state === "trial") {
        m.emissiveIntensity = 1.4 + Math.sin(t * 8) * 0.4;
      } else {
        m.emissiveIntensity = 0.9 + Math.sin(t * 2.4) * 0.3;
      }
    }

    void night;
  }

  private emitPickupSparkle(m: THREE.Vector3) {
    // 簡易スパーク（Particlesは外から渡せないので自前で回すのは避けるためGame側で処理）
    void m;
  }

  collect(p: PickupInfo): boolean {
    if (p.taken) return false;
    p.taken = true;
    p.mesh.visible = false;
    return true;
  }

  /** 開いた宝箱の演出 */
  openChest(c: ChestInfo) {
    if (c.opened) return;
    c.opened = true;
    audio.play("chest");
  }

  // ── セーブ ──
  serialize() {
    return {
      towers: this.towers.map((t) => t.active),
      shrines: this.shrines.map((s) => s.state),
      chests: this.chests.map((c) => c.opened),
      pickups: this.pickups.reduce<number[]>((acc, p, i) => (p.taken ? (acc.push(i), acc) : acc), []),
    };
  }

  deserialize(d: { towers?: boolean[]; shrines?: string[]; chests?: boolean[]; pickups?: number[] }) {
    d.towers?.forEach((on, i) => {
      const t = this.towers[i];
      if (!t || t.active === on) return;
      t.active = on;
      if (on) this.exploreAround(t.x, t.z, 260);
    });
    d.shrines?.forEach((st, i) => {
      const s = this.shrines[i];
      if (!s || s.state === st) return;
      s.state = st as ShrineInfo["state"];
    });
    d.chests?.forEach((on, i) => {
      const c = this.chests[i];
      if (!c || !on || c.opened) return;
      c.opened = true;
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

  /** 塔起動などで地図を探索済みにする（Game側の探索グリッドへ） */
  exploreAround(_x: number, _z: number, _r: number): void {
    // Game.exploreCircle が担う。互換のため空実装。
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m?.dispose();
      }
    });
  }
}

void clamp;
void HALF;
