import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noise2 } from './noise';
import { HAND_WEAPON_IDS, type WeaponId } from './weapons';

export const lam = (color: string, o: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, ...o });

// ── トゥーン調マテリアル（キャラクター用）と輪郭線 ──
let toonGrad: THREE.DataTexture | null = null;
function gradient() {
  if (!toonGrad) {
    toonGrad = new THREE.DataTexture(new Uint8Array([92, 168, 232, 255]), 4, 1, THREE.RedFormat);
    toonGrad.minFilter = THREE.NearestFilter;
    toonGrad.magFilter = THREE.NearestFilter;
    toonGrad.needsUpdate = true;
  }
  return toonGrad;
}
export const tn = (color: string, o: THREE.MeshToonMaterialParameters = {}) =>
  new THREE.MeshToonMaterial({ color, gradientMap: gradient(), ...o });

export type EnemyKind = 'grunt' | 'archer' | 'brute' | 'boss';

const outlineMat = new THREE.MeshBasicMaterial({ color: '#1d1620', side: THREE.BackSide });
outlineMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * 0.016;');
};

/** 子のメッシュに輪郭線（裏面を膨らませたメッシュ）を足す */
export function addOutlines(root: THREE.Object3D) {
  const targets: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o.userData.noOutline) return;
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const r = (m.geometry.boundingSphere?.radius ?? 1) * Math.max(m.scale.x, m.scale.y, m.scale.z);
      if (r > 0.05) targets.push(m);
    }
    o.children.forEach(walk);
  };
  walk(root);
  for (const m of targets) {
    const ol = new THREE.Mesh(m.geometry, outlineMat);
    ol.castShadow = false;
    ol.receiveShadow = false;
    m.add(ol);
  }
}

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  parent.add(m);
  return m;
}

// ───────────── 武器（手に持つ／落ちている） ─────────────
/** グループは原点基準。持ち手側で position/rotation を決める */
export function buildWeaponGroup(id: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const steel = lam('#dfe8ee', { emissive: '#2a3742' });
  const gold = lam('#d9b34a');
  const wood = lam('#6b4a2a');
  const bone = lam('#efe6cf');
  if (id === 'sword') {
    add(g, new THREE.BoxGeometry(0.055, 0.85, 0.016), steel, 0, 0.55, 0);
    add(g, new THREE.BoxGeometry(0.24, 0.045, 0.06), gold, 0, 0.1, 0);
    add(g, new THREE.CylinderGeometry(0.026, 0.026, 0.16, 8), wood, 0, -0.01, 0);
    add(g, new THREE.SphereGeometry(0.035, 8, 8), gold, 0, -0.1, 0);
  } else if (id === 'axe') {
    add(g, new THREE.CylinderGeometry(0.032, 0.038, 1.0, 8), wood, 0, 0.3, 0);
    const head = add(g, new THREE.BoxGeometry(0.06, 0.26, 0.24), steel, 0, 0.74, 0.13);
    head.scale.set(1, 1, 1);
    add(g, new THREE.BoxGeometry(0.05, 0.2, 0.1), gold, 0, 0.74, 0.01);
    add(g, new THREE.ConeGeometry(0.07, 0.16, 6), steel, 0, 0.74, 0.3).rotation.x = Math.PI / 2;
    add(g, new THREE.SphereGeometry(0.04, 8, 8), gold, 0, -0.2, 0);
  } else if (id === 'spear') {
    add(g, new THREE.CylinderGeometry(0.022, 0.026, 1.5, 7), wood, 0, 0.5, 0);
    add(g, new THREE.ConeGeometry(0.07, 0.34, 6), steel, 0, 1.4, 0);
    add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.1, 8), gold, 0, 1.2, 0);
    add(g, new THREE.SphereGeometry(0.03, 8, 8), gold, 0, -0.26, 0);
  } else if (id === 'greatsword') {
    add(g, new THREE.BoxGeometry(0.13, 1.25, 0.035), steel, 0, 0.78, 0);
    add(g, new THREE.BoxGeometry(0.1, 0.2, 0.045), gold, 0, 0.14, 0);
    add(g, new THREE.BoxGeometry(0.44, 0.07, 0.09), gold, 0, 0.16, 0);
    add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), wood, 0, -0.02, 0);
    add(g, new THREE.SphereGeometry(0.05, 8, 8), gold, 0, -0.17, 0);
  } else {
    // club
    add(g, new THREE.CylinderGeometry(0.13, 0.06, 0.72, 9), bone, 0, 0.34, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(g, new THREE.ConeGeometry(0.03, 0.12, 5), bone, Math.cos(a) * 0.11, 0.5 + (i % 2) * 0.1, Math.sin(a) * 0.11).rotation.z = Math.cos(a) * 1.2;
    }
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.18, 7), wood, 0, -0.1, 0);
  }
  return g;
}

