import * as THREE from 'three';
import { fbm, noise2, lerp, smoothstep, clamp } from './noise';

export const WORLD_SIZE = 720;
export const HALF = WORLD_SIZE / 2;
export const SEG = 360;
export const STEP = WORLD_SIZE / SEG;
export const WATER_LEVEL = 0;

/** 最初の台地（スタート地点） */
export const PLATEAU = { x: 0, z: 0, r: 60, top: 36 };

export const LAKES = [
  { x: 150, z: -135, r: 100 },
  { x: -175, z: -185, r: 62 },
  { x: -70, z: 215, r: 55 },
  { x: 215, z: 120, r: 45 },
];

/** 地形の高さ（生成用の元関数。ゲーム中は heightAt を使う） */
export function terrainHeight(x: number, z: number): number {
  const d0 = Math.hypot(x - PLATEAU.x, z - PLATEAU.z);
  let base = 10 + fbm(x * 0.0045 + 7.3, z * 0.0045 - 3.1, 5) * 26;
  const ridgeN = 1 - Math.abs(noise2(x * 0.0034 + 40, z * 0.0034 + 11));
  const ridgeMask = smoothstep(-0.12, 0.4, fbm(x * 0.002 - 9, z * 0.002 + 4, 2));
  base += Math.pow(ridgeN, 4) * ridgeMask * 85;

  for (const L of LAKES) {
    const d = Math.hypot(x - L.x, z - L.z) + noise2(x * 0.02, z * 0.02) * 8;
    const m = 1 - smoothstep(L.r * 0.45, L.r, d);
    if (m > 0) {
      const bed = -2 - 5 * (1 - smoothstep(0, L.r * 0.6, d));
      base = lerp(base, bed, m);
    }
  }

  // 台地の周りはなだらかな低地にする
  const calm = smoothstep(75, 230, d0);
  base = lerp(4 + fbm(x * 0.01, z * 0.01, 3) * 5, base, calm);

  // 台地
  const dw = d0 + noise2(x * 0.025 + 3, z * 0.025 - 8) * 10 + noise2(x * 0.08, z * 0.08) * 2.5;
  const mask = 1 - smoothstep(PLATEAU.r, PLATEAU.r + 9, dw);
  const top = PLATEAU.top + noise2(x * 0.04, z * 0.04) * 1.2;
  let h = lerp(base, top, mask);
  h += noise2(x * 0.12 + 5, z * 0.12) * 16 * mask * (1 - mask);

  // 外周は山で囲う
  const e = Math.max(Math.abs(x), Math.abs(z));
  h += Math.pow(smoothstep(HALF - 120, HALF - 15, e), 1.5) * 100;
  return h;
}

// ---- 高さグリッド（メッシュと完全に一致する高さ取得） ----
let grid: Float32Array | null = null;
export function getGrid(): Float32Array {
  if (!grid) {
    const W = SEG + 1;
    grid = new Float32Array(W * W);
    for (let row = 0; row < W; row++) {
      for (let col = 0; col < W; col++) {
        grid[row * W + col] = terrainHeight(-HALF + col * STEP, -HALF + row * STEP);
      }
    }
  }
  return grid;
}

