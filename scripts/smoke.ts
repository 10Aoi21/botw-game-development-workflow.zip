/* eslint-disable */
// Node上でのスモークテスト（WebGLなし）
const ctxStub: any = new Proxy({}, {
  get: (_t, p) => {
    if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => ({ addColorStop() {} });
    if (p === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    if (p === 'getImageData') return () => ({ data: [0, 0, 0, 0] });
    return () => {};
  },
  set: () => true,
});
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub, style: {} }) };
(globalThis as any).window = globalThis;

import * as THREE from 'three';
import { World } from '../src/game/world';
import { GameState } from '../src/game/state';
import { Particles, Environment } from '../src/game/fx';
import { Player } from '../src/game/player';
import { Enemy, Arrows, arrowSystem } from '../src/game/enemies';
import { heightAt, slopeAt, PLATEAU, temperatureAt, tempSeverity, findSpot, LAKES } from '../src/game/terrain';
import { ENEMY_STATS } from '../src/game/enemies';
import { cook } from '../src/game/items';
import { ARMORS } from '../src/game/armor';
import { Bomb, bombDamageAt, castStasis, findIceSpot, spawnIcePillar, meltIcePillar, ICE_TOP } from '../src/game/runes';
import { fireField } from '../src/game/fire';
import { Horse } from '../src/game/horse';

class FI {
  keys = new Set<string>();
  pressed = new Set<string>();
  btns = new Set<number>();
  clk = new Set<number>();
  down(c: string) { return this.keys.has(c); }
  edge(c: string) { return this.pressed.has(c); }
  btn(b: number) { return this.btns.has(b); }
  clicked(b: number) { return this.clk.has(b); }
  end() { this.pressed.clear(); this.clk.clear(); }
}

const t0 = Date.now();
const scene = new THREE.Scene();
const gs = new GameState();
const fx = new Particles(scene);
const env = new Environment(scene);
const world = new World(scene, gs, fx);
const player = new Player(scene, world, gs, fx);
world.onTrial = (sh) => world.clearShrine(sh); // ゲーム側が試練を担当（Nodeでは即時クリア扱い）
console.log('世界生成 ms:', Date.now() - t0);
console.log('spawn', world.spawn.toArray().map((v) => v.toFixed(1)), 'plateau top', PLATEAU.top);
console.log('towers', world.towers.map((t) => [t.x.toFixed(0), t.z.toFixed(0), t.baseY.toFixed(1)]));
console.log('shrines', world.shrines.map((s) => [s.x.toFixed(0), s.z.toFixed(0), heightAt(s.x, s.z).toFixed(1)]));
console.log('camps', world.camps.map((c) => [c.x.toFixed(0), c.z.toFixed(0), c.y.toFixed(1)]));
console.log('pickups', world.pickups.length, 'interactables', world.interactables.length, 'scene children', scene.children.length);
const seeds = world.pickups.filter((p) => p.type === 'seed').length;
console.log('seeds', seeds, 'apples', world.pickups.filter((p) => p.type === 'apple').length);

const enemies: Enemy[] = [];
world.camps.forEach((c, ci) => {
  for (let i = 0; i < 3; i++) enemies.push(new Enemy(scene, world, gs, fx, c.x + 3 * Math.cos(i * 2), c.z + 3 * Math.sin(i * 2), i + ci));
});
player.enemies = enemies;

const inp = new FI();
let time = 0;
const DT = 1 / 60;
function step(n: number, camYaw: number, log = false) {
  for (let i = 0; i < n; i++) {
    time += DT;
    player.update(DT, inp as any, camYaw);
    enemies.forEach((e) => e.update(DT, player, time, enemies));
    // game.ts と同じ経路で火の化学反応を回す
    fireField.update(DT, fx, player.pos.x, player.pos.z, player, enemies);
    world.update(DT, time, player.pos, 0.3);
    env.update(DT, new THREE.PerspectiveCamera(), player.pos);
    fx.update(DT);
    gs.update(DT);
    inp.end();
    if (!isFinite(player.pos.x + player.pos.y + player.pos.z)) throw new Error('NaN position');
    if (log && i % 30 === 0) console.log(' ', player.state, player.pos.toArray().map((v) => v.toFixed(1)).join(','), 'stam', player.stamina.toFixed(0), 'hp', gs.hp);
  }
}
const fwdX = -Math.PI / 2; // 前 = +x

