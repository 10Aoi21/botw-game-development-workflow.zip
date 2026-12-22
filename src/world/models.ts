import * as THREE from "three";
import { hash2, mulberry32 } from "../core/noise";

/** コード生成の3Dモデル（主人公・敵・木・岩・塔・祠など）。glTF等の外部アセットは使わない */

export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  sword: THREE.Group;
  glider: THREE.Group;
  scarf: THREE.Mesh;
}

function mat(color: string | number, opts: THREE.MeshLambertMaterialParameters = {}) {
  return new THREE.MeshLambertMaterial({ color, ...opts });
}
function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** 主人公（旅人）。緑の服＋青いマフラーのオリジナルデザイン */
export function buildPlayer(): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const tunic = mat("#3f7a52");
  const skin = mat("#e8c49a");
  const dark = mat("#4a4038");
  const blue = mat("#3b6fd8");

  // 胴体
  add(body, new THREE.BoxGeometry(0.52, 0.62, 0.3), tunic, 0, 1.18, 0);
  add(body, new THREE.BoxGeometry(0.56, 0.18, 0.33), dark, 0, 0.86, 0); // 腰帯
  // 頭
  const head = new THREE.Group();
  head.position.set(0, 1.62, 0);
  body.add(head);
  add(head, new THREE.BoxGeometry(0.36, 0.36, 0.34), skin, 0, 0, 0);
  add(head, new THREE.BoxGeometry(0.38, 0.14, 0.36), mat("#6b4a2f"), 0, 0.16, -0.01); // 髪
  add(head, new THREE.BoxGeometry(0.06, 0.05, 0.02), mat("#20242c"), -0.09, 0.02, 0.17);
  add(head, new THREE.BoxGeometry(0.06, 0.05, 0.02), mat("#20242c"), 0.09, 0.02, 0.17);

  const mkArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(0.34 * side, 1.42, 0);
    add(g, new THREE.BoxGeometry(0.16, 0.5, 0.16), tunic, 0, -0.24, 0);
    add(g, new THREE.BoxGeometry(0.15, 0.14, 0.15), skin, 0, -0.52, 0);
    body.add(g);
    return g;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);

  const mkLeg = (side: number) => {
    const g = new THREE.Group();
    g.position.set(0.14 * side, 0.82, 0);
    add(g, new THREE.BoxGeometry(0.19, 0.5, 0.19), mat("#37474f"), 0, -0.26, 0);
    add(g, new THREE.BoxGeometry(0.2, 0.14, 0.26), dark, 0, -0.54, 0.03);
    body.add(g);
    return g;
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);

  // 剣（右手）
  const sword = new THREE.Group();
  sword.position.set(0, -0.5, 0.05);
  armR.add(sword);
  add(sword, new THREE.BoxGeometry(0.07, 0.7, 0.03), mat("#c8ccd4", { emissive: "#22262c" }), 0, -0.4, 0);
  add(sword, new THREE.BoxGeometry(0.18, 0.06, 0.06), mat("#8a7440"), 0, -0.06, 0);
  sword.visible = false;

  // 滑空シート（背中の折りたたみ翼）
  const glider = new THREE.Group();
  glider.position.set(0, 1.5, -0.22);
  const wingMat = mat("#d8b25a", { side: THREE.DoubleSide });
  const wingL = add(glider, new THREE.BoxGeometry(1.1, 0.04, 0.6), wingMat, -0.62, 0, -0.1);
  wingL.rotation.z = 0.18;
  const wingR = add(glider, new THREE.BoxGeometry(1.1, 0.04, 0.6), wingMat, 0.62, 0, -0.1);
  wingR.rotation.z = -0.18;
  add(glider, new THREE.BoxGeometry(0.3, 0.1, 0.5), mat("#7a5c33"), 0, 0, 0);
  glider.visible = false;
  root.add(glider);

  // マフラー（風でなびく）
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.5), blue);
  scarf.position.set(0, 1.48, -0.2);
  scarf.castShadow = true;
  body.add(scarf);

  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return { root, body, head, armL, armR, legL, legR, sword, glider, scarf };
}

export interface EnemyRig {
  root: THREE.Group;
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  mats: THREE.Material[];
}

