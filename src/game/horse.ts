import * as THREE from 'three';
import { createHorse, type HorseRig } from './models';
import { heightAt, WATER_LEVEL } from './terrain';
import { clamp } from './noise';
import { audio } from './audio';
import type { Player } from './player';
import type { World } from './world';

export type HorseState = 'graze' | 'wander' | 'flee' | 'come' | 'ridden' | 'calm';

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/** 馬。調教済みは笛で呼べる。野生馬はそっと近づかないと逃げる */
export class Horse {
  rig: HorseRig;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  state: HorseState = 'graze';
  owned = false;
  readonly name: string;
  stamina = 100;
  maxStamina = 100;
  exhausted = false;
  /** ジャンプの高さ（地面からのオフセット） */
  jumpY = 0;
  jumpVel = 0;
  speed = 0;

  private home = new THREE.Vector2();
  private target = new THREE.Vector2();
  private timer = 2 + Math.random() * 3;
  private phase = Math.random() * 6;
  private graze = false;
  private world: World;
  private runPhase = 0;

  constructor(scene: THREE.Scene, world: World, x: number, z: number, name: string, owned: boolean, variant = 0) {
    this.world = world;
    this.name = name;
    this.owned = owned;
    this.rig = createHorse(variant);
    this.pos.set(x, heightAt(x, z), z);
    this.home.set(x, z);
    this.target.set(x, z);
    this.yaw = Math.random() * Math.PI * 2;
    scene.add(this.rig.root);
    this.syncVisual(0);
  }

  get groundY() {
    return heightAt(this.pos.x, this.pos.z);
  }

  /** 地面に沿って1歩進める。急な崖・水の中には入らない */
  stepMove(dx: number, dz: number): boolean {
    const nx = this.pos.x + dx;
    const nz = this.pos.z + dz;
    const h = heightAt(nx, nz);
    const dist = Math.hypot(dx, dz) || 1e-6;
    if (h < WATER_LEVEL - 0.2) return false;
    if (this.jumpY <= 0.05 && (h - this.groundY) / dist > 0.9) return false;
    this.pos.x = clamp(nx, -340, 340);
    this.pos.z = clamp(nz, -340, 340);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.world.colliders.resolve(this.pos, 0.85, this.pos.y);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    return true;
  }

  /** 騎乗開始 */
  mount() {
    this.state = 'ridden';
    this.owned = true;
    this.jumpY = 0;
    this.jumpVel = 0;
    audio.play('neigh');
  }

  /** 下馬 */
  dismount() {
    if (this.state === 'ridden') this.state = 'calm';
    this.timer = 3;
    this.jumpY = 0;
    this.jumpVel = 0;
  }

  /** 笛で呼ぶ */
  callTo(x: number, z: number) {
    if (this.state === 'ridden') return;
    this.target.set(x, z);
    this.state = 'come';
  }

  frighten() {
    if (this.state === 'ridden') return;
    this.state = 'flee';
    this.timer = 2.2;
    audio.play('neigh');
  }

  saveState() {
    return { x: this.pos.x, z: this.pos.z, yaw: this.yaw, owned: this.owned };
  }

  loadState(x: number, z: number, yaw: number, owned: boolean) {
    this.pos.set(x, heightAt(x, z), z);
    this.home.set(x, z);
    this.target.set(x, z);
    this.yaw = yaw;
    this.owned = owned;
    this.state = owned ? 'calm' : 'graze';
    this.jumpY = 0;
    this.jumpVel = 0;
  }

