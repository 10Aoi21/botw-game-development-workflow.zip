import * as THREE from 'three';
import { createKobold, type EnemyRig, type EnemyKind } from './models';
import type { World } from './world';
import type { Player, Target } from './player';
import type { Particles } from './fx';
import type { GameState } from './state';
import { heightAt, WATER_LEVEL } from './terrain';
import { audio } from './audio';
import { clamp } from './noise';

export type { EnemyKind };

type EState =
  | 'idle'
  | 'alert'
  | 'chase'
  | 'strafe'
  | 'windup'
  | 'strike'
  | 'recover'
  | 'stagger'
  | 'dodge'
  | 'aim'
  | 'retreat'
  | 'dying';

interface Stats {
  name: string;
  hp: number;
  speed: number;
  dmg: number;
  aggro: number;
  windup: number;
  reach: number;
  radius: number;
  poise: number;
}

export const ENEMY_STATS: Record<EnemyKind, Stats> = {
  grunt: { name: 'コボルド', hp: 55, speed: 4.5, dmg: 3, aggro: 22, windup: 0.6, reach: 2.4, radius: 0.5, poise: 30 },
  archer: { name: 'コボルド弓兵', hp: 38, speed: 4.0, dmg: 2, aggro: 32, windup: 0.9, reach: 2.2, radius: 0.5, poise: 18 },
  brute: { name: 'ブルート', hp: 150, speed: 3.1, dmg: 6, aggro: 22, windup: 1.0, reach: 3.3, radius: 0.85, poise: 90 },
  boss: { name: '星喰いの荒神ヴェルドラ', hp: 650, speed: 3.6, dmg: 8, aggro: 70, windup: 1.05, reach: 5.2, radius: 1.7, poise: 160 },
};

let alertTex: THREE.Texture | null = null;
function getAlertTex() {
  if (!alertTex) {
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 64;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#ff3b2f';
    c.beginPath();
    c.arc(32, 32, 28, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold 44px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('!', 32, 35);
    alertTex = new THREE.CanvasTexture(cv);
    alertTex.colorSpace = THREE.SRGBColorSpace;
  }
  return alertTex;
}

// ───────────── 矢 ─────────────
interface ArrowObj {
  mesh: THREE.Group;
  vel: THREE.Vector3;
  life: number;
  owner: 'enemy' | 'player';
  dmg: number;
}

export class Arrows {
  list: ArrowObj[] = [];
  constructor(private scene: THREE.Scene, private fx: Particles) {}

  fire(from: THREE.Vector3, to: THREE.Vector3, speed = 24, owner: 'enemy' | 'player' = 'enemy', dmg = 2) {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.95, 5), new THREE.MeshBasicMaterial({ color: '#d9c9a0' }));
    shaft.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 5), new THREE.MeshBasicMaterial({ color: '#e8eef2' }));
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.52;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.01, 0.12), new THREE.MeshBasicMaterial({ color: '#b84a3a' }));
    tail.position.z = -0.42;
    g.add(shaft, head, tail);
    g.position.copy(from);
    const dir = to.clone().sub(from);
    const t = dir.length() / speed;
    dir.y += 0.5 * 5 * t * t;
    dir.normalize();
    g.lookAt(from.clone().add(dir));
    this.scene.add(g);
    this.list.push({ mesh: g, vel: dir.multiplyScalar(speed), life: 4, owner, dmg });
    if (this.list.length > 24) this.kill(0);
  }

  private kill(i: number) {
    const a = this.list[i];
    this.scene.remove(a.mesh);
    this.list.splice(i, 1);
  }

  clear() {
    while (this.list.length) this.kill(0);
  }

  update(dt: number, player: Player, enemies: Enemy[] = []) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      a.life -= dt;
      a.vel.y -= 5 * dt;
      a.mesh.position.addScaledVector(a.vel, dt);
      a.mesh.lookAt(a.mesh.position.clone().add(a.vel));
      const p = a.mesh.position;
      let remove = a.life <= 0;
      if (!remove && p.y < heightAt(p.x, p.z) + 0.05) {
        this.fx.burst(p, 5, 0xcbb98a, 1.5, 0.1, 0.3);
        remove = true;
      }
      if (!remove && a.owner === 'player') {
        for (const e of enemies) {
          if (!e.alive) continue;
          const dx = p.x - e.pos.x;
          const dz = p.z - e.pos.z;
          const rr = 0.75 + e.radius;
          if (dx * dx + dz * dz < rr * rr && Math.abs(p.y - (e.pos.y + 1.1 * e.baseScale)) < 1.5 * e.baseScale) {
            const from = p.clone().sub(a.vel.clone().multiplyScalar(0.2));
            e.hurt(a.dmg, from, 9);
            this.fx.burst(p, 10, 0xffd36a, 3, 0.16, 0.4);
            audio.play('hit');
            remove = true;
            break;
          }
        }
      } else if (!remove && !player.dead) {
        const dx = p.x - player.pos.x;
        const dz = p.z - player.pos.z;
        if (dx * dx + dz * dz < 0.45 && Math.abs(p.y - (player.pos.y + 1.0)) < 1.0) {
          const from = p.clone().sub(a.vel.clone().multiplyScalar(0.2));
          player.hurt(a.dmg, from);
          this.fx.burst(p, 8, 0xfff0a0, 2.5, 0.12, 0.3);
          remove = true;
        }
      }
      if (remove) this.kill(i);
    }
  }
}
export const arrowSystem: { inst: Arrows | null } = { inst: null };