/** 敵「ゴブリン」／「ブライド（大型）」 */
export function buildEnemy(kind: "grunt" | "brute", rng: () => number): EnemyRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skinC = kind === "brute" ? (rng() < 0.5 ? "#7a8a4a" : "#8a6a4a") : rng() < 0.5 ? "#6a9a4a" : "#9a7a4a";
  const skin = mat(skinC);
  const cloth = mat(kind === "brute" ? "#8a3a2a" : "#5a4a3a");
  const mats: THREE.Material[] = [skin, cloth];

  if (kind === "brute") {
    add(body, new THREE.BoxGeometry(0.9, 0.9, 0.55), cloth, 0, 1.3, 0);
    add(body, new THREE.BoxGeometry(0.5, 0.5, 0.48), skin, 0, 2.0, 0.03);
    // 牙
    add(body, new THREE.BoxGeometry(0.07, 0.14, 0.05), mat("#f0ead0"), -0.12, 1.86, 0.26);
    add(body, new THREE.BoxGeometry(0.07, 0.14, 0.05), mat("#f0ead0"), 0.12, 1.86, 0.26);
  } else {
    add(body, new THREE.BoxGeometry(0.46, 0.52, 0.32), cloth, 0, 0.98, 0);
    add(body, new THREE.BoxGeometry(0.42, 0.4, 0.4), skin, 0, 1.5, 0.02);
    // 耳
    add(body, new THREE.ConeGeometry(0.09, 0.28, 5), skin, -0.24, 1.56, 0).rotation.z = 0.7;
    add(body, new THREE.ConeGeometry(0.09, 0.28, 5), skin, 0.24, 1.56, 0).rotation.z = -0.7;
  }
  // 目（赤く光る）
  const eye = mat("#ff5533", { emissive: "#cc2211" });
  const ey = kind === "brute" ? 2.05 : 1.54;
  const ex = kind === "brute" ? 0.14 : 0.1;
  add(body, new THREE.BoxGeometry(0.07, 0.05, 0.03), eye, -ex, ey, kind === "brute" ? 0.27 : 0.21);
  add(body, new THREE.BoxGeometry(0.07, 0.05, 0.03), eye, ex, ey, kind === "brute" ? 0.27 : 0.21);

  const scale = kind === "brute" ? 1 : 1;
  const armY = kind === "brute" ? 1.6 : 1.18;
  const armX = kind === "brute" ? 0.52 : 0.3;
  const mkArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(armX * side, armY, 0);
    add(g, new THREE.BoxGeometry(0.16, 0.5, 0.16), skin, 0, -0.24, 0);
    // 棍棒
    add(g, new THREE.BoxGeometry(0.1, 0.6, 0.1), mat("#6a5236"), 0, -0.6, 0.05);
    body.add(g);
    return g;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);

  const legY = kind === "brute" ? 0.86 : 0.72;
  const mkLeg = (side: number) => {
    const g = new THREE.Group();
    g.position.set(0.15 * side, legY, 0);
    add(g, new THREE.BoxGeometry(0.18, 0.5, 0.18), cloth, 0, -0.26, 0);
    body.add(g);
    return g;
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);

  root.scale.setScalar(scale);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return { root, body, armL, armR, legL, legR, mats };
}

/** 木（幹＋葉・インスタンス用に分離して生成） */
export function buildTree(kind: "oak" | "pine"): { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.16, 0.28, 2.4, 6);
  trunk.translate(0, 1.2, 0);
  if (kind === "oak") {
    const leaves = new THREE.IcosahedronGeometry(1.5, 0);
    leaves.scale(1, 0.85, 1);
    leaves.translate(0, 3.1, 0);
    return { trunk, leaves };
  }
  const leaves = new THREE.ConeGeometry(1.3, 3.4, 7);
  leaves.translate(0, 3.6, 0);
  return { trunk, leaves };
}

