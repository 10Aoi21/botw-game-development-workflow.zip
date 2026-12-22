import * as THREE from 'three';
import { createHero, type Rig } from './models';
import type { World, TowerInfo } from './world';
import type { GameState } from './state';
import type { Particles } from './fx';
import type { Input } from './input';
import { audio } from './audio';
import { heightAt, slopeAt, WATER_LEVEL, HALF } from './terrain';
import { clamp } from './noise';
import { WEAPONS, HAND_WEAPON_IDS, type WeaponId, type WeaponDef } from './weapons';
import { ARMORS, isArmorId } from './armor';
import type { Horse } from './horse';
import { arrowSystem } from './enemies';

export interface Target {
  pos: THREE.Vector3;
  alive: boolean;
  radius: number;
  aware?: boolean;
  hurt(dmg: number, from: THREE.Vector3, knock?: number): void;
}

export type PState = 'ground' | 'air' | 'glide' | 'climb' | 'tower' | 'swim' | 'ride' | 'dead';

interface Frame {
  dt: number;
  ix: number;
  iy: number;
  dirX: number;
  dirZ: number;
  hasInput: boolean;
  sprint: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  release: boolean;
  attack: boolean;
  guardHeld: boolean;
  aimHeld: boolean;
}

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const ease = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 2);

export class Player {
  rig: Rig;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  state: PState = 'air';
  stamina = 100;
  maxStamina = 100;
  exhausted = false;
  guarding = false;
  crouching = false;
  /** 上昇気流の中にいるか（HUD表示用） */
  inUpdraft = false;
  /** 騎乗中の馬 */
  horse: Horse | null = null;
  /** 弓を構えているか */
  aiming = false;
  attackT = 0;
  invuln = 0;
  shake = 0;
  hitStop = 0;
  speed = 0;
  weather = 0;
  focus = new THREE.Vector3();
  enemies: Target[] = [];
  /** ガード押下からの経過秒（-1 = 非保持）。0.3秒以内のガードでパリィ */
  guardT = -1;
  /** ジャンプ押下からの経過秒。直撃直前のジャンプで見切り回避 */
  jumpT = 99;
  /** 見切りの残り秒。攻撃が高速・2倍ダメージになる */
  flowT = 0;
  /** 直前の被弾結果（パリィ/通常ガード/見切り）。敵AIの反応に使う */
  lastGuard: 'block' | 'parry' | 'dodge' | null = null;

  private staminaDelay = 0;
  private attackDur = 0.42;
  private attackHit = false;
  private combo = -1;
  private comboTimer = 0;
  private hitFlash = 0;
  private blink = 0;
  private eatCd = 0;
  private tower: TowerInfo | null = null;
  private theta = 0;
  private phase = 0;
  private deadT = 0;
  private shieldBlend = 0;
  readonly slots: (WeaponId | null)[] = ['sword', null, null, null];
  private slotDur: number[] = [WEAPONS.sword.durab, 0, 0, 0];
  private slotIdx = 0;
  private drownT = 0;
  private crouchToggle = false;
  private backstabMsgT = 0;
  private airSpeed = 4.4;
  private t = 0;
  private visYaw = 0;
  private lean = 0;
  private climbGL = 0;
  private climbN = new THREE.Vector3(0, 1, 0);
  private trailGroup = new THREE.Group();
  private trails: THREE.Mesh[] = [];
  private trailT = 0;
  private world: World;
  private gs: GameState;
  private fx: Particles;

  constructor(scene: THREE.Scene, world: World, gs: GameState, fx: Particles) {
    this.world = world;
    this.gs = gs;
    this.fx = fx;
    this.rig = createHero();
    scene.add(this.rig.root);
    scene.add(this.trailGroup);
    const mk = (geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      m.visible = false;
      this.trailGroup.add(m);
      this.trails.push(m);
    };
    mk(new THREE.RingGeometry(0.9, 1.8, 28, 1, Math.PI * 0.5, Math.PI * 0.62));
    const flat = new THREE.RingGeometry(0.8, 1.9, 28, 1, Math.PI * 1.05, Math.PI * 0.9);
    mk(flat);
    mk(new THREE.RingGeometry(0.9, 2.1, 36, 1, 0, Math.PI * 2));
    this.respawn(true);
  }

  // ───────────── 基本 ─────────────
  respawn(initial = false) {
    const cp = this.gs.checkpoint;
    this.pos.set(cp.x, this.world.groundY(cp.x, cp.z, cp.y + 5), cp.z);
    this.vel.set(0, 0, 0);
    if (initial) this.yaw = this.world.spawnYaw;
    this.visYaw = this.yaw;
    this.state = 'ground';
    this.stamina = this.maxStamina;
    this.exhausted = false;
    this.attackT = 0;
    this.guarding = false;
    this.crouching = false;
    this.crouchToggle = false;
    this.horse = null;
    this.aiming = false;
    this.deadT = 0;
    this.invuln = 2;
    this.guardT = -1;
    this.jumpT = 99;
    this.flowT = 0;
    this.lastGuard = null;
    this.gs.hp = this.gs.maxHp;
    this.rig.glider.visible = false;
    this.rig.body.rotation.set(0, 0, 0);
    this.rig.body.position.set(0, 0, 0);
    this.updateWeaponVisual();
  }

  get dead() {
    return this.state === 'dead';
  }

  /** 被ダメージ時の画面フラッシュ量(0..1) */
  get hurtFx() {
    return Math.min(1, this.hitFlash * 3.2);
  }