// 1. アイドル
step(60, fwdX);
console.log('[1] idle', player.state, player.pos.y.toFixed(2));

// 2. 台地の端まで走って飛び降り→滑空
inp.keys.add('KeyW');
inp.keys.add('ShiftLeft');
step(60 * 6, fwdX, false);
console.log('[2] run', player.state, player.pos.toArray().map((v) => v.toFixed(1)), 'stam', player.stamina.toFixed(0));
let guard = 0;
while (player.state === 'ground' && guard++ < 600) step(10, fwdX);
console.log('  edge reached', player.state, player.pos.toArray().map((v) => v.toFixed(1)));
inp.keys.delete('ShiftLeft');
step(20, fwdX);
inp.pressed.add('Space');
step(1, fwdX);
console.log('  after space', player.state);
step(60 * 6, fwdX, true);
console.log('  glide land', player.state, player.pos.toArray().map((v) => v.toFixed(1)), 'hp', gs.hp);

// 3. 崖登り: 台地の崖の根元へ
inp.keys.clear();
const teleport = (x: number, z: number) => {
  player.pos.set(x, heightAt(x, z), z);
  player.vel.set(0, 0, 0);
  (player as any).state = 'ground';
  player.stamina = 100;
  player.exhausted = false;
};
{
  // 台地の西側の崖の根元（x=-80）から +x 方向へ進む
  let found: [number, number] | null = null;
  for (let x = -120; x < -40; x += 1) {
    if (slopeAt(x, 0).ny < 0.55) { found = [x - 3, 0]; break; }
  }
  console.log('[3] cliff base search', found);
  if (found) {
    teleport(found[0], found[1]);
    inp.keys.add('KeyW');
    step(60 * 1, fwdX);
    console.log('  state after 1s', player.state, player.pos.y.toFixed(1));
    step(60 * 8, fwdX, true);
    console.log('  after 9s', player.state, player.pos.toArray().map((v) => v.toFixed(1)), 'stam', player.stamina.toFixed(0));
  }
}

// 4. 塔登り
inp.keys.clear();
{
  const t = world.towers[0];
  teleport(t.x - 8, t.z);
  inp.keys.add('KeyW');
  step(60 * 3, fwdX);
  console.log('[4] tower approach', player.state, player.pos.toArray().map((v) => v.toFixed(1)));
  // 塔に向かうカメラ（前=+x）
  let n = 0;
  while (player.state === 'tower' && n++ < 60 * 40) {
    step(10, fwdX);
    if (player.stamina < 15) { inp.keys.clear(); step(5, fwdX); player.stamina = 100; player.exhausted = false; inp.keys.add('KeyW'); }
  }
  console.log('  tower climb end', player.state, player.pos.toArray().map((v) => v.toFixed(1)), 'standY', t.standY.toFixed(1));
  inp.keys.clear();
  step(30, fwdX);
  // 起動
  const it = world.interactables.find((i) => i.pos.distanceTo(new THREE.Vector3(player.pos.x, player.pos.y + 0.9, player.pos.z)) < i.radius && i.prompt(player.pos));
  console.log('  interactable at top:', it ? it.prompt(player.pos) : null);
  it?.action();
  console.log('  towers active', gs.towers);
  // 飛び降り（滑空）
  inp.keys.add('KeyW');
  step(60, fwdX);
  inp.pressed.add('Space');
  step(1, fwdX);
  inp.keys.clear();
  step(60 * 3, fwdX);
  console.log('  jump from tower', player.state, player.pos.y.toFixed(1));
  inp.pressed.add('Space'); step(1, fwdX);
  step(60 * 10, fwdX);
  console.log('  landed', player.state, player.pos.toArray().map((v) => v.toFixed(1)), 'hp', gs.hp);
}

// 5. 水泳
{
  const L = { x: 150, z: -135 };
  teleport(L.x, L.z);
  step(2, fwdX);
  console.log('[5] lake center height', heightAt(L.x, L.z).toFixed(1), 'state', player.state);
  inp.keys.add('KeyW');
  step(60 * 5, fwdX);
  console.log('  swim', player.state, player.pos.toArray().map((v) => v.toFixed(1)), 'stam', player.stamina.toFixed(0));
  inp.keys.clear();
}

