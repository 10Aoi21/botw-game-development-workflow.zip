import * as THREE from "three";
import { fbm, ridge, noise2, clamp, smoothstep, lerp, mulberry32 } from "../core/noise";

/** 地形：高さ場・バイオーム・頂点色・メッシュ生成。
 * heightAt はメッシュ頂点と物理判定で完全に同一の関数を使う。 */

export const WORLD = 1024;
export const HALF = WORLD / 2;
export const WATER_LEVEL = 0;

/** 湖（中心・半径・深さ） */
export const LAKES = [
  { x: 150, z: -135, r: 100, depth: 7 },
  { x: -175, z: -185, r: 62, depth: 6 },
  { x: -70, z: 215, r: 55, depth: 5.5 },
  { x: 215, z: 120, r: 45, depth: 5 },
];

/** 起点台地 */
export const PLATEAU = { x: 0, z: 20, top: 16, r: 64 };

/** リージョン定義（バナー・地図ラベル用） */
export const REGIONS: { name: string; sub: string; test: (x: number, z: number, h: number) => boolean }[] = [
  { name: "始まりの台地", sub: "旅立ちの地", test: (x, z) => Math.hypot(x - PLATEAU.x, z - PLATEAU.z) < PLATEAU.r + 14 && heightAt(x, z) > PLATEAU.top - 6 },
  { name: "雲見の山脈", sub: "雪をかぶった峰々", test: (x, z, h) => z < -210 && h > 26 },
  { name: "灼砂の砂漠", sub: "昼は灼ける砂丘", test: (x) => x > 235 },
  { name: "翠風の森", sub: "木々の濃い森", test: (x, z) => x < -215 && z > -160 },
  { name: "鏡湖の縁", sub: "静かな水辺", test: (x, z, h) => h < 3 && LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.r + 40) },
  { name: "碧草原", sub: "風の走る広野", test: (x, z) => z >= -160 && x >= -215 && x <= 235 },
];

export function regionAt(x: number, z: number): { name: string; sub: string } {
  const h = heightAt(x, z);
  for (const r of REGIONS) if (r.test(x, z, h)) return { name: r.name, sub: r.sub };
  return { name: "碧草原", sub: "風の走る広野" };
}

/** その場所が砂漠か（色・可燃性に使う） */
export function isDesert(x: number, z: number) {
  return x > 235;
}
/** その場所が雪帯か */
export function isSnowy(x: number, z: number, h: number) {
  return (z < -210 && h > 24) || h > 58;
}

/** 地形高さ（全システム共通） */
export function heightAt(x: number, z: number): number {
  // 基礦の起伏
  let h = fbm(x * 0.0045 + 11.3, z * 0.0045 - 7.1, 4) * 24;
  h += fbm(x * 0.016, z * 0.016, 3) * 5.5;

  // 中央の始まりの台地（ Cliff 付きの平坦）
  const dc = Math.hypot(x - PLATEAU.x, z - PLATEAU.z);
  const plate = PLATEAU.top + fbm(x * 0.02, z * 0.02, 2) * 1.6;
  h = lerp(h, plate, 1 - smoothstep(PLATEAU.r - 8, PLATEAU.r + 16, dc));

  // 北の山脈（リッジノイズ）
  const nm = smoothstep(-185, -330, z);
  if (nm > 0) {
    const r = ridge(x * 0.0075 + 3.1, z * 0.0075, 4);
    h += nm * (26 + r * r * 78);
  }

  // 東の砂漠（砂丘）
  const dm = smoothstep(215, 330, x);
  if (dm > 0) {
    const dunes = Math.sin(x * 0.042) * Math.cos(z * 0.035) * 3.4 + fbm(x * 0.012 + 9, z * 0.012, 3) * 4.5;
    h = lerp(h, 7 + dunes, dm * 0.88);
  }

  // 西の森の丘
  const wm = smoothstep(-200, -330, x);
  if (wm > 0) h += wm * fbm(x * 0.011, z * 0.011 + 4, 3) * 12;

  // 湖（鉢状に掘って水面下へ）
  for (const l of LAKES) {
    const d = Math.hypot(x - l.x, z - l.z);
    const g = Math.exp(-(d * d) / (2 * (l.r * 0.5) * (l.r * 0.5)));
    if (g > 0.004) h = lerp(h, -l.depth * g - 0.4, Math.min(1, g * 1.6));
  }

  // 世界の端は海に落ちる
  const edge = smoothstep(440, 505, Math.max(Math.abs(x), Math.abs(z)));
  h = lerp(h, -9, edge);

  return h;
}

/** 法線のY（0=垂直, 1=平坦） */
export function normalY(x: number, z: number, eps = 1.2): number {
  const hl = heightAt(x - eps, z);
  const hr = heightAt(x + eps, z);
  const hd = heightAt(x, z - eps);
  const hu = heightAt(x, z + eps);
  const nx = hl - hr;
  const nz = hd - hu;
  const ny = 2 * eps;
  const len = Math.hypot(nx, ny, nz);
  return ny / len;
}

