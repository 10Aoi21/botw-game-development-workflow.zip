import * as THREE from 'three';
import { heightAt } from './terrain';
import { clamp } from './noise';

export const PIN_COLORS = ['#ffd76a', '#6fe0ff', '#ff6a6a', '#7be86f', '#d58cff'];
export const OBJECTIVE_COLOR = '#ffe27a';

class Beam {
  group = new THREE.Group();
  beamMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  constructor(color: string) {
    this.beamMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 320, 14, 1, true), this.beamMat);
    beam.position.y = 160;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.3, 36), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.2;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 320, 8, 1, true), this.beamMat);
    core.position.y = 160;
    this.group.add(beam, core, this.ring);
    this.group.visible = false;
    this.group.frustumCulled = false;
  }
  set(x: number | null, z: number, color?: string) {
    if (x === null) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(x, heightAt(x, z), z);
    if (color) {
      this.beamMat.color.set(color);
      this.ringMat.color.set(color);
    }
  }
}

/** 目標ビーム（金）とピンのビーム */
export class Beacons {
  private obj: Beam;
  private pins: Beam[] = [];
  private scene: THREE.Scene;
  private pinData: { x: number; z: number; type: number }[] = [];
  objective: { x: number; z: number } | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.obj = new Beam(OBJECTIVE_COLOR);
    scene.add(this.obj.group);
  }

  setObjective(p: { x: number; z: number } | null) {
    this.objective = p;
    if (p) this.obj.set(p.x, p.z);
    else this.obj.set(null, 0);
  }

  setPins(list: { x: number; z: number; type: number }[]) {
    this.pinData = list;
    while (this.pins.length < list.length) {
      const b = new Beam('#ffffff');
      this.scene.add(b.group);
      this.pins.push(b);
    }
    this.pins.forEach((b, i) => {
      const p = list[i];
      if (p) b.set(p.x, p.z, PIN_COLORS[p.type % PIN_COLORS.length]);
      else b.set(null, 0);
    });
  }

  update(t: number, player: THREE.Vector3) {
    const fade = (x: number, z: number) => clamp((Math.hypot(x - player.x, z - player.z) - 8) / 30, 0, 1);
    if (this.objective) {
      const f = fade(this.objective.x, this.objective.z);
      this.obj.beamMat.opacity = (0.28 + Math.sin(t * 2.2) * 0.06) * f;
      this.obj.ringMat.opacity = 0.75 * f;
      this.obj.ring.scale.setScalar(1 + Math.sin(t * 3) * 0.08);
      this.obj.group.visible = f > 0.01;
    }
    this.pins.forEach((b, i) => {
      const p = this.pinData[i];
      if (!p) return;
      const f = fade(p.x, p.z);
      b.beamMat.opacity = 0.22 * f;
      b.ringMat.opacity = 0.65 * f;
      b.group.visible = f > 0.01;
    });
  }
}