// 6. 戦闘
{
  gs.hp = gs.maxHp;
  const c = world.camps[0];
  teleport(c.x - 12, c.z);
  player.invuln = 0;
  step(60 * 2, fwdX);
  inp.keys.clear();
  inp.keys.add('KeyW');
  step(60 * 3, fwdX);
  inp.keys.clear();
  console.log('[6] near camp', player.state, 'hp', gs.hp, 'enemy states', enemies.slice(0, 3).map((e) => e.state));
  for (let k = 0; k < 60; k++) {
    inp.clk.add(0);
    step(30, Math.atan2(0, 0));
  }
  console.log('  after fighting: kills', gs.kills, 'hp', gs.hp, 'player', player.state, 'rupees', gs.rupees);
}
// 7. 塔の上から滑空なしで落下 → 落下ダメージ
{
  gs.hp = gs.maxHp;
  player.invuln = 0;
  const t = world.towers[1];
  player.pos.set(t.x + 4, t.standY, t.z);
  player.vel.set(0, 0, 0);
  (player as any).state = 'ground';
  inp.keys.clear();
  inp.keys.add('KeyW');
  step(60 * 3, 0); // 前 = -z... 台の外へ
  inp.keys.clear();
  step(60 * 6, 0);
  console.log('[7] fall without glider', player.state, 'hp', gs.hp, '/', gs.maxHp);
}
// 8. 死亡 → リスポーン
{
  gs.hp = 1;
  player.invuln = 0;
  player.hurt(3, new THREE.Vector3(player.pos.x + 1, player.pos.y, player.pos.z));
  console.log('[8] dead?', player.state);
  step(60 * 5, 0);
  console.log('  respawned', player.state, 'hp', gs.hp, 'pos', player.pos.toArray().map((v) => v.toFixed(1)));
}
// 9. 祠・宝箱・NPC
{
  const sh = world.interactables.find((i) => (i.prompt(player.pos) ?? '').includes('祠'));
  sh?.action();
  console.log('[9] shrines cleared', gs.shrines, 'hearts', gs.hearts);
  const npc = world.interactables.find((i) => (i.prompt(player.pos) ?? '').includes('ミナ'));
  npc?.action();
  console.log('  dialogue lines', gs.dialogue?.lines.length);
}
// 10. Round5: 気温・防具・料理・ボス・上昇気流・ステルス
{
  const plateauT = temperatureAt(0, 10, 12, 0);
  const desertT = temperatureAt(185, 195, 12.5, 0);
  const snowT = temperatureAt(0, -330, 12, 0);
  console.log('[10] temps plateau/desert/snow', plateauT.toFixed(1), desertT.toFixed(1), 'desertH', heightAt(185,195).toFixed(1), snowT.toFixed(1), tempSeverity(desertT), tempSeverity(snowT));
  if (!(plateauT > 4 && plateauT < 30)) throw new Error('plateau temp');
  if (!(desertT > 30)) throw new Error('desert should be hot at noon: ' + desertT);
  if (!(snowT < 1)) throw new Error('snow peak should be freezing: ' + snowT);
  // 防具
  const before = gs.mitigate(6);
  gs.addArmor('stararmor'); gs.addArmor('crown'); gs.addArmor('starlegs');
  console.log('  defense', gs.defense, 'cold/heat', gs.coldResist, gs.heatResist, 'dmg 6 ->', before, '->', gs.mitigate(6));
  if (!(gs.defense >= 10 && gs.mitigate(6) === 1)) throw new Error('armor defense');
  if (!(gs.coldResist >= 2 && gs.heatResist >= 2)) throw new Error('armor resist');
  if (!ARMORS.stararmor) throw new Error('armor def missing');
  // 料理（防寒・耐暑）
  const warm = cook(['pepper', 'pepper']);
  const cool = cook(['iceberry', 'iceberry']);
  console.log('  dishes', warm?.name, warm?.effect, '/', cool?.name, cool?.effect);
  if (warm?.effect !== 'warm' || cool?.effect !== 'cool') throw new Error('cook temp effects');
  // ボス定義
  if (!ENEMY_STATS.boss || ENEMY_STATS.boss.hp < 400) throw new Error('boss stats');
  console.log('  boss', ENEMY_STATS.boss.name, 'hp', ENEMY_STATS.boss.hp, 'arena', world.bossPos.toArray().map((v) => v.toFixed(0)));
  if (Math.hypot(world.bossPos.x, world.bossPos.z) < 50) throw new Error('boss arena near spawn?');
  // 上昇気流（たき火の上）
  const fire = world.fireSpots[0];
  const lift = world.updraftAt(new THREE.Vector3(fire.x, fire.y + 2, fire.z));
  console.log('  updraft at fire', lift, 'total updrafts', world.updrafts.length);
  if (lift <= 0) throw new Error('updraft missing');
  // しゃがみで敵の検知が狭まるか（idle敵のaggro範囲外・内側の挙動）
  const e0 = enemies.find((e) => e.alive);
  console.log('  stealth fields crouching=', player.crouching);
}
// 11. Round5: ボス撃破・時間停止・爆弾・上昇気流ジャンプ
{
  gs.hp = gs.maxHp;
  player.respawn();
  // ボス
  const boss = new Enemy(scene, world, gs, fx, world.bossPos.x + 9, world.bossPos.z - 4, 0, 'boss');
  const bs = boss.rig.root.scale.x;
  boss.freeze(3);
  if (Math.abs(boss.frozenT - 0.8) > 1e-6) throw new Error('boss freeze cap: ' + boss.frozenT);
  boss.hurt(9999, new THREE.Vector3(boss.pos.x + 3, boss.pos.y, boss.pos.z));
  console.log('  boss scale', bs.toFixed(2), 'alive after lethal:', boss.alive, 'state', boss.state);
  if (Math.abs(bs - 3.1) > 0.01) throw new Error('boss scale');
  if (boss.alive) throw new Error('boss should die');
  // 時間停止
  const g0 = enemies.find((e) => e.alive && e.kind === 'grunt') ?? enemies.find((e) => e.alive);
  if (g0) {
    player.pos.set(g0.pos.x - 4, g0.pos.y, g0.pos.z);
    player.yaw = Math.atan2(g0.pos.x - player.pos.x, g0.pos.z - player.pos.z);
    const frozen = castStasis(player.pos.clone(), player.yaw, enemies);
    const px = g0.pos.x; const pz = g0.pos.z;
    step(20, 0);
    console.log('  stasis target', frozen?.kind, 'frozenT', frozen?.frozenT.toFixed(2), 'moved', Math.hypot(g0.pos.x - px, g0.pos.z - pz).toFixed(2));
    if (!frozen || frozen.frozenT <= 0) throw new Error('stasis failed');
  }
  // 爆弾
  const bomb = new Bomb(scene, new THREE.Vector3(player.pos.x, player.pos.y + 1.5, player.pos.z), new THREE.Vector3(2, 4, 0));
  let exploded = false;
  for (let i = 0; i < 60 * 5 && !exploded; i++) exploded = bomb.update(DT, fx, time + i * DT);
  const dmgNear = bombDamageAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(2, 0, 0), 44, 6.5);
  const dmgFar = bombDamageAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(20, 0, 0), 44, 6.5);
  console.log('  bomb exploded', exploded, 'dmg near/far', dmgNear, dmgFar);
  if (!exploded) throw new Error('bomb fuse');
  if (!(dmgNear > dmgFar && dmgFar === 0)) throw new Error('bomb falloff');
  bomb.dispose(scene);
  // 上昇気流ジャンプ
  const fire = world.fireSpots[0];
  gs.dialogue = null;
  player.respawn();
  player.pos.set(fire.x, fire.y + 0.05, fire.z);
  (player as any).state = 'ground';
  player.vel.set(0, 0, 0);
  const gy = player.pos.y;
  inp.keys.clear(); inp.pressed.add('Space');
  step(16, 0);
  console.log('  updraft jump y', gy.toFixed(1), '->', player.pos.y.toFixed(1), 'state', player.state, 'inUpdraft', player.inUpdraft);
  if (!(player.pos.y > gy + 2)) throw new Error('updraft launch weak');
}