// ───────────── 主人公（旅人） ─────────────
export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  sword: THREE.Group;
  weapons: Record<string, THREE.Group>;
  shield: THREE.Group;
  glider: THREE.Group;
  scarf: THREE.Group;
  armorHat: THREE.Group;
  armorHatMat: THREE.MeshToonMaterial;
  mats: THREE.MeshToonMaterial[];
}

export function createHero(): Rig {
  const skin = tn('#f1c7a0');
  const jacket = tn('#2a8c82');
  const scarfM = tn('#d94a3a', { side: THREE.DoubleSide });
  const pants = tn('#5b4a3a');
  const boots = tn('#3d2a1c');
  const hair = tn('#3b2a20');
  const belt = tn('#8a6a3a');
  const dark = tn('#1a1410');
  const mats = [skin, jacket, scarfM, pants, boots, hair, belt];

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mkLeg = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.82, 0);
    add(g, new THREE.CapsuleGeometry(0.095, 0.5, 4, 8), pants, 0, -0.38, 0);
    add(g, new THREE.BoxGeometry(0.17, 0.16, 0.3), boots, 0, -0.76, 0.04);
    body.add(g);
    return g;
  };
  const legL = mkLeg(0.13);
  const legR = mkLeg(-0.13);

  const torso = add(body, new THREE.CapsuleGeometry(0.2, 0.34, 4, 10), jacket, 0, 1.15, 0);
  torso.scale.z = 0.8;
  add(body, new THREE.CylinderGeometry(0.23, 0.3, 0.3, 10), jacket, 0, 0.88, 0);
  add(body, new THREE.CylinderGeometry(0.225, 0.225, 0.06, 10), belt, 0, 0.98, 0);

  const head = new THREE.Group();
  head.position.set(0, 1.56, 0);
  body.add(head);
  add(head, new THREE.SphereGeometry(0.17, 14, 12), skin);
  const hairTop = add(head, new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.03, -0.02);
  hairTop.rotation.x = -0.25;
  add(head, new THREE.ConeGeometry(0.07, 0.2, 6), hair, 0, 0.06, -0.2).rotation.x = -2.0;
  add(head, new THREE.SphereGeometry(0.022, 6, 6), dark, 0.065, 0.0, 0.155);
  add(head, new THREE.SphereGeometry(0.022, 6, 6), dark, -0.065, 0.0, 0.155);

  add(body, new THREE.TorusGeometry(0.15, 0.05, 6, 14), scarfM, 0, 1.4, 0).rotation.x = Math.PI / 2;
  const scarf = new THREE.Group();
  scarf.position.set(0, 1.4, -0.16);
  body.add(scarf);
  add(scarf, new THREE.BoxGeometry(0.11, 0.42, 0.02), scarfM, 0, -0.2, 0);

  const mkArm = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 1.36, 0);
    add(g, new THREE.CapsuleGeometry(0.062, 0.36, 4, 8), jacket, 0, -0.22, 0);
    add(g, new THREE.SphereGeometry(0.07, 8, 8), skin, 0, -0.5, 0);
    body.add(g);
    return g;
  };
  const armL = mkArm(0.3);
  const armR = mkArm(-0.3);

  // 剣
  const weapons: Record<string, THREE.Group> = {};
  for (const id of HAND_WEAPON_IDS) {
    const wg = buildWeaponGroup(id);
    wg.position.set(0, -0.5, 0.03);
    wg.rotation.x = 1.0;
    wg.visible = id === 'sword';
    armR.add(wg);
    weapons[id] = wg;
  }
  const sword = weapons.sword;

  // 盾
  const shield = new THREE.Group();
  const sh = tn('#c9a24a');
  add(shield, new THREE.CylinderGeometry(0.3, 0.3, 0.05, 18), tn('#2d5b8a'), 0, 0, 0).rotation.x = Math.PI / 2;
  add(shield, new THREE.TorusGeometry(0.3, 0.03, 6, 20), sh, 0, 0, 0.0);
  add(shield, new THREE.SphereGeometry(0.07, 8, 8), sh, 0, 0, 0.04);
  shield.position.set(0, 1.15, -0.27);
  shield.rotation.x = -0.15;
  body.add(shield);

  // パラセール
  const glider = new THREE.Group();
  glider.position.set(0, 2.05, -0.05);
  const gg = new THREE.PlaneGeometry(2.7, 1.4, 12, 1);
  const gp = gg.attributes.position as THREE.BufferAttribute;
  const gc = new Float32Array(gp.count * 3);
  const c1 = new THREE.Color('#d94a3a');
  const c2 = new THREE.Color('#f6ecd0');
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const y = gp.getY(i);
    gp.setXYZ(i, x, -0.28 * Math.pow(x / 1.35, 2) + 0.06 * (y / 0.7), y);
    const c = Math.floor((x + 1.35) / 0.45) % 2 === 0 ? c1 : c2;
    gc[i * 3] = c.r;
    gc[i * 3 + 1] = c.g;
    gc[i * 3 + 2] = c.b;
  }
  gg.setAttribute('color', new THREE.BufferAttribute(gc, 3));
  gg.computeVertexNormals();
  add(glider, gg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0, 0, 0);
  add(glider, new THREE.CylinderGeometry(0.02, 0.02, 0.55, 6), tn('#6b4a2a'), 0, -0.3, 0);
  glider.visible = false;
  glider.userData.noOutline = true;
  body.add(glider);

  // 防具の頭装備（装備時に可視化・色変更）
  const armorHatMat = tn('#c9a86a');
  const armorHat = new THREE.Group();
  armorHat.position.set(0, 1.74, -0.02);
  add(armorHat, new THREE.CylinderGeometry(0.26, 0.28, 0.05, 14), armorHatMat, 0, 0.02, 0);
  add(armorHat, new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), armorHatMat, 0, 0.05, 0);
  armorHat.visible = false;
  body.add(armorHat);

  addOutlines(root);
  return { root, body, head, armL, armR, legL, legR, sword, weapons, shield, glider, scarf, armorHat, armorHatMat, mats };
}