export function heightAt(x: number, z: number): number {
  const g = getGrid();
  const fx = clamp((x + HALF) / STEP, 0, SEG - 0.0001);
  const fz = clamp((z + HALF) / STEP, 0, SEG - 0.0001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const u = fx - ix;
  const v = fz - iz;
  const W = SEG + 1;
  const i00 = iz * W + ix;
  const h00 = g[i00];
  const h10 = g[i00 + 1];
  const h01 = g[i00 + W];
  const h11 = g[i00 + W + 1];
  if (u + v <= 1) return h00 + u * (h10 - h00) + v * (h01 - h00);
  return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
}

/** 勾配 (gx, gz) と法線のY成分 */
export const grad = { gx: 0, gz: 0, ny: 1 };
export function slopeAt(x: number, z: number) {
  const e = 1.5;
  grad.gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  grad.gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  grad.ny = 1 / Math.sqrt(1 + grad.gx * grad.gx + grad.gz * grad.gz);
  return grad;
}
export function normalY(x: number, z: number) {
  return slopeAt(x, z).ny;
}

/** 地形色(sRGB 0..1) */
export function terrainColorRGB(h: number, ny: number, x: number, z: number, out: number[]) {
  const n = noise2(x * 0.02, z * 0.02) * 0.6 + noise2(x * 0.11, z * 0.11) * 0.3;
  const alt = smoothstep(28, 80, h);
  let r = 0.4 + n * 0.1 + alt * 0.14;
  let g = 0.66 + n * 0.12 - alt * 0.12;
  let b = 0.2 + n * 0.05 + alt * 0.04;
  // 砂浜・水中
  const sand = 1 - smoothstep(0.6, 2.4, h);
  r = lerp(r, 0.86, sand);
  g = lerp(g, 0.79, sand);
  b = lerp(b, 0.56, sand);
  const under = 1 - smoothstep(-5, -0.5, h);
  r = lerp(r, 0.4, under);
  g = lerp(g, 0.52, under);
  b = lerp(b, 0.5, under);
  // 岩肌
  const rock = 1 - smoothstep(0.6, 0.8, ny);
  const strata = Math.sin(h * 0.9 + n * 3) * 0.03;
  r = lerp(r, 0.55 + n * 0.1 + strata, rock);
  g = lerp(g, 0.5 + n * 0.08 + strata, rock);
  b = lerp(b, 0.44 + n * 0.07 + strata, rock);
  // 雪
  const snow = smoothstep(68, 80, h + n * 10) * smoothstep(0.4, 0.7, ny);
  r = lerp(r, 0.95, snow);
  g = lerp(g, 0.96, snow);
  b = lerp(b, 1.0, snow);
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

export interface TerrainBuild {
  mesh: THREE.Mesh;
  colors: Float32Array; // sRGB
}

export function buildTerrain(): TerrainBuild {
  const g = getGrid();
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, g[i]);
  geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const lin = new Float32Array(pos.count * 3);
  const srgb = new Float32Array(pos.count * 3);
  const tmp = [0, 0, 0];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    terrainColorRGB(pos.getY(i), nor.getY(i), pos.getX(i), pos.getZ(i), tmp);
    c.setRGB(tmp[0], tmp[1], tmp[2], THREE.SRGBColorSpace);
    lin[i * 3] = c.r;
    lin[i * 3 + 1] = c.g;
    lin[i * 3 + 2] = c.b;
    srgb[i * 3] = tmp[0];
    srgb[i * 3 + 1] = tmp[1];
    srgb[i * 3 + 2] = tmp[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(lin, 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        float th(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tn2(vec2 p){
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(th(i), th(i + vec2(1.0, 0.0)), f.x), mix(th(i + vec2(0.0, 1.0)), th(i + vec2(1.0, 1.0)), f.x), f.y);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float fd = 1.0 - smoothstep(30.0, 150.0, length(vViewPosition));
        float d1 = tn2(vWPos.xz * 0.16);
        float d2 = tn2(vWPos.xz * 0.85);
        float d3 = tn2(vWPos.xz * 3.7);
        float dn = 0.80 + 0.17 * d1 + (0.11 * d2 + 0.08 * d3) * fd;
        diffuseColor.rgb *= dn;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.07, 1.03, 0.88), smoothstep(0.4, 0.8, d1) * 0.55);`
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, colors: srgb };
}

/** ミニマップ用の地形画像（ブラウザ専用） */
export function buildMapCanvas(colors: Float32Array): HTMLCanvasElement {
  const W = SEG + 1;
  const g = getGrid();
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = W;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, W);
  for (let row = 0; row < W; row++) {
    for (let col = 0; col < W; col++) {
      const i = row * W + col;
      const hl = g[row * W + Math.max(col - 1, 0)];
      const hr = g[row * W + Math.min(col + 1, W - 1)];
      const hu = g[Math.max(row - 1, 0) * W + col];
      const hd = g[Math.min(row + 1, W - 1) * W + col];
      const shade = clamp(0.88 + ((hl - hr) * 0.5 + (hu - hd) * 0.5) * 0.06, 0.55, 1.25);
      let r = colors[i * 3] * shade;
      let gg = colors[i * 3 + 1] * shade;
      let b = colors[i * 3 + 2] * shade;
      const h = g[i];
      if (h < WATER_LEVEL) {
        const t = smoothstep(0, 7, -h);
        r = lerp(0.3, 0.16, t);
        gg = lerp(0.62, 0.38, t);
        b = lerp(0.82, 0.7, t);
      }
      img.data[i * 4] = clamp(r, 0, 1) * 255;
      img.data[i * 4 + 1] = clamp(gg, 0, 1) * 255;
      img.data[i * 4 + 2] = clamp(b, 0, 1) * 255;
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** 標高マップ（等高線つき）。ブラウザ専用 */
export function buildElevationCanvas(): HTMLCanvasElement {
  const W = SEG + 1;
  const g = getGrid();
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = W;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, W);
  const stops: [number, number, number, number][] = [
    [0, 0.8, 0.88, 0.58],
    [10, 0.62, 0.8, 0.45],
    [26, 0.86, 0.8, 0.46],
    [46, 0.72, 0.56, 0.38],
    [68, 0.84, 0.8, 0.76],
    [100, 1, 1, 1],
  ];
  const ramp = (h: number): [number, number, number] => {
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (h <= b[0]) {
        const t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
        return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
      }
    }
    return [1, 1, 1];
  };
  for (let row = 0; row < W; row++) {
    for (let col = 0; col < W; col++) {
      const i = row * W + col;
      const h = g[i];
      let r: number, gg: number, b: number;
      if (h < WATER_LEVEL) {
        const t = smoothstep(0, 7, -h);
        r = lerp(0.3, 0.14, t);
        gg = lerp(0.62, 0.36, t);
        b = lerp(0.82, 0.68, t);
      } else {
        [r, gg, b] = ramp(h);
        const hl = g[row * W + Math.max(col - 1, 0)];
        const hr = g[row * W + Math.min(col + 1, W - 1)];
        const hu = g[Math.max(row - 1, 0) * W + col];
        const hd = g[Math.min(row + 1, W - 1) * W + col];
        const shade = clamp(0.92 + ((hl - hr) * 0.5 + (hu - hd) * 0.5) * 0.05, 0.6, 1.2);
        r *= shade;
        gg *= shade;
        b *= shade;
        const c8 = Math.floor(h / 8);
        const right = g[row * W + Math.min(col + 1, W - 1)];
        const down = g[Math.min(row + 1, W - 1) * W + col];
        if (Math.floor(right / 8) !== c8 || Math.floor(down / 8) !== c8) {
          const k = c8 % 5 === 0 ? 0.5 : 0.72;
          r *= k;
          gg *= k;
          b *= k;
        }
      }
      img.data[i * 4] = clamp(r, 0, 1) * 255;
      img.data[i * 4 + 1] = clamp(gg, 0, 1) * 255;
      img.data[i * 4 + 2] = clamp(b, 0, 1) * 255;
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** 気温（℃）。標高で寒く、南東の低地（砂漠）は昼に暑くなる。hour: 0-24, weather: 0-1 */
export function temperatureAt(x: number, z: number, hour: number, weather = 0): number {
  const h = heightAt(x, z);
  let t = 17;
  // 標高による寒さ（台地36mまでは快適圏）
  t -= Math.max(0, h - 38) * 0.55;
  // 日周
  const day = Math.sin(((hour - 6) / 12) * Math.PI); // 6時0 → 12時1 → 18時0
  t += day * 3 - 2.5;
  // 砂漠：南東の低地。昼だけ強く暑くなる
  const desertD = Math.hypot(x - 185, z - 195);
  const desert = (1 - smoothstep(70, 150, desertD)) * (1 - smoothstep(18, 40, h));
  t += desert * Math.max(0, day) * 24;
  // 雨で冷える
  t -= weather * 3;
  if (h < WATER_LEVEL + 0.5) t -= 1;
  return t;
}

export type TempKind = 'freezing' | 'cold' | 'hot' | 'scorching' | 'comfort';
/** 気温の厳しさ。0=快適, 1=つらい, 2=危険 */
export function tempSeverity(temp: number): { kind: TempKind; severity: number } {
  if (temp <= -6) return { kind: 'freezing', severity: 2 };
  if (temp < 1) return { kind: 'cold', severity: 1 };
  if (temp > 38) return { kind: 'scorching', severity: 2 };
  if (temp > 32) return { kind: 'hot', severity: 1 };
  return { kind: 'comfort', severity: 0 };
}

/** 平らで陸地の場所を探す（スパイラル探索） */
export function findSpot(
  cx: number,
  cz: number,
  opts: { minH?: number; maxH?: number; flat?: number; maxR?: number } = {}
): { x: number; z: number } {
  const minH = opts.minH ?? 3;
  const maxH = opts.maxH ?? 45;
  const flat = opts.flat ?? 1.3;
  const maxR = opts.maxR ?? 90;
  const ok = (x: number, z: number) => {
    if (Math.abs(x) > HALF - 60 || Math.abs(z) > HALF - 60) return false;
    const h0 = heightAt(x, z);
    if (h0 < minH || h0 > maxH) return false;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const h = heightAt(x + Math.cos(a) * 5, z + Math.sin(a) * 5);
      if (Math.abs(h - h0) > flat || h < minH - 1) return false;
    }
    return true;
  };
  if (ok(cx, cz)) return { x: cx, z: cz };
  for (let r = 6; r <= maxR; r += 6) {
    const n = Math.max(8, Math.floor(r / 2));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (ok(x, z)) return { x, z };
    }
  }
  return { x: cx, z: cz };
}
