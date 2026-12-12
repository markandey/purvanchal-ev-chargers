import { test, expect } from '@playwright/test';
const SHOTS = process.env.SHOTS || '../purvanchal-ev-chargers-screens';
const MAU = { latitude: 25.94, longitude: 83.56, accuracy: 40 };

async function ready(page) {
  await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 });
  await page.waitForFunction(() => window.__pev.map && window.__pev.map.loaded() && window.__pev.map.areTilesLoaded(), null, { timeout: 60000 });
}
const basemapFeatures = (page) => page.evaluate(() => window.__pev.map.queryRenderedFeatures().filter((f) => f.source === 'protomaps').length);
const roadFeatures = (page) => page.evaluate(() => window.__pev.map.queryRenderedFeatures().filter((f) => f.source === 'protomaps' && f.sourceLayer === 'roads').length);
const chargerFeatures = (page) => page.evaluate(() => window.__pev.map.queryRenderedFeatures({ layers: ['chargers'] }).length);

test.use({ geolocation: MAU, permissions: ['geolocation'] });

test('map renders with roads and charger markers', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await ready(page);
  await page.screenshot({ path: SHOTS + '/00-region-overview.png' });
  const bf = await basemapFeatures(page); console.log("basemap features at overview:", bf, "zoom", await page.evaluate(() => window.__pev.map.getZoom().toFixed(2))); expect(bf).toBeGreaterThan(10);
  expect(await roadFeatures(page)).toBeGreaterThan(0);
  expect(await chargerFeatures(page)).toBeGreaterThan(50);
  const n = await page.evaluate(() => window.__pev.chargers.length);
  expect(n).toBeGreaterThan(300);
  // only car DC fast chargers are shipped
  const bad = await page.evaluate(() => window.__pev.chargers.filter((c) => c.current !== 'DC' || /ather|suzuki|motorcycle/i.test(c.operator + ' ' + c.name)).map((c) => c.name));
  expect(bad).toEqual([]);
  const shipped = await (await page.request.get('data/chargers.json')).json();
  expect(shipped.chargers.length).toBe(n);
  // zoom / pan work
  await page.evaluate(() => window.__pev.map.jumpTo({ center: [82.99, 25.32], zoom: 13 }));
  await ready(page);
  expect(await roadFeatures(page)).toBeGreaterThan(20);
  await page.screenshot({ path: SHOTS + '/01-varanasi-roads-z13.png' });
  expect(errors).toEqual([]);
});

test('locate highlights nearest charger (mock Mau)', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  const res = await page.evaluate(() => {
    const s = window.__pev; const c = s.byId[s.nearest.id];
    // brute-force check
    let best = null, bd = 1e9; for (const x of s.chargers) { if (s.hidden.has(x.id)) continue; const d = Math.hypot(x.lat - 25.94, (x.lon - 83.56) * Math.cos(25.94 * Math.PI / 180)); if (d < bd) { bd = d; best = x.id; } }
    return { name: c.name, km: s.nearest.d, brute: best, id: c.id, me: s.me };
  });
  expect(res.id).toBe(res.brute);
  expect(res.km).toBeLessThan(15);
  expect(res.me.lat).toBeCloseTo(25.94, 2);
  await page.waitForTimeout(1600);
  await ready(page);
  expect(await page.evaluate(() => window.__pev.map.queryRenderedFeatures({ layers: ['nearest-dot'] }).length)).toBe(1);
  expect(await page.evaluate(() => window.__pev.map.queryRenderedFeatures({ layers: ['me-dot'] }).length)).toBe(1);
  expect(await page.locator('#nearby-list li').count()).toBeGreaterThan(5);
  console.log('Nearest to Mau mock:', res.name, res.km.toFixed(2), 'km');
  await page.screenshot({ path: SHOTS + '/02-nearest-from-mau.png' });
  // tap list item flies there
  await page.click('#sheet-toggle');
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  const id2 = await page.locator('#nearby-list li').nth(1).getAttribute('data-id');
  await page.locator('#nearby-list li').nth(1).click();
  await expect(page.locator('.maplibregl-popup')).toBeVisible();
  await page.waitForTimeout(2500);
  const ctr = await page.evaluate((id) => { const c = window.__pev.byId[id], m = window.__pev.map.getCenter(); return Math.hypot(c.lat - m.lat, c.lon - m.lng); }, id2);
  expect(ctr).toBeLessThan(0.01);
  // tapping a list item collapses the list again so the marker is visible
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
});

test('hide / restore chargers persists across reload', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  const nearestId = await page.evaluate(() => window.__pev.nearest.id);
  const total = await page.evaluate(() => window.__pev.chargers.length);
  await page.click('#btn-manage');
  await page.fill('#manage-search', 'tata');
  const box = page.locator('#manage-list input[data-id="' + nearestId + '"]');
  await page.fill('#manage-search', await page.evaluate((id) => window.__pev.byId[id].name, nearestId));
  await box.uncheck();
  await page.screenshot({ path: SHOTS + '/03-manage-list.png' });
  await page.click('#manage-close');
  const after = await page.evaluate(() => window.__pev.nearest.id);
  expect(after).not.toBe(nearestId);
  await page.reload();
  await ready(page);
  expect(await page.evaluate((id) => window.__pev.hidden.has(id), nearestId)).toBe(true);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  expect(await page.evaluate(() => window.__pev.nearest.id)).not.toBe(nearestId);
  // hide all then show all
  await page.click('#btn-manage');
  await page.fill('#manage-search', '');
  await page.click('#hide-all');
  expect(await page.evaluate(() => window.__pev.hidden.size)).toBe(total);
  await page.click('#show-all');
  expect(await page.evaluate(() => window.__pev.hidden.size)).toBe(0);
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => window.__pev.hidden.size)).toBe(0);
});

