import * as THREE from "three";
import { heightAt, normalY, colorAt, isDesert, isSnowy } from "./terrain";
import { hash2, noise2, smoothstep } from "../core/noise";
import { fireField } from "../systems/fire";

/** 風の時間（草の揺れで共有） */
export const windTime = { value: 0 };

/** プレイヤー周辺にだけ草と花を生やす（動くたびに再構築） */
export class Grass {
  mesh: THREE.InstancedMesh;
  flowers: THREE.InstancedMesh;
  private lastX = 1e9;
  private lastZ = 1e9;
  private readonly MAX = 14000;
  private readonly FMAX = 1200;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private pv = new THREE.Vector3();
  private sv = new THREE.Vector3();
  private col = new THREE.Color();
  private scorchCol = new THREE.Color("#4a3f33");
  private rgb: [number, number, number] = [0, 0, 0];

  constructor(scene: THREE.Scene) {
    const pos: number[] = [];
    const cols: number[] = [];
    const nor: number[] = [];
    const push = (x: number, y: number, z: number, c: number) => {
      pos.push(x, y, z);
      cols.push(c, c, c);
      nor.push(0, 1, 0);
    };
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const bl: [number, number, number] = [-0.1 * dx, 0, -0.1 * dz];
      const br: [number, number, number] = [0.1 * dx, 0, 0.1 * dz];
      const ml: [number, number, number] = [-0.07 * dx + 0.02 * dz, 0.3, -0.07 * dz - 0.02 * dx];
      const mr: [number, number, number] = [0.07 * dx + 0.02 * dz, 0.3, 0.07 * dz - 0.02 * dx];
      const tp: [number, number, number] = [0.05 * dz, 0.6, -0.05 * dx];
      const tri = (a1: number[], c1: number, a2: number[], c2: number, a3: number[], c3: number) => {
        push(a1[0], a1[1], a1[2], c1);
        push(a2[0], a2[1], a2[2], c2);
        push(a3[0], a3[1], a3[2], c3);
      };
      tri(bl, 0.55, br, 0.55, mr, 0.85);
      tri(bl, 0.55, mr, 0.85, ml, 0.85);
      tri(ml, 0.85, mr, 0.85, tp, 1.12);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = windTime;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
          float sw = sin(uTime*1.8 + instanceMatrix[3].x*0.35 + instanceMatrix[3].z*0.27);
          transformed.x += sw * 0.14 * transformed.y * transformed.y;
          transformed.z += cos(uTime*1.4 + instanceMatrix[3].z*0.3 + instanceMatrix[3].x*0.1) * 0.09 * transformed.y * transformed.y;
          #endif`,
        );
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        "#include <normal_fragment_begin>\n normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);",
      );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);

    const fg = new THREE.IcosahedronGeometry(0.1, 0);
    fg.translate(0, 0.34, 0);
    this.flowers = new THREE.InstancedMesh(
      fg,
      new THREE.MeshLambertMaterial({ color: "#ffffff", emissive: "#222222" }),
      this.FMAX,
    );
    this.flowers.frustumCulled = false;
    this.flowers.count = 0;
    scene.add(this.flowers);
  }

  update(px: number, pz: number, t: number) {
    windTime.value = t;
    if (Math.hypot(px - this.lastX, pz - this.lastZ) > 6) this.rebuild(px, pz);
  }

  private rebuild(px: number, pz: number) {
    this.lastX = px;
    this.lastZ = pz;
    const cell = 1.1;
    const R = 54;
    const i0 = Math.floor((px - R) / cell);
    const i1 = Math.floor((px + R) / cell);
    const j0 = Math.floor((pz - R) / cell);
    const j1 = Math.floor((pz + R) / cell);
    let n = 0;
    let f = 0;
    const flowerCols = ["#ffffff", "#ffd84a", "#ff7aa8", "#b48aff"].map((c) => new THREE.Color(c));
    for (let j = j0; j <= j1 && n < this.MAX; j++) {
      for (let i = i0; i <= i1 && n < this.MAX; i++) {
        const h1 = hash2(i, j);
        const h2 = hash2(i + 911, j - 377);
        const h3 = hash2(i - 5, j + 1301);
        const x = (i + h1) * cell;
        const z = (j + h2) * cell;
        const d = Math.hypot(x - px, z - pz);
        if (d > R) continue;
        const h = heightAt(x, z);
        if (h < 1.4 || h > 66) continue;
        if (isDesert(x, z) && h < 40) continue;
        if (isSnowy(x, z, h)) continue;
        const ny = normalY(x, z);
        if (ny < 0.8) continue;
        if (noise2(x * 0.03 + 9, z * 0.03) < -0.38) continue;
        const fade = 1 - smoothstep(R - 22, R, d);
        const s = (0.65 + h3 * 0.5) * fade;
        if (s < 0.06) continue;
        colorAt(x, z, h, ny, this.rgb);
        this.col.setRGB(this.rgb[0] * 1.1, this.rgb[1] * 1.12, this.rgb[2] * 1.08, THREE.SRGBColorSpace);
        // 火の化学反応：燃えた場所の草は焦げる
        const sc = fireField.scorchAt(x, z);
        if (sc > 0) this.col.lerp(this.scorchCol, sc * 0.9);
        this.e.set(0, h1 * Math.PI * 2, 0);
        this.q.setFromEuler(this.e);
        this.pv.set(x, h - 0.02, z);
        this.sv.set(s, s * (0.7 + h2 * 0.5), s);
        this.m4.compose(this.pv, this.q, this.sv);
        this.mesh.setMatrixAt(n, this.m4);
        this.mesh.setColorAt(n, this.col);
        n++;
        if (h3 > 0.94 && f < this.FMAX && fade > 0.5 && h < 50 && sc < 0.25) {
          this.pv.set(x + 0.3, h, z - 0.2);
          this.sv.set(1, 1, 1);
          this.q.identity();
          this.m4.compose(this.pv, this.q, this.sv);
          this.flowers.setMatrixAt(f, this.m4);
          this.flowers.setColorAt(f, flowerCols[Math.floor(h1 * 4) % 4]);
          f++;
        }
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.flowers.count = f;
    this.flowers.instanceMatrix.needsUpdate = true;
    if (this.flowers.instanceColor) this.flowers.instanceColor.needsUpdate = true;
  }
}
