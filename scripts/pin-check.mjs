import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
const url = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url)) + '?dbg=1';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
await page.goto(url);
await page.waitForTimeout(8000);
await page.getByText('はじめから').first().click();
await page.waitForTimeout(4000);
const r = await page.evaluate(() => {
  const g = window.__game;
  g.openMenu('slate', 'map');
  const rw = 800, rh = 495;
  const log = [];
  const click = (fx, fy, btn = 0) => {
    g.mapPointer('down', rw * fx, rh * fy, rw, rh, 0, btn);
    g.mapPointer('up', rw * fx, rh * fy, rw, rh, 0, btn);
    log.push({ at: [fx, fy], pins: g.gs.pins.map((p) => [Math.round(p.x), Math.round(p.z)]), view: { ...g.mapView }, sel: g.mapSel });
  };
  click(0.62, 0.4);
  click(0.7, 0.6);
  click(0.7, 0.6);
  click(0.62, 0.4);
  return log;
});
for (const l of r) console.log(JSON.stringify(l));
await browser.close();
