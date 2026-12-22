import * as THREE from 'three';
import { smoothstep, clamp } from './noise';

// ───────────── パーティクル ─────────────
export class Particles {
  readonly max = 900;
  points: THREE.Points;
  private pos = new Float32Array(this.max * 3);
  private col = new Float32Array(this.max * 3);
  private size = new Float32Array(this.max);
  private alpha = new Float32Array(this.max);
  private vel = new Float32Array(this.max * 3);
  private life = new Float32Array(this.max);
  private maxLife = new Float32Array(this.max);
  private grav = new Float32Array(this.max);
  private baseSize = new Float32Array(this.max);
  private idx = 0;
  private mat: THREE.ShaderMaterial;
  private tmp = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha;
        varying vec3 vColor; varying float vAlpha; uniform float uScale;
        void main(){
          vColor = color; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.12, d) * vAlpha;
          gl_FragColor = vec4(vColor, a);
          #include <colorspace_fragment>
        }`,
      vertexColors: true,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
    for (let i = 0; i < this.max; i++) this.pos[i * 3 + 1] = -9999;
  }

  setScale(height: number, fovDeg: number) {
    this.mat.uniforms.uScale.value = height / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  emit(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    color: number, size: number, life: number, gravity = 0
  ) {
    const i = this.idx;
    this.idx = (this.idx + 1) % this.max;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.tmp.set(color);
    this.col[i * 3] = this.tmp.r;
    this.col[i * 3 + 1] = this.tmp.g;
    this.col[i * 3 + 2] = this.tmp.b;
    this.baseSize[i] = size;
    this.size[i] = size;
    this.alpha[i] = 1;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = gravity;
  }

  burst(p: THREE.Vector3, n: number, color: number, speed: number, size: number, life: number, gravity = 0, up = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 2 - 1;
      const s = speed * (0.4 + Math.random() * 0.6);
      const r = Math.sqrt(1 - e * e);
      this.emit(p.x, p.y, p.z, Math.cos(a) * r * s, e * s + up, Math.sin(a) * r * s, color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), gravity);
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        this.pos[i * 3 + 1] = -9999;
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.min(1, t * 2);
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * t);
    }
    const g = this.points.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
  }
}

// ───────────── 空・昼夜・天候 ─────────────
interface KF {
  h: number;
  top: string;
  hor: string;
  sun: string;
  sunI: number;
  hemiS: string;
  hemiG: string;
  hemiI: number;
}

const KFS: KF[] = [
  { h: 0, top: '#050a22', hor: '#111f46', sun: '#8aa0ff', sunI: 0, hemiS: '#2a3a78', hemiG: '#0f1222', hemiI: 0.6 },
  { h: 5, top: '#16254f', hor: '#3a3f70', sun: '#8aa0ff', sunI: 0, hemiS: '#2f3f80', hemiG: '#14162a', hemiI: 0.6 },
  { h: 6.3, top: '#4a6aa8', hor: '#f2a778', sun: '#ffb070', sunI: 1.5, hemiS: '#8aa0c8', hemiG: '#6b5a50', hemiI: 0.8 },
  { h: 8, top: '#4b93e6', hor: '#bfe0f2', sun: '#fff0d0', sunI: 2.3, hemiS: '#a9cff5', hemiG: '#7d8c62', hemiI: 1.05 },
  { h: 12, top: '#3b86e4', hor: '#c4e4f6', sun: '#fff8e8', sunI: 2.5, hemiS: '#b3d6fa', hemiG: '#80915f', hemiI: 1.15 },
  { h: 16.5, top: '#4a8fdc', hor: '#d6e4ee', sun: '#ffeccc', sunI: 2.3, hemiS: '#a9c8ee', hemiG: '#80855a', hemiI: 1.05 },
  { h: 18.3, top: '#46508f', hor: '#ff9a5a', sun: '#ff9060', sunI: 1.4, hemiS: '#a08aa8', hemiG: '#5a4a48', hemiI: 0.8 },
  { h: 19.8, top: '#161e48', hor: '#6a4a78', sun: '#8070b0', sunI: 0.2, hemiS: '#3a4488', hemiG: '#241e30', hemiI: 0.65 },
  { h: 21.5, top: '#070c28', hor: '#141f48', sun: '#8aa0ff', sunI: 0, hemiS: '#2a3a78', hemiG: '#0f1222', hemiI: 0.6 },
  { h: 24, top: '#050a22', hor: '#111f46', sun: '#8aa0ff', sunI: 0, hemiS: '#2a3a78', hemiG: '#0f1222', hemiI: 0.6 },
];
const KC = KFS.map((k) => ({
  h: k.h,
  top: new THREE.Color(k.top),
  hor: new THREE.Color(k.hor),
  sun: new THREE.Color(k.sun),
  sunI: k.sunI,
  hemiS: new THREE.Color(k.hemiS),
  hemiG: new THREE.Color(k.hemiG),
  hemiI: k.hemiI,
}));

export class Environment {
  hour = 9;
  weather = 0;
  weatherTarget = 0;
  weatherTimer = 180;
  /** 1時間 = 何秒か（24時間 = 12分） */
  secPerHour = 30;
  sunDir = new THREE.Vector3();
  night = 0;
  dayLight = 1;

  scene: THREE.Scene;
  sky: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  stars: THREE.Points;
  clouds: THREE.Group;
  cloudSprites: { s: THREE.Sprite; speed: number }[] = [];
  sunLight: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fog: THREE.Fog;
  rain: THREE.LineSegments;
  rainMat: THREE.ShaderMaterial;
  private top = new THREE.Color();
  private hor = new THREE.Color();
  private sunC = new THREE.Color();
  private hs = new THREE.Color();
  private hg = new THREE.Color();
  private gray = new THREE.Color();
  private cloudCol = new THREE.Color();
  private moonDir = new THREE.Vector3();
  private moonCol = new THREE.Color('#9db4ff');
  private white = new THREE.Color('#ffffff');
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.fog = new THREE.Fog('#bfe0f2', 90, 560);
    scene.fog = this.fog;

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color() },
        uHor: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
        uSunCol: { value: new THREE.Color() },
        uWeather: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform vec3 uSunCol; uniform float uWeather;
        void main(){
          vec3 d = normalize(vDir);
          float t = max(d.y, 0.0);
          vec3 col = mix(uHor, uTop, pow(t, 0.55));
          if (d.y < 0.0) col = mix(uHor, uHor*0.7, min(-d.y*4.0, 1.0));
          float sd = max(dot(d, uSunDir), 0.0);
          float vis = 1.0 - uWeather*0.85;
          col += uSunCol * (pow(sd, 2000.0)*5.0 + pow(sd, 90.0)*0.45 + pow(sd, 7.0)*0.14) * vis;
          float md = max(dot(d, uMoonDir), 0.0);
          col += vec3(0.85,0.9,1.0) * pow(md, 3000.0) * 3.0 * vis;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), this.skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // 星
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const a = Math.random() * Math.PI * 2;
      const y = Math.random() * 0.95 + 0.03;
      const r = Math.sqrt(1 - y * y);
      sp[i * 3] = Math.cos(a) * r * 950;
      sp[i * 3 + 1] = y * 950;
      sp[i * 3 + 2] = Math.sin(a) * r * 950;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })
    );
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // 雲
    this.clouds = new THREE.Group();
    const tex = makeCloudTexture();
    for (let i = 0; i < 34; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0.92 });
      const s = new THREE.Sprite(m);
      const w = 140 + Math.random() * 180;
      s.scale.set(w, w * 0.38, 1);
      s.position.set((Math.random() - 0.5) * 1800, 170 + Math.random() * 110, (Math.random() - 0.5) * 1800);
      this.clouds.add(s);
      this.cloudSprites.push({ s, speed: 3 + Math.random() * 4 });
    }
    scene.add(this.clouds);

    // ライト
    this.hemi = new THREE.HemisphereLight('#ffffff', '#889966', 1);
    scene.add(this.hemi);
    this.sunLight = new THREE.DirectionalLight('#ffffff', 2.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const sc = this.sunLight.shadow.camera;
    sc.left = -70;
    sc.right = 70;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 1;
    sc.far = 400;
    sc.updateProjectionMatrix();
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.5;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 雨
    const N = 2400;
    const rp = new Float32Array(N * 2 * 3);
    const re = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      for (let k = 0; k < 2; k++) {
        rp[(i * 2 + k) * 3] = x;
        rp[(i * 2 + k) * 3 + 1] = y;
        rp[(i * 2 + k) * 3 + 2] = z;
        re[i * 2 + k] = k;
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    rg.setAttribute('aEnd', new THREE.BufferAttribute(re, 1));
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAlpha: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uCam; uniform float uAlpha; attribute float aEnd; varying float vA;
        void main(){
          vec3 box = vec3(60.0, 40.0, 60.0);
          vec3 p = position * box; p.y -= uTime * 28.0;
          vec3 q = mod(p - uCam, box) - box * 0.5;
          vec3 w = uCam + q + vec3(aEnd*0.35, aEnd*1.5, 0.0);
          vA = uAlpha * (1.0 - clamp(length(q) / 32.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){ gl_FragColor = vec4(0.78, 0.86, 1.0, vA * 0.55); }`,
    });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
  }

  private sample(hour: number) {
    let a = KC[0];
    let b = KC[1];
    for (let i = 0; i < KC.length - 1; i++) {
      if (hour >= KC[i].h && hour <= KC[i + 1].h) {
        a = KC[i];
        b = KC[i + 1];
        break;
      }
    }
    const t = b.h === a.h ? 0 : (hour - a.h) / (b.h - a.h);
    this.top.lerpColors(a.top, b.top, t);
    this.hor.lerpColors(a.hor, b.hor, t);
    this.sunC.lerpColors(a.sun, b.sun, t);
    this.hs.lerpColors(a.hemiS, b.hemiS, t);
    this.hg.lerpColors(a.hemiG, b.hemiG, t);
    return { sunI: a.sunI + (b.sunI - a.sunI) * t, hemiI: a.hemiI + (b.hemiI - a.hemiI) * t };
  }

  update(dt: number, camera: THREE.Camera, focus: THREE.Vector3) {
    this.time += dt;
    this.hour = (this.hour + dt / this.secPerHour) % 24;

    // 天候
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      if (this.weatherTarget > 0) {
        this.weatherTarget = 0;
        this.weatherTimer = 120 + Math.random() * 240;
      } else {
        this.weatherTarget = Math.random() < 0.55 ? 1 : 0;
        this.weatherTimer = this.weatherTarget ? 50 + Math.random() * 70 : 90 + Math.random() * 120;
      }
    }
    this.weather += clamp(this.weatherTarget - this.weather, -dt * 0.12, dt * 0.12);

    const k = this.sample(this.hour);
    const w = this.weather;
    const ang = ((this.hour - 6) / 12) * Math.PI;
    this.sunDir.set(Math.cos(ang) * 0.85, Math.sin(ang), 0.45).normalize();
    this.moonDir.copy(this.sunDir).multiplyScalar(-1);
    const elev = this.sunDir.y;
    this.dayLight = clamp(k.sunI / 2.4, 0, 1);
    this.night = 1 - smoothstep(0, 0.35, elev + 0.15);

    // 雨天は灰色に
    this.gray.set('#7f8a96').multiplyScalar(0.25 + 0.75 * this.dayLight);
    this.top.lerp(this.gray, w * 0.85);
    this.hor.lerp(this.gray, w * 0.9);

    const u = this.skyMat.uniforms;
    (u.uTop.value as THREE.Color).copy(this.top);
    (u.uHor.value as THREE.Color).copy(this.hor);
    (u.uSunDir.value as THREE.Vector3).copy(this.sunDir);
    (u.uMoonDir.value as THREE.Vector3).copy(this.moonDir);
    (u.uSunCol.value as THREE.Color).copy(this.sunC);
    u.uWeather.value = w;
    this.sky.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    (this.stars.material as THREE.PointsMaterial).opacity = this.night * (1 - w) * 0.9;

    this.fog.color.copy(this.hor);
    this.fog.near = 90 - w * 60;
    this.fog.far = 560 - w * 330;

    // ライト
    const dayI = k.sunI * smoothstep(0, 0.12, elev) * (1 - w * 0.55);
    const moonI = 0.45 * smoothstep(0, 0.12, -elev) * (1 - w * 0.5);
    const useSun = elev > 0;
    this.sunLight.color.copy(useSun ? this.sunC : this.moonCol);
    this.sunLight.intensity = useSun ? dayI : moonI;
    const ld = useSun ? this.sunDir : this.moonDir;
    this.sunLight.position.set(
      Math.round(focus.x / 8) * 8 + ld.x * 150,
      focus.y + ld.y * 150 + 5,
      Math.round(focus.z / 8) * 8 + ld.z * 150
    );
    this.sunLight.target.position.set(Math.round(focus.x / 8) * 8, focus.y, Math.round(focus.z / 8) * 8);
    this.sunLight.target.updateMatrixWorld();
    this.hemi.color.copy(this.hs);
    this.hemi.groundColor.copy(this.hg);
    this.hemi.intensity = k.hemiI * (1 - w * 0.25);

    // 雲
    this.clouds.position.set(camera.position.x, 0, camera.position.z);
    this.cloudCol.copy(this.hor).lerp(this.white, 0.65 * (1 - w)).multiplyScalar(0.3 + 0.7 * this.dayLight);
    for (const c of this.cloudSprites) {
      c.s.position.x += c.speed * dt;
      if (c.s.position.x > 900) c.s.position.x = -900;
      c.s.material.color.copy(this.cloudCol);
      c.s.material.opacity = 0.75 + w * 0.2;
    }

    // 雨
    this.rain.visible = w > 0.03;
    this.rainMat.uniforms.uTime.value = this.time;
    (this.rainMat.uniforms.uCam.value as THREE.Vector3).copy(camera.position);
    this.rainMat.uniforms.uAlpha.value = clamp(w * 1.3, 0, 1);
  }
}

function makeCloudTexture(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 96;
  const ctx = cv.getContext('2d')!;
  for (let i = 0; i < 26; i++) {
    const x = 40 + Math.random() * 176;
    const y = 36 + Math.random() * 34 - Math.abs(x - 128) * 0.12;
    const r = 18 + Math.random() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
