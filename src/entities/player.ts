import * as THREE from "three";
import { clamp, smoothstep } from "../core/noise";
import type { InputLike } from "../core/input";
import { audio } from "../core/audio";
import type { World } from "../world/world";
import type { Enemy } from "./enemies";
import { WEAPONS, type WeaponDef } from "../world/world";
import { buildPlayer, type PlayerRig } from "../world/models";

export interface PlayerHooks {
  toast(msg: string, kind?: "normal" | "good" | "bad"): void;
  tip(msg: string): void;
}

const GRAVITY = 26;
const JUMP_V = 9.5;

export class Player {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = -0.15;
  onGround = false;
  inWater = false;
  swimming = false;
  climbing = false;
  gliding = false;
  sprinting = false;

  // スタミナ
  stamina = 100;
  staminaMax = 100;
  staminaLock = false;

  // 体力
  hearts = 3;
  heartsMax = 3;
  invuln = 0;
  dead = false;

  // 武器
  weapons: { id: string; dur: number; max: number }[] = [{ id: "fists", dur: -1, max: -1 }];
  weaponIdx = 0;
  arrows = 8;
  rupees = 0;
  apples = 0;

  // 状態
  climbingTimer = 0;
  private atkTimer = 0;
  private atkPhase = 0;
  private atkHitDone = new Set<Enemy>();
  private stepTimer = 0;
  private jumpBuffer = 0;
  private coyote = 0;
  private runBlend = 0;
  private landVel = 0;
  private regenDelay = 0;

