/** 石版の地図描画・記憶の写真撮影・カメラの障害物よけの確認 */
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
const url = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url)) + '?dbg=1';
const shots = fileURLToPath(new URL('../shots/', import.meta.url));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 620 } });
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + String(e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(url);
await wait(8000);
await page.getByText('はじめから').first().click();
await wait(5000);

// カメラ：木のすぐ後ろに立つ
console.log('camera vs tree:', JSON.stringify(await ev(() => {
  const g = window.__game;
  let tree = null;
  for (const arr of g.world.colliders.map.values()) { for (const c of arr) if (c.kind === 'tree') { tree = c; break; } if (tree) break; }
  const p = g.player;
  p.pos.set(tree.x + 3, g.world.groundY(tree.x + 3, tree.z, 999), tree.z);
  p.focus.set(p.pos.x, p.pos.y + 1.5, p.pos.z);
  g.camTarget.copy(p.focus);
  g.camYaw = -Math.PI / 2; // カメラは主人公の西側 → 木が間に入る
  g.camRatio = 1;
  for (let i = 0; i < 40; i++) g.updateCamera(0.016, false);
  const cam = g.camera.position;
  const dist = Math.hypot(cam.x - g.camTarget.x, cam.y - g.camTarget.y, cam.z - g.camTarget.z);
  return { want: +g.camDist.toFixed(2), actual: +dist.toFixed(2), ratio: +g.camRatio.toFixed(2), blockedAtCam: g.world.colliders.camBlocked(cam.x, cam.y, cam.z) };
})));
await ev(() => { const g = window.__game; g.player.pos.set(g.world.spawn.x, g.world.spawn.y, g.world.spawn.z); g.camTarget.set(g.world.spawn.x, g.world.spawn.y + 1.5, g.world.spawn.z); g.camYaw = g.world.spawnYaw + Math.PI; g.camRatio = 1; });

// 記憶の写真
await ev(() => { window.__game.captureId = 'wake'; });
await wait(5000);
console.log('photo bytes:', await ev(() => (window.__game.gs.memories.wake || '').length));

// 地図（地形）
await ev(() => { const g = window.__game; g.gs.pins.push({ x: 40, z: 40, type: 0 }, { x: -60, z: 20, type: 2 }); g.beacons.setPins(g.gs.pins); g.openMenu('slate', 'map'); });
await wait(6000);
const px = await ev(() => {
  const cv = window.__game.opts.big.current;
  const ctx = cv.getContext('2d');
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let lit = 0;
  for (let i = 0; i < d.length; i += 4 * 40) if (d[i] + d[i + 1] + d[i + 2] > 120) lit++;
  return { w: cv.width, h: cv.height, litSamples: lit, attached: document.body.contains(cv) };
});
console.log('big map canvas:', JSON.stringify(px));
await page.screenshot({ path: shots + 'r4b_map.png' });
await ev(() => window.__game.setMapLayer('elev'));
await wait(4000);
await page.screenshot({ path: shots + 'r4b_map_elev.png' });

// 記憶ページ（写真あり）
await ev(() => window.__game.setSlateTab('memory'));
await wait(4000);
await page.screenshot({ path: shots + 'r4b_memory.png' });
console.log(logs.length ? 'LOGS:\n' + logs.join('\n') : 'no errors');
await browser.close();