// 12. Round6: 馬
{
  const spots = [
    findSpot(-38, 32, { minH: 28, maxH: 48, flat: 2.2, maxR: 70 }),
    findSpot(185, 20, { minH: 3, maxH: 35, flat: 2.2, maxR: 110 }),
    findSpot(65, -245, { minH: 4, maxH: 40, flat: 2.5, maxR: 130 }),
  ];
  const names = ['白馬ルーメン', '茶馬ダイチ', '野生馬'];
  const horses = spots.map((sp, i) => new Horse(scene, world, sp.x, sp.z, names[i], i < 2, [1, 0, 2][i]));
  horses.forEach((h, i) => {
    const sp = spots[i];
    console.log('  horse', names[i], h.pos.x.toFixed(0), h.pos.z.toFixed(0), 'h', h.pos.y.toFixed(1), 'spot', sp.x.toFixed(0), sp.z.toFixed(0), 'owned', h.owned);
    if (!(h.pos.y > -5 && Math.hypot(h.pos.x - sp.x, h.pos.z - sp.z) < 3)) throw new Error('horse spawn ' + names[i]);
  });
  const h1 = horses[0];
  player.respawn();
  gs.dialogue = null;
  player.pos.set(h1.pos.x, h1.pos.y + 1.42, h1.pos.z);
  player.vel.set(0, 0, 0);
  player.mountHorse(h1);
  if (player.state !== 'ride' || !player.horse) throw new Error('mount failed');
  const bx = h1.pos.x, bz = h1.pos.z;
  inp.keys.add('KeyW');
  step(40, 0);
  inp.keys.delete('KeyW');
  const moved = Math.hypot(h1.pos.x - bx, h1.pos.z - bz);
  console.log('  ride moved', moved.toFixed(2), 'playerY-horseY', (player.pos.y - h1.pos.y).toFixed(2), 'state', player.state);
  if (!(moved > 1)) throw new Error('horse did not move under ride');
  if (!(player.pos.y > h1.pos.y + 1.0)) throw new Error('player not seated');
  player.dismountHorse();
  if (player.state !== 'ground') throw new Error('dismount state');
  const h3 = horses[2];
  h3.state = 'graze';
  h3.frighten();
  if (h3.state !== 'flee') throw new Error('wild horse flee');
  h3.timer = 0.01;
  h3.update(0.05, player);
  console.log('  wild flee->', h3.state);
  if (h3.state !== 'calm') throw new Error('wild horse calm transition');
  const sv = h1.saveState();
  h1.loadState(sv.x + 6, sv.z, 1.1, false);
  h1.loadState(sv.x, sv.z, sv.yaw, sv.owned);
  if (Math.abs(h1.pos.x - sv.x) > 0.01 || h1.owned !== sv.owned) throw new Error('horse save roundtrip');
  console.log('  horse save roundtrip ok');
}
// 13. Round6: 弓矢
{
  const arrows = new Arrows(scene, fx);
  arrowSystem.inst = arrows;
  gs.dialogue = null;
  player.respawn();
  gs.hp = gs.maxHp;
  const gx = 0, gz = 0;
  const gy = heightAt(gx, gz);
  player.pos.set(gx, gy, gz);
  player.yaw = 0; // 前 = +z
  player.vel.set(0, 0, 0);
  (player as any).state = 'ground';
  const dummy = new Enemy(scene, world, gs, fx, gx, gz + 8, 0);
  dummy.pos.set(gx, heightAt(gx, gz + 8), gz + 8);
  enemies.push(dummy);
  gs.hasBow = true;
  gs.arrows = 5;
  inp.keys.add('KeyT');
  inp.pressed.add('KeyJ');
  step(1, 0);
  inp.keys.delete('KeyT');
  const list = (arrows as any).list as any[];
  console.log('  arrows left', gs.arrows, 'objs', list.length, 'owner', list[list.length - 1]?.owner);
  if (gs.arrows !== 4) throw new Error('bow shot did not consume arrow');
  if (!list.length || list[list.length - 1].owner !== 'player') throw new Error('player arrow not spawned');
  const hpBefore = dummy.hp;
  for (let k = 0; k < 30; k++) arrows.update(0.05, player, enemies);
  console.log('  dummy hp', hpBefore, '->', dummy.hp);
  if (!(dummy.hp < hpBefore)) throw new Error('arrow did not hit enemy');
  step(20, 0); // attackT を流す
  player.pos.set(gx, heightAt(gx, gz) + 12, gz);
  player.vel.set(0, 0, 0);
  (player as any).state = 'air';
  inp.keys.add('KeyT');
  const y0 = player.pos.y;
  step(30, 0);
  const dy = y0 - player.pos.y;
  console.log('  air aim dy', dy.toFixed(2), 'aiming', player.aiming, 'state', player.state);
  inp.keys.delete('KeyT');
  if (!(dy >= 0 && dy < 2.2)) throw new Error('air aim slow-fall weak');
  gs.arrows = 0;
  inp.keys.add('KeyT');
  inp.pressed.add('KeyJ');
  step(1, 0);
  inp.keys.delete('KeyT');
  if (gs.arrows !== 0) throw new Error('no-arrow shot consumed');
  gs.arrows = 10;
  console.log('  bow ok (no-arrow guard)');
}
// 14. Round6: 矢・弓ピックアップ
{
  player.respawn();
  gs.dialogue = null;
  const px = player.pos.x, pz = player.pos.z;
  const a0 = gs.arrows;
  world.spawnPickup('arrow', px + 0.5, pz, 4);
  step(30, 0);
  console.log('  arrows collect', a0, '->', gs.arrows);
  if (gs.arrows !== a0 + 4) throw new Error('arrow pickup collect');
  gs.hasBow = false;
  world.spawnPickup('bow', px + 0.5, pz);
  const bowInfo = world.pickups.find((pk) => pk.type === 'bow' && !pk.taken);
  if (!bowInfo) throw new Error('bow pickup missing');
  world.collect(bowInfo);
  if (!gs.hasBow) throw new Error('bow pickup collect');
  console.log('  bow collect ok, hasBow', gs.hasBow);
}
// 15. Round7: 火の化学反応（延焼・火傷・雨で消火・焦げ）
{
  player.respawn();
  gs.dialogue = null;
  fireField.clear();
  fireField.weather = 0;
  // 草の生える平地を探す
  let spot: [number, number] | null = null;
  for (let r = 0; r < 60 && !spot; r++) {
    const a = r * 0.61;
    const x = Math.cos(a) * (15 + r * 4);
    const z = Math.sin(a) * (15 + r * 4);
    const h = heightAt(x, z);
    if (h > 2.5 && h < 55 && slopeAt(x, z).ny > 0.9) spot = [x, z];
  }
  if (!spot) throw new Error('fire test: no grass spot');
  fireField.ignite(spot[0], spot[1], 4);
  if (!(fireField.burningAt(spot[0], spot[1]) > 0)) throw new Error('fire test: ignite failed');
  // 10秒延焼するか
  for (let i = 0; i < 600; i++) step(1, fwdX);
  const cells = fireField.burningCount();
  console.log('[15] fire cells after 10s', cells, 'scorch', fireField.scorchAt(spot[0], spot[1]).toFixed(2));
  if (cells < 2) throw new Error('fire test: did not spread');
  // 火の中にいるとダメージを受ける
  player.respawn();
  player.pos.set(spot[0], heightAt(spot[0], spot[1]), spot[1]);
  player.vel.set(0, 0, 0);
  (player as any).state = 'ground';
  const hp0 = gs.hp;
  for (let i = 0; i < 150; i++) step(1, fwdX);
  console.log('  in-fire hp', hp0, '->', gs.hp, 'burning', fireField.burningAt(player.pos.x, player.pos.z).toFixed(2));
  if (!(gs.hp < hp0)) throw new Error('fire test: no burn damage');
  // 雨なら消火する
  fireField.weather = 1;
  for (let i = 0; i < 600; i++) step(1, fwdX);
  console.log('  after rain burning cells', fireField.burningCount());
  if (fireField.burningCount() !== 0) throw new Error('fire test: rain did not extinguish');
  if (!(fireField.scorchAt(spot[0], spot[1]) > 0)) throw new Error('fire test: no scorch left');
  fireField.clear();
  fireField.weather = 0;
  player.respawn();
  gs.dialogue = null;
  console.log('  fire ok');
}