// ───────────── 敵（コボルド） ─────────────
export interface EnemyRig {
  root: THREE.Group;
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  mats: THREE.MeshToonMaterial[];
}

export function createKobold(variant = 0, kind: EnemyKind = 'grunt'): EnemyRig {
  const skinC = kind === 'archer' ? '#5f9c86' : kind === 'boss' ? '#6a4a8a' : kind === 'brute' ? '#a5533e' : ['#7b6fb0', '#b06f6f', '#6f9ab0'][variant % 3];
  const skin = tn(skinC);
  const belly = tn('#e0b98a');
  const bone = tn('#efe6cf');
  const wood = tn('#6b4a2a');
  const cloth = tn('#7a3b2e');
  const dark = tn('#150f14');
  const eye = tn('#ffe36a', { emissive: '#aa8800' });
  const mats = [skin, belly, bone, wood, cloth];

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mkLeg = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.6, 0);
    add(g, new THREE.CapsuleGeometry(0.1, 0.32, 4, 8), skin, 0, -0.26, 0);
    add(g, new THREE.BoxGeometry(0.18, 0.1, 0.26), dark, 0, -0.52, 0.04);
    body.add(g);
    return g;
  };
  const legL = mkLeg(0.16);
  const legR = mkLeg(-0.16);
  const torso = add(body, new THREE.SphereGeometry(0.34, 12, 10), skin, 0, 0.95, 0);
  torso.scale.set(1, 1.05, 0.85);
  const bel = add(body, new THREE.SphereGeometry(0.27, 10, 8), belly, 0, 0.88, 0.1);
  bel.scale.set(1, 1, 0.7);
  add(body, new THREE.CylinderGeometry(0.3, 0.36, 0.22, 10), cloth, 0, 0.66, 0);

  const head = new THREE.Group();
  head.position.set(0, 1.46, 0.04);
  body.add(head);
  add(head, new THREE.SphereGeometry(0.24, 14, 12), skin);
  add(head, new THREE.BoxGeometry(0.2, 0.12, 0.16), skin, 0, -0.07, 0.2);
  add(head, new THREE.ConeGeometry(0.06, 0.2, 6), bone, 0.12, 0.26, 0.02).rotation.z = -0.3;
  add(head, new THREE.ConeGeometry(0.06, 0.2, 6), bone, -0.12, 0.26, 0.02).rotation.z = 0.3;
  add(head, new THREE.ConeGeometry(0.06, 0.26, 5), skin, 0.28, 0.04, 0).rotation.z = -1.3;
  add(head, new THREE.ConeGeometry(0.06, 0.26, 5), skin, -0.28, 0.04, 0).rotation.z = 1.3;
  add(head, new THREE.SphereGeometry(0.045, 8, 8), eye, 0.09, 0.06, 0.2);
  add(head, new THREE.SphereGeometry(0.045, 8, 8), eye, -0.09, 0.06, 0.2);
  add(head, new THREE.BoxGeometry(0.16, 0.03, 0.02), dark, 0, -0.09, 0.285);

  const mkArm = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 1.2, 0);
    add(g, new THREE.CapsuleGeometry(0.075, 0.38, 4, 8), skin, 0, -0.26, 0);
    body.add(g);
    return g;
  };
  const armL = mkArm(0.4);
  const armR = mkArm(-0.4);
  const club = new THREE.Group();
  club.position.set(0, -0.5, 0.05);
  club.rotation.x = 1.0;
  add(club, new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), wood, 0, 0.1, 0);
  add(club, new THREE.CylinderGeometry(0.14, 0.07, 0.5, 10), wood, 0, 0.52, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    add(club, new THREE.ConeGeometry(0.03, 0.08, 5), bone, Math.cos(a) * 0.13, 0.56 + (i % 2) * 0.1, Math.sin(a) * 0.13);
  }
  if (kind === 'archer') {
    const bow = createBow();
    bow.position.set(0, -0.48, 0.06);
    armL.add(bow);
  } else {
    armR.add(club);
  }
  if (kind === 'brute') {
    root.scale.setScalar(1.55);
    club.scale.setScalar(1.3);
  }
  if (kind === 'boss') {
    // 星喰いの荒神：巨大な体躯に星屑の角冠と巨棍、輝く目
    root.scale.setScalar(3.1);
    club.scale.setScalar(1.7);
    const crownMat = tn('#ffd36a', { emissive: '#8a6400' });
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + i * 0.45;
      add(head, new THREE.ConeGeometry(0.05, 0.34, 5), crownMat, Math.sin(a) * 0.2, 0.3, -0.05).rotation.z = -a * 0.8;
    }
    add(head, new THREE.SphereGeometry(0.05, 8, 8), tn('#ffe36a', { emissive: '#ffaa00' }), 0, 0.52, 0);
    const shardMat = tn('#9ff4ff', { emissive: '#2ad4ff' });
    add(body, new THREE.OctahedronGeometry(0.12, 0), shardMat, 0, 1.05, 0.34);
    add(body, new THREE.OctahedronGeometry(0.09, 0), shardMat, 0.22, 0.82, 0.3);
    add(body, new THREE.OctahedronGeometry(0.09, 0), shardMat, -0.22, 0.82, 0.3);
  }
  addOutlines(root);
  return { root, body, armL, armR, legL, legR, mats };
}

