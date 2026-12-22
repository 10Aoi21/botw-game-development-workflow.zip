import * as THREE from "three";
import { mulberry32 } from "../core/noise";
import { audio } from "../core/audio";
import { buildEnemy, type EnemyRig } from "../world/models";
import type { Player } from "./player";
import type { World, CampInfo } from "../world/world";
import { WEAPONS } from "../world/world";

export interface EnemyHooks {
  toast(msg: string, kind?: "normal" | "good" | "bad"): void;
  onDrop(kind: "apple" | "rupee" | "arrow", x: number, z: number, amount: number): void;
}

type Brain = "idle" | "patrol" | "chase" | "windup" | "attack" | "stagger" | "return" | "sleep";

export class Enemy {
  kind: "grunt" | "brute";
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  hp: number;
  maxHp: number;
  radius: number;
  dead = false;
  aggro = false;
  burning = false;
  burnTime = 0;
  rig: EnemyRig;
  private brain: Brain = "sleep";
  private brainT = 0;
  private atkCd = 0;
  private hurtT = 0;
  private home = new THREE.Vector3();
  private target = new THREE.Vector3();
  private phase = Math.random() * 6;
  private hooks: EnemyHooks;
  private world: World;
  private dropRng: () => number;
  private flashMats: THREE.MeshLambertMaterial[] = [];
  private lastHitBy: Player | null = null;

