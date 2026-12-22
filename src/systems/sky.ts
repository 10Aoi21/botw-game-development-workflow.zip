import * as THREE from "three";
import { clamp, lerp, smoothstep } from "../core/noise";
import type { Particles } from "../world/fx";

/**
 * 空・太陽・月・星・昼夜・雨。
 * hour: 0..24。daySec 秒で1日が回る。
 */

export const DAY_SEC = 420; // 1日 = 7分

export class Sky {
  scene: THREE.Scene;
  hour = 8.5;
  /** 雨量 0..1 */
  rain = 0;
  private rainTarget = 0;
  private weatherT = 60;
  private sun: THREE.DirectionalLight;
  private moon: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private skyMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private rainPts: THREE.Points;
  private rainVel: Float32Array;
  private fog: THREE.Fog;
  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // 空ドーム（グラデーション＋太陽の光暈）
    const skyGeo = new THREE.SphereGeometry(900, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color("#4a90d9") },
        uHorizon: { value: new THREE.Color("#cfe8ff") },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color("#fff2c0") },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunCol;
        varying vec3 vDir;
        void main(){
          float t = clamp(vDir.y * 1.4 + 0.25, 0.0, 1.0);
          vec3 c = mix(uHorizon, uTop, pow(t, 0.8));
          float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          c += uSunCol * pow(s, 48.0) * 0.9;
          c += uSunCol * pow(s, 6.0) * 0.16;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(skyGeo, this.skyMat);
    sky.name = "sky";
    scene.add(sky);

    // 星
    const starCount = 700;
    const spos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI * 0.48 + 0.06;
      const r = 860;
      spos[i * 3] = Math.cos(a) * Math.cos(e) * r;
      spos[i * 3 + 1] = Math.sin(e) * r;
      spos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(spos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // 太陽・月の円盤
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(26, 24),
      new THREE.MeshBasicMaterial({ color: "#fff7d0", transparent: true, opacity: 0.95, depthWrite: false, fog: false }),
    );
    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(16, 24),
      new THREE.MeshBasicMaterial({ color: "#e8eefc", transparent: true, opacity: 0.9, depthWrite: false, fog: false }),
    );
    scene.add(this.sunDisc, this.moonDisc);

    // ライト
    this.sun = new THREE.DirectionalLight("#fff4dd", 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.near = 10;
    sc.far = 320;
    sc.left = -90;
    sc.right = 90;
    sc.top = 90;
    sc.bottom = -90;
    this.sun.shadow.bias = -0.0006;
    scene.add(this.sun, this.sun.target);

    this.moon = new THREE.DirectionalLight("#8fa8d8", 0);
    scene.add(this.moon, this.moon.target);

    this.hemi = new THREE.HemisphereLight("#bcd8ff", "#5a6a48", 0.9);
    scene.add(this.hemi);

    this.fog = new THREE.Fog("#cfe8ff", 140, 640);
    scene.fog = this.fog;

    // 雨（プレイヤー周辺に落とすポイント群）
    const rc = 900;
    this.rainVel = new Float32Array(rc);
    const rpos = new Float32Array(rc * 3);
    for (let i = 0; i < rc; i++) {
      rpos[i * 3] = (Math.random() - 0.5) * 70;
      rpos[i * 3 + 1] = Math.random() * 40;
      rpos[i * 3 + 2] = (Math.random() - 0.5) * 70;
      this.rainVel[i] = 34 + Math.random() * 16;
    }
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute("position", new THREE.BufferAttribute(rpos, 3));
    this.rainPts = new THREE.Points(
      rgeo,
      new THREE.PointsMaterial({ color: "#bcd8f0", size: 0.14, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.rainPts.frustumCulled = false;
    this.rainPts.visible = false;
    scene.add(this.rainPts);
  }

  /** 太陽方向（ Lighting 用・常に単位ベクトル） */
  sunDir(out = new THREE.Vector3()) {
    const a = ((this.hour - 6) / 24) * Math.PI * 2; // 6時 = 東（+x）
    out.set(Math.cos(a), Math.sin(a), 0.35).normalize();
    return out;
  }

  get nightAmount() {
    // 0 = 昼、1 = 夜
    const s = this.sunDir().y;
    return 1 - smoothstep(-0.12, 0.18, s);
  }

  update(dt: number, playerPos: THREE.Vector3, fx: Particles) {
    this.hour = (this.hour + (dt / DAY_SEC) * 24) % 24;

    // 天候の切り替え
    this.weatherT -= dt;
    if (this.weatherT <= 0) {
      this.weatherT = 70 + Math.random() * 110;
      this.rainTarget = Math.random() < 0.38 ? 0.6 + Math.random() * 0.4 : 0;
    }
    this.rain += clamp(this.rainTarget - this.rain, -dt * 0.25, dt * 0.25);

    const dir = this.sunDir();
    const night = this.nightAmount;
    const rainy = this.rain;

    // 太陽ライト（夜は沈む）
    const sunUp = clamp(dir.y, 0, 1);
    this.sun.intensity = (0.25 + sunUp * 2.3) * (1 - rainy * 0.55) * (1 - night);
    this.sun.color.setHSL(0.09, 0.5 - sunUp * 0.3 + 0.1, 0.6 + sunUp * 0.25);
    this.sun.position.copy(playerPos).addScaledVector(dir, 180);
    this.sun.target.position.copy(playerPos);

    // 月ライト
    this.moon.intensity = night * 0.5 * (1 - rainy * 0.5);
    this.moon.position.copy(playerPos).addScaledVector(dir, -180);
    this.moon.target.position.copy(playerPos);

    this.hemi.intensity = lerp(0.95, 0.22, night) * (1 - rainy * 0.4) + 0.1;
    this.hemi.color.set(night > 0.5 ? "#31405e" : "#bcd8ff");

    // 空の色
    const top = this.skyMat.uniforms.uTop.value as THREE.Color;
    const hor = this.skyMat.uniforms.uHorizon.value as THREE.Color;
    const sunCol = this.skyMat.uniforms.uSunCol.value as THREE.Color;
    const dayTop = new THREE.Color("#3f86d0");
    const nightTop = new THREE.Color("#070d1f");
    const dayHor = new THREE.Color("#cfe8ff");
    const nightHor = new THREE.Color("#1a2440");
    const dusk = new THREE.Color("#f4a460");
    const duskAmt = (1 - smoothstep(0.05, 0.4, Math.abs(dir.y))) * (1 - night * 0.5);
    top.copy(nightTop).lerp(dayTop, 1 - night);
    hor.copy(nightHor).lerp(dayHor, 1 - night).lerp(dusk, duskAmt * 0.55);
    if (rainy > 0.1) {
      top.lerp(new THREE.Color("#5a6672"), rainy * 0.7);
      hor.lerp(new THREE.Color("#8a949c"), rainy * 0.7);
    }
    sunCol.set(duskAmt > 0.4 ? "#ffd9a0" : "#fff2c0");
    (this.skyMat.uniforms.uSunDir.value as THREE.Vector3).copy(dir);

    // 霧
    this.fog.color.copy(hor);
    this.fog.near = lerp(150, 60, rainy);
    this.fog.far = lerp(640, 320, rainy);

    // 星と円盤
    (this.stars.material as THREE.PointsMaterial).opacity = clamp(night - rainy * 0.8, 0, 1) * 0.9;
    this.stars.rotation.z += dt * 0.004;
    this.stars.position.copy(playerPos);
    const sunPos = playerPos.clone().addScaledVector(dir, 820);
    this.sunDisc.position.copy(sunPos);
    this.sunDisc.lookAt(playerPos);
    this.sunDisc.visible = dir.y > -0.1;
    (this.sunDisc.material as THREE.MeshBasicMaterial).opacity = clamp(dir.y * 8 + 0.4, 0, 1) * 0.95 * (1 - rainy * 0.8);
    const moonPos = playerPos.clone().addScaledVector(dir, -820);
    this.moonDisc.position.copy(moonPos);
    this.moonDisc.lookAt(playerPos);
    this.moonDisc.visible = dir.y < 0.15;
    (this.moonDisc.material as THREE.MeshBasicMaterial).opacity = clamp(-dir.y * 8 + 0.3, 0, 1) * 0.9 * (1 - rainy * 0.8);

    // 雨パーティクル
    const rVisible = rainy > 0.06;
    this.rainPts.visible = rVisible;
    if (rVisible) {
      this.rainPts.position.set(playerPos.x, playerPos.y - 8, playerPos.z);
      (this.rainPts.material as THREE.PointsMaterial).opacity = rainy * 0.75;
      const attr = this.rainPts.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < this.rainVel.length; i++) {
        arr[i * 3 + 1] -= this.rainVel[i] * dt;
        if (arr[i * 3 + 1] < -14) {
          arr[i * 3 + 1] = 34 + Math.random() * 8;
          arr[i * 3] = (Math.random() - 0.5) * 70;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 70;
          // 地面に着いたら飛沫
          if (Math.random() < 0.2) {
            const wx = playerPos.x + arr[i * 3];
            const wz = playerPos.z + arr[i * 3 + 2];
            fx.emit(wx, playerPos.y + arr[i * 3 + 1] + 14, wz, 0, 1.2, 0, 0xbcd8f0, 0.1, 0.3);
          }
        }
      }
      attr.needsUpdate = true;
    }
  }
}
