/**
 * ヘッドレスブラウザでの実挙動テスト（WebGL + localStorage + UI）
 *   npm run build && node scripts/browser-test.mjs
 * ブラウザ一式は .pwbrowsers / .pwlibs に同梱（PLAYWRIGHT_BROWSERS_PATH / LD_LIBRARY_PATH を設定して実行）
 */
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const url = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url)) + '?dbg=1';
const shots = fileURLToPath(new URL('../shots/', import.meta.url));
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 620 } });
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + String(e).slice(0, 500)));
page.on('console', (m) => {
  if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300));
});
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: shots + n + '.png' });

await page.goto(url);
await wait(8000);
await page.getByText('はじめから').first().click();
await wait(7000);
await shot('r4_play');

// ── 敵の種類と矢 ──
console.log('enemy kinds:', JSON.stringify(await ev(() => {
  const k = {};
  window.__game.enemies.forEach((e) => (k[e.kind] = (k[e.kind] || 0) + 1));
  return k;
})));
console.log('archer fires:', JSON.stringify(await ev(() => {
  const g = window.__game;
  const p = g.player;
  const a = g.enemies.find((e) => e.kind === 'archer' && e.alive);
  p.pos.set(a.pos.x + 12, a.pos.y, a.pos.z);
  p.vel.set(0, 0, 0);
  let maxArrows = 0;
  let hpMin = g.gs.hp;
  let alerted = 0;
  for (let i = 0; i < 900; i++) {
    g.time += 0.016;
    g.enemies.forEach((e) => e.update(0.016, p, g.time, g.enemies));
    g.arrows.update(0.016, p);
    maxArrows = Math.max(maxArrows, g.arrows.list.length);
    hpMin = Math.min(hpMin, g.gs.hp);
    if (a.state !== 'idle') alerted++;
  }
  return { maxArrows, hpMin, states: g.enemies.slice(0, 3).map((e) => e.kind + ':' + e.state), alerted };
})));
console.log('brute+grunt tokens:', JSON.stringify(await ev(() => {
  const g = window.__game;
  g.arrows.clear();
  g.gs.hp = g.gs.maxHp;
  const p = g.player;
  p.invuln = 0;
  const camp = g.world.camps[2];
  p.pos.set(camp.x - 6, camp.y, camp.z);
  const maxAtk = { v: 0 };
  let guardsStaggered = 0;
  for (let i = 0; i < 1200; i++) {
    g.time += 0.016;
    g.enemies.forEach((e) => e.update(0.016, p, g.time, g.enemies));
    const atk = g.enemies.filter((e) => e.alive && (e.state === 'windup' || e.state === 'strike')).length;
    maxAtk.v = Math.max(maxAtk.v, atk);
    if (g.gs.hp <= 0) break;
  }
  return { maxSimultaneousAttackers: maxAtk.v, hp: g.gs.hp, hurt: g.gs.hp < g.gs.maxHp, states: g.enemies.slice(6, 9).map((e) => e.kind + ':' + e.state) };
})));

// ── 持ち物メニュー ──
await ev(() => { const g = window.__game; g.gs.hp = g.gs.maxHp; g.player.hp = 0; g.player.pos.set(g.world.spawn.x, g.world.spawn.y, g.world.spawn.z); g.player.vel.set(0, 0, 0); g.player.state = 'ground'; g.player.invuln = 5; });
await wait(2500);
await page.keyboard.press('Tab');
await wait(7000);
console.log('menu after Tab:', await ev(() => window.__game.menu), '| tabs visible:', await page.evaluate(() => document.body.innerText.includes('武器・装備') && document.body.innerText.includes('食料・料理')));
await shot('r4_inv_weapon');
await ev(() => window.__game.setInvTab('food'));
await wait(2500);

// 食材を持たせて、たき火のそばで料理
const cooked = await ev(() => {
  const g = window.__game;
  const gs = g.gs;
  gs.items = { apple: 3, meat: 2, mushroom: 3, herb: 1, honey: 1 };
  gs.hp = 4;
  const f = g.world.fireSpots[0];
  g.player.pos.set(f.x - 2, f.y, f.z);
  const near = g.nearFire();
  const d1 = g.cookIngredients(['mushroom', 'mushroom', 'meat']);
  const d2 = g.cookIngredients(['mushroom', 'herb']); // 効果が打ち消し合う
  const d3 = g.cookIngredients(['apple', 'apple']);
  return { near, d1: d1 && [d1.name, d1.heal, d1.effect, d1.level], d2: d2 && [d2.name, d2.dubious], d3: d3 && [d3.name, d3.heal], dishes: gs.dishes.length, itemsLeft: { ...gs.items }, flag: gs.flags.cooked };
});
console.log('cook:', JSON.stringify(cooked));
await wait(4000);
await shot('r4_inv_food');
console.log('eat dish:', JSON.stringify(await ev(() => {
  const g = window.__game;
  const before = g.gs.hp;
  g.eatDish(0);
  return { before, after: g.gs.hp, buffs: Object.keys(g.gs.buffs), dishesLeft: g.gs.dishes.length };
})));
console.log('cook far from fire:', JSON.stringify(await ev(() => {
  const g = window.__game;
  g.gs.items.apple = 2;
  g.player.pos.set(g.world.spawn.x - 40, g.world.spawn.y, g.world.spawn.z + 20);
  return g.cookIngredients(['apple']) === null;
})));