  rig: PlayerRig;
  private world: World;
  private hooks: PlayerHooks;
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: World, hooks: PlayerHooks) {
    this.world = world;
    this.hooks = hooks;
    this.rig = buildPlayer();
    scene.add(this.rig.root);
    this.pos.copy(world.spawn);
    this.yaw = world.spawnYaw;
    this.updateRig(0, 0);
  }

  get def(): WeaponDef {
    return WEAPONS[this.weapons[this.weaponIdx]?.id] ?? WEAPONS.fists;
  }
  get durFrac(): number {
    const w = this.weapons[this.weaponIdx];
    if (!w || w.max <= 0) return 1;
    return w.dur / w.max;
  }
  get attacking(): boolean {
    return this.atkTimer > 0;
  }

  // ── ダメージ・回復 ──
  damage(n: number): boolean {
    if (this.invuln > 0 || this.dead) return false;
    this.hearts -= n;
    this.invuln = 1.1;
    audio.play("hurt");
    if (this.hearts <= 0) {
      this.hearts = 0;
      this.dead = true;
    }
    return true;
  }
  heal(n: number) {
    if (this.hearts >= this.heartsMax) return false;
    this.hearts = Math.min(this.heartsMax, this.hearts + n);
    audio.play("heal");
    return true;
  }
  addHeartContainer() {
    this.heartsMax += 1;
    this.hearts = this.heartsMax;
    audio.play("heartGet");
  }
  burnTick(dt: number, on: boolean) {
    if (on) {
      this.invuln = Math.max(this.invuln, 0.55);
      if (Math.random() < dt * 3) this.damage(1);
    }
  }

  /** 火の延焼DOT（fireFieldから呼ばれる） */
  envDamage(d: number) {
    if (this.dead) return;
    this.hearts -= d;
    if (this.hearts <= 0) {
      this.hearts = 0;
      this.dead = true;
    }
  }

  // ── 攻撃 ──
  startAttack() {
    if (this.atkTimer > 0 || this.dead) return;
    const w = this.def;
    this.atkTimer = w.durSec;
    this.atkPhase = 0;
    this.atkHitDone.clear();
    audio.play("swing");
    if (w.dur > 0) {
      const cur = this.weapons[this.weaponIdx];
      cur.dur -= 1;
      if (cur.dur <= 0) {
        this.hooks.toast(`${w.name} は壊れた！`, "bad");
        audio.play("break");
        this.weapons.splice(this.weaponIdx, 1);
        if (this.weaponIdx >= this.weapons.length) this.weaponIdx = 0;
      }
    }
  }

  addWeapon(id: string) {
    const def = WEAPONS[id];
    if (!def || id === "fists") return false;
    // 同じ種類なら持ち替え
    const exist = this.weapons.findIndex((w) => w.id === id);
    if (exist >= 0) {
      this.weaponIdx = exist;
      return true;
    }
    if (this.weapons.length >= 6) {
      this.hooks.toast("武器がいっぱい！一番古いのを捨てた", "normal");
      // 最も耐久が低い非素手を捨てる（素手は除く）
      let worst = -1;
      let worstFrac = 2;
      this.weapons.forEach((w, i) => {
        if (i === this.weaponIdx || w.max <= 0) return;
        const f = w.dur / w.max;
        if (f < worstFrac) {
          worstFrac = f;
          worst = i;
        }
      });
      if (worst >= 0) this.weapons.splice(worst, 1);
      else this.weapons.splice(1, 1);
      if (this.weaponIdx >= this.weapons.length) this.weaponIdx = 0;
    }
    this.weapons.push({ id, dur: def.dur, max: def.dur });
    this.weaponIdx = this.weapons.length - 1;
    return true;
  }

  cycleWeapon(dir: number) {
    const n = this.weapons.length;
    if (n <= 1) return;
    this.weaponIdx = (this.weaponIdx + dir + n) % n;
    audio.play("click");
  }

  // ── メイン更新 ──
  update(dt: number, inp: InputLike, camYaw: number, enemies: Enemy[]) {
    if (this.dead) return;
    this.invuln = Math.max(0, this.invuln - dt);
    this.climbingTimer = Math.max(0, this.climbingTimer - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    const ground = this.world.groundY(this.pos.x, this.pos.z, this.pos.y);
    const waterTop = 0;

    // 入力
    let ix = 0;
    let iz = 0;
    if (inp.down("KeyW")) iz -= 1;
    if (inp.down("KeyS")) iz += 1;
    if (inp.down("KeyA")) ix -= 1;
    if (inp.down("KeyD")) ix += 1;
    const moving = ix !== 0 || iz !== 0;
    this.sprinting = inp.down("ShiftLeft") || inp.down("ShiftRight");

    // カメラ基準の移動方向
    const sin = Math.sin(camYaw);
    const cos = Math.cos(camYaw);
    let dx = ix * cos - iz * sin;
    let dz = ix * sin + iz * cos;
    const dl = Math.hypot(dx, dz);
    if (dl > 0) {
      dx /= dl;
      dz /= dl;
      this.yaw = Math.atan2(dx, dz);
    }

    // 攻撃（マウス左＝クリック、J＝キーボード）
    if (inp.clicked(0) || inp.edge("KeyJ")) this.startAttack();
    if (inp.edge("KeyQ")) this.cycleWeapon(-1);
    if (inp.wheel > 30) {
      this.cycleWeapon(1);
      inp.wheel = 0;
    } else if (inp.wheel < -30) {
      this.cycleWeapon(-1);
      inp.wheel = 0;
    }
    if (inp.edge("Space")) this.jumpBuffer = 0.15;
    if (inp.edge("KeyF")) this.hooks.tip("長押しで滑空、水泳はスタミナを消費");

    // 水状態
    this.inWater = this.pos.y < waterTop - 0.1 && ground < waterTop;
    this.swimming = this.inWater && this.pos.y < waterTop - 0.5;

    // 着地判定（前フレームの落下）
    if (!this.onGround && this.vel.y < 0 && this.pos.y <= ground + 0.02) {
      this.onGround = true;
      if (this.landVel < -9) {
        audio.play("land");
        if (this.landVel < -16) this.damage(1);
      }
      this.vel.y = 0;
      this.pos.y = ground;
    }

    // 移動速度
    let speed = 4.6;
    if (this.sprinting && moving) speed = 7.6;
    if (this.gliding) speed = 8.2;
    if (this.swimming) speed = 3.6;
    if (this.climbing) speed = 2.7;
    if (this.atkTimer > 0) speed *= 0.35;
    speed *= this.def.speedMul;

    // 水泳
    if (this.swimming) {
      const want = (this.jumpBuffer > 0 ? 1 : 0) - (inp.down("ControlLeft") || inp.down("KeyC") ? 1 : 0);
      this.vel.x = dx * speed;
      this.vel.z = dz * speed;
      this.vel.y += (want * 5.5 - this.vel.y * 3.2) * dt;
      if (this.pos.y > waterTop - 0.35) {
        this.vel.y = Math.max(this.vel.y, 0);
        this.pos.y = waterTop - 0.35;
      }
      if (moving) this.useStamina(dt * 7);
      this.climbing = false;
      this.gliding = false;
    } else {
      // 接地／空中の水平移動
      const targetVX = dx * speed;
      const targetVZ = dz * speed;
      const accel = this.onGround ? 14 : 4.5;
      this.vel.x += (targetVX - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (targetVZ - this.vel.z) * Math.min(1, accel * dt);

      // 崖登り
      const wall = this.detectWall(dx, dz);
      if (this.pos.y > ground + 0.35 && wall && this.stamina > 0) {
        this.climbing = true;
        this.gliding = false;
        this.onGround = false;
        const up = this.jumpBuffer > 0 || inp.down("KeyW") ? 1 : 0;
        const dn = inp.down("KeyS") ? 1 : 0;
        // 接面方向に張り付く
        this.vel.x = wall.x * 2.2;
        this.vel.z = wall.z * 2.2;
        this.vel.y = (up - dn) * 2.7;
        this.useStamina(dt * (up > 0 || dn > 0 ? 15 : 6));
        if (this.stamina <= 0) {
          this.climbing = false;
          this.climbingTimer = 0.8;
        }
        if (this.jumpBuffer > 0 && this.climbingTimer <= 0) {
          // 崖から蹴り飛ばし
          this.jumpBuffer = 0;
          this.climbing = false;
          this.climbingTimer = 0.8;
          this.vel.x = -wall.x * 7 + dx * 3;
          this.vel.z = -wall.z * 7 + dz * 3;
          this.vel.y = JUMP_V * 0.85;
          audio.play("jump");
        }
      } else {
        if (this.climbing) this.climbingTimer = 0.8;
        this.climbing = false;

        // 滑空
        const holdGlide = inp.down("KeyF") && !this.onGround && this.vel.y < 2 && this.stamina > 0;
        this.gliding = holdGlide;
        if (this.gliding) {
          this.vel.y = Math.max(this.vel.y, -2.2);
          this.vel.y += (2.2 + Math.sin(performance.now() * 0.001) * 0.15 - this.vel.y * 2.4) * dt;
          this.useStamina(dt * 8);
          if (Math.random() < dt * 8) audio.play("glide");
        } else {
          this.vel.y -= GRAVITY * dt;
        }

        // ジャンプ
        if (this.jumpBuffer > 0 && (this.onGround || this.coyote > 0)) {
          this.jumpBuffer = 0;
          this.coyote = 0;
          this.vel.y = JUMP_V;
          this.onGround = false;
          audio.play("jump");
        }
      }

      // 上昇気流
      const ud = this.world.updraftAt(this.pos);
      if (ud > 0 && !this.gliding && this.pos.y < ground + 40) {
        this.vel.y = Math.max(this.vel.y, 7.5 * ud);
        if (Math.random() < dt * 6) audio.play("glide");
      }

      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;

      // 地面
      const g2 = this.world.groundY(this.pos.x, this.pos.z, this.pos.y);
      this.pos.y += this.vel.y * dt;

      const plat = this.world.platformAt(this.pos.x, this.pos.z);
      const floor = plat && plat.y > g2 ? plat.y : g2;
      if (this.pos.y <= floor) {
        if (!this.onGround && this.vel.y < -9) {
          audio.play("land");
          if (this.vel.y < -16) this.damage(1);
        }
        this.onGround = true;
        this.pos.y = floor;
        this.vel.y = 0;
        this.coyote = 0.12;
      } else {
        if (this.onGround) this.coyote = 0.12;
        this.onGround = false;
        this.coyote = Math.max(0, this.coyote - dt);
        this.landVel = this.vel.y;
      }

      // ジャンプのバッファ
      if (this.jumpBuffer > 0 && !this.onGround) this.coyote = Math.max(0, this.coyote - dt);
    }

    if (this.swimming) {
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.pos.y += this.vel.y * dt;
      const g2 = this.world.groundY(this.pos.x, this.pos.z, this.pos.y);
      if (this.pos.y < g2 + 0.4) {
        this.pos.y = g2 + 0.4;
        this.vel.y = Math.max(0, this.vel.y);
      }
    }

    // 世界の端
    const LIM = 500;
    this.pos.x = clamp(this.pos.x, -LIM, LIM);
    this.pos.z = clamp(this.pos.z, -LIM, LIM);

    // コリダー
    const hit = this.world.colliders.resolve(this.pos, 0.38, this.pos.y, 1.7);

    // 接地形の衝突音・足音
    if (this.onGround && moving) {
      this.stepTimer -= dt * speed;
      if (this.stepTimer <= 0) {
        this.stepTimer = 1.6;
        audio.play("step");
      }
    }
    void hit;

    // 攻撃の当たり判定
    this.updateAttack(dt, enemies);

    // スタミナ回復
    if (!this.swimming && !this.climbing && !this.gliding && this.sprinting === false) this.regenDelay = Math.max(0, this.regenDelay - dt);
    if (!this.swimming && !this.climbing && !this.gliding) {
      if (this.regenDelay <= 0) this.stamina = Math.min(this.staminaMax, this.stamina + dt * (this.onGround ? 26 : 14));
    }

    this.updateRig(dt, speed);
  }

  private useStamina(n: number) {
    this.stamina = Math.max(0, this.stamina - n);
    this.regenDelay = 0.7;
    if (this.stamina <= 0) {
      this.staminaLock = true;
      this.gliding = false;
      this.climbing = false;
    }
    if (this.stamina > 25) this.staminaLock = false;
  }

  /** 移動方向の壁（崖）を検出。法線は外向き */
  private detectWall(fx: number, fz: number): { x: number; z: number } | null {
    const r = 0.55;
    const probe = 0.4;
    const px = this.pos.x + fx * probe;
    const pz = this.pos.z + fz * probe;
    const hHere = this.world.groundY(this.pos.x, this.pos.z, this.pos.y);
    const hThere = this.world.groundY(px, pz, this.pos.y);
    if (hThere > hHere + 0.55) {
      // 壁の法線は（高い側 → 低い側）
      const nx = this.pos.x - px;
      const nz = this.pos.z - pz;
      const l = Math.hypot(nx, nz) || 1;
      return { x: nx / l, z: nz / l };
    }
    // コリダーの壁（木・塔）は登らない
    void r;
    return null;
  }

  private updateAttack(dt: number, enemies: Enemy[]) {
    if (this.atkTimer <= 0) return;
    const w = this.def;
    const total = w.durSec;
    this.atkTimer -= dt;
    const prog = 1 - this.atkTimer / total;
    // 1回目の無敵時間短縮（ヒットストップ感）
    if (prog > 0.3 && this.atkPhase === 0) this.atkPhase = 1;
    if (prog < 0.32 || prog > 0.8) return;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    for (const e of enemies) {
      if (e.dead || this.atkHitDone.has(e)) continue;
      const ex = e.pos.x - this.pos.x;
      const ez = e.pos.z - this.pos.z;
      const d = Math.hypot(ex, ez);
      if (d > w.range + e.radius) continue;
      const dot = (ex * fx + ez * fz) / (d || 1);
      if (dot < 0.25) continue;
      if (Math.abs(e.pos.y - this.pos.y) > 2.4) continue;
      this.atkHitDone.add(e);
      e.damage(w.dmg, { x: fx * w.knock, z: fz * w.knock }, this);
      audio.play(w.id === "fists" ? "hit" : "hitSword");
      this.atkTimer = Math.min(this.atkTimer, total * 0.45); // ヒット後スラッシュを速める
    }
  }

  private updateRig(dt: number, speed: number) {
    const r = this.rig;
    r.root.position.copy(this.pos);
    r.root.rotation.y = this.yaw;

    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    const runTarget = this.onGround && hSpeed > 0.6 ? Math.min(1, hSpeed / 7) : 0;
    this.runBlend += (runTarget - this.runBlend) * Math.min(1, dt * 10);
    const ph = this.animPhase ?? 0;
    const next = ph + dt * (4 + hSpeed * 1.4);
    this.animPhase = this.runBlend > 0.02 ? next : 0;
    const swing = Math.sin(this.animPhase * 2) * 0.7 * this.runBlend;

    if (this.gliding) {
      r.legL.rotation.x = 0.5;
      r.legR.rotation.x = 0.3;
      r.armL.rotation.x = -2.6;
      r.armR.rotation.x = -2.6;
      r.body.rotation.x = 0.55;
      r.glider.visible = true;
      r.glider.rotation.x = Math.sin(this.animPhase) * 0.05;
    } else if (this.swimming) {
      r.body.rotation.x = 1.25;
      r.armL.rotation.x = Math.sin(this.animPhase * 3) * 1.4 - 1.2;
      r.armR.rotation.x = Math.sin(this.animPhase * 3 + Math.PI) * 1.4 - 1.2;
      r.legL.rotation.x = Math.sin(this.animPhase * 3) * 0.5;
      r.legR.rotation.x = Math.sin(this.animPhase * 3 + Math.PI) * 0.5;
      r.glider.visible = false;
    } else if (this.climbing) {
      r.body.rotation.x = 0;
      r.armL.rotation.x = -2.4 + Math.sin(this.animPhase * 4) * 0.5;
      r.armR.rotation.x = -2.4 + Math.sin(this.animPhase * 4 + Math.PI) * 0.5;
      r.legL.rotation.x = Math.sin(this.animPhase * 4 + Math.PI) * 0.5;
      r.legR.rotation.x = Math.sin(this.animPhase * 4) * 0.5;
      r.glider.visible = false;
    } else if (this.atkTimer > 0) {
      const w = this.def;
      const prog = 1 - this.atkTimer / w.durSec;
      const a = prog < 0.35 ? -2.2 + prog * 2 : -1.5 + (prog - 0.35) * 4.6;
      r.armR.rotation.x = a;
      r.body.rotation.y = prog < 0.35 ? -0.5 : 0.7;
      r.armL.rotation.x = -0.4;
      r.legL.rotation.x = swing * 0.3;
      r.legR.rotation.x = -swing * 0.3;
      r.glider.visible = false;
      r.sword.visible = this.def.id !== "fists";
    } else {
      r.body.rotation.y = 0;
      r.body.rotation.x = this.onGround ? 0 : 0.15;
      r.armL.rotation.x = -swing;
      r.armR.rotation.x = swing;
      r.armL.rotation.z = 0.08;
      r.armR.rotation.z = -0.08;
      r.legL.rotation.x = swing;
      r.legR.rotation.x = -swing;
      r.glider.visible = false;
      r.sword.visible = this.def.id !== "fists";
    }

    // マフラーのなびき
    r.scarf.rotation.x = -0.3 - Math.min(1, hSpeed / 6) * 0.7 + Math.sin(performance.now() * 0.006) * 0.12;
    r.scarf.position.z = -0.2 - Math.min(1, hSpeed / 8) * 0.15;

    // 無敵時の点滅
    r.root.visible = this.invuln <= 0 || Math.floor(this.invuln * 20) % 2 === 0;
    void speed;
  }

  private animPhase?: number;

  /** リスポーン */
  respawn(sp: THREE.Vector3, yaw: number) {
    this.pos.copy(sp);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
    this.dead = false;
    this.hearts = Math.max(1, this.heartsMax);
    this.stamina = this.staminaMax;
    this.invuln = 1.5;
    this.climbing = false;
    this.gliding = false;
  }

  serialize() {
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z] as [number, number, number],
      yaw: this.yaw,
      hearts: this.hearts,
      heartsMax: this.heartsMax,
      staminaMax: this.staminaMax,
      arrows: this.arrows,
      rupees: this.rupees,
      apples: this.apples,
      weapons: this.weapons.map((w) => ({ ...w })),
      weaponIdx: this.weaponIdx,
    };
  }

  deserialize(d: ReturnType<Player["serialize"]>) {
    if (!d) return;
    if (Array.isArray(d.pos)) this.pos.set(d.pos[0], d.pos[1], d.pos[2]);
    this.yaw = d.yaw ?? this.yaw;
    this.hearts = d.hearts ?? this.hearts;
    this.heartsMax = d.heartsMax ?? this.heartsMax;
    this.staminaMax = d.staminaMax ?? this.staminaMax;
    this.stamina = this.staminaMax;
    this.arrows = d.arrows ?? this.arrows;
    this.rupees = d.rupees ?? 0;
    this.apples = d.apples ?? 0;
    if (Array.isArray(d.weapons) && d.weapons.length) {
      this.weapons = d.weapons.filter((w) => WEAPONS[w.id]);
      if (!this.weapons.length) this.weapons = [{ id: "fists", dur: -1, max: -1 }];
    }
    this.weaponIdx = Math.min(d.weaponIdx ?? 0, this.weapons.length - 1);
    this.dead = false;
  }
}

void smoothstep;