// ───────────── 敵本体 ─────────────
export class Enemy implements Target {
  rig: EnemyRig;
  pos = new THREE.Vector3();
  home = new THREE.Vector2();
  hp: number;
  maxHp: number;
  alive = true;
  radius: number;
  yaw = Math.random() * 6.28;
  state: EState = 'idle';
  readonly kind: EnemyKind;
  readonly st: Stats;
  removed = false;
  /** 体力ゲージを出す残り時間 */
  showT = 0;
  /** 時間停止（スタミナルーン）残り秒 */
  frozenT = 0;
  /** 第2形態に移行済みか（ボス用） */
  phase2 = false;

  get isBig() {
    return this.kind === 'brute' || this.kind === 'boss';
  }
  get baseScale() {
    return this.kind === 'boss' ? 3.1 : this.kind === 'brute' ? 1.55 : 1;
  }
  get aware() {
    return this.state !== 'idle';
  }
  /** 時間停止にかける（ボスは短時間だけ止まる） */
  freeze(sec: number) {
    if (!this.alive) return;
    const dur = this.kind === 'boss' ? Math.min(sec, 0.8) : sec;
    this.frozenT = Math.max(this.frozenT, dur);
  }

  private timer = 0;
  private knock = new THREE.Vector3();
  private wanderT = Math.random() * 3;
  private wanderTo = new THREE.Vector2();
  private walking = false;
  private phase = Math.random() * 6;
  private flash = 0;
  private dyingT = 0;
  private alertT = 0;
  private didHit = false;
  private icon: THREE.Sprite;
  private cd = 1 + Math.random();
  private dodgeCd = 0;
  private dodgeT = 0;
  private dodgeVel = new THREE.Vector3();
  private strafeDir = Math.random() < 0.5 ? 1 : -1;
  private strafeT = 1 + Math.random() * 1.5;
  private committed = false;
  private comboLeft = 0;
  private poise: number;
  private aimed = false;