export type Biome = "grass" | "rock" | "snow" | "sand" | "water" | "dirt";

export function biomeAt(x: number, z: number, h: number, ny: number): Biome {
  if (h < WATER_LEVEL - 0.4) return "water";
  if (isDesert(x, z) && h < 40) return ny < 0.62 ? "rock" : "sand";
  if (isSnowy(x, z, h)) return ny < 0.55 ? "rock" : "snow";
  if (ny < 0.62) return "rock";
  if (h < WATER_LEVEL + 1.4) return "sand";
  if (noise2(x * 0.03 + 40, z * 0.03) > 0.62) return "dirt";
  return "grass";
}

const COLS: Record<Biome, [number, number, number]> = {
  grass: [0.36, 0.56, 0.24],
  rock: [0.47, 0.44, 0.4],
  snow: [0.92, 0.95, 0.98],
  sand: [0.83, 0.74, 0.52],
  water: [0.5, 0.62, 0.55],
  dirt: [0.5, 0.44, 0.3],
};

/** 頂点色（0..1 sRGB相当）。地図画像と共通。 */
export function colorAt(x: number, z: number, h: number, ny: number, out: [number, number, number]) {
  const b = biomeAt(x, z, h, ny);
  const c = COLS[b];
  // ざらつき・淡いムラ
  const n = noise2(x * 0.09, z * 0.09) * 0.12 + noise2(x * 0.35 + 7, z * 0.35) * 0.06;
  const v = 1 + n;
  // 高度によるグラデ（草地が高く明るく、岩肌は暗め）
  const alt = b === "grass" ? 1 + smoothstep(20, 60, h) * 0.25 : 1;
  out[0] = clamp(c[0] * v * alt, 0, 1);
  out[1] = clamp(c[1] * v * alt, 0, 1);
  out[2] = clamp(c[2] * v * (b === "rock" ? 0.95 : alt), 0, 1);
}

/** バイオーム上の「好ましい場所」を探す（平地・水中でない・世界内） */
export function findSpot(rng: () => number, ok: (x: number, z: number, h: number, ny: number) => boolean, tries = 3000): { x: number; z: number } | null {
  for (let i = 0; i < tries; i++) {
    const x = (rng() * 2 - 1) * (HALF - 70);
    const z = (rng() * 2 - 1) * (HALF - 70);
    const h = heightAt(x, z);
    const ny = normalY(x, z);
    if (ok(x, z, h, ny)) return { x, z };
  }
  return null;
}

/** 地形メッシュ（頂点色つき・スムーズシェーディング） */
export function buildTerrainMesh(): THREE.Mesh {
  const SEG = 288;
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const rgb: [number, number, number] = [0, 0, 0];
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const ny = normalY(x, z, 2.4);
    colorAt(x, z, h, ny, rgb);
    col.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
    cols[i * 3] = col.r;
    cols[i * 3 + 1] = col.g;
    cols[i * 3 + 2] = col.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "terrain";
  return mesh;
}

export interface ShrineIcon {
  x: number;
  z: number;
  state: string;
  done: boolean;
}
export interface TowerIcon {
  x: number;
  z: number;
  active: boolean;
}

/** ミニマップ・マップ画面用のオフスクリーン地図画像 */
export function renderMapCanvas(size = 512): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const rgb: [number, number, number] = [0, 0, 0];
  const col = new THREE.Color();
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px / (size - 1)) * WORLD - HALF;
      const z = (py / (size - 1)) * WORLD - HALF;
      const h = heightAt(x, z);
      const ny = normalY(x, z, 2);
      colorAt(x, z, h, ny, rgb);
      // 水は青く、斜面は陰をつける（見やすい地形図に）
      if (h < WATER_LEVEL) {
        const d = clamp(-h / 8, 0, 1);
        col.setRGB(0.16 + (1 - d) * 0.1, 0.38 + (1 - d) * 0.14, 0.6 + (1 - d) * 0.18, THREE.SRGBColorSpace);
      } else {
        const shade = 0.72 + ny * 0.28 + (h > 50 ? 0.1 : 0);
        col.setRGB(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, THREE.SRGBColorSpace);
      }
      const o = (py * size + px) * 4;
      img.data[o] = Math.round(col.r * 255);
      img.data[o + 1] = Math.round(col.g * 255);
      img.data[o + 2] = Math.round(col.b * 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** プレイヤー初期スポーン（台地の中央やや南） */
export function spawnPoint(): { x: number; z: number; y: number } {
  const rng = mulberry32(7);
  const x = PLATEAU.x + (rng() * 2 - 1) * 20;
  const z = PLATEAU.z + (rng() * 2 - 1) * 20;
  return { x, z, y: heightAt(x, z) };
}