// ── 旅の石版 ──
await ev(() => { window.__game.player.pos.set(window.__game.world.spawn.x, window.__game.world.spawn.y, window.__game.world.spawn.z); window.__game.openMenu('slate', 'map'); });
await wait(6000);
console.log('menu:', await ev(() => window.__game.menu), 'tab:', await ev(() => window.__game.slateTab));
const pinRes = await ev(() => {
  const g = window.__game;
  const cv = g.opts.big;
  // 地図中央付近をクリックしてピンを立てる（位置は mapPointer が世界座標に変換する）
  const rw = 800;
  const rh = Math.round(800 * (cv.height / cv.width));
  g.mapPointer('move', rw * 0.62, rh * 0.4, rw, rh);
  g.mapPointer('down', rw * 0.62, rh * 0.4, rw, rh, 0, 0);
  g.mapPointer('up', rw * 0.62, rh * 0.4, rw, rh, 0, 0);
  const afterAdd = g.gs.pins.length;
  g.mapPointer('down', rw * 0.7, rh * 0.6, rw, rh, 0, 0);
  g.mapPointer('up', rw * 0.7, rh * 0.6, rw, rh, 0, 0);
  const two = g.gs.pins.length;
  // 取り消し（同じ場所をもう一度クリック）
  g.mapPointer('down', rw * 0.7, rh * 0.6, rw, rh, 0, 0);
  g.mapPointer('up', rw * 0.7, rh * 0.6, rw, rh, 0, 0);
  return { afterAdd, two, afterRemove: g.gs.pins.length, beams: g.beacons.pins.filter((b) => b.group.visible !== undefined).length };
});
console.log('pins:', JSON.stringify(pinRes));
console.log('layer switch:', JSON.stringify(await ev(() => { const g = window.__game; g.setMapLayer('elev'); const a = g.mapLayer; g.setMapLayer('terrain'); return [a, g.mapLayer]; })));
await ev(() => window.__game.setMapLayer('elev'));
await wait(4000);
await shot('r4_map_elev');
await ev(() => window.__game.setMapLayer('terrain'));

// ファストトラベル：塔を起動済みにして選択→移動
console.log('fast travel:', JSON.stringify(await ev(() => {
  const g = window.__game;
  const t = g.world.towers[0];
  t.active = true;
  g.mapSel = { kind: 'tower', idx: 0 };
  g.fastTravel();
  const p = g.player.pos;
  return { dist: Math.round(Math.hypot(p.x - t.x, p.z - t.z)), warp: g.warp, menu: g.menu };
})));
await wait(2500);

// ── 記憶と写真 ──
await ev(() => {
  const g = window.__game;
  g.gs.flags.metMina = true;
  g.gs.flags.glided = true;
  g.gs.flags.cooked = true;
  g.gs.seeds = 6;
  g.gs.towers = 2;
  g.gs.shrines = 4;
  g.gs.kills = 5;
  g.storyTimer = 0;
});
await wait(30000);
console.log('memories:', JSON.stringify(await ev(() => {
  const g = window.__game;
  return { unlocked: Object.keys(g.gs.memories), withPhoto: Object.entries(g.gs.memories).filter(([, v]) => v && v.length > 500).length };
})));
await ev(() => window.__game.openMenu('slate', 'memory'));
await wait(6000);
await shot('r4_memory');
await ev(() => window.__game.setSlateTab('quest'));
await wait(3500);
await shot('r4_quest');
await ev(() => window.__game.closeMenu());
await wait(3000);

// ── コンパス・ピン・目標表示（プレイ画面） ──
await ev(() => { const g = window.__game; g.gs.pins.push({ x: g.player.pos.x + 30, z: g.player.pos.z - 60, type: 1 }); g.beacons.setPins(g.gs.pins); g.updateQuests(); g.updateObjective(); });
await wait(5000);
await shot('r4_play2');

// ── セーブ→ロード ──
await ev(() => { const g = window.__game; g.gs.items.honey = 4; g.gs.rupees = 77; });
await page.keyboard.press('KeyP');
await wait(9000);
const saved = await ev(() => { const r = localStorage.getItem('wild-horizon-save-v2'); return r ? JSON.parse(r) : null; });
console.log('saved:', JSON.stringify({ items: saved?.items, dishes: saved?.dishes?.length, pins: saved?.pins?.length, mem: Object.keys(saved?.memories ?? {}).length, flags: Object.keys(saved?.flags ?? {}).length, rupees: saved?.gs?.rupees }));
await page.goto(url);
await wait(8000);
const hasContinue = (await page.getByText('つづきから').count()) > 0;
await page.getByText('つづきから').first().click();
await wait(7000);
console.log('continue:', hasContinue, JSON.stringify(await ev(() => {
  const g = window.__game;
  return { honey: g.gs.items.honey, dishes: g.gs.dishes.length, pins: g.gs.pins.length, mem: Object.keys(g.gs.memories).length, rupees: g.gs.rupees, slots: g.player.slots };
})));

console.log(logs.length ? 'LOGS:\n' + logs.join('\n') : 'no errors');
await browser.close();