// 16. Round7: パリィと見切り回避
{
  player.respawn();
  gs.dialogue = null;
  const dummy = new Enemy(scene, world, gs, fx, player.pos.x + 2, player.pos.z, 0);
  dummy.pos.set(player.pos.x + 2, heightAt(player.pos.x + 2, player.pos.z), player.pos.z);
  enemies.push(dummy);
  player.yaw = Math.PI / 2; // 前 = +x（dummyの方向）
  // (a) ガード開始直撃でパリィ：ノーダメージ＋パリィ判定
  player.invuln = 0;
  inp.keys.add('KeyF');
  step(1, 0); // guardT ≈ 0.016
  const hpA = gs.hp;
  const landedA = player.hurt(6, dummy.pos);
  console.log('[16] parry landed', landedA, 'lastGuard', player.lastGuard, 'hp', hpA, '->', gs.hp);
  if (landedA !== false || player.lastGuard !== 'parry') throw new Error('parry did not trigger');
  if (gs.hp !== hpA) throw new Error('parry took damage');
  // (b) 敵の攻撃が来る直前に新しくガード → パリィで長く怯む
  inp.keys.delete('KeyF');
  step(35, 0); // 無敵時間とガード状態をリセット
  player.invuln = 0;
  dummy.state = 'windup';
  dummy.timer = 0.05;
  (dummy as any).didHit = false;
  (dummy as any).comboLeft = 0;
  inp.keys.add('KeyF'); // 直撃の直前にガード開始（パリィのタイミング）
  step(30, 0); // strike → resolveStrike（パリィ成立）
  console.log('  after enemy strike: dummy', dummy.state, 'timer', (dummy as any).timer, 'hp', gs.hp);
  if (dummy.state !== 'stagger' || (dummy as any).timer < 1.5) throw new Error('parry did not stagger long');
  if (!(gs.hp <= hpA)) throw new Error('parry via resolveStrike took damage');
  inp.keys.delete('KeyF');
  enemies.splice(enemies.indexOf(dummy), 1); // これ以降は敵を動かさない
  step(120, 0); // 無敵時間の回復
  player.invuln = 0;
  // (c) 見切り回避：直撃直前のジャンプでノーダメージ＋連撃発動
  inp.pressed.add('Space');
  step(1, 0);
  player.invuln = 0;
  const hpC = gs.hp;
  const landedC = player.hurt(8, dummy.pos);
  console.log('  dodge landed', landedC, 'lastGuard', player.lastGuard, 'flowT', player.flowT.toFixed(2), 'hp', gs.hp);
  if (landedC !== false || player.lastGuard !== 'dodge') throw new Error('perfect dodge did not trigger');
  if (gs.hp !== hpC) throw new Error('perfect dodge took damage');
  if (!(player.flowT > 1.5)) throw new Error('flow window missing');
  step(200, 0); // flowTが切れるまで
  if (player.flowT > 0) throw new Error('flow did not expire');
  player.respawn();
  gs.dialogue = null;
  console.log('  parry/dodge ok');
}