/** 岩 */
export function buildRock(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const rng = mulberry32(99);
  for (let i = 0; i < pos.count; i++) {
    const s = 0.75 + rng() * 0.5;
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.7, pos.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
}

/** 観測塔（登って地図を開く） */
export function buildTower(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat("#8a8478");
  const dark = mat("#5a564e");
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 3, 8), dark);
  base.position.y = 1.5;
  base.castShadow = true;
  g.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.6, 26, 8), stone);
  shaft.position.y = 16;
  shaft.castShadow = true;
  g.add(shaft);
  // 階段状のリング（登りやすさの視覚表現）
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3 - i * 0.06, 0.18, 6, 8), dark);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 5 + i * 4;
    g.add(ring);
  }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.4, 1.6, 8), dark);
  top.position.y = 29.4;
  top.castShadow = true;
  g.add(top);
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.1, 0),
    new THREE.MeshLambertMaterial({ color: "#3a6fd8", emissive: "#1a3a8a", emissiveIntensity: 0.6 }),
  );
  core.position.y = 31.4;
  core.name = "core";
  g.add(core);
  return g;
}

/** 試練の祠 */
export function buildShrine(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat("#7a8a92");
  const dark = mat("#46545c");
  const base = new THREE.Mesh(new THREE.BoxGeometry(7, 1.2, 7), dark);
  base.position.y = 0.6;
  base.castShadow = true;
  g.add(base);
  const body = new THREE.Mesh(new THREE.BoxGeometry(5.4, 4, 5.4), stone);
  body.position.y = 3.2;
  body.castShadow = true;
  g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1, 6.4), dark);
  roof.position.y = 5.6;
  g.add(roof);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2.8, 0.3),
    new THREE.MeshLambertMaterial({ color: "#2a3a44", emissive: "#12303c", emissiveIntensity: 0.5 }),
  );
  door.position.set(0, 2.6, 2.8);
  door.name = "door";
  g.add(door);
  const glow = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.7, 0),
    new THREE.MeshLambertMaterial({ color: "#ff9a3a", emissive: "#cc5a10", emissiveIntensity: 0.9 }),
  );
  glow.position.set(0, 6.6, 0);
  glow.name = "glow";
  g.add(glow);
  return g;
}

/** たき火 */
export function buildCampfire(): THREE.Group {
  const g = new THREE.Group();
  const logM = mat("#5a4230");
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.1, 5), logM);
    log.rotation.z = Math.PI / 2.4;
    log.rotation.y = (i * Math.PI) / 2;
    log.position.y = 0.18;
    g.add(log);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.9, 6),
    new THREE.MeshLambertMaterial({ color: "#ff9a3a", emissive: "#ff6a10", emissiveIntensity: 1.4, transparent: true, opacity: 0.92 }),
  );
  flame.position.y = 0.7;
  flame.name = "flame";
  g.add(flame);
  const light = new THREE.PointLight("#ff9a4a", 14, 18, 2);
  light.position.y = 1.2;
  g.add(light);
  return g;
}

/** 宝箱 */
export function buildChest(): { root: THREE.Group; lid: THREE.Group } {
  const root = new THREE.Group();
  const wood = mat("#7a5a36");
  const band = mat("#8a7440");
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.75), wood);
  box.position.y = 0.3;
  box.castShadow = true;
  root.add(box);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.64, 0.79), band);
  b1.position.set(-0.3, 0.3, 0);
  root.add(b1);
  const b2 = b1.clone();
  b2.position.x = 0.3;
  root.add(b2);
  const lid = new THREE.Group();
  lid.position.set(0, 0.6, -0.37);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 0.75), wood);
  top.position.set(0, 0.1, 0.37);
  top.castShadow = true;
  lid.add(top);
  root.add(lid);
  return { root, lid };
}

/** 鉄の箱（磁力で動かせる） */
export function buildMetalBox(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1.2, 1.2),
    new THREE.MeshLambertMaterial({ color: "#7a828a", emissive: "#14181c", emissiveIntensity: 0.3 }),
  );
  m.castShadow = true;
  // リベット風の枠
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 1.26, 1.26),
    new THREE.MeshLambertMaterial({ color: "#4a5058", wireframe: true }),
  );
  m.add(frame);
  return m;
}

/** リング状のトーテム（祠の試練アイコン） */
export function buildTotem(): THREE.Group {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 2.2, 6), mat("#6a5a46"));
  post.position.y = 1.1;
  g.add(post);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), mat("#8a7440"));
  head.position.y = 2.4;
  g.add(head);
  return g;
}

/** アイコン描画用：小さなスプライトの土台 */
export function makeSpriteCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 64, h = 64): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

void hash2;
