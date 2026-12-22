import * as THREE from "three";
import { audio } from "../core/audio";
import type { Player } from "../entities/player";
import type { Enemy } from "../entities/enemies";
import type { World } from "../world/world";
import type { Particles } from "../world/fx";

/** 矢：飛行・命中・破壊（木のこぼれ／敵／爆弾着火） */
export class ArrowSystem {
  private scene: THREE.Scene;
  private world: World;
  private fx: Particles;
  private arrows: {
    mesh: THREE.Object3D;
    vel: THREE.Vector3;
    pos: THREE.Vector3;
    life: number;
    fromPlayer: boolean;
    dmg: number;
  }[] = [];
  private geo: THREE.BufferGeometry;
  private matP: THREE.MeshLambertMaterial;
  private matE: THREE.MeshLambertMaterial;
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: World, fx: Particles) {
    this.scene = scene;
    this.world = world;
    this.fx = fx;
    this.geo = new THREE.CylinderGeometry(0.035, 0.035, 0.85, 5);
    this.geo.rotateX(Math.PI / 2); // +Z向き
    this.geo.translate(0, 0, 0.2);
    this.matP = new THREE.MeshLambertMaterial({ color: "#d8c890" });
    this.matE = new THREE.MeshLambertMaterial({ color: "#c86a4a" });
  }

  /** プレイヤーの矢を放つ。camDirは正規化済み */
  shoot(origin: THREE.Vector3, dir: THREE.Vector3, dmg: number) {
    const mesh = new THREE.Mesh(this.geo, this.matP);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.arrows.push({
      mesh,
      vel: dir.clone().multiplyScalar(38),
      pos: origin.clone(),
      life: 4,
      fromPlayer: true,
      dmg,
    });
    audio.play("bow");
  }

  /** 敵用の矢 */
  shootEnemy(origin: THREE.Vector3, dir: THREE.Vector3, dmg: number) {
    const mesh = new THREE.Mesh(this.geo, this.matE);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.arrows.push({
      mesh,
      vel: dir.clone().multiplyScalar(26),
      pos: origin.clone(),
      life: 5,
      fromPlayer: false,
      dmg,
    });
  }

  update(dt: number, enemies: Enemy[], player: Player, onHitPlayer: (dmg: number) => void) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.vel.y -= 9.8 * dt;
      a.pos.addScaledVector(a.vel, dt);
      a.life -= dt;

      // 着地
      const g = this.world.groundY(a.pos.x, a.pos.z, a.pos.y);
      let remove = a.life <= 0 || a.pos.y < g;

      if (!remove && a.fromPlayer) {
        for (const e of enemies) {
          if (e.dead) continue;
          const dx = e.pos.x - a.pos.x;
          const dy = e.pos.y + 0.9 - a.pos.y;
          const dz = e.pos.z - a.pos.z;
          if (dx * dx + dy * dy + dz * dz < (e.radius + 0.35) * (e.radius + 0.35)) {
            const l = Math.hypot(a.vel.x, a.vel.z) || 1;
            e.damage(a.dmg, { x: (a.vel.x / l) * 5, z: (a.vel.z / l) * 5 }, player);
            audio.play("hit");
            this.fx.burst(a.pos, 6, 0xffcc66, 2, 0.5, 0.5);
            remove = true;
            break;
          }
        }
      } else if (!remove && !a.fromPlayer && !player.dead) {
        const dx = player.pos.x - a.pos.x;
        const dy = player.pos.y + 0.9 - a.pos.y;
        const dz = player.pos.z - a.pos.z;
        if (dx * dx + dy * dy + dz * dz < 0.45 * 0.45) {
          onHitPlayer(a.dmg);
          remove = true;
        }
      }

      if (remove) {
        if (a.pos.y <= g + 0.05) {
          // 地面に刺さる
          this.fx.burst(this.tmp.copy(a.pos).setY(g + 0.1), 4, 0xccaa88, 1.5, 0.4, 0.4);
        }
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
        continue;
      }
      a.mesh.position.copy(a.pos);
      a.mesh.lookAt(this.tmp.copy(a.pos).add(a.vel));
    }
  }
}