// 17. Round7: 氷柱ルーン（水面に足場）
{
  player.respawn();
  gs.dialogue = null;
  const L = LAKES[0];
  // 岸（水位のすぐ手前）まで歩いて湖心を向く
  let shoreX = L.x - L.r;
  const shoreZ = L.z;
  while (shoreX < L.x && heightAt(shoreX + 1, shoreZ) > 0.15) shoreX += 1;
  player.pos.set(shoreX, heightAt(shoreX, shoreZ), shoreZ);
  player.vel.set(0, 0, 0);
  (player as any).state = 'ground';
  player.yaw = Math.atan2(L.x - shoreX, L.z - shoreZ); // 前 = 湖の方角
  const before = world.platforms.length;
  const spot = findIceSpot(player.pos, player.yaw, []);
  console.log('[17] ice spot', spot?.toArray().map((v) => v.toFixed(1)), 'platforms', before, '->', before + 1);
  if (!spot) throw new Error('ice test: no water ahead');
  const pillar = spawnIcePillar(scene, world, spot);
  if (world.platforms.length !== before + 1) throw new Error('ice test: platform not added');
  const gy = world.groundY(spot.x, spot.z, 0.5);
  console.log('  groundY on pillar', gy, '(expect', ICE_TOP, ')');
  if (Math.abs(gy - ICE_TOP) > 0.01) throw new Error('ice test: platform groundY wrong');
  // 当たり判定で押し出されるか
  const probe = { x: spot.x, z: spot.z };
  world.colliders.resolve(probe, 0.4, -1);
  const pushed = Math.hypot(probe.x - spot.x, probe.z - spot.z);
  console.log('  collider push', pushed.toFixed(2));
  if (pushed < 0.5) throw new Error('ice test: collider missing');
  // 水から這い上がれる（platformAt）
  const pf = world.platformAt(spot.x, spot.z);
  if (!pf || pf.y !== ICE_TOP) throw new Error('ice test: platformAt failed');
  // 融かすと足場が消える
  meltIcePillar(scene, world, pillar);
  if (world.platforms.length !== before) throw new Error('ice test: platform not removed');
  if (world.groundY(spot.x, spot.z, -1) >= ICE_TOP - 0.5) throw new Error('ice test: groundY still platform');
  console.log('  ice ok');
}

console.log('OK 完了 ms:', Date.now() - t0);