// ───────────── 地図売りの老婆 ─────────────
export function createMapper(): THREE.Group {
  const g = new THREE.Group();
  const robe = tn('#8a4f7d');
  const skin = tn('#e3b896');
  const gray = tn('#d8d8dc');
  const brown = tn('#7a5530');
  add(g, new THREE.CylinderGeometry(0.2, 0.42, 1.05, 12), robe, 0, 0.52, 0);
  add(g, new THREE.SphereGeometry(0.26, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), tn('#c9779e'), 0, 0.98, 0).scale.set(1, 0.7, 1);
  add(g, new THREE.SphereGeometry(0.15, 12, 10), skin, 0, 1.2, 0.02);
  add(g, new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), gray, 0, 1.24, -0.02);
  add(g, new THREE.SphereGeometry(0.09, 8, 8), gray, 0, 1.38, -0.08);
  const gl = new THREE.TorusGeometry(0.045, 0.008, 5, 12);
  add(g, gl, tn('#333'), 0.06, 1.22, 0.15, false);
  add(g, gl, tn('#333'), -0.06, 1.22, 0.15, false);
  add(g, new THREE.BoxGeometry(0.42, 0.55, 0.26), brown, 0, 0.8, -0.32);
  for (let i = 0; i < 3; i++) {
    add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), tn('#f4ecd2'), -0.15 + i * 0.15, 1.12, -0.32).rotation.z = Math.PI / 2 * (i % 2 ? 0.3 : 0);
  }
  add(g, new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6), tn('#5a3d22'), 0.38, 0.7, 0.15);
  add(g, new THREE.SphereGeometry(0.06, 6, 6), tn('#d9b34a'), 0.38, 1.42, 0.15);
  const arm = add(g, new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), robe, 0.28, 0.85, 0.1);
  arm.rotation.z = -0.3;
  addOutlines(g);
  return g;
}

// ───────────── 観測塔 ─────────────
export interface TowerModel {
  group: THREE.Group;
  accent: THREE.MeshLambertMaterial;
  core: THREE.Mesh;
  beam: THREE.Mesh;
}