  constructor(
    private scene: THREE.Scene,
    private world: World,
    private gs: GameState,
    private fx: Particles,
    x: number,
    z: number,
    variant: number,
    kind: EnemyKind = 'grunt',
    hp?: number
  ) {
    this.kind = kind;
    this.st = ENEMY_STATS[kind];
    this.hp = hp ?? this.st.hp;
    this.maxHp = this.hp;
    this.radius = this.st.radius;
    this.poise = this.st.poise;
    this.rig = createKobold(variant, kind);
    this.pos.set(x, heightAt(x, z), z);
    this.home.set(x, z);
    this.wanderTo.set(x, z);
    scene.add(this.rig.root);
    this.icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: getAlertTex(), transparent: true, depthTest: false, fog: false }));
    this.icon.scale.set(0.7, 0.7, 1);
    this.icon.visible = false;
    this.icon.renderOrder = 20;
    scene.add(this.icon);
    this.rig.root.position.copy(this.pos);
  }

  get name() {
    return this.st.name;
  }

  get headPos() {
    return new THREE.Vector3(this.pos.x, this.pos.y + 2.25 * this.baseScale, this.pos.z);
  }

  hurt(dmg: number, from: THREE.Vector3, knock = 6) {
    if (!this.alive) return;
    // 凍結中はダメージ1.5倍（時間停止のご褒美）
    if (this.frozenT > 0) dmg = Math.round(dmg * 1.5);
    this.hp -= dmg;
    this.flash = 0.18;
    this.showT = 6;
    const dx = this.pos.x - from.x;
    const dz = this.pos.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    const kmul = this.isBig ? 0.3 : 1;
    this.knock.set((dx / d) * knock * kmul, 0, (dz / d) * knock * kmul);
    this.fx.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.1, this.pos.z), 14, 0xfff0a0, 4.5, 0.16, 0.35);
    if (this.hp <= 0) {
      this.die();
      return;
    }
    this.poise -= dmg;
    const heavy = knock >= 12;
    if (this.state === 'idle') {
      this.noticePlayer(true);
    }
    if (this.frozenT > 0) return;
    if (this.poise <= 0 || heavy || !this.isBig) {
      if (this.poise <= 0) this.poise = this.st.poise;
      if (this.isBig && !(heavy || this.poise === this.st.poise)) return;
      this.state = 'stagger';
      this.timer = this.kind === 'brute' ? 0.9 : 0.42;
      this.didHit = false;
      this.committed = false;
    }
  }

  private die() {
    this.alive = false;
    this.state = 'dying';
    this.dyingT = 0;
    this.icon.visible = false;
    audio.play('enemyDie');
    if (this.kind === 'boss') {
      // ボス撃破はGame側で報酬・バナーを出す
      const p = new THREE.Vector3(this.pos.x, this.pos.y + 3, this.pos.z);
      this.fx.burst(p, 80, 0xffd36a, 7, 0.4, 1.6, -1, 3);
      this.fx.burst(p, 40, 0x9ff4ff, 5, 0.3, 1.2, -1, 2);
      this.world.spawnPickup('rupee', this.pos.x + 2, this.pos.z, 20);
      this.world.spawnPickup('rupee', this.pos.x - 2, this.pos.z + 1, 20);
      this.world.spawnPickup('meat', this.pos.x, this.pos.z + 2);
      return;
    }
    this.gs.kills++;
    this.gs.toast(`${this.st.name}を倒した (${this.gs.kills}/${this.gs.totalEnemies})`, 'info');
    const p = new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z);
    this.fx.burst(p, 26, 0x8a6fb3, 3.5, 0.5, 0.9, -0.5, 1.2);
    this.fx.burst(p, 12, 0xffffff, 2.5, 0.25, 0.6, 0, 1);
    const r = Math.random();
    if (this.kind === 'archer') {
      if (Math.random() < 0.65) this.world.spawnPickup('arrow', this.pos.x + 0.8, this.pos.z + 0.4, 3);
      else if (!this.gs.hasBow) this.world.spawnPickup('bow', this.pos.x + 0.8, this.pos.z + 0.4);
      else this.world.spawnPickup('arrow', this.pos.x + 0.8, this.pos.z + 0.4, 5);
    }
    const big = this.kind === 'brute';
    if (r < (big ? 0.9 : 0.4)) this.world.spawnPickup('meat', this.pos.x + 0.6, this.pos.z + 0.3);
    else if (r < 0.55) this.world.spawnPickup('mushroom', this.pos.x - 0.6, this.pos.z + 0.3);
    else if (r < 0.68) this.world.spawnWeapon(this.kind === 'brute' ? 'greatsword' : 'club', this.pos.x + 0.7, this.pos.z + 0.5);
    this.world.spawnPickup('rupee', this.pos.x, this.pos.z - 0.6, big ? 20 : Math.random() < 0.5 ? 5 : 1);
  }

  remove() {
    this.removed = true;
    this.scene.remove(this.rig.root);
    this.scene.remove(this.icon);
  }

  saveState() {
    return { hp: this.hp, alive: this.alive, x: this.pos.x, z: this.pos.z, yaw: this.yaw };
  }

  loadState(st: { hp: number; alive: boolean; x: number; z: number; yaw: number }) {
    this.yaw = st.yaw;
    if (!st.alive) {
      this.alive = false;
      this.remove();
      return;
    }
    this.hp = Math.max(1, st.hp);
    this.pos.set(st.x, heightAt(st.x, st.z), st.z);
    this.home.set(st.x, st.z);
    this.wanderTo.set(st.x, st.z);
    this.state = 'idle';
    this.alertT = 0;
    this.knock.set(0, 0, 0);
    this.rig.root.scale.setScalar(this.baseScale);
    this.rig.root.position.copy(this.pos);
  }

  private face(tx: number, tz: number, rate: number, dt: number) {
    let a = Math.atan2(tx - this.pos.x, tz - this.pos.z) - this.yaw;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    this.yaw += a * (1 - Math.exp(-rate * dt));
  }

  private moveToward(tx: number, tz: number, speed: number, dt: number) {
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return;
    const step = Math.min(d, speed * dt);
    this.step((dx / d) * step, (dz / d) * step);
  }

  private step(sx: number, sz: number) {
    const nx = this.pos.x + sx;
    const nz = this.pos.z + sz;
    const h = heightAt(nx, nz);
    const dist = Math.hypot(sx, sz) || 1e-6;
    if (h < WATER_LEVEL - 0.3 || (h - this.pos.y) / dist > 1.0) return;
    this.pos.x = nx;
    this.pos.z = nz;
    this.world.colliders.resolve(this.pos, 0.45 * (this.kind === 'boss' ? 3.4 : this.kind === 'brute' ? 1.6 : 1), this.pos.y);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
  }

  /** プレイヤーに気づく。仲間にも伝える */
  private noticePlayer(chain: boolean, allies?: Enemy[]) {
    if (this.state !== 'idle') return;
    this.state = 'alert';
    this.timer = 0.4 + Math.random() * 0.25;
    this.alertT = 1.0;
    audio.play('alert');
    this.gs.tip('combat', '敵に気づかれた！ 左クリックで攻撃、右クリック/F でガード。ガードされると敵は怯むぞ', 9);
    if (chain && allies) {
      for (const a of allies) {
        if (a === this || !a.alive || a.state !== 'idle') continue;
        if (Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z) < 30) {
          a.state = 'alert';
          a.timer = 0.25 + Math.random() * 0.5;
          a.alertT = 0.9;
        }
      }
    }
  }

  private tokensFree(allies: Enemy[]) {
    let used = 0;
    for (const a of allies) {
      if (a === this || !a.alive) continue;
      if (a.state === 'windup' || a.state === 'strike') used += a.isBig ? 2 : 1;
    }
    return used < 2;
  }

  update(dt: number, player: Player, t: number, allies: Enemy[]) {
    const r = this.rig;
    if (this.state === 'dying') {
      this.dyingT += dt;
      const k = 1 - this.dyingT / 0.7;
      r.root.scale.setScalar(Math.max(0.001, k) * this.baseScale);
      r.root.rotation.y += dt * 8;
      if (this.dyingT >= 0.7 && !this.removed) this.remove();
      return;
    }
    // 時間停止中：止まって青く光る（ダメージは受け付ける）
    if (this.frozenT > 0) {
      this.frozenT -= dt;
      for (const m of r.mats) m.emissive.setRGB(0.15, 0.55, 0.85);
      this.icon.visible = false;
      return;
    }
    // ノックバック
    if (this.knock.lengthSq() > 0.01) {
      this.step(this.knock.x * dt, this.knock.z * dt);
      this.knock.multiplyScalar(Math.exp(-8 * dt));
    }
    this.cd -= dt;
    this.dodgeCd -= dt;
    this.showT = Math.max(0, this.showT - dt);

    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const pAlive = !player.dead;
    const near = pAlive && Math.abs(player.pos.y - this.pos.y) < 22;
    const st = this.st;
    let moving = false;
    let armAnim = 0;
    let armL = 0;
    let glow = 0;

    // 回避：プレイヤーが振り始めたら一定確率で下がる
    if (
      this.kind !== 'brute' &&
      this.dodgeCd <= 0 &&
      player.attackT > 0.05 &&
      d < 3.0 &&
      (this.state === 'chase' || this.state === 'strafe' || this.state === 'recover' || this.state === 'retreat') &&
      Math.random() < dt * 5
    ) {
      const side = Math.random() < 0.5 ? 1 : -1;
      const nx = -dx / (d || 1);
      const nz = -dz / (d || 1);
      this.dodgeVel.set(nx * 0.5 + -nz * side * 0.9, 0, nz * 0.5 + nx * side * 0.9).normalize().multiplyScalar(9);
      this.state = 'dodge';
      this.dodgeT = 0.24;
      this.dodgeCd = 2.2 + Math.random() * 1.5;
    }

    switch (this.state) {
      case 'idle': {
        this.wanderT -= dt;
        if (this.wanderT <= 0) {
          this.walking = !this.walking;
          this.wanderT = this.walking ? 2 + Math.random() * 2.5 : 1.5 + Math.random() * 3;
          if (this.walking) {
            const a = Math.random() * 6.28;
            const rr = Math.random() * 6;
            this.wanderTo.set(this.home.x + Math.cos(a) * rr, this.home.y + Math.sin(a) * rr);
          }
        }
        if (this.walking) {
          this.face(this.wanderTo.x, this.wanderTo.y, 6, dt);
          this.moveToward(this.wanderTo.x, this.wanderTo.y, 1.3, dt);
          moving = true;
        }
        // しゃがみ中は気づかれにくく、ダッシュ中は気づかれやすい
        const detectMul = player.crouching ? 0.42 : player.speed > 7 ? 1.25 : 1;
        if (near && d < st.aggro * detectMul) this.noticePlayer(true, allies);
        break;
      }
      case 'alert': {
        this.face(player.pos.x, player.pos.z, 12, dt);
        this.timer -= dt;
        armL = this.kind === 'archer' ? 0 : 0;
        if (this.timer <= 0) this.state = this.kind === 'archer' ? 'strafe' : 'chase';
        break;
      }
      case 'chase': {
        const home = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.y);
        if (!near || d > 50 || home > 70) {
          this.state = 'idle';
          this.walking = false;
          this.wanderT = 2;
          this.wanderTo.copy(this.home);
          break;
        }
        this.face(player.pos.x, player.pos.z, 10, dt);
        const sp = st.speed * (this.committed ? 1.3 : 1);
        if (d > st.reach - 0.3) {
          this.moveToward(player.pos.x, player.pos.z, sp, dt);
          moving = true;
        }
        if (d < st.reach && this.cd <= 0 && this.tokensFree(allies)) this.beginWindup();
        else if (!this.committed && d < 4.6 && !this.tokensFree(allies)) this.state = 'strafe';
        else if (!this.committed && d < 4.2 && this.cd > 0.6) this.state = 'strafe';
        break;
      }
      case 'strafe': {
        if (!near || d > 55) {
          this.state = 'idle';
          this.walking = false;
          break;
        }
        this.face(player.pos.x, player.pos.z, 10, dt);
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeDir = Math.random() < 0.65 ? this.strafeDir : -this.strafeDir;
          this.strafeT = 0.9 + Math.random() * 1.6;
        }
        if (this.kind === 'archer') {
          // 弓兵：距離を保って撃つ
          const want = 12;
          const nx = dx / (d || 1);
          const nz = dz / (d || 1);
          let vx = -nz * this.strafeDir * 2.4;
          let vz = nx * this.strafeDir * 2.4;
          if (d < want - 2) {
            vx -= nx * 3.4;
            vz -= nz * 3.4;
          } else if (d > want + 6) {
            vx += nx * 3.4;
            vz += nz * 3.4;
          }
          this.step(vx * dt, vz * dt);
          moving = true;
          if (d < 6) {
            this.state = 'retreat';
            this.timer = 0.7;
          } else if (this.cd <= 0 && d < st.aggro + 8) {
            this.state = 'aim';
            this.timer = st.windup;
            this.aimed = false;
          }
        } else {
          const nx = dx / (d || 1);
          const nz = dz / (d || 1);
          let vx = -nz * this.strafeDir * 2.7;
          let vz = nx * this.strafeDir * 2.7;
          if (d < 3.0) {
            vx -= nx * 2.2;
            vz -= nz * 2.2;
          } else if (d > 4.6) {
            vx += nx * 2.4;
            vz += nz * 2.4;
          }
          this.step(vx * dt, vz * dt);
          moving = true;
          if (this.cd <= 0 && this.tokensFree(allies)) {
            this.state = 'chase';
            this.committed = true;
          }
          if (d > 11) this.state = 'chase';
        }
        break;
      }
      case 'retreat': {
        this.timer -= dt;
        this.face(player.pos.x, player.pos.z, 8, dt);
        const nx = dx / (d || 1);
        const nz = dz / (d || 1);
        this.step((-nx * 4.6 - nz * this.strafeDir * 1.5) * dt, (-nz * 4.6 + nx * this.strafeDir * 1.5) * dt);
        moving = true;
        if (this.timer <= 0) this.state = 'strafe';
        break;
      }
      case 'aim': {
        this.face(player.pos.x, player.pos.z, 9, dt);
        this.timer -= dt;
        armL = -1.5;
        glow = 0.5 + Math.sin(t * 30) * 0.2;
        if (this.timer <= 0 && !this.aimed) {
          this.aimed = true;
          const from = new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.5, this.pos.y + 1.2, this.pos.z + Math.cos(this.yaw) * 0.5);
          const lead = d / 24;
          const to = new THREE.Vector3(player.pos.x + player.vel.x * lead * 0.7, player.pos.y + 1.0, player.pos.z + player.vel.z * lead * 0.7);
          arrowSystem.inst?.fire(from, to);
          audio.play('swing');
          this.cd = 1.8 + Math.random() * 1.4;
          this.state = 'recover';
          this.timer = 0.5;
        }
        break;
      }
      case 'windup': {
        this.face(player.pos.x, player.pos.z, this.kind === 'brute' ? 3 : 5, dt);
        this.timer -= dt;
        const total = this.comboLeft > 0 && this.comboLeft < 5 ? 0.3 : st.windup;
        armAnim = -2.7 * clamp(1 - this.timer / total, 0, 1);
        glow = 0.45 + Math.sin(t * 40) * 0.25;
        if (this.timer <= 0) {
          this.state = 'strike';
          this.timer = 0.22;
          this.didHit = false;
        }
        break;
      }
      case 'strike': {
        this.timer -= dt;
        armAnim = -2.7 + (1 - this.timer / 0.22) * 3.0;
        if (!this.didHit && this.timer < 0.14) {
          this.didHit = true;
          this.resolveStrike(player, d);
        }
        if (this.timer <= 0 && this.state === 'strike') {
          if (this.comboLeft > 0 && pAlive && d < st.reach + 0.8) {
            this.comboLeft--;
            this.state = 'windup';
            this.timer = 0.3;
            this.comboLeft = 0 + (this.comboLeft > 4 ? 0 : this.comboLeft);
          } else {
            this.state = 'recover';
            this.timer = this.kind === 'brute' ? 1.3 : 0.7;
            this.cd = (this.kind === 'brute' ? 2.2 : 1.1) + Math.random() * 1.2;
            this.committed = false;
          }
        }
        break;
      }
      case 'recover': {
        this.timer -= dt;
        armAnim = this.kind === 'archer' ? 0 : 0.3;
        armL = this.kind === 'archer' ? -0.5 : 0;
        if (this.timer <= 0) this.state = this.kind === 'archer' ? 'strafe' : Math.random() < 0.6 ? 'strafe' : 'chase';
        break;
      }
      case 'stagger': {
        this.timer -= dt;
        armAnim = -0.5;
        if (this.timer <= 0) {
          this.state = near ? (this.kind === 'archer' ? 'retreat' : 'strafe') : 'idle';
          this.timer = 0.5;
          this.cd = Math.min(this.cd, 0.6);
        }
        break;
      }
      case 'dodge': {
        this.dodgeT -= dt;
        this.step(this.dodgeVel.x * dt, this.dodgeVel.z * dt);
        this.face(player.pos.x, player.pos.z, 10, dt);
        moving = true;
        if (this.dodgeT <= 0) {
          // 回避後すぐ反撃のチャンス
          this.state = 'chase';
          this.committed = true;
          this.cd = Math.min(this.cd, 0.25);
        }
        break;
      }
    }

    // 見た目
    this.phase += dt * (moving ? 9 : 0);
    const amp = moving ? 0.8 : 0;
    r.legL.rotation.x = Math.sin(this.phase) * amp;
    r.legR.rotation.x = -Math.sin(this.phase) * amp;
    r.armL.rotation.x = armL !== 0 ? armL : -Math.sin(this.phase) * amp * 0.6;
    r.armR.rotation.x = armAnim !== 0 ? armAnim : Math.sin(this.phase) * amp * 0.6 + Math.sin(t * 2 + this.home.x) * 0.04;
    if (this.state === 'aim') r.armR.rotation.x = -1.2;
    r.body.position.y = Math.abs(Math.sin(this.phase)) * 0.06;
    r.body.rotation.x = this.state === 'stagger' ? -0.3 : this.state === 'windup' ? -0.2 : 0;
    r.root.position.copy(this.pos);
    r.root.rotation.y = this.yaw;

    this.flash = Math.max(0, this.flash - dt);
    const fl = this.flash > 0 ? 0.8 : 0;
    const gr = Math.max(fl, glow);
    for (const m of r.mats) m.emissive.setRGB(Math.max(fl, glow), fl * 0.9 + glow * 0.08, fl * 0.9);
    void gr;

    this.alertT = Math.max(0, this.alertT - dt);
    this.icon.visible = this.alertT > 0;
    this.icon.position.set(this.pos.x, this.pos.y + 2.5 * this.baseScale + 0.4, this.pos.z);
    if (this.state !== 'idle' && d < 40) this.showT = Math.max(this.showT, 0.5);
  }

  private beginWindup() {
    this.state = 'windup';
    this.timer = this.st.windup;
    this.didHit = false;
    this.committed = false;
    this.comboLeft = this.kind === 'grunt' && Math.random() < 0.5 ? 1 : 0;
  }

  private resolveStrike(player: Player, d: number) {
    const st = this.st;
    if (player.dead) return;
    let hit = false;
    if (this.isBig) {
      // 叩きつけ：周囲に衝撃
      const p = new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 1.8, this.pos.y + 0.2, this.pos.z + Math.cos(this.yaw) * 1.8);
      this.fx.burst(p, 26, 0xcbb98a, 5, 0.4, 0.8, 4, 1);
      audio.play('land');
      const sx = player.pos.x - p.x;
      const sz = player.pos.z - p.z;
      if (Math.hypot(sx, sz) < (this.kind === 'boss' ? 5.2 : 3.2)) hit = true;
    } else if (d < st.reach + 0.7) {
      const dot = (Math.sin(this.yaw) * (player.pos.x - this.pos.x) + Math.cos(this.yaw) * (player.pos.z - this.pos.z)) / (d || 1);
      if (dot > 0.15) hit = true;
    }
    audio.play('swing');
    if (!hit) return;
    const landed = player.hurt(st.dmg, this.pos);
    if (!landed) {
      if (player.lastGuard === 'dodge') return; // 見切り：かわしただけ（怯ませない）
      if (player.lastGuard === 'parry') {
        // パリィ成功 → 大きく怯んでカウンターのチャンス
        this.state = 'stagger';
        this.timer = 2.0;
        this.comboLeft = 0;
        this.committed = false;
        const px = (this.pos.x - player.pos.x) / (d || 1);
        const pz = (this.pos.z - player.pos.z) / (d || 1);
        this.knock.set(px * 6, 0, pz * 6);
        this.gs.toast(`${this.name}が大きくひるんだ！`, 'good');
        return;
      }
      // ガードされた → 怯む（反撃のチャンス）
      this.state = 'stagger';
      this.timer = this.kind === 'brute' ? 0.55 : 0.8;
      this.comboLeft = 0;
      const nx = (this.pos.x - player.pos.x) / (d || 1);
      const nz = (this.pos.z - player.pos.z) / (d || 1);
      this.knock.set(nx * 5, 0, nz * 5);
      this.gs.tip('guard', 'ガード成功！ 敵が怯んだ。いまが反撃のチャンス', 6);
    }
  }
}