test('works offline after download', async ({ page, context }) => {
  await page.goto('./');
  await ready(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.click('#btn-offline');
  await page.click('#btn-download');
  await expect(page.locator('#offline-status')).toContainText('saved on this device', { timeout: 90000 });
  await expect(page.locator('#btn-offline')).toHaveText(/Offline ready/);
  await page.click('#offline-close');
  // make sure all precached shell files are in place
  await page.waitForFunction(async () => { const k = await caches.keys(); return k.some((x) => x.startsWith('pev-shell-')); });
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await page.evaluate(() => window.__pev.map.jumpTo({ center: [83.56, 25.94], zoom: 10.5 }));
  await ready(page);
  expect(await roadFeatures(page)).toBeGreaterThan(10);
  expect(await chargerFeatures(page)).toBeGreaterThan(0);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  await page.waitForTimeout(1500); await ready(page);
  await page.screenshot({ path: SHOTS + '/04-offline-mau.png' });
  // a far city at street zoom also works offline
  await page.evaluate(() => window.__pev.map.jumpTo({ center: [85.14, 25.61], zoom: 13 }));
  await ready(page);
  expect(await roadFeatures(page)).toBeGreaterThan(10);
  await context.setOffline(false);
});

// ---------- mobile sheet UX after locating ----------
async function box(page, sel) { return page.locator(sel).boundingBox(); }
async function markerScreen(page, lonlat) {
  return page.evaluate(([lon, lat]) => { const p = window.__pev.map.project([lon, lat]); const r = window.__pev.map.getCanvas().getBoundingClientRect(); return { x: p.x + r.left, y: p.y + r.top }; }, lonlat);
}
function inside(pt, b, m = 0) { return pt.x >= b.x - m && pt.x <= b.x + b.width + m && pt.y >= b.y - m && pt.y <= b.y + b.height + m; }

test('after locating, the list collapses to a compact bar and the map is unobstructed', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  await page.waitForTimeout(1800); await ready(page);

  // collapsed: only the NEAREST card is shown
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  await expect(page.locator('#nearby-list')).toBeHidden();
  await expect(page.locator('#nearest-card')).toBeVisible();
  await expect(page.locator('#nearest-card .nm')).not.toBeEmpty();
  await expect(page.locator('#nearest-card .dist')).toContainText(/km|m/);
  const sheet = await box(page, '#sheet');
  const vp = page.viewportSize();
  expect(sheet.height).toBeLessThan(vp.height * 0.22);

  // the middle of the map is not covered by the sheet
  const mid = { x: vp.width / 2, y: vp.height / 2 };
  const elAtMid = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.closest('#sheet') ? 'sheet' : e.tagName); }, [mid.x, mid.y]);
  expect(elAtMid).not.toBe('sheet');

  // blue dot and nearest marker are both visible above the collapsed bar, clear of the floating buttons
  const pts = await page.evaluate(() => { const s = window.__pev; const n = s.byId[s.nearest.id]; return [[s.me.lon, s.me.lat], [n.lon, n.lat]]; });
  const fab = await box(page, '#fab');
  for (const ll of pts) {
    const pt = await markerScreen(page, ll);
    expect(pt.y).toBeLessThan(sheet.y - 10);
    expect(pt.y).toBeGreaterThan(70);
    expect(inside(pt, fab, 22)).toBe(false);
  }
  await page.screenshot({ path: SHOTS + '/05-located-collapsed.png' });

  // expand via the toggle
  await page.click('#sheet-toggle');
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#nearby-list')).toBeVisible();
  await page.waitForTimeout(400);
  expect((await box(page, '#sheet')).height).toBeGreaterThan(vp.height * 0.45);
  await page.screenshot({ path: SHOTS + '/06-located-expanded.png' });

  // tapping the map collapses it
  await page.touchscreen.tap(vp.width / 2 - 40, 200);
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  await expect(page.locator('#nearby-list')).toBeHidden();

  // handle expands, toggle collapses
  await page.click('#sheet-handle');
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  await page.click('#sheet-toggle');
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);

  // the list button opens the list
  await page.click('#btn-list');
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);

  // tapping a list item flies there and collapses the list
  await page.waitForTimeout(400);
  const id = await page.locator('#nearby-list li').nth(2).getAttribute('data-id');
  await page.locator('#nearby-list li').nth(2).click();
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  await page.waitForTimeout(2500); await ready(page);
  const c = await page.evaluate((id) => { const c = window.__pev.byId[id]; return [c.lon, c.lat]; }, id);
  const mp = await markerScreen(page, c);
  const sheet2 = await box(page, '#sheet');
  expect(mp.y).toBeLessThan(sheet2.y - 10);
  expect(inside(mp, await box(page, '#fab'), 22)).toBe(false);
  await expect(page.locator('.maplibregl-popup')).toBeVisible();

  // re-tapping locate keeps the bar collapsed
  await page.click('#btn-locate');
  await page.waitForTimeout(1200);
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
});

test('dataset is DC-fast only and includes HP e-Charge Kopaganj', async ({ page }) => {
  const data = await (await page.request.get('data/chargers.json')).json();
  const cs = data.chargers;
  expect(cs.filter((c) => c.current !== 'DC')).toEqual([]);
  expect(cs.filter((c) => /ather|suzuki|motorcycle/i.test(c.operator + ' ' + c.name))).toEqual([]);
  const kop = cs.find((c) => c.name === 'HP e-Charge Charging Station, Kopaganj');
  expect(kop).toBeTruthy();
  expect(kop.lat).toBeCloseTo(26.03028, 4);
  expect(kop.lon).toBeCloseTo(83.56875, 4);
  expect(kop.sources.some((s) => s.url.includes('kopaganj'))).toBe(true);
});