export function createTower(H: number): TowerModel {
  const g = new THREE.Group();
  const stone = lam('#ddd7c6');
  const dark = lam('#8b8576');
  const accent = lam('#ff9a3c', { emissive: '#ff6a10', emissiveIntensity: 0.9 });
  add(g, new THREE.CylinderGeometry(3, 3, H, 18), stone, 0, H / 2, 0);
  for (let y = 6; y < H - 2; y += 9) {
    add(g, new THREE.TorusGeometry(3.08, 0.2, 6, 28), accent, 0, y, 0).rotation.x = Math.PI / 2;
  }
  // 縦の装飾
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    add(g, new THREE.BoxGeometry(0.25, H - 4, 0.15), dark, Math.cos(a) * 3.02, H / 2, Math.sin(a) * 3.02).rotation.y = -a + Math.PI / 2;
  }
  add(g, new THREE.CylinderGeometry(6.4, 5.4, 0.9, 24), stone, 0, H, 0);
  add(g, new THREE.TorusGeometry(6.3, 0.15, 6, 36), accent, 0, H + 1.1, 0).rotation.x = Math.PI / 2;
  const core = add(g, new THREE.OctahedronGeometry(1.2, 0), accent, 0, H + 4.5, 0);
  add(g, new THREE.ConeGeometry(0.9, 3, 8), dark, 0, H + 1.9, 0);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 0.7, 500, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: '#52e4ff', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  );
  beam.position.y = H + 250;
  beam.visible = false;
  g.add(beam);
  return { group: g, accent, core, beam };
}

// ───────────── 祠 ─────────────
export function createShrine(): { group: THREE.Group; glow: THREE.MeshLambertMaterial } {
  const g = new THREE.Group();
  const stone = lam('#b9b3a2');
  const dark = lam('#8d8a80');
  const glow = lam('#ff9a3c', { emissive: '#ff6a10', emissiveIntensity: 1.0 });
  add(g, new THREE.BoxGeometry(7, 0.4, 6), dark, 0, 0.2, 0);
  add(g, new THREE.BoxGeometry(0.9, 4.4, 0.9), stone, 1.7, 2.4, 0.4);
  add(g, new THREE.BoxGeometry(0.9, 4.4, 0.9), stone, -1.7, 2.4, 0.4);
  add(g, new THREE.BoxGeometry(4.9, 0.9, 1.2), stone, 0, 4.85, 0.4);
  add(g, new THREE.BoxGeometry(2.5, 4.0, 0.2), glow, 0, 2.4, 0.2);
  add(g, new THREE.BoxGeometry(0.12, 3.8, 0.1), glow, 1.7, 2.4, 0.9);
  add(g, new THREE.BoxGeometry(0.12, 3.8, 0.1), glow, -1.7, 2.4, 0.9);
  const mound = add(g, new THREE.SphereGeometry(3.8, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), lam('#6f9a4e'), 0, 0.3, -2.4);
  mound.scale.set(1.15, 1.1, 0.9);
  return { group: g, glow };
}

// ───────────── 宝箱 ─────────────
export function createChest(): { group: THREE.Group; lid: THREE.Group } {
  const g = new THREE.Group();
  const wood = lam('#8a5a2e');
  const gold = lam('#d9b34a');
  add(g, new THREE.BoxGeometry(1.0, 0.5, 0.65), wood, 0, 0.25, 0);
  add(g, new THREE.BoxGeometry(1.04, 0.1, 0.69), gold, 0, 0.3, 0);
  const lid = new THREE.Group();
  lid.position.set(0, 0.5, -0.32);
  add(lid, new THREE.BoxGeometry(1.0, 0.22, 0.65), wood, 0, 0.11, 0.32);
  add(lid, new THREE.BoxGeometry(0.12, 0.26, 0.69), gold, 0, 0.12, 0.32);
  g.add(lid);
  return { group: g, lid };
}

// ───────────── たき火 ─────────────
export function createCampfire(): { group: THREE.Group; flame: THREE.Group } {
  const g = new THREE.Group();
  const wood = lam('#5a3d22');
  for (let i = 0; i < 4; i++) {
    const l = add(g, new THREE.CylinderGeometry(0.07, 0.07, 1.0, 6), wood, 0, 0.18, 0);
    l.rotation.z = Math.PI / 2 - 0.35;
    l.rotation.y = (i / 4) * Math.PI * 2;
  }
  const stones = lam('#7d7a72');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    add(g, new THREE.DodecahedronGeometry(0.16, 0), stones, Math.cos(a) * 0.7, 0.1, Math.sin(a) * 0.7);
  }
  const flame = new THREE.Group();
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 8), new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.9, fog: false }));
  f1.position.y = 0.6;
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 8), new THREE.MeshBasicMaterial({ color: '#ffe27a', fog: false }));
  f2.position.y = 0.45;
  flame.add(f1, f2);
  g.add(flame);
  return { group: g, flame };
}

export function createTent(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.ConeGeometry(1.9, 2.4, 6), lam('#7a5a3a'), 0, 1.2, 0);
  add(g, new THREE.ConeGeometry(1.92, 0.5, 6), lam('#a8452f'), 0, 2.0, 0);
  add(g, new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), lam('#4a3520'), 0, 3.0, 0);
  return g;
}