  update(dt: number, player: Player) {
    // スタミナ回復（騎乗中はPlayer側で管理）
    if (this.state !== 'ridden') {
      this.stamina = Math.min(this.maxStamina, this.stamina + 5 * dt);
      if (this.exhausted && this.stamina > 45) this.exhausted = false;
    }
    let moveSpeed = 0;
    const dxP = player.pos.x - this.pos.x;
    const dzP = player.pos.z - this.pos.z;
    const dP = Math.hypot(dxP, dzP);

    switch (this.state) {
      case 'ridden': {
        // 移動はPlayer側（騎乗処理）が行う。ここでは見た目だけ同期
        this.speed = Math.hypot(this.vel.x, this.vel.z);
        this.syncVisual(dt);
        return;
      }
      case 'flee': {
        this.timer -= dt;
        // プレイヤーから遠ざかる
        const fx = dP > 0.01 ? -dxP / dP : Math.sin(this.yaw);
        const fz = dP > 0.01 ? -dzP / dP : Math.cos(this.yaw);
        const want = Math.atan2(fx, fz);
        this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-6 * dt));
        moveSpeed = 7.6;
        if (this.timer <= 0 && dP > 18) this.state = 'calm';
        break;
      }
      case 'come': {
        const dx = this.target.x - this.pos.x;
        const dz = this.target.y - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 3.2) {
          this.state = 'calm';
          this.timer = 4;
          break;
        }
        const want = Math.atan2(dx, dz);
        this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-5 * dt));
        moveSpeed = d > 12 ? 8.5 : 5;
        break;
      }
      case 'wander': {
        const dx = this.target.x - this.pos.x;
        const dz = this.target.y - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1 || this.timer <= 0) {
          this.state = 'graze';
          this.timer = 2.5 + Math.random() * 4;
          break;
        }
        const want = Math.atan2(dx, dz);
        this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-4 * dt));
        moveSpeed = 1.4;
        break;
      }
      case 'calm':
      case 'graze': {
        this.timer -= dt;
        this.graze = this.state === 'graze';
        if (this.timer <= 0) {
          if (Math.random() < 0.55) this.state = 'graze';
          else {
            this.state = 'wander';
            const a = Math.random() * Math.PI * 2;
            const r = 3 + Math.random() * 9;
            this.target.set(this.home.x + Math.cos(a) * r, this.home.y + Math.sin(a) * r);
          }
          this.timer = 2.5 + Math.random() * 4;
        }
        // 野生馬：速く近づくと驚く
        if (!this.owned && !player.dead && player.state !== 'ride') {
          if (dP < 9 && player.speed > 5 && !player.crouching) this.frighten();
        }
        break;
      }
    }

    if (moveSpeed > 0) {
      const vx = Math.sin(this.yaw) * moveSpeed;
      const vz = Math.cos(this.yaw) * moveSpeed;
      this.stepMove(vx * dt, vz * dt);
      this.vel.set(vx, 0, vz);
    } else {
      this.vel.multiplyScalar(Math.exp(-6 * dt));
    }
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.syncVisual(dt);
  }

  private syncVisual(dt: number) {
    const r = this.rig;
    this.runPhase += this.speed * dt * 1.6;
    const amp = clamp(this.speed / 8, 0, 1) * 0.55;
    const ph = this.runPhase;
    r.legs[0].rotation.x = Math.sin(ph) * amp;
    r.legs[1].rotation.x = Math.sin(ph + 0.4) * amp;
    r.legs[2].rotation.x = -Math.sin(ph) * amp;
    r.legs[3].rotation.x = -Math.sin(ph + 0.4) * amp;
    if (this.state === 'ridden') {
      // ジャンプ中は脚を折る
      if (this.jumpY > 0.15) {
        r.legs[0].rotation.x = -0.7; r.legs[1].rotation.x = -0.7;
        r.legs[2].rotation.x = 0.5; r.legs[3].rotation.x = 0.5;
      }
      r.neck.rotation.x = -0.08 + Math.sin(ph * 0.5) * 0.05;
    } else if (this.graze && this.speed < 0.3) {
      r.neck.rotation.x = 0.85 + Math.sin(this.phase += dt * 0.8) * 0.08;
    } else {
      r.neck.rotation.x = -0.05 + Math.sin(ph) * 0.04 * amp;
      this.graze = false;
    }
    r.tail.rotation.z = Math.sin(this.phase * 1.3 + ph * 0.3) * 0.25;
    r.body.position.y = Math.abs(Math.sin(ph)) * 0.05 * amp;
    r.root.position.set(this.pos.x, this.pos.y + this.jumpY, this.pos.z);
    r.root.rotation.y = this.yaw;
  }
}