  private die() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.deadT = 0;
    this.gs.hp = 0;
    this.rig.glider.visible = false;
    audio.play('die');
    this.gs.showBanner('力尽きた…', '最後のチェックポイントから再開します');
  }

  /** 環境ダメージ（寒さ・暑さ）。防具では軽減されない */
  envDamage(d: number) {
    if (this.state === 'dead') return;
    this.damageRaw(d);
    this.blink = Math.max(this.blink, 0.6);
  }

  private damageRaw(d: number) {
    this.gs.hp -= d;
    this.hitFlash = 0.3;
    this.shake = 0.5;
    audio.play('hurt');
    if (this.gs.hp <= 0) this.die();
  }

  /** 敵からの攻撃。ガード／パリィ／見切り成功ならfalse（lastGuardに結果を入れる） */
  hurt(dmg: number, from: THREE.Vector3): boolean {
    if (this.invuln > 0 || this.state === 'dead') {
      this.lastGuard = null;
      return false;
    }
    const dx = from.x - this.pos.x;
    const dz = from.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    if (this.guarding) {
      const dot = (Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz) / d;
      if (dot > 0.3) {
        // パリィ：ガード開始から0.3秒以内のタイミングで弾き返す
        if (this.guardT >= 0 && this.guardT <= 0.3) {
          this.lastGuard = 'parry';
          this.invuln = 0.4;
          this.hitStop = 0.14;
          this.shake = Math.max(this.shake, 0.4);
          audio.play('block');
          this.fx.burst(new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.55, this.pos.y + 1.2, this.pos.z + Math.cos(this.yaw) * 0.55), 20, 0xffe27a, 5, 0.2, 0.4);
          this.gs.toast('パリィ成功！ 敵が大きくひるんだ', 'good');
          this.gs.tip('parry', 'パリィ：攻撃が来る直前にガードを押すと弾き返せる。すぐ反撃しよう', 7);
          return false;
        }
        this.lastGuard = 'block';
        audio.play('block');
        this.invuln = 0.3;
        this.vel.x -= (dx / d) * 4;
        this.vel.z -= (dz / d) * 4;
        this.shake = 0.2;
        this.fx.burst(new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.5, this.pos.y + 1.2, this.pos.z + Math.cos(this.yaw) * 0.5), 12, 0xfff0a0, 4, 0.12, 0.3);
        return false;
      }
    }
    // 見切り回避：直撃直前のジャンプで時間を見切り、連撃チャンスへ
    if (this.jumpT < 0.28 && (this.state === 'ground' || this.state === 'air' || this.state === 'glide')) {
      this.lastGuard = 'dodge';
      this.invuln = 0.7;
      this.flowT = 2.4;
      this.hitStop = 0.5;
      this.shake = Math.max(this.shake, 0.3);
      audio.play('freeze');
      this.fx.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.2, this.pos.z), 24, 0x9fe8ff, 4, 0.18, 0.6, -0.5, 1);
      this.gs.toast('見切り！ 時間が止まった——連撃のチャンス！', 'good');
      this.gs.tip('flow', '見切り成功！ 数秒間、攻撃が高速・ダメージ2倍になる', 7);
      return false;
    }
    this.lastGuard = null;
    this.damageRaw(this.gs.mitigate(dmg));
    this.invuln = 1.0;
    if (this.state === 'ride') return true;
    this.blink = 1.0;
    if ((this.state as PState) === 'dead') return true;
    this.attackT = 0;
    this.vel.x = -(dx / d) * 7;
    this.vel.z = -(dz / d) * 7;
    if (this.state === 'ground' || this.state === 'climb' || this.state === 'tower' || this.state === 'glide') {
      this.vel.y = 4;
      this.state = 'air';
      this.rig.glider.visible = false;
    }
    return true;
  }

  get weaponId(): WeaponId {
    return this.slots[this.slotIdx] ?? 'fists';
  }
  get weapon(): WeaponDef {
    return WEAPONS[this.weaponId];
  }

  weaponInfo() {
    return {
      slot: this.slotIdx,
      name: this.weapon.name,
      dur: this.slots[this.slotIdx] ? this.slotDur[this.slotIdx] : -1,
      max: this.slots[this.slotIdx] ? this.weapon.durab : -1,
      slots: this.slots.map((id, i) => ({
        id,
        dur: id ? this.slotDur[i] : 0,
        max: id ? WEAPONS[id].durab : 0,
        name: id ? WEAPONS[id].name : '',
        dmg: id ? WEAPONS[id].dmg : 0,
        atk: id ? WEAPONS[id].dur : 0,
        range: id ? WEAPONS[id].range : 0,
      })),
    };
  }

  weaponSave() {
    return { slots: [...this.slots], idx: this.slotIdx, dur: [...this.slotDur] };
  }

  weaponLoad(data?: { slots: (string | null)[]; idx: number; dur: number[] }) {
    if (!data || !Array.isArray(data.slots)) return;
    for (let i = 0; i < this.slots.length; i++) {
      const id = data.slots[i];
      const valid = id && HAND_WEAPON_IDS.includes(id as WeaponId) ? (id as WeaponId) : null;
      this.slots[i] = valid;
      const max = valid ? WEAPONS[valid].durab : 0;
      const d = Array.isArray(data.dur) ? data.dur[i] : max;
      this.slotDur[i] = valid ? Math.max(1, Math.min(max, d ?? max)) : 0;
    }
    const want = data.idx >= 0 && data.idx < this.slots.length && this.slots[data.idx] ? data.idx : this.slots.findIndex((x) => x !== null);
    this.slotIdx = want >= 0 ? want : 0;
    this.updateWeaponVisual();
  }

  tryAddWeapon(id: WeaponId): boolean {
    const idx = this.slots.indexOf(null);
    if (idx < 0) return false;
    this.slots[idx] = id;
    this.slotDur[idx] = WEAPONS[id].durab;
    this.selectSlot(idx);
    return true;
  }

  selectSlot(i: number) {
    if (i < 0 || i >= this.slots.length || !this.slots[i]) return;
    if (this.slotIdx === i) return;
    this.slotIdx = i;
    this.updateWeaponVisual();
    audio.play('talk');
  }

  cycleWeapon() {
    for (let k = 1; k <= this.slots.length; k++) {
      const i = (this.slotIdx + k) % this.slots.length;
      if (this.slots[i]) {
        this.selectSlot(i);
        return;
      }
    }
  }

  /** 防具の見た目を装備に合わせる（色が変わる＋頭装備） */
  refreshArmorVisual() {
    const eq = this.gs.armorEquipped;
    const bodyId = eq.body;
    const legsId = eq.legs;
    const headId = eq.head;
    const jacket = this.rig.mats[1];
    const pants = this.rig.mats[3];
    const col = (id: string | null | undefined, fallback: string) => (id && isArmorId(id) ? ARMORS[id].color : fallback);
    if (jacket) jacket.color.set(col(bodyId, '#2a8c82'));
    if (pants) pants.color.set(col(legsId, '#5b4a3a'));
    this.rig.armorHat.visible = !!headId;
    if (headId) this.rig.armorHatMat.color.set(col(headId, '#c9a86a'));
  }

  private updateWeaponVisual() {
    const cur = this.weaponId;
    for (const id of HAND_WEAPON_IDS) {
      const g = this.rig.weapons[id];
      if (g) g.visible = id === cur;
    }
  }

  private consumeDurability() {
    const id = this.slots[this.slotIdx];
    if (!id) return;
    this.slotDur[this.slotIdx] -= 1;
    if (this.slotDur[this.slotIdx] <= 0) this.breakWeapon();
  }

  private breakWeapon() {
    const id = this.slots[this.slotIdx];
    if (!id) return;
    const name = WEAPONS[id].name;
    this.slots[this.slotIdx] = null;
    this.slotDur[this.slotIdx] = 0;
    this.gs.toast(`${name}が壊れた！`, 'warn');
    audio.play('block');
    this.shake = 0.3;
    this.fx.burst(
      new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.6, this.pos.y + 1.3, this.pos.z + Math.cos(this.yaw) * 0.6),
      18, 0xdfe8ee, 3.2, 0.16, 0.7, 7
    );
    const next = this.slots.findIndex((s) => s !== null);
    this.slotIdx = next >= 0 ? next : 0;
    this.updateWeaponVisual();
  }

  private canClimb() {
    return this.stamina > 6 && !this.exhausted;
  }

  private useStamina(a: number) {
    this.stamina = Math.max(0, this.stamina - a);
    this.staminaDelay = 0.9;
    if (this.stamina <= 0) this.exhausted = true;
  }

  // ───────────── 更新 ─────────────
  update(dt: number, inp: Input, camYaw: number) {
    this.t += dt;
    const gs = this.gs;
    const sb = gs.buffs.stamina;
    this.maxStamina = 100 + (sb ? 25 * sb.level : 0);
    if (this.stamina > this.maxStamina) this.stamina = this.maxStamina;
    this.shake = Math.max(0, this.shake - dt * 1.5);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.blink = Math.max(0, this.blink - dt);
    this.eatCd = Math.max(0, this.eatCd - dt);
    this.flowT = Math.max(0, this.flowT - dt);
    this.comboTimer -= dt;

    const lock = !!gs.dialogue || this.state === 'dead';
    let ix = lock ? 0 : (inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0) + (inp.padX ?? 0) + (inp.touchX ?? 0);
    let iy = lock ? 0 : (inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0) - (inp.padY ?? 0) - (inp.touchY ?? 0);
    ix = clamp(ix, -1, 1);
    iy = clamp(iy, -1, 1);
    // しゃがみ：Cキーで切替（地上のみ）／Ctrl長押し
    if (!lock && this.state === 'ground' && inp.edge('KeyC')) this.crouchToggle = !this.crouchToggle;
    const ctrlCrouch = inp.down('ControlLeft') || inp.down('ControlRight');
    this.crouching = (this.crouchToggle || ctrlCrouch) && this.state === 'ground';
    if (this.crouching && this.attackT > 0) { /* 攻撃中も姿勢維持 */ }
    const hasInput = ix !== 0 || iy !== 0;
    this.backstabMsgT = Math.max(0, this.backstabMsgT - dt);
    const len = Math.hypot(ix, iy);
    if (len > 0) {
      ix /= len;
      iy /= len;
    }
    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw);
    const rz = -Math.sin(camYaw);
    const f: Frame = {
      dt,
      ix,
      iy,
      dirX: fx * iy + rx * ix,
      dirZ: fz * iy + rz * ix,
      hasInput,
      sprint: !lock && (inp.down('ShiftLeft') || inp.down('ShiftRight')),
      jumpPressed: !lock && inp.edge('Space'),
      jumpHeld: !lock && inp.down('Space'),
      release: !lock && inp.edge('KeyC'),
      attack: !lock && (inp.clicked(0) || inp.edge('KeyJ')),
      guardHeld: !lock && (inp.btn(2) || inp.down('KeyF')),
      aimHeld: !lock && inp.down('KeyT'),
    };

    // パリィ／見切りのタイミング計測
    if (f.guardHeld) {
      if (this.guardT < 0) this.guardT = 0;
      else this.guardT += dt;
    } else this.guardT = -1;
    if (f.jumpPressed) this.jumpT = 0;
    else this.jumpT += dt;

    if (!lock && inp.edge('KeyR')) this.eat();
    if (!lock && inp.edge('KeyQ')) this.cycleWeapon();
    if (!lock) {
      if (inp.edge('Digit1')) this.selectSlot(0);
      if (inp.edge('Digit2')) this.selectSlot(1);
      if (inp.edge('Digit3')) this.selectSlot(2);
      if (inp.edge('Digit4')) this.selectSlot(3);
    }

    switch (this.state) {
      case 'ground':
        this.updateGround(f);
        break;
      case 'air':
        this.updateAir(f);
        break;
      case 'glide':
        this.updateGlide(f);
        break;
      case 'climb':
        this.updateClimb(f);
        break;
      case 'tower':
        this.updateTower(f);
        break;
      case 'swim':
        this.updateSwim(f);
        break;
      case 'ride':
        this.updateRide(f);
        break;
      case 'dead':
        this.deadT += dt;
        if (this.deadT > 4) this.respawn();
        break;
    }

    if (this.state !== 'dead') this.combat(f);
    this.regen(dt);

    this.pos.x = clamp(this.pos.x, -HALF + 6, HALF - 6);
    this.pos.z = clamp(this.pos.z, -HALF + 6, HALF - 6);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.animate(dt, f);
    const fy = this.state === 'swim' ? 1.3 : this.state === 'ride' ? 2.1 : this.state === 'dead' ? 0.6 : 1.5;
    this.focus.set(this.pos.x, this.pos.y + fy, this.pos.z);
  }

  private regen(dt: number) {
    if (this.state === 'climb' || this.state === 'tower' || this.state === 'swim' || this.state === 'ride' || this.state === 'dead') return;
    if (this.staminaDelay > 0) {
      this.staminaDelay -= dt;
      return;
    }
    this.stamina = Math.min(this.maxStamina, this.stamina + 30 * dt);
    if (this.exhausted && this.stamina >= this.maxStamina * 0.55) this.exhausted = false;
  }

  // ───────────── 地上 ─────────────
  private moveOk(nx: number, nz: number): boolean {
    const dist = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    if (dist < 1e-6) return true;
    const nh = this.world.groundY(nx, nz, this.pos.y);
    const rise = nh - this.pos.y;
    return !(rise > 0.12 && rise / dist > 1.19);
  }

  private updateGround(f: Frame) {
    const { dt } = f;
    this.inUpdraft = this.world.updraftAt(this.pos) > 0;
    const spb = this.gs.buffs.speed;
    const runMul = this.weapon.run * (spb ? 1 + 0.07 * spb.level : 1);
    let speed = this.guarding || this.aiming ? 2.2 : this.crouching ? 2.2 : this.attackT > 0 ? 1.6 : 4.6 * runMul;
    if (f.sprint && this.crouching) this.crouchToggle = false;
    if (!this.crouching && f.sprint && f.hasInput && !this.exhausted && !this.guarding && this.attackT <= 0 && this.stamina > 0) {
      speed = 8.8 * runMul;
      this.useStamina(13 * dt);
      if (Math.random() < dt * 14) this.fx.emit(this.pos.x, this.pos.y + 0.1, this.pos.z, (Math.random() - 0.5) * 0.6, 0.5, (Math.random() - 0.5) * 0.6, 0xcbb98a, 0.22, 0.5);
    }
    const k = 1 - Math.exp(-14 * dt);
    this.vel.x += (f.dirX * speed - this.vel.x) * k;
    this.vel.z += (f.dirZ * speed - this.vel.z) * k;
    this.vel.y = 0;

    if (f.hasInput && this.attackT <= 0 && !this.guarding) {
      const target = Math.atan2(f.dirX, f.dirZ);
      this.yaw += wrap(target - this.yaw) * (1 - Math.exp(-16 * dt));
    }

    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;
    if (Math.hypot(this.vel.x, this.vel.z) > 0.01) {
      if (this.moveOk(nx, nz)) {
        this.pos.x = nx;
        this.pos.z = nz;
      } else if (f.hasInput && !this.crouching && this.canClimb() && !this.guarding && this.attackT <= 0 && this.world.groundY(nx, nz, this.pos.y) === heightAt(nx, nz)) {
        this.pos.x = nx;
        this.pos.z = nz;
        this.pos.y = heightAt(nx, nz);
        this.startClimb();
        return;
      } else if (this.moveOk(nx, this.pos.z)) {
        this.pos.x = nx;
        this.vel.z = 0;
      } else if (this.moveOk(this.pos.x, nz)) {
        this.pos.z = nz;
        this.vel.x = 0;
      } else {
        this.vel.x = 0;
        this.vel.z = 0;
      }
    }

    const hit = this.world.colliders.resolve(this.pos, 0.4, this.pos.y);
    if (hit && hit.kind === 'tower' && f.hasInput && this.canClimb()) {
      const tdx = hit.x - this.pos.x;
      const tdz = hit.z - this.pos.z;
      const td = Math.hypot(tdx, tdz) || 1;
      if ((f.dirX * tdx + f.dirZ * tdz) / td > 0.45) {
        this.startTower(hit.x, hit.z);
        return;
      }
    }

    const g = this.world.groundY(this.pos.x, this.pos.z, this.pos.y);
    const terr = heightAt(this.pos.x, this.pos.z);
    if (terr < WATER_LEVEL - 1.0 && g === terr) {
      this.enterSwim();
      return;
    }
    const drop = this.pos.y - g;
    if (drop > 0.5 + Math.hypot(this.vel.x, this.vel.z) * dt * 1.3) {
      this.state = 'air';
      this.airSpeed = Math.max(4.6, Math.hypot(this.vel.x, this.vel.z));
    } else {
      this.pos.y = g;
    }

    if (f.jumpPressed && this.state === 'ground' && !this.guarding) {
      this.vel.y = this.world.updraftAt(this.pos) > 0 ? 15 : 9.6;
      this.crouchToggle = false;
      this.state = 'air';
      this.airSpeed = Math.max(4.6, Math.hypot(this.vel.x, this.vel.z));
      audio.play('jump');
    }
  }

  // ───────────── 空中 ─────────────
  private updateAir(f: Frame) {
    const { dt } = f;
    const prevY = this.pos.y;
    const grav = this.aiming ? 7 : 24;
    this.vel.y = Math.max(this.vel.y - grav * dt, this.aiming ? -7 : -48);
    const liftA = this.world.updraftAt(this.pos);
    this.inUpdraft = liftA > 0;
    if (liftA > 0) this.vel.y = Math.max(this.vel.y, 10.5);
    const k = 1 - Math.exp(-4 * dt);
    this.vel.x += (f.dirX * this.airSpeed - this.vel.x) * k;
    this.vel.z += (f.dirZ * this.airSpeed - this.vel.z) * k;
    if (f.hasInput && this.attackT <= 0) this.yaw += wrap(Math.atan2(f.dirX, f.dirZ) - this.yaw) * (1 - Math.exp(-10 * dt));
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;
    if (this.towerCheck(f)) return;
    if (f.jumpPressed && this.vel.y < 3 && this.pos.y - heightAt(this.pos.x, this.pos.z) > 1.6) {
      this.openGlider();
      return;
    }
    this.contact(f, prevY);
  }

  private openGlider() {
    this.gs.flags.glided = true;
    this.state = 'glide';
    this.rig.glider.visible = true;
    this.attackT = 0;
    audio.play('glide');
  }

  private closeGlider() {
    this.rig.glider.visible = false;
    if (this.state === 'glide') this.state = 'air';
    this.airSpeed = Math.max(4.6, Math.hypot(this.vel.x, this.vel.z) * 0.8);
  }

  private updateGlide(f: Frame) {
    const { dt } = f;
    const prevY = this.pos.y;
    if (f.jumpPressed || f.release) {
      this.closeGlider();
      return;
    }
    if (f.hasInput) this.yaw += clamp(wrap(Math.atan2(f.dirX, f.dirZ) - this.yaw), -2.6 * dt, 2.6 * dt);
    const dive = f.sprint && !this.aiming;
    const sp = dive ? 15 : 10.5;
    const sink = this.aiming ? -0.7 : dive ? -7.5 : -2.4;
    const kx = 1 - Math.exp(-3 * dt);
    this.vel.x += (Math.sin(this.yaw) * sp - this.vel.x) * kx;
    this.vel.z += (Math.cos(this.yaw) * sp - this.vel.z) * kx;
    this.vel.y += (sink - this.vel.y) * (1 - Math.exp(-4 * dt));
    const liftG = this.world.updraftAt(this.pos);
    this.inUpdraft = liftG > 0;
    if (liftG > 0) this.vel.y = Math.max(this.vel.y, 9);
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;
    if (this.towerCheck(f)) return;
    if (this.contact(f, prevY)) this.rig.glider.visible = false;
    if (Math.random() < dt * 8) this.fx.emit(this.pos.x, this.pos.y + 1.9, this.pos.z, 0, 0, 0, 0xffffff, 0.12, 0.5);
  }

  /** 空中で塔に触れたら張り付く / 木や岩で押し戻す */
  private towerCheck(f: Frame): boolean {
    const hit = this.world.colliders.resolve(this.pos, 0.4, this.pos.y);
    if (hit && hit.kind === 'tower' && this.canClimb() && f.hasInput) {
      this.startTower(hit.x, hit.z);
      return true;
    }
    return false;
  }

  /** 着地・水・崖への張り付きを処理。状態が変わったらtrue */
  private contact(f: Frame, prevY: number): boolean {
    const g = this.world.groundY(this.pos.x, this.pos.z, prevY);
    const terr = heightAt(this.pos.x, this.pos.z);
    if (terr < WATER_LEVEL - 1.0 && g === terr && this.pos.y < WATER_LEVEL - 0.4) {
      this.enterSwim();
      return true;
    }
    if (this.pos.y > g) return false;
    if (g === terr) {
      const s = slopeAt(this.pos.x, this.pos.z);
      if (s.ny < 0.64) {
        if (f.hasInput && this.canClimb()) {
          this.pos.y = g;
          this.rig.glider.visible = false;
          this.startClimb();
          return true;
        }
        const gl = Math.hypot(s.gx, s.gz) || 1;
        this.vel.x = (-s.gx / gl) * 4.5;
        this.vel.z = (-s.gz / gl) * 4.5;
        this.vel.y = Math.max(this.vel.y * 0.2, -2);
        this.pos.y = g + 0.03;
        if (this.state === 'glide') this.closeGlider();
        return true;
      }
    }
    this.land(g);
    return true;
  }

  private land(g: number) {
    const vy = this.vel.y;
    if (vy < -26) {
      const dmg = Math.min(10, Math.ceil((-vy - 23) / 3));
      this.damageRaw(dmg);
      this.gs.toast('高いところから落ちた！', 'warn');
    }
    if (vy < -9) {
      audio.play('land');
      this.fx.burst(new THREE.Vector3(this.pos.x, g + 0.1, this.pos.z), 10, 0xcbb98a, 2, 0.3, 0.6);
    }
    this.pos.y = g;
    this.vel.y = 0;
    this.vel.x *= 0.5;
    this.vel.z *= 0.5;
    if (this.state !== 'dead') this.state = 'ground';
    this.rig.glider.visible = false;
  }

  // ───────────── 崖登り ─────────────
  private startClimb() {
    this.state = 'climb';
    this.vel.set(0, 0, 0);
    this.attackT = 0;
    this.guarding = false;
    this.rig.glider.visible = false;
  }

  private updateClimb(f: Frame) {
    const { dt } = f;
    const s = slopeAt(this.pos.x, this.pos.z);
    const gl = Math.hypot(s.gx, s.gz) || 1e-4;
    const ux = s.gx / gl;
    const uz = s.gz / gl;
    this.climbGL = gl;
    this.climbN.set(-s.gx, 1, -s.gz).normalize();
    this.yaw += wrap(Math.atan2(ux, uz) - this.yaw) * (1 - Math.exp(-14 * dt));

    if (s.ny > 0.78) {
      this.state = 'ground';
      this.pos.y = heightAt(this.pos.x, this.pos.z);
      return;
    }
    if (f.release) {
      this.state = 'air';
      this.airSpeed = 3;
      return;
    }
    if (f.jumpPressed) {
      this.useStamina(10);
      this.vel.set(-ux * 4.5, 7.5, -uz * 4.5);
      this.airSpeed = 4;
      this.state = 'air';
      audio.play('jump');
      return;
    }
    const moving = f.hasInput;
    const rainMul = 1 + this.weather * 1.3;
    this.useStamina((moving ? 6.5 : this.weather > 0.5 ? 1.5 : 0) * rainMul * dt);
    if (this.stamina <= 0) {
      this.state = 'air';
      this.vel.set(0, 0, 0);
      this.airSpeed = 0;
      this.gs.toast('スタミナ切れ！ 手が滑った', 'warn');
      return;
    }
    const sp = 2.7;
    const horiz = 1 / Math.sqrt(1 + gl * gl);
    const dx = ux * f.iy * sp * dt * horiz + -uz * f.ix * sp * dt;
    const dz = uz * f.iy * sp * dt * horiz + ux * f.ix * sp * dt;
    this.pos.x += dx;
    this.pos.z += dz;
    this.world.colliders.resolve(this.pos, 0.35, this.pos.y);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    if (moving) {
      this.phase += dt * 6;
      if (Math.random() < dt * 5) this.fx.emit(this.pos.x, this.pos.y + 0.3, this.pos.z, 0, -0.5, 0, 0xb5a78a, 0.12, 0.6, 3);
    }
  }

  // ───────────── 塔登り ─────────────
  private startTower(cx: number, cz: number) {
    const t = this.world.towers.find((q) => Math.abs(q.x - cx) < 0.01 && Math.abs(q.z - cz) < 0.01);
    if (!t) return;
    this.tower = t;
    this.theta = Math.atan2(this.pos.z - t.z, this.pos.x - t.x);
    this.state = 'tower';
    this.vel.set(0, 0, 0);
    this.attackT = 0;
    this.guarding = false;
    this.rig.glider.visible = false;
  }

  private updateTower(f: Frame) {
    const t = this.tower;
    if (!t) {
      this.state = 'air';
      return;
    }
    const { dt } = f;
    const R = t.R + 0.45;
    const out = new THREE.Vector3(Math.cos(this.theta), 0, Math.sin(this.theta));
    if (f.release) {
      this.vel.set(out.x * 2, 0, out.z * 2);
      this.airSpeed = 3;
      this.state = 'air';
      return;
    }
    if (f.jumpPressed) {
      this.useStamina(10);
      this.vel.set(out.x * 5, 7, out.z * 5);
      this.airSpeed = 5;
      this.state = 'air';
      audio.play('jump');
      return;
    }
    const rainMul = 1 + this.weather * 1.3;
    this.useStamina((f.hasInput ? 6.5 : this.weather > 0.5 ? 1.5 : 0) * rainMul * dt);
    if (this.stamina <= 0) {
      this.vel.set(out.x, 0, out.z);
      this.airSpeed = 0;
      this.state = 'air';
      this.gs.toast('スタミナ切れ！ 手が滑った', 'warn');
      return;
    }
    const sp = 3.0;
    this.pos.y += f.iy * sp * dt;
    this.theta -= (f.ix * sp * dt) / R;
    const ground = heightAt(t.x, t.z);
    this.yaw = Math.atan2(-Math.cos(this.theta), -Math.sin(this.theta));
    if (f.hasInput) this.phase += dt * 6;

    if (this.pos.y >= t.standY - 0.5 && f.iy > 0) {
      this.pos.set(t.x + Math.cos(this.theta) * 4.7, t.standY, t.z + Math.sin(this.theta) * 4.7);
      this.state = 'ground';
      this.vel.set(0, 0, 0);
      this.gs.toast('頂上に着いた！ E で起動', 'good');
      return;
    }
    if (this.pos.y <= ground + 0.05 && f.iy < 0) {
      this.pos.set(t.x + Math.cos(this.theta) * (R + 0.3), heightAt(t.x + Math.cos(this.theta) * (R + 0.3), t.z + Math.sin(this.theta) * (R + 0.3)), t.z + Math.sin(this.theta) * (R + 0.3));
      this.state = 'ground';
      return;
    }
    this.pos.x = t.x + Math.cos(this.theta) * R;
    this.pos.z = t.z + Math.sin(this.theta) * R;
  }

  // ───────────── 水泳 ─────────────
  private enterSwim() {
    if (this.state === 'swim') return;
    if (this.vel.y < -4 || this.state === 'air' || this.state === 'glide') {
      audio.play('splash');
      this.fx.burst(new THREE.Vector3(this.pos.x, WATER_LEVEL + 0.1, this.pos.z), 22, 0xdff4ff, 3.5, 0.22, 0.8, 8, 2);
    }
    this.state = 'swim';
    this.rig.glider.visible = false;
    this.pos.y = WATER_LEVEL - 1.0;
    this.vel.y = 0;
    this.attackT = 0;
    this.guarding = false;
    this.drownT = 0;
  }

  private updateSwim(f: Frame) {
    const { dt } = f;
    let speed = 3.0;
    if (this.stamina <= 0) speed = 1.5;
    else if (f.sprint && f.hasInput) {
      speed = 5.2;
      this.useStamina(9 * dt);
    }
    const k = 1 - Math.exp(-6 * dt);
    this.vel.x += (f.dirX * speed - this.vel.x) * k;
    this.vel.z += (f.dirZ * speed - this.vel.z) * k;
    if (f.hasInput) this.yaw += wrap(Math.atan2(f.dirX, f.dirZ) - this.yaw) * (1 - Math.exp(-8 * dt));
    this.pos.y += (WATER_LEVEL - 1.0 - this.pos.y) * (1 - Math.exp(-8 * dt));
    if (this.stamina <= 0) {
      this.drownT += dt;
      if (this.drownT > 1.3) {
        this.drownT = 0;
        this.damageRaw(1);
        this.gs.toast('溺れそうだ！ 岸へ！', 'warn');
      }
    }
    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;
    // 氷柱などの水面上の足場にはこのまま這い上がれる
    const pf = this.world.platformAt(nx, nz);
    if (pf && pf.y > WATER_LEVEL && this.pos.y < pf.y - 0.3) {
      this.pos.set(nx, pf.y, nz);
      this.state = 'ground';
      this.vel.set(0, 0, 0);
      audio.play('land');
      return;
    }
    const g = heightAt(nx, nz);
    if (g > WATER_LEVEL - 0.7) {
      const s = slopeAt(nx, nz);
      if (g > WATER_LEVEL + 0.8 && s.ny < 0.64) {
        if (f.hasInput && this.canClimb()) {
          this.pos.x = nx;
          this.pos.z = nz;
          this.pos.y = g;
          this.startClimb();
          return;
        }
        this.vel.x = 0;
        this.vel.z = 0;
      } else {
        this.pos.x = nx;
        this.pos.z = nz;
        this.pos.y = g;
        this.state = 'ground';
        return;
      }
    } else {
      this.pos.x = nx;
      this.pos.z = nz;
    }
    this.world.colliders.resolve(this.pos, 0.4, this.pos.y);
    if (f.jumpPressed) {
      this.vel.set(f.dirX * 3, 8, f.dirZ * 3);
      this.airSpeed = 3.5;
      this.state = 'air';
      audio.play('jump');
      return;
    }
    if (f.hasInput) {
      this.phase += dt * (f.sprint ? 9 : 6);
      if (Math.random() < dt * 10) this.fx.emit(this.pos.x, WATER_LEVEL + 0.05, this.pos.z, (Math.random() - 0.5), 0.8, (Math.random() - 0.5), 0xdff4ff, 0.18, 0.6, 3);
    }
  }

  // ───────────── 騎乗 ─────────────
  mountHorse(h: Horse) {
    this.horse = h;
    h.mount();
    this.state = 'ride';
    this.vel.set(0, 0, 0);
    this.crouchToggle = false;
    this.crouching = false;
    this.rig.glider.visible = false;
    this.yaw = h.yaw;
    this.gs.flags.rodeHorse = true;
  }

  dismountHorse() {
    const h = this.horse;
    if (!h) return;
    h.dismount();
    const rx = Math.cos(h.yaw);
    const rz = -Math.sin(h.yaw);
    this.pos.set(h.pos.x + rx * 1.7, 0, h.pos.z + rz * 1.7);
    this.pos.y = this.world.groundY(this.pos.x, this.pos.z, h.pos.y + 2);
    this.vel.set(0, 0, 0);
    this.yaw = h.yaw;
    this.horse = null;
    this.state = 'ground';
    this.invuln = Math.max(this.invuln, 0.5);
  }

  private updateRide(f: Frame) {
    const h = this.horse;
    if (!h) {
      this.state = 'ground';
      return;
    }
    const { dt } = f;
    this.inUpdraft = f.aimHeld ? this.inUpdraft : this.world.updraftAt(this.pos) > 0;
    // ジャンプ物理
    if (h.jumpY > 0 || h.jumpVel > 0) {
      h.jumpY += h.jumpVel * dt;
      h.jumpVel -= 22 * dt;
      if (h.jumpY <= 0) {
        h.jumpY = 0;
        h.jumpVel = 0;
        audio.play('land');
        this.fx.burst(new THREE.Vector3(h.pos.x, h.pos.y + 0.1, h.pos.z), 8, 0xcbb98a, 1.6, 0.14, 0.4);
      }
    }
    if (f.jumpPressed && h.jumpY <= 0) {
      h.jumpVel = 9.5;
      h.jumpY = 0.05;
      audio.play('jump');
    }
    // 旋回（速いほど曲がりにくい）
    const curSpeed = Math.hypot(h.vel.x, h.vel.z);
    if (f.hasInput) {
      const target = Math.atan2(f.dirX, f.dirZ);
      const rate = Math.max(0.85, 2.4 - curSpeed * 0.11);
      h.yaw += clamp(wrap(target - h.yaw), -rate * dt, rate * dt);
    }
    // 速度：ダッシュでギャロップ（馬スタミナ消費）
    let want = 0;
    if (f.hasInput) {
      want = f.sprint && !h.exhausted ? 13.2 : h.exhausted ? 5.5 : 7.2;
    }
    if (f.sprint && f.hasInput && !h.exhausted) {
      h.stamina = Math.max(0, h.stamina - 13 * dt);
      if (h.stamina <= 0) {
        h.exhausted = true;
        this.gs.toast('馬が疲れた！ しばらく歩かせて回復させよう', 'warn');
      }
    } else {
      h.stamina = Math.min(h.maxStamina, h.stamina + (curSpeed < 2 ? 10 : 4) * dt);
      if (h.exhausted && h.stamina > 45) h.exhausted = false;
    }
    this.stamina = h.stamina;
    this.maxStamina = 100;
    this.exhausted = h.exhausted;
    const tx = Math.sin(h.yaw) * want;
    const tz = Math.cos(h.yaw) * want;
    const k = 1 - Math.exp(-(want > curSpeed ? 1.6 : 3.2) * dt);
    h.vel.x += (tx - h.vel.x) * k;
    h.vel.z += (tz - h.vel.z) * k;
    const moved = h.stepMove(h.vel.x * dt, h.vel.z * dt);
    if (!moved) {
      h.vel.x *= 0.25;
      h.vel.z *= 0.25;
    }
    this.pos.set(h.pos.x, h.pos.y + h.jumpY + 1.42, h.pos.z);
    this.vel.set(h.vel.x, h.jumpVel, h.vel.z);
    this.yaw = h.yaw;
    if (f.hasInput && curSpeed > 4) this.phase += dt * curSpeed * 1.5;
  }

  // ───────────── 戦闘 ─────────────
  private combat(f: Frame) {
    const canAct = this.state === 'ground' || this.state === 'air' || this.state === 'ride';
    const aimWanted =
      !!this.gs.hasBow &&
      f.aimHeld &&
      (this.state === 'ground' || this.state === 'air' || this.state === 'glide' || this.state === 'ride');
    this.aiming = aimWanted && this.attackT <= 0;
    this.guarding = this.state === 'ground' && f.guardHeld && this.attackT <= 0 && !this.aiming;
    if (this.aiming && f.attack) {
      this.shootBow();
      return;
    }
    if (this.attackT > 0) {
      this.attackT -= f.dt;
      const p = 1 - this.attackT / this.attackDur;
      if (!this.attackHit && p >= 0.35) {
        this.attackHit = true;
        this.strike();
      }
    }
    if (this.trailT > 0) {
      this.trailT -= f.dt;
      for (const m of this.trails) {
        if (m.visible) (m.material as THREE.MeshBasicMaterial).opacity = clamp(this.trailT / 0.22, 0, 1) * 0.75;
      }
      if (this.trailT <= 0) this.trails.forEach((m) => (m.visible = false));
    }
    this.trailGroup.position.set(this.pos.x, this.pos.y + 1.15, this.pos.z);
    if (f.attack && canAct && this.attackT <= 0 && !this.guarding && !aimWanted) {
      this.combo = this.comboTimer > 0 ? (this.combo + 1) % 3 : 0;
      this.attackDur = this.weapon.dur * (this.combo === 2 ? 1.45 : 1) * (this.flowT > 0 ? 0.45 : 1);
      this.attackT = this.attackDur;
      this.attackHit = false;
      this.comboTimer = this.attackDur + 0.5;
      // 近くの敵に向く
      let best: Target | null = null;
      let bd = 4.2;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best) this.yaw = Math.atan2(best.pos.x - this.pos.x, best.pos.z - this.pos.z);
      else if (f.hasInput) this.yaw = Math.atan2(f.dirX, f.dirZ);
      audio.play('swing');
      this.trails.forEach((m, i) => (m.visible = i === this.combo));
      const tm = this.trails[this.combo];
      tm.rotation.order = 'YXZ';
      if (this.combo === 0) tm.rotation.set(0, this.yaw + Math.PI / 2, 0);
      else tm.rotation.set(-Math.PI / 2, this.yaw, 0);
      this.trailT = 0.22;
      (tm.material as THREE.MeshBasicMaterial).opacity = 0.75;
    }
  }

  private shootBow() {
    const gs = this.gs;
    if (gs.arrows <= 0) {
      this.attackT = 0.45;
      this.attackDur = 0.45;
      this.attackHit = true;
      if (this.comboTimer <= 0) {
        this.comboTimer = 2;
        gs.toast('矢がない！ ミナの店で矢を買える', 'warn');
      }
      audio.play('block');
      return;
    }
    gs.arrows--;
    this.attackT = 0.3;
    this.attackDur = 0.3;
    this.attackHit = true;
    this.comboTimer = 0.4;
    const from = new THREE.Vector3(
      this.pos.x + Math.sin(this.yaw) * 0.7,
      this.pos.y + 1.35,
      this.pos.z + Math.cos(this.yaw) * 0.7
    );
    const to = new THREE.Vector3(
      this.pos.x + Math.sin(this.yaw) * 46,
      this.pos.y + 1.3,
      this.pos.z + Math.cos(this.yaw) * 46
    );
    arrowSystem.inst?.fire(from, to, 40, 'player', 15);
    audio.play('swing');
    this.shake = Math.max(this.shake, 0.08);
  }

  private strike() {
    const w = this.weapon;
    const mult = this.combo === 2 ? 1.6 : this.combo === 1 ? 1.15 : 1;
    const atb = this.gs.buffs.attack;
    // 見切り中はダメージ2倍
    const flowMul = this.flowT > 0 ? 2 : 1;
    const dmg = Math.round(w.dmg * mult * flowMul * (atb ? 1 + 0.25 * atb.level : 1));
    const range = w.range + (this.combo === 2 ? 0.4 : 0);
    const minDot = 1 - w.arc * 2;
    let hit = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.pos.x - this.pos.x;
      const dz = e.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      if (this.combo !== 2) {
        const dot = (Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz) / (d || 1);
        if (dot < minDot) continue;
      }
      const unaware = e.aware === false;
      e.hurt(unaware ? dmg * 3 : dmg, this.pos, w.knock * (this.combo === 2 ? 1.5 : 1));
      if (unaware) {
        this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 1.4, e.pos.z), 20, 0xffd36a, 4, 0.2, 0.7, -1, 1.5);
        if (this.backstabMsgT <= 0) {
          this.backstabMsgT = 4;
          this.gs.toast('背後からの一撃！ ダメージ3倍！', 'good');
        }
      }
      hit = true;
    }
    if (hit) {
      this.hitStop = 0.06;
      this.shake = Math.max(this.shake, 0.22);
      audio.play('hit');
      this.consumeDurability();
    }
  }

  private eat() {
    const gs = this.gs;
    if (this.eatCd > 0 || (this.state !== 'ground' && this.state !== 'air')) return;
    const msg = gs.quickEat();
    if (msg === null) {
      gs.toast('食べ物を持っていない', 'warn');
      return;
    }
    if (msg.includes('満タン')) {
      gs.toast(msg, 'info');
      return;
    }
    this.eatCd = 0.7;
    audio.play('eat');
    gs.toast(msg, 'good');
    this.fx.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.7, this.pos.z), 10, 0xff8fa0, 1.5, 0.15, 0.8, -1, 1);
  }

  /** メニューからの「食べる」のあと呼ぶ演出 */
  eatEffect() {
    audio.play('eat');
    this.eatCd = 0.7;
    this.fx.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.7, this.pos.z), 12, 0xff8fa0, 1.5, 0.15, 0.8, -1, 1);
  }

  discardWeapon(i: number) {
    if (i < 0 || i >= this.slots.length || !this.slots[i]) return;
    const id = this.slots[i]!;
    this.slots[i] = null;
    this.slotDur[i] = 0;
    this.gs.toast(`${WEAPONS[id].name}を手放した`, 'info');
    if (this.slotIdx === i) {
      const next = this.slots.findIndex((x) => x !== null);
      this.slotIdx = next >= 0 ? next : 0;
    }
    this.updateWeaponVisual();
  }

  // ───────────── 見た目 ─────────────
  private animate(dt: number, f: Frame) {
    const r = this.rig;
    r.root.position.copy(this.pos);
    this.visYaw += wrap(this.yaw - this.visYaw) * (1 - Math.exp(-18 * dt));
    r.root.rotation.y = this.visYaw;
    r.body.position.set(0, 0, 0);
    r.body.rotation.set(0, 0, 0);
    r.legL.rotation.set(0, 0, 0);
    r.legR.rotation.set(0, 0, 0);
    r.armL.rotation.set(0, 0, 0);
    r.armR.rotation.set(0, 0, 0);
    r.head.rotation.set(0, 0, 0);

    const s = this.state;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    let guardTarget = 0;

    if (s === 'ground') {
      this.phase += sp * dt * 1.9;
      const amp = Math.min(1, sp / 5) * (sp > 6.5 ? 1.15 : 0.85);
      r.legL.rotation.x = Math.sin(this.phase) * amp;
      r.legR.rotation.x = -Math.sin(this.phase) * amp;
      r.armL.rotation.x = -Math.sin(this.phase) * amp * 0.8;
      r.armR.rotation.x = Math.sin(this.phase) * amp * 0.8;
      r.body.position.y = Math.abs(Math.sin(this.phase)) * 0.05 * amp + Math.sin(this.t * 2) * 0.006;
      const wantLean = sp > 6.5 ? 0.28 : sp > 1 ? 0.08 : 0;
      this.lean += (wantLean - this.lean) * (1 - Math.exp(-8 * dt));
      r.body.rotation.x = this.lean;
      if (this.guarding) {
        guardTarget = 1;
        r.armL.rotation.set(-1.35, 0, -0.4);
        r.armR.rotation.x = -0.5;
      }
      if (this.crouching) {
        r.body.position.y -= 0.34;
        r.body.rotation.x += 0.32;
        r.legL.rotation.x = -0.9;
        r.legR.rotation.x = 0.55;
        r.armL.rotation.x -= 0.4;
        r.armR.rotation.x -= 0.4;
      }
    } else if (s === 'air') {
      r.legL.rotation.x = -0.6;
      r.legR.rotation.x = 0.35;
      r.armL.rotation.z = 0.7;
      r.armR.rotation.z = -0.7;
      r.armL.rotation.x = -0.4;
      r.armR.rotation.x = -0.4;
      r.body.rotation.x = 0.08;
    } else if (s === 'glide') {
      r.armL.rotation.x = -2.95;
      r.armR.rotation.x = -2.95;
      r.armL.rotation.z = 0.15;
      r.armR.rotation.z = -0.15;
      r.legL.rotation.x = 0.15;
      r.legR.rotation.x = 0.15;
      r.body.rotation.x = 0.12 + (f.sprint ? 0.35 : 0);
      r.glider.rotation.z = clamp(wrap(Math.atan2(f.dirX, f.dirZ) - this.yaw), -1, 1) * -0.25 * (f.hasInput ? 1 : 0);
    } else if (s === 'climb' || s === 'tower') {
      const a = s === 'climb' ? Math.atan(1 / Math.max(this.climbGL, 0.01)) : 0;
      r.body.rotation.x = a;
      r.armL.rotation.x = -2.6 + Math.sin(this.phase) * 0.45;
      r.armR.rotation.x = -2.6 - Math.sin(this.phase) * 0.45;
      r.legL.rotation.x = -0.5 - Math.sin(this.phase) * 0.4;
      r.legR.rotation.x = -0.5 + Math.sin(this.phase) * 0.4;
      r.head.rotation.x = -0.4;
      if (s === 'climb') {
        r.root.position.x += this.climbN.x * 0.38;
        r.root.position.y += this.climbN.y * 0.38 - 0.05;
        r.root.position.z += this.climbN.z * 0.38;
      }
    } else if (s === 'ride') {
      const hs = this.horse ? Math.hypot(this.horse.vel.x, this.horse.vel.z) : 0;
      r.body.position.y = Math.abs(Math.sin(this.phase)) * 0.045 * Math.min(1, hs / 8);
      r.body.rotation.x = hs > 9 ? 0.16 : 0.06;
      r.legL.rotation.set(-0.55, 0, 0.5);
      r.legR.rotation.set(-0.55, 0, -0.5);
      r.armL.rotation.x = -0.9;
      r.armL.rotation.z = 0.35;
      if (this.attackT <= 0) r.armR.rotation.x = -0.35;
    } else if (s === 'swim') {
      const moving = sp > 0.5;
      r.body.rotation.x = moving ? 1.05 : 0.15;
      r.body.position.y = moving ? 0.55 : 0.1;
      r.armL.rotation.x = moving ? -2.4 + Math.sin(this.phase) * 1.1 : -0.3 + Math.sin(this.t * 2) * 0.2;
      r.armR.rotation.x = moving ? -2.4 - Math.sin(this.phase) * 1.1 : -0.3 - Math.sin(this.t * 2) * 0.2;
      r.legL.rotation.x = Math.sin(this.phase * 1.7) * 0.5;
      r.legR.rotation.x = -Math.sin(this.phase * 1.7) * 0.5;
      r.head.rotation.x = -0.6;
    } else if (s === 'dead') {
      r.body.rotation.x = -Math.min(1, this.deadT * 2.5) * 1.5;
      r.body.position.y = Math.min(1, this.deadT * 2.5) * 0.25;
    }

    // 攻撃モーション
    if (this.attackT > 0 && (s === 'ground' || s === 'air')) {
      const p = clamp(1 - this.attackT / this.attackDur, 0, 1);
      const e = ease(p);
      if (this.combo === 0) {
        r.armR.rotation.x = -2.75 + e * 2.4;
        r.body.rotation.x += 0.3 * e;
      } else if (this.combo === 1) {
        r.armR.rotation.x = -1.5;
        r.body.rotation.y = 1.1 - e * 2.3;
      } else {
        r.armR.rotation.x = -1.5;
        r.armL.rotation.x = -1.2;
        r.body.rotation.y = p * Math.PI * 2;
      }
    }

    this.shieldBlend += (guardTarget - this.shieldBlend) * (1 - Math.exp(-14 * dt));
    const sb = this.shieldBlend;
    r.shield.position.set(0.14 * sb, 1.15 + 0.05 * sb, -0.27 + 0.67 * sb);
    r.shield.rotation.set(-0.15 * (1 - sb), 0, 0);
    r.scarf.rotation.x = 0.25 + Math.min(0.9, sp * 0.09) + Math.sin(this.t * 9) * 0.07 * (0.3 + sp * 0.1);
    if (s !== 'glide') r.glider.rotation.z = 0;

    // 被弾フラッシュ
    const fl = this.hitFlash > 0 || (this.blink > 0.2 && s !== 'dead' && Math.floor(this.t * 14) % 2 === 0) ? 0.6 : 0;
    for (const m of r.mats) m.emissive.setRGB(fl, fl * 0.1, fl * 0.1);
  }
}