export function createBanner(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.07, 0.09, 4.2, 6), lam('#4a3520'), 0, 2.1, 0);
  const flag = add(g, new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshLambertMaterial({ color: '#7a2f6e', side: THREE.DoubleSide }), 0.7, 3.6, 0);
  flag.rotation.y = 0.2;
  add(g, new THREE.SphereGeometry(0.2, 8, 8), lam('#efe6cf'), 0, 4.3, 0);
  return g;
}

// ───────────── 拾えるアイテム ─────────────
export function createBow(): THREE.Group {
  const g = new THREE.Group();
  const r = 0.46;
  const arc = Math.PI * 0.82;
  const inner = new THREE.Group();
  const limb = new THREE.Mesh(new THREE.TorusGeometry(r, 0.024, 6, 18, arc), tn('#7a4b2a'));
  limb.rotation.z = -arc / 2;
  limb.position.x = -r;
  limb.castShadow = true;
  inner.add(limb);
  const chord = 2 * r * Math.sin(arc / 2);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, chord, 3), new THREE.MeshBasicMaterial({ color: '#efe6cf' }));
  str.position.x = r * Math.cos(arc / 2) - r;
  inner.add(str);
  inner.rotation.y = -Math.PI / 2;
  g.add(inner);
  return g;
}

export function createMushroom(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.035, 0.05, 0.16, 8), lam('#efe6cf'), 0, 0.08, 0);
  add(g, new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), lam('#c9773a', { emissive: '#2a1204' }), 0, 0.14, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(g, new THREE.SphereGeometry(0.014, 5, 5), lam('#fff4d8'), Math.cos(a) * 0.065, 0.2, Math.sin(a) * 0.065, false);
  }
  return g;
}

export function createHerb(): THREE.Group {
  const g = new THREE.Group();
  const leaf = lam('#58b84a', { emissive: '#12300c' });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const m = add(g, new THREE.SphereGeometry(0.07, 6, 5), leaf, Math.cos(a) * 0.1, 0.14, Math.sin(a) * 0.1, false);
    m.scale.set(0.5, 1.9, 0.9);
    m.rotation.y = -a;
    m.rotation.z = 0.35;
  }
  add(g, new THREE.SphereGeometry(0.035, 6, 6), lam('#ffe27a', { emissive: '#5a4400' }), 0, 0.26, 0, false);
  return g;
}

export function createHoney(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.1, 0.12, 0.2, 10), lam('#f0b429', { emissive: '#6a4400', emissiveIntensity: 0.7 }), 0, 0.1, 0);
  add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 10), lam('#7a5530'), 0, 0.22, 0);
  add(g, new THREE.SphereGeometry(0.035, 6, 6), lam('#f0b429', { emissive: '#6a4400' }), 0.1, 0.17, 0.02, false);
  return g;
}

export function createApple(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.SphereGeometry(0.17, 12, 10), lam('#d63a35', { emissive: '#400808' }), 0, 0.18, 0);
  add(g, new THREE.CylinderGeometry(0.012, 0.012, 0.1, 5), lam('#4a3520'), 0, 0.38, 0);
  const leaf = add(g, new THREE.SphereGeometry(0.06, 6, 6), lam('#4fa83a'), 0.05, 0.38, 0);
  leaf.scale.set(1.6, 0.3, 0.9);
  return g;
}

export function createPepper(): THREE.Group {
  const g = new THREE.Group();
  const bodyM = add(g, new THREE.ConeGeometry(0.09, 0.42, 8), lam('#e03a2a', { emissive: '#4a0800' }), 0, 0.22, 0);
  bodyM.rotation.set(Math.PI, 0, 0.25);
  add(g, new THREE.CylinderGeometry(0.03, 0.045, 0.1, 6), lam('#3d8a2f'), 0.05, 0.46, 0);
  return g;
}

export function createIceberry(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.SphereGeometry(0.15, 12, 10), lam('#5ac8e8', { emissive: '#0a3a4a' }), 0, 0.16, 0);
  add(g, new THREE.ConeGeometry(0.05, 0.14, 5), lam('#dff6ff', { emissive: '#2a6a8a' }), 0.07, 0.3, 0.03);
  add(g, new THREE.ConeGeometry(0.04, 0.11, 5), lam('#bfeaff', { emissive: '#2a5a7a' }), -0.08, 0.28, -0.03);
  return g;
}

