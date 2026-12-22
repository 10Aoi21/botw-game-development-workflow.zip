import * as THREE from "three";
import { heightAt, normalY, WATER_LEVEL, isDesert, isSnowy } from "../world/terrain";
import { noise2 } from "../core/noise";
import type { Particles } from "../world/fx";

/**
 * 火の化学反応（BotWライクの延焼システム）。
 * - 爆弾などで草原に火がつき、グリッド単位で周囲へ延焼する
 * - 燃えている間は上昇気流になり、立ち入るとダメージを受ける
 * - 雨は火を消す。燃え尽きた場所は焦げ色になり、やがて緑が戻る
 * セーブ対象外の一時状態。
 */

const CELL = 4;
const SCORCH_TIME = 45;

interface Cell {
  /** 残り燃焼秒（0 = 燃えていない） */
  b: number;
  /** 残り焦げ秒 */
  s: number;
}

function keyOf(i: number, j: number) {
  return (i + 600) * 2000 + (j + 600);
}
function indexOf(k: number): [number, number] {
  return [Math.floor(k / 2000) - 600, k % 2000 - 600];
}

/** その場所に草（可燃物）があるか */
function flammable(x: number, z: number): boolean {
  const h = heightAt(x, z);
  if (h < WATER_LEVEL + 0.6 || h > 66) return false;
  if (isDesert(x, z) && h < 40) return false;
  if (isSnowy(x, z, h)) return false;
  if (normalY(x, z) < 0.78) return false;
  if (noise2(x * 0.03 + 9, z * 0.03) < -0.38) return false;
  return true;
}

export interface BurnTarget {
  pos: THREE.Vector3;
  readonly dead: boolean;
  envDamage(d: number): void;
}
export interface BurnEnemy {
  readonly alive: boolean;
  pos: THREE.Vector3;
  hurt(dmg: number, from: THREE.Vector3, knock?: number): void;
}

export class FireField {
  private cells = new Map<number, Cell>();
  /** 0 = 晴れ、1 = 大雨（雨で火は消える） */
  weather = 0;
  private dotT = 0;

  clear() {
    this.cells.clear();
    this.dotT = 0;
  }

  /** (x, z) を半径 r 以内で燃やす（水辺・岩場・砂漠・雪は燃えない） */
  ignite(x: number, z: number, r: number) {
    const ci = Math.floor(x / CELL);
    const cj = Math.floor(z / CELL);
    const cr = Math.ceil(r / CELL);
    for (let i = ci - cr; i <= ci + cr; i++) {
      for (let j = cj - cr; j <= cj + cr; j++) {
        const cx = (i + 0.5) * CELL;
        const cz = (j + 0.5) * CELL;
        if (Math.hypot(cx - x, cz - z) > r + CELL * 0.5) continue;
        if (!flammable(cx, cz)) continue;
        const k = keyOf(i, j);
        const c = this.cells.get(k) ?? { b: 0, s: 0 };
        c.b = Math.max(c.b, 5 + Math.random() * 3);
        c.s = SCORCH_TIME;
        this.cells.set(k, c);
      }
    }
  }

  /** 燃えているなら 0..1 */
  burningAt(x: number, z: number): number {
    const c = this.cells.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL)));
    return c && c.b > 0 ? Math.min(1, c.b) : 0;
  }

  /** 焦げている度合い 0..1（草の色づけに使う） */
  scorchAt(x: number, z: number): number {
    const c = this.cells.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return 0;
    if (c.b > 0) return 1;
    return c.s > 0 ? Math.min(1, c.s / (SCORCH_TIME * 0.6)) : 0;
  }

  burningCount() {
    let n = 0;
    for (const c of this.cells.values()) if (c.b > 0) n++;
    return n;
  }

  /** 上昇気流：燃えている場所 */
  updraftAt(pos: THREE.Vector3): number {
    if (this.burningAt(pos.x, pos.z) > 0 && pos.y < heightAt(pos.x, pos.z) + 8) return 1;
    return 0;
  }

  /**
   * 毎フレーム：燃焼・延焼・炎のパーティクル・火傷DOT。
   * ゲーム本体とスモークテストの双方から同じ形で呼ぶ。
   */
  update(dt: number, fx: Particles, px: number, pz: number, player?: BurnTarget, enemies?: BurnEnemy[]) {
    const rain = this.weather > 0.45;
    const burnSpeed = rain ? 4.5 : 1;
    const spreadPerSec = rain ? 0 : 0.85;
    const toIgnite: number[] = [];
    for (const [k, c] of this.cells) {
      if (c.b > 0) {
        c.b -= dt * burnSpeed;
        const [i, j] = indexOf(k);
        const x = (i + 0.5) * CELL;
        const z = (j + 0.5) * CELL;
        const near = Math.hypot(x - px, z - pz) < 80;
        if (near) {
          const y = heightAt(x, z);
          if (Math.random() < dt * 9) {
            fx.emit(x + (Math.random() - 0.5) * CELL, y + 0.25, z + (Math.random() - 0.5) * CELL, 0, 2.4, 0, 0xff8a2a, 0.55, 0.7);
          }
          if (Math.random() < dt * 3.5) {
            fx.emit(x + (Math.random() - 0.5) * CELL, y + 1.2, z + (Math.random() - 0.5) * CELL, 0.3, 1.1, 0, 0x777066, 0.9, 1.5);
          }
        }
        if (c.b <= 0) {
          c.b = 0;
          c.s = SCORCH_TIME;
          continue;
        }
        // 延焼：4方向の隣接セルへ火が回る
        if (Math.random() < spreadPerSec * dt) {
          const dir = Math.floor(Math.random() * 4);
          const ni = i + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
          const nj = j + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
          const nk = keyOf(ni, nj);
          const nc = this.cells.get(nk);
          if (!(nc && nc.b > 0)) {
            const cx = (ni + 0.5) * CELL;
            const cz = (nj + 0.5) * CELL;
            if (flammable(cx, cz)) toIgnite.push(nk);
          }
        }
      } else if (c.s > 0) {
        c.s -= dt;
        if (c.s <= 0) this.cells.delete(k);
      }
    }
    for (const k of toIgnite) {
      const c = this.cells.get(k);
      if (c) c.b = Math.max(c.b, 5 + Math.random() * 3);
      else this.cells.set(k, { b: 5 + Math.random() * 3, s: SCORCH_TIME });
    }

    // 火傷DOT（0.5秒ごと）
    this.dotT += dt;
    if (this.dotT >= 0.5) {
      this.dotT = 0;
      if (player && !player.dead && this.burningAt(player.pos.x, player.pos.z) > 0) {
        player.envDamage(1.2);
      }
      if (enemies) {
        for (const e of enemies) {
          if (e.alive && this.burningAt(e.pos.x, e.pos.z) > 0) e.hurt(2, e.pos, 0);
        }
      }
    }
  }
}

/** ゲーム全体で共有する火の状態 */
export const fireField = new FireField();
