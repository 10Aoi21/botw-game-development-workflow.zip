import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from './terrain';
import { audio } from './audio';
import type { Particles } from './fx';
import type { Enemy } from './enemies';
import type { Circle, Platform, World } from './world';

/** 星屑爆弾（BotWの手榴弾ルーン風）。投げると数秒で爆発し、敵も自分も吹き飛ぶ */
export class Bomb {
  mesh: THREE.Mesh;
  vel = new THREE.Vector3();
  fuse = 2.4;
  alive = true;
  private flashMat: THREE.MeshLambertMaterial;

  constructor(scene: THREE.Scene, pos: THREE.Vector3, vel: THREE.Vector3) {
    this.flashMat = new THREE.MeshLambertMaterial({ color: '#3a6fd8', emissive: '#1a5aff', emissiveIntensity: 0.9 });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), this.flashMat);
    this.mesh.position.copy(pos);
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.vel.copy(vel);
  }

  /** 爆発したらtrue（呼び出し側で敵・プレイヤー処理） */
  update(dt: number, fx: Particles, elapsed: number): boolean {
    this.fuse -= dt;
    this.vel.y -= 18 * dt;
    this.mesh.position.addScaledVector(this.vel, dt);
    const g = heightAt(this.mesh.position.x, this.mesh.position.z) + 0.36;
    if (this.mesh.position.y < g) {
      this.mesh.position.y = g;
      if (Math.abs(this.vel.y) > 1.5) {
        this.vel.y *= -0.42;
        this.vel.x *= 0.7;
        this.vel.z *= 0.7;
        audio.play('land');
      } else {
        this.vel.y = 0;
        this.vel.x *= Math.exp(-3 * dt);
        this.vel.z *= Math.exp(-3 * dt);
      }
    }
    // 点滅が加速する
    const blink = this.fuse < 0.9 && Math.sin(elapsed * (this.fuse < 0.4 ? 46 : 22)) > 0;
    this.flashMat.emissiveIntensity = blink ? 2.6 : 0.9;
    this.flashMat.color.set(blink ? '#ff5a4a' : '#3a6fd8');
    if (this.fuse <= 0) {
      this.explode(fx);
      return true;
    }
    return false;
  }

  explode(fx: Particles) {
    this.alive = false;
    const p = this.mesh.position.clone();
    fx.burst(p, 46, 0xff9a4a, 8, 0.34, 1.0, 2, 2.5);
    fx.burst(p, 26, 0xffe27a, 6, 0.3, 0.7, 1, 2);
    fx.burst(p, 18, 0x8a93a0, 2.5, 0.5, 1.4, -1.2, 2);
    audio.play('boom');
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.flashMat.dispose();
  }
}

export function bombDamageAt(center: THREE.Vector3, target: THREE.Vector3, base: number, radius: number): number {
  const d = center.distanceTo(target);
  if (d > radius) return 0;
  const fall = 1 - d / radius;
  return Math.max(4, Math.round(base * (0.35 + fall * 0.85)));
}

/** 時間停止：前方いちばん遠い敵を止める */
export function castStasis(from: THREE.Vector3, yaw: number, enemies: Enemy[], range = 16): Enemy | null {
  let best: Enemy | null = null;
  let bestScore = -1e9;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.pos.x - from.x;
    const dz = e.pos.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d > range || d < 1.2) continue;
    const dot = (fx * dx + fz * dz) / d;
    if (dot < 0.35) continue;
    const score = dot * 2 - d * 0.05;
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  if (best) {
    best.freeze(best.kind === 'boss' ? 2.2 : best.kind === 'brute' ? 2.5 : 4);
  }
  return best;
}

// ───────────── 氷柱ルーン（水面に足場を作る） ─────────────

/** 氷柱の天面の高さ */
export const ICE_TOP = 1.2;

export interface IcePillar {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  /** 残り秒 */
  t: number;
  platform: Platform;
  collider: Circle;
}

/** 前方の水面を偵察して氷柱の設置場所を探す */
export function findIceSpot(from: THREE.Vector3, yaw: number, taken: { x: number; z: number }[] = []): THREE.Vector3 | null {
  const sx = Math.sin(yaw);
  const sz = Math.cos(yaw);
  for (let t = 2.5; t <= 16; t += 1) {
    const x = from.x + sx * t;
    const z = from.z + sz * t;
    if (heightAt(x, z) >= WATER_LEVEL - 0.25) continue;
    if (taken.some((p) => Math.hypot(p.x - x, p.z - z) < 2.4)) continue;
    return new THREE.Vector3(x, 0, z);
  }
  return null;
}

/** 氷柱を生成（足場＋当たり判定を追加） */
export function spawnIcePillar(scene: THREE.Scene, world: World, spot: THREE.Vector3): IcePillar {
  const geo = new THREE.CylinderGeometry(0.95, 0.78, 2.7, 10);
  const mat = new THREE.MeshPhongMaterial({
    color: '#bfeaff',
    emissive: '#16455e',
    shininess: 120,
    specular: '#ffffff',
    transparent: true,
    opacity: 0.93,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(spot.x, -0.15, spot.z);
  mesh.castShadow = true;
  scene.add(mesh);
  const platform: Platform = { x: spot.x, z: spot.z, r: 1.15, y: ICE_TOP };
  world.platforms.push(platform);
  const collider: Circle = { x: spot.x, z: spot.z, r: 1.0, y0: -1.5, y1: ICE_TOP, kind: 'rock' };
  world.colliders.add(collider);
  return { mesh, x: spot.x, z: spot.z, t: 50, platform, collider };
}

/** 氷柱を融かす（足場と当たり判定を無効化） */
export function meltIcePillar(scene: THREE.Scene, world: World, p: IcePillar) {
  scene.remove(p.mesh);
  p.mesh.geometry.dispose();
  (p.mesh.material as THREE.Material).dispose();
  const i = world.platforms.indexOf(p.platform);
  if (i >= 0) world.platforms.splice(i, 1);
  // Collidersに削除はないため天面より上を貫通可能にして無効化
  p.collider.y1 = -999;
  p.t = 0;
}