/** ミナの店の屋台 */
export function createShopStall(): THREE.Group {
  const g = new THREE.Group();
  const wood = lam('#7a5530');
  const cloth = lam('#c9779e');
  add(g, new THREE.BoxGeometry(2.4, 0.12, 1.1), wood, 0, 0.95, 0);
  for (const [x, z] of [[-1.1, -0.45], [1.1, -0.45], [-1.1, 0.45], [1.1, 0.45]] as const) {
    add(g, new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), wood, x, 0.5, z);
  }
  for (const [x, z] of [[-1.1, -0.45], [1.1, -0.45]] as const) {
    add(g, new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), wood, x, 1.7, z);
  }
  const roof = add(g, new THREE.BoxGeometry(2.7, 0.06, 1.5), cloth, 0, 2.45, 0);
  roof.rotation.z = 0.08;
  add(g, new THREE.BoxGeometry(2.7, 0.02, 0.18), lam('#f4ecd2'), 0, 2.34, 0.7);
  // 並んだ品物っぽい小物
  add(g, new THREE.SphereGeometry(0.12, 8, 8), lam('#d63a35'), -0.7, 1.13, 0.1);
  add(g, new THREE.SphereGeometry(0.12, 8, 8), lam('#f0b429'), -0.4, 1.13, -0.1);
  add(g, new THREE.OctahedronGeometry(0.14, 0), lam('#3fd16b', { emissive: '#0a4a2a' }), 0.1, 1.15, 0.1);
  add(g, new THREE.BoxGeometry(0.5, 0.18, 0.3), lam('#a8502f'), 0.7, 1.1, 0);
  add(g, new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8), lam('#e8e0cc'), 1.0, 1.12, 0.2);
  return g;
}

export function createMeat(): THREE.Group {
  const g = new THREE.Group();
  const m = add(g, new THREE.SphereGeometry(0.2, 10, 8), lam('#a8502f', { emissive: '#2a0e05' }), 0, 0.2, 0);
  m.scale.set(1.2, 0.8, 0.9);
  const b = add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), lam('#efe6cf'), 0, 0.2, 0);
  b.rotation.z = Math.PI / 2 - 0.3;
  return g;
}

export function createFluff(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: '#fff7b0', fog: false });
  add(g, new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffe86a', fog: false }), 0, 0.4, 0, false);
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = Math.random() * 2 - 1;
    const r = Math.sqrt(1 - e * e);
    const dir = new THREE.Vector3(Math.cos(a) * r, e, Math.sin(a) * r);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.26, 3), mat);
    m.position.set(dir.x * 0.13, 0.4 + dir.y * 0.13, dir.z * 0.13);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.add(m);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 5), mat);
    tip.position.set(dir.x * 0.26, 0.4 + dir.y * 0.26, dir.z * 0.26);
    g.add(tip);
  }
  return g;
}

export function createRupee(color: string): THREE.Group {
  const g = new THREE.Group();
  const m = add(g, new THREE.OctahedronGeometry(0.16, 0), lam(color, { emissive: color, emissiveIntensity: 0.5 }), 0, 0.3, 0);
  m.scale.set(0.8, 1.4, 0.8);
  return g;
}