  constructor(scene: THREE.Scene, world: World, kind: "grunt" | "brute", x: number, z: number, hooks: EnemyHooks) {
    this.kind = kind;
    this.world = world;
    this.hooks = hooks;
    this.dropRng = mulberry32(Math.floor(Math.abs(x * 73 + z * 131)) + 1);
    const y = world.groundY(x, z, 999);
    this.pos.set(x, y, z);
    this.home.copy(this.pos);
    if (kind === "brute") {
      this.hp = this.maxHp = 46;
      this.radius = 0.75;
    } else {
      this.hp = this.maxHp = 18;
      this.radius = 0.42;
    }
    this.rig = buildEnemy(kind, this.dropRng);
    this.rig.root.position.copy(this.pos);
    scene.add(this.rig.root);
    this.rig.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshLambertMaterial) {
        this.flashMats.push(o.material);
      }
    });
  }

  get def() {
    return this.kind === "brute"
      ? { speed: 5.4, aggroR: 21, atkR: 2.9, dmg: 2, windup: 0.55, cd: 1.4, poise: 3 }
      : { speed: 5.8, aggroR: 16, atkR: 2.0, dmg: 1, windup: 0.4, cd: 1.1, poise: 0 };
  }

  get alive() {
    return !this.dead;
  }

  /** 火の延焼DOTなどから呼ばれる */
  hurt(dmg: number, _from: THREE.Vector3, _knock = 0) {
    this.damage(dmg, { x: 0, z: 0 }, null as unknown as Player);
  }

  damage(n: number, knock: { x: number; z: number }, by: Player | null) {
    if (this.dead) return;
    this.hp -= n;
    this.lastHitBy = by;
    this.hurtT = 0.16;
    this.aggro = true;
    this.vel.x += knock.x;
    this.vel.z += knock.z;
    if (this.hp <= 0) {
      this.die();
    } else if (this.brain === "sleep" || this.brain === "idle" || this.brain === "patrol") {
      this.brain = "chase";
    } else if (this.kind === "grunt" && Math.random() < 0.25) {
      this.brain = "stagger";
      this.brainT = 0.3;
    }
  }

  burn(on: boolean) {
    if (on && !this.burning) {
      this.burning = true;
      this.burnTime = 5;
      if (!this.aggro) {
        this.aggro = true;
        this.brain = "chase";
      }
    }
  }

  private die() {
    this.dead = true;
    audio.play(this.kind === "brute" ? "dieBig" : "die");
    // ドロップ
    const r = this.dropRng();
    const x = this.pos.x;
    const z = this.pos.z;
    if (r < 0.45) this.hooks.onDrop("apple", x, z, 1);
    else if (r < 0.8) this.hooks.onDrop("rupee", x, z, this.kind === "brute" ? 5 : 1);
    else this.hooks.onDrop("arrow", x, z, 3);
    if (this.kind === "brute") this.hooks.toast("重戦車型を倒した！", "good");
  }

  update(dt: number, t: number, player: Player, fxEmit: (x: number, y: number, z: number) => void) {
    if (this.dead) {
      // 倒れる演出
      this.rig.root.rotation.x = Math.min(Math.PI / 2, this.rig.root.rotation.x + dt * 5);
      this.rig.root.position.y -= dt * 0.4;
      return;
    }

    // 燃焼
    if (this.burning) {
      this.burnTime -= dt;
      if (Math.random() < dt * 12) fxEmit(this.pos.x + (Math.random() - 0.5), this.pos.y + 0.8, this.pos.z + (Math.random() - 0.5));
      if (Math.random() < dt * 2) this.hp -= 1;
      if (this.hp <= 0) {
        this.die();
        return;
      }
      if (this.burnTime <= 0) this.burning = false;
    }

    this.hurtT = Math.max(0, this.hurtT - dt);
    this.atkCd = Math.max(0, this.atkCd - dt);
    this.brainT -= dt;

    const d = this.def;
    const dxp = player.pos.x - this.pos.x;
    const dzp = player.pos.z - this.pos.z;
    const distP = Math.hypot(dxp, dzp);
    const ground = this.world.groundY(this.pos.x, this.pos.z, this.pos.y + 1);

    // 発見判定
    if (!this.aggro && !player.dead) {
      const sense = d.aggroR * (player.sprinting ? 1.4 : 1) * (this.brain === "sleep" ? 0.55 : 1);
      if (distP < sense && Math.abs(player.pos.y - this.pos.y) < 8) {
        this.aggro = true;
        this.brain = "chase";
        if (this.kind === "brute") audio.play("roar");
      }
    }

    const speed = this.kind === "brute" ? d.speed : d.speed;

    switch (this.brain) {
      case "sleep": {
        // 火のそばでうたた寝
        this.rig.body.rotation.x = this.kind === "brute" ? 0.35 : 1.1;
        this.rig.root.position.y = ground + (this.kind === "brute" ? 0.4 : 0.15);
        break;
      }
      case "idle": {
        this.rig.body.rotation.x = 0;
        if (this.brainT <= 0) {
          this.brain = "patrol";
          this.brainT = 2 + this.dropRng() * 3;
          const a = this.dropRng() * 6.28;
          this.target.set(this.home.x + Math.cos(a) * 6, 0, this.home.z + Math.sin(a) * 6);
        }
        break;
      }
      case "patrol": {
        const tx = this.target.x - this.pos.x;
        const tz = this.target.z - this.pos.z;
        const td = Math.hypot(tx, tz);
        if (td < 1 || this.brainT <= 0) {
          this.brain = "idle";
          this.brainT = 1 + this.dropRng() * 2;
        } else {
          this.vel.x += ((tx / td) * 1.6 - this.vel.x) * Math.min(1, dt * 6);
          this.vel.z += ((tz / td) * 1.6 - this.vel.z) * Math.min(1, dt * 6);
        }
        break;
      }
      case "chase": {
        if (player.dead) {
          this.brain = "return";
          break;
        }
        if (distP > d.aggroR * 2.6) {
          this.aggro = false;
          this.brain = "return";
          break;
        }
        if (distP <= d.atkR && this.atkCd <= 0 && Math.abs(player.pos.y - this.pos.y) < 2) {
          this.brain = "windup";
          this.brainT = d.windup;
          audio.play(this.kind === "brute" ? "roar" : "growl");
          break;
        }
        this.vel.x += ((dxp / distP) * speed - this.vel.x) * Math.min(1, dt * 7);
        this.vel.z += ((dzp / distP) * speed - this.vel.z) * Math.min(1, dt * 7);
        break;
      }
      case "windup": {
        this.vel.x *= 0.82;
        this.vel.z *= 0.82;
        // 振りかぶり
        this.rig.armR.rotation.x = -2.6 + (1 - Math.max(0, this.brainT) / d.windup) * 0.4;
        if (this.brainT <= 0) {
          this.brain = "attack";
          this.brainT = 0.22;
          this.atkCd = d.cd;
          audio.play("swing");
        }
        break;
      }
      case "attack": {
        if (this.brainT > 0.14 && this.brainT <= 0.16) {
          // 判定
          const rr = d.atkR + 0.3;
          if (distP < rr && Math.abs(player.pos.y - this.pos.y) < 2.2) {
            if (player.damage(d.dmg)) {
              const l = distP || 1;
              player.vel.x += (dxp / l) * 5;
              player.vel.z += (dzp / l) * 5;
              player.vel.y = Math.max(player.vel.y, 3);
            }
          }
        }
        if (this.brainT <= 0) this.brain = "chase";
        break;
      }
      case "stagger": {
        this.vel.x *= 0.8;
        this.vel.z *= 0.8;
        this.rig.body.rotation.z = Math.sin(this.brainT * 20) * 0.2;
        if (this.brainT <= 0) {
          this.rig.body.rotation.z = 0;
          this.brain = "chase";
        }
        break;
      }
      case "return": {
        const hx = this.home.x - this.pos.x;
        const hz = this.home.z - this.pos.z;
        const hd = Math.hypot(hx, hz);
        if (hd < 1.5) {
          this.brain = "idle";
          this.aggro = false;
        } else {
          this.vel.x += ((hx / hd) * 3 - this.vel.x) * Math.min(1, dt * 5);
          this.vel.z += ((hz / hd) * 3 - this.vel.z) * Math.min(1, dt * 5);
        }
        break;
      }
    }

    // 物理
    if (this.brain !== "sleep") this.vel.y -= 26 * dt;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;

    const g2 = this.world.groundY(this.pos.x, this.pos.z, this.pos.y);
    if (this.pos.y <= g2) {
      this.pos.y = g2;
      this.vel.y = 0;
    }
    // 水に落ちたら引き返す
    if (g2 < 0.05 && this.pos.y < 0.3) {
      this.aggro = false;
      this.brain = "return";
      this.vel.x = (this.home.x - this.pos.x) * 0.5;
      this.vel.z = (this.home.z - this.pos.z) * 0.5;
      this.pos.y = g2;
      this.vel.y = 0;
    }

    this.world.colliders.resolve(this.pos, this.radius, this.pos.y, 1.6);

    // 向き
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.brain === "windup" || this.brain === "attack") {
      const want = Math.atan2(dxp, dzp);
      this.yaw = lerpAngle(this.yaw, want, Math.min(1, dt * 10));
    } else if (hSpeed > 0.4) {
      const want = Math.atan2(this.vel.x, this.vel.z);
      this.yaw = lerpAngle(this.yaw, want, Math.min(1, dt * 8));
    } else if (this.aggro) {
      const want = Math.atan2(dxp, dzp);
      this.yaw = lerpAngle(this.yaw, want, Math.min(1, dt * 6));
    }

    // アニメーション
    const ph = (this.phase += dt * (3 + hSpeed * 1.6));
    const swing = Math.sin(ph * 2) * 0.6;
    if (this.brain === "windup") {
      // 保続
    } else if (this.brain === "attack") {
      this.rig.armR.rotation.x = -2.2 + (0.22 - this.brainT) * 14;
    } else if (this.brain === "sleep") {
      // 上で処理
    } else {
      this.rig.body.rotation.x = 0;
      this.rig.armL.rotation.x = -swing;
      this.rig.armR.rotation.x = swing;
      this.rig.legL.rotation.x = swing;
      this.rig.legR.rotation.x = -swing;
    }

    // ダメージフラッシュ
    const flash = this.hurtT > 0 || this.burning;
    for (const m of this.flashMats) {
      const lm = m as THREE.MeshLambertMaterial;
      if (flash) {
        lm.emissive.set(this.burning ? "#aa3300" : "#aa2222");
        lm.emissiveIntensity = 0.8;
      } else {
        lm.emissive.set("#000000");
        lm.emissiveIntensity = 0;
      }
    }

    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    void t;
    void player;
    void WEAPONS;
    void this.lastHitBy;
  }
}

function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** キャンプごとの敵編成を生成 */
export function spawnCampEnemies(
  scene: THREE.Scene,
  world: World,
  camps: CampInfo[],
  hooks: EnemyHooks,
  skipFirst = true,
): Enemy[] {
  const out: Enemy[] = [];
  camps.forEach((c, ci) => {
    if (skipFirst && ci === 0) return; // スポーン直後のキャンプは安全地帯
    const n = 2 + (ci % 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ci;
      const x = c.x + Math.cos(a) * (4.5 + (i % 2) * 2);
      const z = c.z + Math.sin(a) * (4.5 + (i % 2) * 2);
      const kind = i === 0 && ci % 2 === 1 ? "brute" : "grunt";
      out.push(new Enemy(scene, world, kind, x, z, hooks));
    }
  });
  return out;
}