// ───────────── 植生ジオメトリ ─────────────
function colorize(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export function createTreeGeos() {
  const trunk = (h: number, r0: number, r1: number) => {
    const t = new THREE.CylinderGeometry(r0, r1, h, 7);
    t.translate(0, h / 2, 0);
    return colorize(t, '#6b4a2e');
  };
  const ball = (r: number, x: number, y: number, z: number, hex: string, sy = 0.85) => {
    const b = new THREE.IcosahedronGeometry(r, 1);
    b.scale(1, sy, 1);
    b.translate(x, y, z);
    return colorize(b, hex);
  };
  const cone = (r: number, h: number, y: number, hex: string) => {
    const c = new THREE.ConeGeometry(r, h, 8);
    c.translate(0, y, 0);
    return colorize(c, hex);
  };
  const broad = mergeGeometries([
    trunk(2.4, 0.2, 0.32),
    ball(1.75, 0, 3.5, 0, '#5fa83e'),
    ball(1.1, 0.9, 2.8, 0.4, '#6fb84a'),
    ball(1.0, -0.8, 3.0, -0.5, '#4f9a38'),
    ball(0.9, 0.2, 4.5, 0.2, '#7cc454'),
  ])!;
  const pine = mergeGeometries([
    trunk(1.8, 0.16, 0.26),
    cone(1.7, 2.4, 2.8, '#3f8a4c'),
    cone(1.35, 2.2, 4.0, '#47965a'),
    cone(0.95, 2.0, 5.2, '#52a368'),
  ])!;
  return { broad, pine };
}

export function createRockGeo(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + noise2(x * 1.7 + 3, z * 1.7 + y * 1.3) * 0.38;
    p.setXYZ(i, x * k, y * k * 0.78, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// ───────────── 馬 ─────────────
export interface HorseRig {
  root: THREE.Group;
  body: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
  mats: THREE.MeshToonMaterial[];
}

const HORSE_COLORS = [
  { coat: '#8a5a3a', mane: '#3a2a1a', blanket: '#c94a4a' },
  { coat: '#e8e0d0', mane: '#b8a888', blanket: '#3a6fb0' },
  { coat: '#4a3a30', mane: '#1c1410', blanket: '#3aa06a' },
];

export function createHorse(variant = 0): HorseRig {
  const c = HORSE_COLORS[variant % HORSE_COLORS.length];
  const coat = tn(c.coat);
  const maneM = tn(c.mane);
  const dark = tn('#1a1410');
  const blanketM = tn(c.blanket);
  const mats = [coat, maneM, blanketM];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // 胴体（前方向 = +z）
  const torso = add(body, new THREE.CapsuleGeometry(0.44, 1.15, 4, 12), coat, 0, 1.12, 0);
  torso.rotation.x = Math.PI / 2;
  torso.scale.set(0.92, 1, 1);
  const chest = add(body, new THREE.SphereGeometry(0.42, 12, 10), coat, 0, 1.08, 0.62);
  chest.scale.set(0.9, 1, 1);
  const rump = add(body, new THREE.SphereGeometry(0.44, 12, 10), coat, 0, 1.14, -0.62);
  rump.scale.set(0.95, 1, 0.95);

  // 鞍と鞍布
  add(body, new THREE.BoxGeometry(0.72, 0.1, 0.85), blanketM, 0, 1.48, 0.02);
  add(body, new THREE.BoxGeometry(0.5, 0.16, 0.55), tn('#7a5530'), 0, 1.58, 0.02);
  add(body, new THREE.TorusGeometry(0.1, 0.025, 6, 12), tn('#d9b34a'), 0, 1.68, 0.24);

  // 首＋頭
  const neck = new THREE.Group();
  neck.position.set(0, 1.32, 0.78);
  body.add(neck);
  const neckM = add(neck, new THREE.CapsuleGeometry(0.21, 0.55, 4, 10), coat, 0, 0.3, 0.12);
  neckM.rotation.x = 0.6;
  const mane = add(neck, new THREE.BoxGeometry(0.09, 0.85, 0.3), maneM, 0, 0.38, -0.06);
  mane.rotation.x = 0.6;
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.38);
  neck.add(head);
  const skull = add(head, new THREE.BoxGeometry(0.3, 0.34, 0.62), coat, 0, 0, 0.18);
  skull.scale.set(1, 1, 1);
  add(head, new THREE.BoxGeometry(0.2, 0.22, 0.3), tn(c.coat === '#e8e0d0' ? '#cbbfa8' : '#6a4530'), 0, -0.06, 0.52);
  add(head, new THREE.ConeGeometry(0.06, 0.2, 5), coat, 0.1, 0.26, -0.05).rotation.z = -0.25;
  add(head, new THREE.ConeGeometry(0.06, 0.2, 5), coat, -0.1, 0.26, -0.05).rotation.z = 0.25;
  add(head, new THREE.SphereGeometry(0.035, 8, 8), dark, 0.15, 0.08, 0.34);
  add(head, new THREE.SphereGeometry(0.035, 8, 8), dark, -0.15, 0.08, 0.34);
  // 手綱
  const rein = add(head, new THREE.TorusGeometry(0.16, 0.02, 5, 14), maneM, 0, -0.05, 0.42);
  rein.rotation.x = 0.2;

  // 脚（ピボットは付け根）
  const mkLeg = (x: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.95, z);
    add(g, new THREE.CapsuleGeometry(0.1, 0.62, 4, 8), coat, 0, -0.42, 0);
    add(g, new THREE.BoxGeometry(0.16, 0.12, 0.2), dark, 0, -0.88, 0.03);
    body.add(g);
    return g;
  };
  const legs = [mkLeg(0.26, 0.62), mkLeg(-0.26, 0.62), mkLeg(0.27, -0.62), mkLeg(-0.27, -0.62)];

  // 尻尾
  const tail = new THREE.Group();
  tail.position.set(0, 1.32, -0.92);
  body.add(tail);
  const tm = add(tail, new THREE.CapsuleGeometry(0.09, 0.6, 4, 8), maneM, 0, -0.35, -0.08);
  tm.rotation.x = -0.35;

  addOutlines(root);
  return { root, body, neck, head, legs, tail, mats };
}

export function createArrowPickup(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = i * 0.5;
    const shaft = add(g, new THREE.CylinderGeometry(0.016, 0.016, 0.85, 5), lam('#d9c9a0'), Math.cos(a) * 0.06, 0.3, Math.sin(a) * 0.06);
    shaft.rotation.z = 0.35 * Math.cos(a);
    shaft.rotation.x = 0.35 * Math.sin(a);
    add(g, new THREE.ConeGeometry(0.035, 0.12, 5), lam('#9aa8b0'), Math.cos(a) * 0.22, 0.62, Math.sin(a) * 0.22);
  }
  return g;
}
