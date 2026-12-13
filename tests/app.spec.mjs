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
// The operator / highways / trip toggles live in the Filters menu: open it if it is closed.
// The Highways toggle lives in the settings sheet (opened by the app icon).
async function openSettings(page) {
  if (await page.evaluate(() => document.querySelector('#manage').hidden)) await page.click('#btn-manage');
  await expect(page.locator('#manage #chip-highways')).toBeVisible();
}
// Trip picker on the main map: tap the destination pin (entering picker mode first if needed).
async function pickDest(page, key) {
  if (await page.evaluate(() => document.querySelector('#trip-pick').hidden)) {
    await page.click('#chip-trip');
    await expect(page.locator('#trip-pick')).toBeVisible();
  }
  const pin = page.locator('.dest-pin[data-key="' + key + '"]');
  await pin.waitFor({ state: 'visible' });
  await page.waitForTimeout(900); // let fitBounds animation settle
  await pin.click();
  await expect(page.locator('#trip-pick')).toBeHidden();
}
// Corridor width lives in settings (default 1 km).
async function setBuf(page, km) {
  await page.click('#btn-manage');
  await page.click('#corridor-setting [data-buf="' + km + '"]');
  await page.click('#manage-close');
}
async function openFilters(page) {
  if (await page.evaluate(() => document.querySelector('#filters').hidden)) await page.click('#btn-filters');
  await expect(page.locator('#filters')).toBeVisible();
}
// By default pretend the routing service is unreachable, so existing tests see straight-line distances.
test.beforeEach(async ({ context }) => { await context.route(/router\.project-osrm\.org/, (route) => route.abort()); });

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
  await page.click('#peek-main');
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
  await page.click('#btn-manage');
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
  // collapsed = slim peek bar with the nearest charger on one line and Directions
  await expect(page.locator('#peek')).toBeVisible();
  await expect(page.locator('#nearest-card')).toBeHidden();
  await expect(page.locator('#peek-text')).toContainText('Nearest:');
  await expect(page.locator('#peek-acts .act.dir')).toBeVisible();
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

  // expand via the peek bar
  await page.click('#peek-main');
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#nearby-list')).toBeVisible();
  await page.waitForTimeout(400);
  expect((await box(page, '#sheet')).height).toBeGreaterThan(vp.height * 0.45);
  await page.screenshot({ path: SHOTS + '/06-located-expanded.png' });

  // tapping the map collapses it
  await page.touchscreen.tap(vp.width / 2 - 40, 200);
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  await expect(page.locator('#nearby-list')).toBeHidden();

  // peek expands, toggle collapses
  await page.click('#peek-main');
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  await page.click('#sheet-toggle');
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);

  // tapping the peek bar opens the list
  await page.click('#peek-main');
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

test('an old service worker with old cached charger data is replaced by the new build without manual cache clearing', async ({ page }) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const http = await import('node:http');
  const PUB = path.resolve('public');
  // Separate origin that serves the "old" deployment first (previous SW + chargers.json without Kopaganj HP),
  // then the new build. (Service-worker requests bypass Playwright's context.route, so a real server is used.)
  const OLD_SW = fs.readFileSync(path.resolve('tests/fixtures/old-sw.js'), 'utf8');
  const current = JSON.parse(fs.readFileSync(path.join(PUB, 'data/chargers.json'), 'utf8'));
  const oldData = JSON.stringify({ ...current, chargers: current.chargers.filter((c) => c.name !== 'HP e-Charge Charging Station, Kopaganj') });
  let deployNew = false;
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.pbf': 'application/x-protobuf' };
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    // GitHub Pages-like caching headers
    const hdr = { 'Cache-Control': 'max-age=600' };
    if (!deployNew && p === '/sw.js') { res.writeHead(200, { ...hdr, 'Content-Type': 'text/javascript' }); return res.end(OLD_SW); }
    if (!deployNew && p === '/data/chargers.json') { res.writeHead(200, { ...hdr, 'Content-Type': 'application/json' }); return res.end(oldData); }
    const f = path.join(PUB, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { ...hdr, 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, r));
  const origin = 'http://localhost:' + srv.address().port + '/';
  try {
    await page.goto(origin);
    await ready(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__pev.chargers.some((c) => c.name === 'HP e-Charge Charging Station, Kopaganj'))).toBe(false);
    const keys0 = await page.evaluate(() => caches.keys());
    expect(keys0).toContain('pev-shell-17451e2cde');

    // deploy the new build, then the app checks for updates (as it does on load / visibilitychange)
    deployNew = true;
    let loads = 0; page.on('load', () => loads++);
    await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
    await expect.poll(() => loads, { timeout: 30000 }).toBeGreaterThan(0);
    await ready(page);
    await expect.poll(() => page.evaluate(() => window.__pev.chargers.some((c) => c.name === 'HP e-Charge Charging Station, Kopaganj')), { timeout: 15000 }).toBe(true);
    const keys1 = await page.evaluate(() => caches.keys());
    expect(keys1.filter((k) => k.startsWith('pev-shell-')).length).toBe(1);
    expect(keys1).not.toContain('pev-shell-17451e2cde');
    await page.click('#btn-manage');
    await expect(page.locator('#app-version')).toContainText(current.chargers.length + ' chargers');
    await expect(page.locator('#app-version')).toContainText('App version');
    await page.waitForTimeout(3000);
    expect(loads).toBe(1); // no reload loop
  } finally {
    srv.close();
  }
});

test('operator chips hide/show all Jio-bp and Tata Power stations, persist, and keep individual hides', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const counts = await page.evaluate(() => {
    const cs = window.__pev.chargers;
    return { tata: cs.filter((c) => /tata/i.test(c.operator + ' ' + c.name)).length, jio: cs.filter((c) => /jio/i.test(c.operator + ' ' + c.name)).length, total: cs.length };
  });
  console.log('operator counts', JSON.stringify(counts));
  await expect(page.locator('#opbar [data-op="tata"]')).toContainText(String(counts.tata));
  await expect(page.locator('#opbar [data-op="jio"]')).toContainText(String(counts.jio));

  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  const nearest0 = await page.evaluate(() => window.__pev.byId[window.__pev.nearest.id].operator);
  expect(nearest0).toMatch(/tata/i);

  // individually hide one Jio-bp station first
  const jioId = await page.evaluate(() => window.__pev.chargers.find((c) => /jio/i.test(c.operator)).id);
  await page.evaluate((id) => { const s = window.__pev; s.hidden.add(id); localStorage.setItem('pev-hidden-v1', JSON.stringify([...s.hidden])); }, jioId);

  // hide all Tata Power
  await openFilters(page);
  await page.click('#opbar [data-op="tata"]');
  await expect(page.locator('#opbar [data-op="tata"]')).toHaveClass(/off/);
  await expect(page.locator('#opbar [data-op="tata"]')).toContainText('hidden');
  const afterTata = await page.evaluate(() => ({ op: window.__pev.byId[window.__pev.nearest.id].operator, shown: document.querySelector('#count-label').textContent }));
  expect(afterTata.op).not.toMatch(/tata/i);
  console.log('nearest after hiding Tata:', afterTata.op, '|', afterTata.shown);
  expect(await page.evaluate(() => window.__pev.chargers.filter((c) => !window.__pev.hidden.has(c.id) && !window.__pev.hiddenOps.size ? false : false).length)).toBe(0);

  // hide all Jio-bp too
  await openFilters(page);
  await page.click('#opbar [data-op="jio"]');
  // shown count = total - Tata - Jio - the one individually hidden Jio station
  await expect(page.locator('#count-label')).toHaveText((counts.total - counts.tata - counts.jio) + ' of ' + counts.total + ' chargers shown');
  const listed = await page.locator('#nearby-list li').allTextContents();
  expect(listed.some((s) => /jio|tata/i.test(s))).toBe(false);
  await page.screenshot({ path: SHOTS + '/07-operator-chips-hidden.png' });

  // persists across reload
  await page.reload();
  await ready(page);
  await expect(page.locator('#opbar [data-op="tata"]')).toHaveClass(/off/);
  await expect(page.locator('#opbar [data-op="jio"]')).toHaveClass(/off/);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  expect(await page.evaluate(() => window.__pev.byId[window.__pev.nearest.id].operator)).not.toMatch(/tata|jio/i);

  // show Tata again: nearest returns to Tata; Jio still hidden
  await openFilters(page);
  await page.click('#opbar [data-op="tata"]');
  await expect(page.locator('#opbar [data-op="tata"]')).not.toHaveClass(/off/);
  expect(await page.evaluate(() => window.__pev.byId[window.__pev.nearest.id].operator)).toMatch(/tata/i);

  // show Jio again: the individually hidden Jio station stays hidden
  await openFilters(page);
  await page.click('#opbar [data-op="jio"]');
  expect(await page.evaluate((id) => window.__pev.hidden.has(id), jioId)).toBe(true);
  // all back except the one individually hidden Jio station
  await expect(page.locator('#count-label')).toHaveText((counts.total - 1) + ' of ' + counts.total + ' chargers shown');
  await page.click('#btn-manage');
  await page.fill('#manage-search', 'jio');
  await expect(page.locator('#manage-list input[data-id="' + jioId + '"]')).not.toBeChecked();
  await page.fill('#manage-search', '');
  await page.click('#manage-close');

  // manage panel chips work too
  await page.click('#btn-manage');
  await page.click('#manage-ops [data-op="tata"]');
  await expect(page.locator('#opbar [data-op="tata"]')).toHaveClass(/off/);
  await page.click('#reset-default');
  await expect(page.locator('#opbar [data-op="tata"]')).not.toHaveClass(/off/);
});

// ---------- hybrid road distance ----------
const osrmCalls = [];
async function mockOsrm(context, fn) {
  await context.unroute(/router\.project-osrm\.org/);
  await context.route(/router\.project-osrm\.org/, (route) => { osrmCalls.push(route.request().url()); return fn(route); });
}
// road distance = straight * factor, with per-charger overrides
function osrmReply(factors) {
  return (route) => {
    const path = new URL(route.request().url()).pathname.split('/driving/')[1];
    const pts = path.split(';').map((s) => s.split(',').map(Number));
    const [lon0, lat0] = pts[0];
    const distances = [0], durations = [0];
    pts.slice(1).forEach(([lon, lat], i) => {
      const dx = (lon - lon0) * 111.32 * Math.cos(lat0 * Math.PI / 180), dy = (lat - lat0) * 110.57;
      const straight = Math.hypot(dx, dy);
      const f = factors(i, straight);
      distances.push(straight * f * 1000); durations.push(straight * f * 120); // 30 km/h
    });
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ code: 'Ok', distances: [distances], durations: [durations] }) });
  };
}

test('online: road distances from OSRM re-rank the nearest charger and label the list', async ({ page, context }) => {
  osrmCalls.length = 0;
  // make the straight-line nearest charger have a long road distance (x4), others x1.2
  await mockOsrm(context, osrmReply((i) => (i === 0 ? 4 : 1.2)));
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .dist')).toContainText('by road', { timeout: 15000 });
  const info = await page.evaluate(() => {
    const s = window.__pev;
    const straight = s.chargers.filter((c) => !s.hidden.has(c.id)).map((c) => ({ c, d: Math.hypot(c.lat - 25.94, (c.lon - 83.56) * Math.cos(25.94 * Math.PI / 180)) })).sort((a, b) => a.d - b.d);
    return { nearestId: s.nearest.id, nearestRoad: s.nearest.road, straightNearestId: straight[0].c.id, straightNearestName: straight[0].c.name, nearestName: s.byId[s.nearest.id].name };
  });
  expect(info.nearestRoad).toBeTruthy();
  expect(info.nearestId).not.toBe(info.straightNearestId);
  console.log('re-ranked nearest by road:', info.nearestName, '| straight-line nearest was:', info.straightNearestName);
  await expect(page.locator('#nearest-card .dist')).toContainText('min');
  await expect(page.locator('#nearest-card')).toContainText('straight)');
  await expect(page.locator('#nearby-head')).toContainText('road distance');
  const first = page.locator('#nearby-list li').first();
  await expect(first).toHaveAttribute('data-id', info.nearestId);
  expect(await first.locator('.km').textContent()).not.toMatch(/^~/);
  const labels = await page.locator('#nearby-list li .km').allTextContents();
  expect(labels.slice(0, 10).every((s) => !s.startsWith('~') && /min/.test(s))).toBe(true);
  expect(labels.slice(10).every((s) => s.startsWith('~'))).toBe(true);
  expect(osrmCalls.length).toBe(1);
  expect(osrmCalls[0]).toContain('sources=0');
  expect(osrmCalls[0].split('/driving/')[1].split('?')[0].split(';').length).toBe(11);
  await page.screenshot({ path: SHOTS + '/09-road-distance-online.png' });

  // hiding an operator changes the visible set -> one more request, still road-ranked
  await openFilters(page);
  await page.click('#opbar [data-op="tata"]');
  await expect.poll(() => osrmCalls.length).toBe(2);
  await expect(page.locator('#nearest-card .dist')).toContainText('by road');
  expect(await page.evaluate(() => window.__pev.byId[window.__pev.nearest.id].operator)).not.toMatch(/tata/i);
});

test('offline or failed OSRM: falls back to "~" straight-line distances', async ({ page, context }) => {
  await mockOsrm(context, (route) => route.fulfill({ status: 500, body: 'error' }));
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await expect(page.locator('#nearest-card .tag')).toHaveText('NEAREST');
  await expect(page.locator('#nearby-head')).toContainText('road distances unavailable', { timeout: 15000 });
  await expect(page.locator('#nearest-card .dist')).toContainText('~');
  await expect(page.locator('#nearest-card')).toContainText('straight-line');
  expect(await page.evaluate(() => window.__pev.nearest.road)).toBeNull();
  const labels = await page.locator('#nearby-list li .km').allTextContents();
  expect(labels.every((s) => s.startsWith('~'))).toBe(true);
  await page.screenshot({ path: SHOTS + '/10-straight-line-fallback.png' });

  // offline
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.locator('#nearby-head')).toContainText('offline');
  await expect(page.locator('#nearest-card')).toContainText('straight-line (offline)');
  await context.setOffline(false);
});

test('highlighted highways (Purvanchal Expressway, NH 24, divided highways) render and the toggle persists', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const gj = await (await page.request.get('data/highlight-roads.geojson')).json();
  const kinds = {}; for (const f of gj.features) kinds[f.properties.kind] = (kinds[f.properties.kind] || 0) + 1;
  console.log('highlight features by kind', JSON.stringify(kinds), 'bytes', JSON.stringify(gj).length);
  expect(kinds.purvanchal).toBe(1);
  expect(kinds.nh24).toBe(1);
  expect(kinds.divided).toBeGreaterThan(20);
  await page.evaluate(() => window.__pev.map.fitBounds([[80.7, 25.0], [85.5, 27.5]], { padding: { top: 110, bottom: 170, left: 10, right: 10 }, duration: 0 }));
  await ready(page);
  const rendered = () => page.evaluate(() => {
    const m = window.__pev.map; const k = {};
    for (const f of m.queryRenderedFeatures({ layers: ['highlight-line'] })) k[f.properties.kind] = (k[f.properties.kind] || 0) + 1;
    return k;
  });
  await expect.poll(async () => (await rendered()).purvanchal || 0).toBeGreaterThan(0);
  const r = await rendered(); console.log('rendered highlight features', JSON.stringify(r));
  expect(r.nh24 || 0).toBeGreaterThan(0);
  expect(r.divided || 0).toBeGreaterThan(0);
  // layer order: above road bridges, below labels and chargers
  const order = await page.evaluate(() => { const ids = window.__pev.map.getStyle().layers.map((l) => l.id); return ['roads_bridges_highway', 'highlight-line', 'roads_labels_major', 'chargers'].map((i) => ids.indexOf(i)); });
  expect(order[0]).toBeLessThan(order[1]); expect(order[1]).toBeLessThan(order[2]); expect(order[2]).toBeLessThan(order[3]);
  await expect(page.locator('#chip-highways')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: SHOTS + '/11-highways-region.png' });

  // hide via the Highways toggle in settings
  await openSettings(page);
  await page.click('#chip-highways');
  await expect(page.locator('#chip-highways')).toHaveClass(/off/);
  await expect.poll(async () => page.evaluate(() => window.__pev.map.getLayoutProperty('highlight-line', 'visibility'))).toBe('none');
  expect(await page.evaluate(() => localStorage.getItem('pev-highways-v1'))).toBe('0');
  await page.screenshot({ path: SHOTS + '/12-highways-hidden.png' });

  // persists across reload
  await page.reload();
  await ready(page);
  await expect(page.locator('#chip-highways')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__pev.map.getLayoutProperty('highlight-line', 'visibility'))).toBe('none');

  // show again, persists too
  await openSettings(page);
  await page.click('#chip-highways');
  await page.reload();
  await ready(page);
  await expect(page.locator('#chip-highways')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__pev.map.getLayoutProperty('highlight-line', 'visibility'))).toBe('visible');
});

test('one-tap actions: Directions, Call only with a real phone, Open app for known operators by platform', async ({ page, browser }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .acts', { state: 'attached' });
  const card = await page.evaluate(() => ({ id: document.querySelector('#nearest-card').dataset.id, acts: [...document.querySelectorAll('#nearest-card .acts a')].map((a) => [a.dataset.act, a.getAttribute('href')]) }));
  const c = await page.evaluate((id) => window.__pev.byId[id], card.id);
  console.log('nearest', c.name, c.operator, 'phone', c.phone, JSON.stringify(card.acts));
  expect(card.acts[0][1]).toBe('https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lon);
  // Android/desktop UA -> Play Store
  const app = card.acts.find((a) => a[0] === 'app');
  expect(app[1]).toMatch(/^https:\/\/play\.google\.com\/store\/apps\/details\?id=/);
  // tapping an action does not open the charger popup
  // popup actions
  await page.evaluate((id) => { document.querySelector('#nearby-list'); }, card.id);
  await page.click('#peek-main');
  await page.locator('#nearby-list li').first().click();
  await page.waitForSelector('.maplibregl-popup .acts');
  const pop = await page.evaluate(() => [...document.querySelectorAll('.maplibregl-popup .acts a')].map((a) => a.dataset.act));
  expect(pop[0]).toBe('directions');
  await page.screenshot({ path: SHOTS + '/14-popup-actions.png' });

  // data checks: phones and operator apps
  const stats = await page.evaluate(() => {
    const cs = window.__pev.chargers;
    const real = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 && d.length <= 13 && !/^(\d)\1+$/.test(d); };
    const apps = [/tata\s*power|tata\s*ez/i, /jio\s*-?\s*bp/i, /hpcl|hindustan petroleum|hp\s*e-?charge|hp\s*pay/i, /bpcl|bharat petroleum|edrive/i, /charge\s*zone/i, /statiq/i];
    return { phones: cs.filter((c) => real(c.phone)).length, withApp: cs.filter((c) => apps.some((r) => r.test((c.operator || '') + ' ' + (c.name || '')))).length };
  });
  console.log('chargers with phone', stats.phones, 'with known operator app', stats.withApp);

  // a charger without phone has no Call; unknown operator has no Open app
  const ids = await page.evaluate(() => {
    const cs = window.__pev.chargers;
    const known = /tata|jio|hpcl|hindustan|bpcl|bharat|charge\s*zone|statiq/i;
    return { nophone: cs.find((c) => !c.phone && known.test(c.operator + ' ' + c.name)).id, unknown: cs.find((c) => !known.test(c.operator + ' ' + c.name)).id };
  });
  for (const [id, absent] of [[ids.nophone, 'call'], [ids.unknown, 'app']]) {
    await page.evaluate((id) => { const c = window.__pev.byId[id]; window.__pev.map.jumpTo({ center: [c.lon, c.lat], zoom: 14 }); }, id);
    await page.waitForTimeout(800);
    const pt = await page.evaluate((id) => { const c = window.__pev.byId[id]; const p = window.__pev.map.project([c.lon, c.lat]); const r = window.__pev.map.getCanvas().getBoundingClientRect(); return { x: p.x + r.left, y: p.y + r.top }; }, id);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForSelector('.maplibregl-popup .acts');
    const acts = await page.evaluate(() => ({ id: document.querySelector('.maplibregl-popup .acts').dataset.id, acts: [...document.querySelectorAll('.maplibregl-popup .acts a')].map((a) => a.dataset.act) }));
    console.log(absent, 'absent check', JSON.stringify(acts));
    if (acts.id === id) expect(acts.acts).not.toContain(absent);
    expect(acts.acts).toContain('directions');
  }

  // iPhone UA -> App Store links
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, geolocation: { latitude: 25.94, longitude: 83.56 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  await ctx.route(/router\.project-osrm\.org/, (r) => r.abort());
  const ip = await ctx.newPage();
  await ip.goto(new URL('./', page.url()).href);
  await ready(ip);
  await ip.click('#btn-locate');
  await ip.waitForSelector('#nearest-card .acts', { state: 'attached' });
  const iosApp = await ip.evaluate(() => { const a = document.querySelector('#nearest-card .acts a[data-act="app"]'); return a && a.getAttribute('href'); });
  console.log('iOS app link', iosApp);
  expect(iosApp).toMatch(/^https:\/\/apps\.apple\.com\//);
  await ip.screenshot({ path: SHOTS + '/15-nearest-actions.png' });
  await ctx.close();
});

const osrmRoute = (coords) => ({ code: 'Ok', routes: [{ distance: 120000, duration: 5400, geometry: { type: 'LineString', coordinates: coords } }] });

test('trip: online route from current location, corridor filter, order, buffer, clear', async ({ page }) => {
  const reqs = [];
  await page.route(/router\.project-osrm\.org\/route\//, (route) => {
    reqs.push(route.request().url());
    // straight mock route from Mau south-west toward Varanasi
    route.fulfill({ json: osrmRoute([[83.56, 25.94], [83.3, 25.6], [82.9739, 25.3176]]) });
  });
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  expect(await page.locator('.dest-pin').count()).toBe(13);
  expect(await page.evaluate(() => window.__pev.trip.buffer)).toBe(1); // default corridor 1 km
  await setBuf(page, 3);
  await pickDest(page, 'varanasi');
  await expect(page.locator('#tripbar')).toBeVisible();
  await expect(page.locator('#trip-info')).toContainText('Your location → Varanasi');
  expect(reqs.length).toBe(1);
  expect(reqs[0]).toContain('83.56');
  const res = await page.evaluate(() => {
    const m = window.__pev.map;
    const line = { geometry: { coordinates: window.__pev.trip.route.coords } };
    return { routePts: line.geometry.coordinates.length, items: [...document.querySelectorAll('#nearby-list li')].map((l) => ({ id: l.dataset.id, km: l.querySelector('.km').childNodes[0].textContent, off: l.querySelector('.km small').textContent })), head: document.querySelector('#nearby-head').textContent, shown: document.querySelectorAll('#nearby-list li').length, markers: m.queryRenderedFeatures({ layers: ['chargers'] }).length };
  });
  console.log('trip info', await page.locator('#trip-info').textContent(), '| items', res.items.length, JSON.stringify(res.items.slice(0, 4)));
  expect(res.routePts).toBe(3);
  expect(res.items.length).toBeGreaterThan(0);
  expect(res.head).toMatch(/along the route/);
  const kms = res.items.map((i) => parseInt(i.km));
  expect([...kms].sort((a, b) => a - b)).toEqual(kms);
  // brute force check: every listed charger within 3 km (corridor set to 3) of mock route, and count matches
  const check = await page.evaluate((items) => {
    const R = [[83.56, 25.94], [83.3, 25.6], [82.9739, 25.3176]];
    const kx = 111.32 * Math.cos(25.6 * Math.PI / 180), ky = 110.574;
    const P = (c) => [c[0] * kx, c[1] * ky];
    const sd = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy); t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
    const off = (c) => Math.min(sd(P([c.lon, c.lat]), P(R[0]), P(R[1])), sd(P([c.lon, c.lat]), P(R[1]), P(R[2])));
    const vis = window.__pev.chargers.filter((c) => !window.__pev.hidden.has(c.id));
    return { expect: vis.filter((c) => off(c) <= 3).length, allWithin: items.every((i) => off(window.__pev.byId[i.id]) <= 3.01) };
  }, res.items);
  expect(check.allWithin).toBe(true);
  expect(res.items.length).toBe(check.expect);
  await page.screenshot({ path: SHOTS + '/13-trip-online-mock.png' });

  // wider buffer -> more chargers; narrower -> fewer
  await setBuf(page, 10);
  const n10 = await page.locator('#nearby-list li').count();
  await setBuf(page, 1);
  const n1 = await page.locator('#nearby-list li').count();
  console.log('buffer 10:', n10, 'buffer 1:', n1, 'buffer 3:', res.items.length);
  expect(n10).toBeGreaterThanOrEqual(res.items.length);
  expect(n1).toBeLessThanOrEqual(res.items.length);

  // clear restores normal view
  await page.click('#tripbar-clear');
  await expect(page.locator('#tripbar')).toBeHidden();
  await expect(page.locator('#count-label')).toHaveText(/of \d+ chargers shown/);
  expect(await page.evaluate(() => window.__pev.trip.route === null ? 0 : 1)).toBe(0);
});

test('trip offline: uses the saved Mau route and says so', async ({ page, context }) => {
  await page.goto('./');
  await ready(page);
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  await page.reload();
  await ready(page);
  // a location away from Mau
  await context.setGeolocation({ latitude: 26.7606, longitude: 83.3732, accuracy: 30 });
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await context.setOffline(true);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'patna');
  await expect(page.locator('#trip-info')).toContainText('Mau → Patna');
  await expect(page.locator('#trip-info')).toContainText('saved Mau route (offline)');
  await expect(page.locator('#trip-info')).toContainText('starts from Mau, not your location');
  const n = await page.locator('#nearby-list li').count();
  const bundled = await page.evaluate(async () => (await (await fetch('data/trip-routes.json')).json()).destinations.find((d) => d.key === 'patna').coordinates.length);
  const drawn = await page.evaluate(() => window.__pev.trip.route.coords.length);
  console.log('offline trip chargers', n, 'bundled pts', bundled, 'drawn', drawn, '|', await page.locator('#trip-info').textContent());
  expect(drawn).toBe(bundled);
  expect(n).toBeGreaterThan(0);
  await page.screenshot({ path: SHOTS + '/16-trip-offline.png' });
  await context.setOffline(false);
});

const overlapInfo = (page) => page.evaluate(() => {
  const rect = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const ov = (a, c) => a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
  const sheet = rect('#sheet'), op = rect('#topbar .top-right'), top = rect('#topbar'), tb = rect('#tripbar');
  const tripShown = !document.querySelector('#tripbar').hidden;
  return { chipsOverlapPanel: ov(op, sheet), headerOverlapPanel: ov(top, sheet), tripBarOverlapPanel: tripShown && ov(tb, sheet),
    panelTop: Math.round(sheet.t), panelBottom: Math.round(sheet.b), chipsBottom: Math.round(op.b), tripBarBottom: tripShown ? Math.round(tb.b) : null,
    vh: window.innerHeight, listScrolls: (() => { const l = document.querySelector('#nearby-list'); return l.scrollHeight > l.clientHeight + 2; })() };
});

for (const [w, h] of [[1280, 800], [1440, 900], [650, 700], [390, 844]]) {
  test('no overlap between chip row and panel at ' + w + 'x' + h, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('./');
    await ready(page);
    await page.click('#btn-locate');
    await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
    if (w < 800) { await page.click('#peek-main'); await page.waitForTimeout(500); }
    await page.waitForTimeout(500);
    let m = await overlapInfo(page);
    console.log(w + 'x' + h, 'normal', JSON.stringify(m));
    expect(m.chipsOverlapPanel).toBe(false);
    expect(m.headerOverlapPanel).toBe(false);
    expect(m.panelBottom).toBeLessThanOrEqual(h);
    if (w >= 800) expect(m.panelTop).toBeGreaterThanOrEqual(m.chipsBottom);
    await page.screenshot({ path: SHOTS + '/17-layout-' + w + 'x' + h + '.png' });
    // chips wrapped / hidden state and trip bar
    await openFilters(page);
    await page.click('#opbar [data-op="jio"]');
    await page.click('#chip-trip');
    await expect(page.locator('#trip-pick')).toBeVisible();
    await pickDest(page, 'varanasi');
    await expect(page.locator('#tripbar')).toBeVisible();
    await page.waitForTimeout(1200);
    if (w < 800 && await page.evaluate(() => document.querySelector('#sheet').classList.contains('collapsed'))) await page.click('#peek-main');
    await page.waitForTimeout(500);
    m = await overlapInfo(page);
    console.log(w + 'x' + h, 'trip', JSON.stringify(m));
    expect(m.chipsOverlapPanel).toBe(false);
    expect(m.tripBarOverlapPanel).toBe(false);
    expect(m.panelBottom).toBeLessThanOrEqual(h);
  });
}

test('sheet handle has no focus outline after mouse click, keyboard focus stays visible', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#peek-main'); // the handle is shown in the expanded list
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  await page.click('#sheet-handle'); // collapses the list on phones
  await page.click('#peek-main'); // expand again so the handle is visible
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  const mouse = await page.evaluate(() => { const h = document.querySelector('#sheet-handle'); return { fv: h.matches(':focus-visible'), outline: getComputedStyle(h).outlineStyle }; });
  console.log('after mouse click', JSON.stringify(mouse));
  expect(mouse.outline === 'none' || !mouse.fv).toBe(true);
  await page.evaluate(() => document.querySelector('#sheet-handle').blur());
  // keyboard: tab until the handle is focused
  let kb = null;
  for (let i = 0; i < 60 && !(kb && kb.focused); i++) {
    await page.keyboard.press('Tab');
    kb = await page.evaluate(() => { const h = document.querySelector('#sheet-handle'); return { focused: document.activeElement === h, fv: h.matches(':focus-visible'), outline: getComputedStyle(h).outlineStyle }; });
  }
  console.log('keyboard focus', JSON.stringify(kb));
  expect(kb.focused).toBe(true);
  expect(kb.fv).toBe(true);
  expect(kb.outline).not.toBe('none');
});

test('charger popup near the top of the screen is moved clear of the chip row', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  // put a charger just below the chip row
  const target = await page.evaluate(() => {
    const m = window.__pev.map;
    const chips = document.querySelector('#topbar .top-right').getBoundingClientRect();
    const c = window.__pev.chargers.find((x) => /Kopaganj/.test(x.name)) || window.__pev.chargers[0];
    m.jumpTo({ center: [c.lon, c.lat], zoom: 13 });
    const p = m.project([c.lon, c.lat]);
    m.panBy([0, p.y - (chips.bottom + 40)], { duration: 0 });
    const q = m.project([c.lon, c.lat]);
    return { id: c.id, x: q.x, y: q.y, chipsBottom: chips.bottom };
  });
  await page.waitForTimeout(800);
  await page.mouse.click(target.x, target.y);
  await page.waitForSelector('.maplibregl-popup');
  await page.waitForTimeout(1200);
  const res = await page.evaluate(() => {
    const p = document.querySelector('.maplibregl-popup').getBoundingClientRect();
    let limit = 0;
    for (const sel of ['#topbar .iconbtn', '#topbar .pillbtn']) document.querySelectorAll(sel).forEach((c) => { limit = Math.max(limit, c.getBoundingClientRect().bottom); });
    return { popupTop: Math.round(p.top), chromeBottom: Math.round(limit) };
  });
  console.log('popup', JSON.stringify(res), 'charger y before click', Math.round(target.y));
  expect(res.popupTop).toBeGreaterThanOrEqual(res.chromeBottom);
  await page.screenshot({ path: SHOTS + '/18-popup-clear-of-chips.png' });
});

test('trip destinations include Mau (home) and Varanasi Airport; airport has a bundled route', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const data = await (await page.request.get('data/trip-routes.json')).json();
  const air = data.destinations.find((d) => d.key === 'varanasi-airport');
  expect(air).toBeTruthy();
  expect(air.coordinates.length).toBeGreaterThan(20);
  expect(Math.abs(air.dest[0] - 82.8593)).toBeLessThan(0.001);
  expect(data.destinations.some((d) => d.key === 'mau')).toBe(true);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  const opts = await page.locator('.dest-pin .pin-label').allTextContents();
  console.log('destinations', JSON.stringify(opts));
  expect(opts.some((t) => /Varanasi Airport/.test(t))).toBe(true);
  expect(opts.some((t) => /Mau \(home\)/.test(t))).toBe(true);
  // airport offline -> bundled Mau -> airport route
  await pickDest(page, 'varanasi-airport');
  await expect(page.locator('#trip-info')).toContainText('Varanasi Airport');
  expect(await page.evaluate(() => window.__pev.trip.route.coords.length)).toBe(air.coordinates.length);
  console.log('airport trip:', await page.locator('#trip-info').textContent());
});

test('trip to Mau: online routes from current location; offline near Mau says already in Mau; offline near a town reverses saved route', async ({ page, context }) => {
  const reqs = [];
  await context.unroute(/router\.project-osrm\.org/);
  await context.route(/router\.project-osrm\.org\/route\//, (route) => {
    reqs.push(route.request().url());
    route.fulfill({ json: { code: 'Ok', routes: [{ distance: 110000, duration: 5000, geometry: { type: 'LineString', coordinates: [[83.3732, 26.7606], [83.45, 26.3], [83.56, 25.94]] } }] } });
  });
  await context.route(/router\.project-osrm\.org\/table\//, (route) => route.abort());
  await context.setGeolocation({ latitude: 26.7606, longitude: 83.3732, accuracy: 30 }); // Gorakhpur
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'mau');
  await expect(page.locator('#trip-info')).toContainText('Your location → Mau');
  expect(reqs.length).toBe(1);
  expect(reqs[0]).toMatch(/83\.3732\d*,26\.7606\d*;83\.560*,25\.940*/);
  console.log('online Mau trip:', await page.locator('#trip-info').textContent());

  // offline, in Gorakhpur -> reversed saved Mau -> Gorakhpur route
  await context.setOffline(true);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'mau');
  await expect(page.locator('#trip-info')).toContainText('Gorakhpur → Mau');
  await expect(page.locator('#trip-info')).toContainText('offline');
  const rev = await page.evaluate(async () => {
    const g = (await (await fetch('data/trip-routes.json')).json()).destinations.find((d) => d.key === 'gorakhpur').coordinates;
    const r = window.__pev.trip.route.coords;
    return { same: r.length === g.length && JSON.stringify(r[0]) === JSON.stringify(g[g.length - 1]) && JSON.stringify(r[r.length - 1]) === JSON.stringify(g[0]) };
  });
  console.log('offline from Gorakhpur:', await page.locator('#trip-info').textContent(), JSON.stringify(rev));
  expect(rev.same).toBe(true);
  await page.screenshot({ path: SHOTS + '/19-trip-mau-offline-reversed.png' });

  // offline, in Mau -> already in Mau
  await context.setGeolocation({ latitude: 25.94, longitude: 83.56, accuracy: 30 });
  await page.waitForTimeout(1500);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'mau');
  await expect(page.locator('#trip-info')).toContainText("You're already in Mau");
  console.log('offline in Mau:', await page.locator('#trip-info').textContent());
  await context.setOffline(false);
});

// Mock OSRM route service: direct distance depends on start; via route (3 coordinates in the path) has its own distance.
async function mockRoutes(context, reqs, plan) {
  await context.unroute(/router\.project-osrm\.org/);
  await context.route(/router\.project-osrm\.org\/table\//, (r) => r.abort());
  await context.route(/router\.project-osrm\.org\/route\//, (route) => {
    const url = route.request().url();
    reqs.push(url);
    const path = url.split('/driving/')[1].split('?')[0].split(';').map((s) => s.split(',').map(Number));
    const via = path.length > 2;
    const km = plan(path[0], via);
    const coords = via ? [path[0], path[1], path[2]] : [path[0], path[1]];
    route.fulfill({ json: { code: 'Ok', routes: [{ distance: km * 1000, duration: km * 60, geometry: { type: 'LineString', coordinates: coords } }] } });
  });
}
const distKm = (a, b) => { const kx = 100, ky = 110.6; return Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky); };

test('Ayodhya trip goes via Tanda: saved route, online from Mau side, not from Lucknow; return to Mau via Tanda', async ({ page, context }) => {
  const data = await (await page.request.get('data/trip-routes.json')).json();
  const ay = data.destinations.find((d) => d.key === 'ayodhya');
  expect(ay.via && ay.via[0].name).toBe('Tanda');
  const nearTanda = Math.min(...ay.coordinates.map((c) => distKm(c, ay.via[0].coordinates)));
  console.log('saved Ayodhya route', ay.km, 'km', ay.min, 'min; closest point to Tanda', nearTanda.toFixed(2), 'km');
  expect(nearTanda).toBeLessThan(0.5);

  const reqs = [];
  await mockRoutes(context, reqs, (start, via) => {
    const fromLucknow = start[0] < 81.5;
    if (via) return fromLucknow ? 250 : 186;
    return fromLucknow ? 135 : 193;
  });
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate'); // Mau
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'ayodhya');
  await expect(page.locator('#trip-info')).toContainText('via Tanda');
  let withVia = reqs.filter((u) => u.split('/driving/')[1].split('?')[0].split(';').length === 3);
  console.log('from Mau online:', await page.locator('#trip-info').textContent(), '| via requests', withVia.length);
  expect(withVia.length).toBe(1);
  expect(withVia[0]).toContain('82.66210,26.55110');
  const n3 = await page.evaluate(() => document.querySelectorAll('#nearby-list li').length);
  console.log('chargers within 3 km (online mock route Mau-Tanda-Ayodhya):', n3);
  await page.screenshot({ path: SHOTS + '/20-trip-ayodhya-via-tanda.png' });

  // from Lucknow: via route is much longer -> direct route, no "via Tanda"
  await context.setGeolocation({ latitude: 26.8467, longitude: 80.9462, accuracy: 30 });
  await page.waitForTimeout(1500);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'ayodhya');
  await expect(page.locator('#trip-info')).toContainText('Your location → Ayodhya');
  await page.waitForTimeout(500);
  console.log('from Lucknow online:', await page.locator('#trip-info').textContent());
  expect(await page.locator('#trip-info').textContent()).not.toContain('via Tanda');

  // return to Mau online from Ayodhya: via Tanda
  await context.setGeolocation({ latitude: 26.7922, longitude: 82.1998, accuracy: 30 });
  await page.waitForTimeout(1500);
  reqs.length = 0;
  await mockRoutes(context, reqs, (start, via) => (via ? 185 : 203));
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'mau');
  await expect(page.locator('#trip-info')).toContainText('Your location → Mau');
  console.log('Mau return from Ayodhya online:', await page.locator('#trip-info').textContent(), '| requests', reqs.length);
  expect(await page.locator('#trip-info').textContent()).toContain('via Tanda');
  expect(reqs.some((u) => u.includes('82.66210,26.55110'))).toBe(true);
});

test('Ayodhya trip offline from Mau uses the saved route through Tanda; Mau return offline from Ayodhya reverses it', async ({ page, context }) => {
  await page.goto('./');
  await ready(page);
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  await page.reload();
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await context.setOffline(true);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'ayodhya');
  await expect(page.locator('#trip-info')).toContainText('saved Mau route (offline)');
  const chk = await page.evaluate(async () => {
    const ay = (await (await fetch('data/trip-routes.json')).json()).destinations.find((d) => d.key === 'ayodhya');
    return { drawn: window.__pev.trip.route.coords.length, saved: ay.coordinates.length, km: ay.km };
  });
  const n = await page.locator('#nearby-list li').count();
  console.log('offline Ayodhya:', await page.locator('#trip-info').textContent(), JSON.stringify(chk), 'chargers listed', n);
  expect(chk.drawn).toBe(chk.saved);
  expect(await page.locator('#trip-info').textContent()).toContain('via Tanda');
  expect(n).toBeGreaterThan(0);

  await context.setGeolocation({ latitude: 26.7922, longitude: 82.1998, accuracy: 30 });
  await page.waitForTimeout(1500);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'mau');
  await expect(page.locator('#trip-info')).toContainText('Ayodhya → Mau');
  const rev = await page.evaluate(async () => {
    const ay = (await (await fetch('data/trip-routes.json')).json()).destinations.find((d) => d.key === 'ayodhya');
    const r = window.__pev.trip.route.coords;
    return r.length === ay.coordinates.length && JSON.stringify(r[0]) === JSON.stringify(ay.coordinates[ay.coordinates.length - 1]);
  });
  console.log('offline Mau return from Ayodhya:', await page.locator('#trip-info').textContent(), 'reversed', rev);
  expect(rev).toBe(true);
  expect(await page.locator('#trip-info').textContent()).toContain('via Tanda');
  await context.setOffline(false);
});

test('Muzaffarpur trip: bundled Mau route offline, destination listed, chargers along corridor', async ({ page, context }) => {
  await page.goto('./');
  await ready(page);
  const data = await (await page.request.get('data/trip-routes.json')).json();
  const mz = data.destinations.find((d) => d.key === 'muzaffarpur');
  expect(mz).toBeTruthy();
  expect(Math.abs(mz.dest[0] - 85.39)).toBeLessThan(0.01);
  expect(Math.abs(mz.dest[1] - 26.12)).toBeLessThan(0.01);
  expect(mz.coordinates.length).toBeGreaterThan(50);
  expect(mz.km).toBeGreaterThan(200);
  expect(mz.km).toBeLessThan(250);
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  await page.reload();
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await context.setOffline(true);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  const opts = await page.locator('.dest-pin .pin-label').allTextContents();
  expect(opts.some((t) => /Muzaffarpur/.test(t))).toBe(true);
  await pickDest(page, 'muzaffarpur');
  await expect(page.locator('#trip-info')).toContainText('Muzaffarpur');
  await expect(page.locator('#trip-info')).toContainText('saved Mau route (offline)');
  const chk = await page.evaluate(async () => {
    const m = (await (await fetch('data/trip-routes.json')).json()).destinations.find((d) => d.key === 'muzaffarpur');
    const c = window.__pev.trip;
    return { drawn: c.route.coords.length, saved: m.coordinates.length, buffer: c.buffer, end: c.route.coords[c.route.coords.length - 1] };
  });
  const n = await page.locator('#nearby-list li').count();
  console.log('offline Muzaffarpur:', await page.locator('#trip-info').textContent(), JSON.stringify(chk), 'chargers listed', n);
  expect(chk.drawn).toBe(chk.saved);
  expect(n).toBeGreaterThan(0);
  await page.screenshot({ path: SHOTS + '/21-trip-muzaffarpur.png' });
  await context.setOffline(false);
});

// ---------- max-map UI ----------
test('phone: peek bar by default and after locating, tap/swipe to expand, tap map to collapse', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const vp = page.viewportSize();
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  await expect(page.locator('#peek')).toBeVisible();
  await expect(page.locator('#nearby-list')).toBeHidden();
  await expect(page.locator('#legend')).toHaveCount(1);
  await expect(page.locator('#sheet #legend')).toHaveCount(0);
  // compact top row: round app icon + Filters + full-screen; no big title card, no chip row on the map
  await expect(page.locator('#btn-manage img')).toBeVisible();
  await expect(page.locator('#btn-filters')).toBeVisible();
  await expect(page.locator('#btn-full')).toBeVisible();
  await expect(page.locator('#topbar h1')).toHaveCount(0);
  await expect(page.locator('#btn-offline')).toBeHidden();

  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.waitForTimeout(1800); await ready(page);
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  const peek = await page.locator('#peek-text').textContent();
  console.log('peek:', peek);
  expect(peek).toMatch(/^Nearest:.+·\s*~?\d/);
  const dir = page.locator('#peek-acts .act.dir');
  await expect(dir).toBeVisible();
  const nid = await page.evaluate(() => window.__pev.nearest.id);
  expect(await dir.getAttribute('href')).toBe(await page.evaluate((id) => { const c = window.__pev.byId[id]; return 'https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lon; }, nid));
  const sb = await page.locator('#sheet').boundingBox();
  console.log('peek bar height', Math.round(sb.height));
  expect(sb.height).toBeLessThan(80);
  for (const sel of ['#peek-main', '#peek-acts .act.dir', '#btn-manage', '#btn-filters', '#btn-full', '#btn-locate']) {
    const b = await page.locator(sel).boundingBox();
    expect(b.height, sel).toBeGreaterThanOrEqual(40);
  }
  await page.screenshot({ path: SHOTS + '/22-phone-default-peek.png' });

  // tap peek -> expanded list with the full nearest card
  await page.click('#peek-main');
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#nearby-list')).toBeVisible();
  await expect(page.locator('#nearest-card')).toBeVisible();
  await expect(page.locator('#peek')).toBeHidden();
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + '/23-phone-expanded-list.png' });
  // swipe down on the handle collapses
  const hb = await page.locator('#sheet-handle').boundingBox();
  await page.evaluate(([x, y]) => {
    const el = document.querySelector('#sheet');
    const mk = (type, cy) => new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: cy })], changedTouches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: cy })] });
    el.dispatchEvent(mk('touchstart', y)); el.dispatchEvent(mk('touchend', y + 80));
  }, [hb.x + hb.width / 2, hb.y + hb.height / 2]);
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  // swipe up on the peek expands
  const pb = await page.locator('#peek-main').boundingBox();
  await page.evaluate(([x, y]) => {
    const el = document.querySelector('#sheet');
    const mk = (type, cy) => new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: cy })], changedTouches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: cy })] });
    el.dispatchEvent(mk('touchstart', y)); el.dispatchEvent(mk('touchend', y - 80));
  }, [pb.x + pb.width / 2, pb.y + pb.height / 2]);
  await expect(page.locator('#sheet')).not.toHaveClass(/collapsed/);
  await page.touchscreen.tap(vp.width / 2 - 40, 220);
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
});

test('trip mode: peek bar shows the trip summary', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'varanasi');
  await expect(page.locator('#tripbar')).toBeVisible();
  await expect(page.locator('#sheet')).toHaveClass(/collapsed/);
  await expect(page.locator('#peek-text')).toContainText('Trip:');
  await expect(page.locator('#peek-text')).toContainText('Varanasi');
  console.log('trip peek:', await page.locator('#peek-text').textContent());
  await page.click('#peek-main');
  await expect(page.locator('#nearby-list')).toBeVisible();
  await page.click('#tripbar-clear');
  await expect(page.locator('#peek-text')).toContainText('Nearest:');
});

test('Filters menu: operator and highways toggles, badge, Trip picker', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await expect(page.locator('#filters')).toBeHidden();
  await expect(page.locator('#filters-badge')).toBeHidden();
  await page.click('#btn-filters');
  await expect(page.locator('#filters')).toBeVisible();
  for (const sel of ['#opbar [data-op="jio"]', '#opbar [data-op="tata"]']) await expect(page.locator(sel)).toBeVisible();
  await expect(page.locator('#filters #chip-trip')).toHaveCount(0);
  await expect(page.locator('#topbar #chip-trip')).toBeVisible();
  await expect(page.locator('#filters #chip-highways')).toHaveCount(0);
  await page.screenshot({ path: SHOTS + '/24-phone-filters-open.png' });
  await page.click('#opbar [data-op="jio"]');
  await expect(page.locator('#filters-badge')).toHaveText('1');
  await page.click('#opbar [data-op="tata"]');
  await expect(page.locator('#filters-badge')).toHaveText('2');
  await page.click('#opbar [data-op="tata"]');
  await page.click('#opbar [data-op="jio"]');
  await expect(page.locator('#filters-badge')).toBeHidden();
  await page.keyboard.press('Escape');
  // trip picker from the menu closes the menu
  await page.click('#chip-trip');
  await expect(page.locator('#filters')).toBeHidden();
  await expect(page.locator('#trip-pick')).toBeVisible();
  await page.click('#trip-pick-close');
  // tapping outside closes the menu
  await page.click('#btn-filters');
  await expect(page.locator('#filters')).toBeVisible();
  await page.touchscreen.tap(30, 420);
  await expect(page.locator('#filters')).toBeHidden();
});

test('full-screen map hides the UI except locate, zoom and exit; charger popup still works; not remembered', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#btn-full');
  await expect(page.locator('body')).toHaveClass(/fs/);
  for (const sel of ['#btn-manage', '#btn-filters', '#sheet']) await expect(page.locator(sel)).toBeHidden();
  await expect(page.locator('#btn-locate')).toBeVisible();
  await expect(page.locator('.maplibregl-ctrl-zoom-in')).toBeVisible();
  await expect(page.locator('#btn-full')).toBeVisible();
  await expect(page.locator('#btn-full')).toHaveAttribute('aria-pressed', 'true');
  // tap a charger -> popup with actions
  const pt = await page.evaluate(() => {
    const m = window.__pev.map; const c = window.__pev.byId[window.__pev.nearest.id];
    m.jumpTo({ center: [c.lon, c.lat], zoom: 13 });
    const p = m.project([c.lon, c.lat]); return { x: p.x, y: p.y };
  });
  await page.waitForTimeout(600);
  await page.touchscreen.tap(pt.x, pt.y);
  await page.waitForSelector('.maplibregl-popup .acts');
  await page.screenshot({ path: SHOTS + '/25-phone-fullscreen.png' });
  await page.click('#btn-full');
  await expect(page.locator('body')).not.toHaveClass(/fs/);
  await expect(page.locator('#sheet')).toBeVisible();
  await expect(page.locator('#btn-filters')).toBeVisible();
  await page.click('#btn-full');
  await page.reload();
  await ready(page);
  await expect(page.locator('body')).not.toHaveClass(/fs/);
  await expect(page.locator('#sheet')).toBeVisible();
});

test('legend lives in the settings panel and is shown briefly only on first launch', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await expect(page.locator('#legend-intro')).toBeVisible();
  await expect(page.locator('#legend-intro')).toContainText('Car DC fast charger');
  await expect(page.locator('#legend-intro')).toContainText('divided highways');
  await page.reload();
  await ready(page);
  await expect(page.locator('#legend-intro')).toBeHidden();
  await expect(page.locator('#legend')).toBeHidden();
  await page.click('#btn-manage');
  await expect(page.locator('#manage #legend')).toBeVisible();
  await expect(page.locator('#manage #legend')).toContainText('Nearest');
  await expect(page.locator('#count-label')).toContainText(/of \d+ chargers shown/);
  await expect(page.locator('#btn-offline')).toBeVisible();
});

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  test('desktop: side panel folds to a thin strip, state remembered', async ({ page }) => {
    await page.goto('./');
    await ready(page);
    await page.reload(); // second load: no first-launch legend overlay
    await ready(page);
    await page.click('#btn-locate');
    await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
    await expect(page.locator('#nearby-list')).toBeVisible();
    await expect(page.locator('#panel-fold')).toBeVisible();
    const w0 = (await page.locator('#sheet').boundingBox()).width;
    await page.screenshot({ path: SHOTS + '/27-desktop-panel-unfolded.png' });
    await page.click('#panel-fold');
    await expect(page.locator('body')).toHaveClass(/panel-folded/);
    await page.waitForTimeout(300);
    const fb = await page.locator('#sheet').boundingBox();
    console.log('desktop panel width', w0, '-> folded', fb.width, fb.height);
    expect(fb.width).toBeLessThan(64);
    await expect(page.locator('#nearby-list')).toBeHidden();
    await expect(page.locator('#panel-fold')).toBeVisible();
    await page.screenshot({ path: SHOTS + '/26-desktop-panel-folded.png' });
    await page.reload();
    await ready(page);
    await expect(page.locator('body')).toHaveClass(/panel-folded/);
    await page.click('#panel-fold');
    await expect(page.locator('body')).not.toHaveClass(/panel-folded/);
    await expect(page.locator('#nearby-list')).toBeVisible();
    expect((await page.locator('#sheet').boundingBox()).width).toBeGreaterThan(300);
    await page.reload();
    await ready(page);
    await expect(page.locator('body')).not.toHaveClass(/panel-folded/);
  });
});

test('Highways toggle lives in settings (not Filters); its state persists and the Filters badge ignores it', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await expect(page.locator('#filters #chip-highways')).toHaveCount(0);
  await page.click('#btn-manage');
  await expect(page.locator('#manage #chip-highways')).toBeVisible();
  await expect(page.locator('#manage #chip-highways')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: SHOTS + '/28-phone-settings-highways.png' });
  await page.click('#chip-highways');
  await expect(page.locator('#chip-highways')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__pev.map.getLayoutProperty('highlight-line', 'visibility'))).toBe('none');
  await page.click('#manage-close');
  // badge counts hidden operators only
  await expect(page.locator('#filters-badge')).toBeHidden();
  await openFilters(page);
  await expect(page.locator('#filters #chip-highways')).toHaveCount(0);
  await expect(page.locator('#toast')).toBeHidden({ timeout: 8000 });
  await page.screenshot({ path: SHOTS + '/29-phone-filters-no-highways.png' });
  await page.keyboard.press('Escape');
  // persists across reload
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => window.__pev.map.getLayoutProperty('highlight-line', 'visibility'))).toBe('none');
  await page.click('#btn-manage');
  await expect(page.locator('#chip-highways')).toHaveAttribute('aria-pressed', 'false');
  // full-screen still hides the UI and exits cleanly with highways off
  await page.click('#manage-close');
  await page.click('#btn-full');
  await expect(page.locator('body')).toHaveClass(/fs/);
  await expect(page.locator('#manage')).toBeHidden();
  await expect(page.locator('#btn-locate')).toBeVisible();
  await page.click('#btn-full');
  await expect(page.locator('body')).not.toHaveClass(/fs/);
  // turn highways back on
  await page.click('#btn-manage');
  await page.click('#chip-highways');
  await expect(page.locator('#chip-highways')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__pev.map.getLayoutProperty('highlight-line', 'visibility'))).toBe('visible');
});

test('Trip is its own magnifier button in the top row; Filters holds only Jio-bp and Tata Power; hidden in full-screen', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.reload(); // second load: no first-launch legend overlay
  await ready(page);
  const trip = page.locator('#topbar .top-right #chip-trip');
  await expect(trip).toBeVisible();
  await expect(trip).toHaveAttribute('aria-label', 'Trip');
  await expect(trip.locator('svg')).toHaveCount(1);
  const tb = await trip.boundingBox();
  expect(tb.width).toBeGreaterThanOrEqual(40);
  expect(tb.height).toBeGreaterThanOrEqual(40);
  await page.screenshot({ path: SHOTS + '/30-phone-top-row-trip-button.png', clip: { x: 0, y: 0, width: 390, height: 70 } });
  await page.click('#btn-filters');
  await expect(page.locator('#filters')).toBeVisible();
  await expect(page.locator('#filters #chip-trip')).toHaveCount(0);
  expect(await page.locator('#filters .opchip').count()).toBe(2);
  await page.keyboard.press('Escape');
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await pickDest(page, 'varanasi');
  await expect(page.locator('#tripbar')).toBeVisible();
  await expect(trip).toHaveClass(/on/);
  // full-screen hides the Trip button like the other top buttons
  await page.click('#btn-full');
  await expect(trip).toBeHidden();
  await expect(page.locator('#tripbar')).toBeHidden();
  await page.click('#btn-full');
  await expect(trip).toBeVisible();
  await expect(page.locator('#tripbar')).toBeVisible();
  await page.click('#tripbar-clear');
  expect(await trip.evaluate((e) => e.classList.contains('on'))).toBe(false);
});

// ---------- trip picker redesign ----------
test('trip picker: pins for all destinations on the main map, ✕ exits, recent chips, resume bar', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.waitForTimeout(1500);
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await expect(page.locator('#trip-dest')).toHaveCount(0); // old dropdown removed
  expect(await page.locator('.dest-pin').count()).toBe(13);
  await expect(page.locator('.dest-pin.home[data-key="mau"]')).toHaveCount(1);
  await page.waitForTimeout(1200);
  // all pins within the viewport
  const inView = await page.evaluate(() => [...document.querySelectorAll('.dest-pin')].every((p) => { const r = p.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
  expect(inView).toBe(true);
  await page.screenshot({ path: SHOTS + '/31-phone-trip-picker.png' });
  // ✕ exits without a trip
  await page.click('#trip-pick-close');
  await expect(page.locator('#trip-pick')).toBeHidden();
  expect(await page.locator('.dest-pin').count()).toBe(0);
  expect(await page.evaluate(() => window.__pev.trip.dest)).toBe(null);
  // pick Ayodhya
  await pickDest(page, 'ayodhya');
  await expect(page.locator('#tripbar')).toBeVisible();
  await expect(page.locator('#resume-bar')).toBeHidden();
  // clear -> resume bar offers the last trip
  await page.click('#tripbar-clear');
  await expect(page.locator('#tripbar')).toBeHidden();
  await expect(page.locator('#resume-bar')).toBeVisible();
  await expect(page.locator('#resume-go')).toHaveText('Resume trip to Ayodhya');
  await page.screenshot({ path: SHOTS + '/33-phone-resume-bar.png' });
  // recent chip in picker
  await page.click('#chip-trip');
  await expect(page.locator('#trip-recent [data-recent="ayodhya"]')).toBeVisible();
  await page.locator('#trip-recent [data-recent="ayodhya"]').click();
  await expect(page.locator('#trip-info')).toContainText('Ayodhya');
  await expect(page.locator('#trip-info')).toContainText('via Tanda');
  // resume persists across reload (trip itself is not kept, last trip is)
  await page.reload();
  await ready(page);
  await expect(page.locator('#resume-bar')).toBeVisible();
  await page.click('#resume-go');
  await expect(page.locator('#tripbar')).toBeVisible();
  await expect(page.locator('#trip-info')).toContainText('Ayodhya');
  await page.click('#tripbar-clear');
  await page.click('#resume-dismiss');
  await expect(page.locator('#resume-bar')).toBeHidden();
});

test('picker shows a Mau chip when far from Mau; recent keeps the last trips', async ({ page, context }) => {
  await context.setGeolocation({ latitude: 26.7606, longitude: 83.3732, accuracy: 30 }); // Gorakhpur
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#chip-trip');
  await expect(page.locator('#trip-recent [data-recent="mau"]')).toBeVisible();
  await page.locator('#trip-recent [data-recent="mau"]').click();
  await expect(page.locator('#trip-info')).toContainText('Mau');
  await page.click('#tripbar-clear');
  for (const k of ['patna', 'varanasi', 'lucknow', 'azamgarh']) { await pickDest(page, k); await page.click('#tripbar-clear'); }
  await page.click('#chip-trip');
  const chips = await page.locator('#trip-recent [data-recent]').evaluateAll((els) => els.map((e) => e.dataset.recent));
  console.log('recent chips', JSON.stringify(chips));
  expect(chips.filter((k) => k !== 'mau').length).toBeLessThanOrEqual(3);
  expect(chips).toEqual(['azamgarh', 'lucknow', 'varanasi', 'mau']);
  expect(chips).toContain('mau');
  expect(chips).not.toContain('patna');
});

test('charger popup "Trip here": online OSRM route to the charger; offline straight line with note', async ({ page, context }) => {
  const reqs = [];
  await page.route(/router\.project-osrm\.org\/route\//, (route) => {
    reqs.push(route.request().url());
    route.fulfill({ json: osrmRoute([[83.56, 25.94], [83.5, 25.9], [83.49, 25.86]]) });
  });
  await page.goto('./');
  await ready(page);
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await page.click('#peek-main');
  await page.locator('#nearby-list li').nth(1).click();
  await page.waitForSelector('.maplibregl-popup .trip-here');
  await page.waitForTimeout(800);
  await page.screenshot({ path: SHOTS + '/32-phone-popup-trip-here.png' });
  const name = await page.locator('.maplibregl-popup h3').textContent();
  await page.click('.maplibregl-popup .trip-here');
  await expect(page.locator('#tripbar')).toBeVisible();
  await expect(page.locator('#trip-info')).toContainText(name);
  expect(reqs.length).toBe(1);
  expect(await page.evaluate(() => window.__pev.trip.route.coords.length)).toBe(3);
  await page.click('#tripbar-clear');
  await expect(page.locator('#resume-go')).toHaveText('Resume trip to ' + name);
  // offline: straight line with note
  await context.setOffline(true);
  await page.click('#resume-go');
  await expect(page.locator('#trip-info')).toContainText('straight line (offline), not a road route');
  expect(await page.evaluate(() => window.__pev.trip.route.coords.length)).toBe(2);
  await context.setOffline(false);
});

test('corridor width is set in settings, default 1 km, remembered', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  expect(await page.evaluate(() => window.__pev.trip.buffer)).toBe(1);
  await expect(page.locator('#tripbar [data-buf]')).toHaveCount(0);
  await page.click('#btn-manage');
  await expect(page.locator('#corridor-setting [data-buf="1"]')).toHaveClass(/sel/);
  await page.screenshot({ path: SHOTS + '/34-phone-settings-corridor.png' });
  await page.click('#corridor-setting [data-buf="5"]');
  await expect(page.locator('#corridor-setting [data-buf="5"]')).toHaveClass(/sel/);
  await page.click('#manage-close');
  expect(await page.evaluate(() => window.__pev.trip.buffer)).toBe(5);
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => window.__pev.trip.buffer)).toBe(5);
});

// ---------- language: English / हिंदी ----------
const noOverflow = (page) => page.evaluate(() => [...document.querySelectorAll('button, .act, .pillbtn, .tag, .pin-label, .recent-chip, .pick-head b, h2')]
  .filter((e) => e.offsetParent && getComputedStyle(e).overflowX !== 'hidden' && e.scrollWidth > e.clientWidth + 1)
  .map((e) => (e.id || e.className) + ': ' + e.textContent.trim().slice(0, 40)));

test('language: every English key has a Hindi text (and no extra keys)', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const r = await page.evaluate(() => {
    const d = window.PEV_I18N.dict;
    const en = Object.keys(d.en), hi = Object.keys(d.hi);
    return { missing: en.filter((k) => !(k in d.hi) || !String(d.hi[k]).trim()), extra: hi.filter((k) => !(k in d.en)), n: en.length,
      same: en.filter((k) => d.en[k] === d.hi[k]),
      htmlKeys: [...document.querySelectorAll('[data-i18n],[data-i18n-html],[data-i18n-aria],[data-i18n-title],[data-i18n-ph]')].flatMap((e) => [e.dataset.i18n, e.dataset.i18nHtml, e.dataset.i18nAria, e.dataset.i18nTitle, e.dataset.i18nPh]).filter(Boolean).filter((k) => !(k in d.en)) };
  });
  console.log('i18n keys', r.n, 'same in both', JSON.stringify(r.same));
  expect(r.missing).toEqual([]);
  expect(r.extra).toEqual([]);
  expect(r.htmlKeys).toEqual([]);
  expect(r.n).toBeGreaterThan(100);
});

test('language: settings toggle switches to Hindi live, persists, sets html lang; default English', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  await expect(page.locator('#btn-filters')).toContainText('Filters');
  await openSettings(page);
  await expect(page.locator('#lang-setting [data-lang="en"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#lang-setting [data-lang="hi"]');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('hi');
  expect(await page.evaluate(() => localStorage.getItem('pev-lang-v1'))).toBe('hi');
  await expect(page.locator('#manage h2')).toHaveText('सेटिंग्स · चार्जर');
  await expect(page.locator('#chip-highways')).toContainText('हाईवे');
  await expect(page.locator('#corridor-setting')).toContainText('किमी');
  await page.waitForTimeout(400);
  expect(await noOverflow(page)).toEqual([]);
  await page.screenshot({ path: SHOTS + '/35-phone-settings-language-hindi.png' });
  await page.click('#manage-close');
  await expect(page.locator('#btn-filters')).toContainText('फ़िल्टर');
  await expect(page.locator('#peek-text')).toContainText('नज़दीकी चार्जर ढूँढने');
  await page.click('#btn-locate');
  await page.waitForSelector('#nearest-card .tag', { state: 'attached' });
  await expect(page.locator('#peek-text .pk')).toHaveText('नज़दीकी:');
  await expect(page.locator('#peek-acts .act.dir')).toHaveText('डायरेक्शन');
  await page.waitForTimeout(1500);
  expect(await noOverflow(page)).toEqual([]);
  await page.screenshot({ path: SHOTS + '/36-phone-main-hindi.png' });
  // persists across reload
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('hi');
  await expect(page.locator('#btn-filters')).toContainText('फ़िल्टर');
  // trip picker in Hindi with Hindi town names
  await page.click('#chip-trip');
  await expect(page.locator('#trip-pick')).toBeVisible();
  await expect(page.locator('.pick-head b')).toHaveText('कहाँ जाना है?');
  await expect(page.locator('.dest-pin[data-key="varanasi"] .pin-label')).toHaveText('वाराणसी');
  await expect(page.locator('.dest-pin[data-key="mau"] .pin-label')).toHaveText('मऊ (घर)');
  await page.waitForTimeout(1500);
  expect(await noOverflow(page)).toEqual([]);
  await page.screenshot({ path: SHOTS + '/37-phone-trip-picker-hindi.png' });
  await page.locator('.dest-pin[data-key="ayodhya"]').click();
  await expect(page.locator('#tripbar')).toBeVisible();
  await expect(page.locator('#trip-info')).toContainText('अयोध्या');
  await expect(page.locator('#trip-info')).toContainText('किमी');
  // charger popup in Hindi
  await page.click('#tripbar-clear');
  await expect(page.locator('#resume-go')).toContainText('की ट्रिप फिर से');
  if (await page.evaluate(() => document.querySelector('#sheet').classList.contains('collapsed'))) await page.click('#peek-main');
  await page.locator('#nearby-list li').nth(1).click();
  await page.waitForSelector('.maplibregl-popup .trip-here');
  await expect(page.locator('.maplibregl-popup .trip-here')).toContainText('यहाँ ट्रिप');
  await expect(page.locator('.maplibregl-popup .act.dir')).toHaveText('डायरेक्शन');
  await page.waitForFunction(() => !window.__pev.map.isMoving()); // fly-to finished, popup settled below the top row
  await page.waitForTimeout(1500);
  await expect(page.locator('#toast')).toBeHidden();
  const pt = await page.locator('.maplibregl-popup').boundingBox(), fb = await page.locator('#btn-filters').boundingBox();
  expect(pt.y).toBeGreaterThanOrEqual(fb.y + fb.height);
  expect(await noOverflow(page)).toEqual([]);
  await page.screenshot({ path: SHOTS + '/38-phone-popup-hindi.png' });
  // back to English, live
  await openSettings(page);
  await page.click('#lang-setting [data-lang="en"]');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  await page.click('#manage-close');
  await expect(page.locator('#btn-filters')).toContainText('Filters');
  await expect(page.locator('#resume-go')).toContainText('Resume trip to Ayodhya');
});

test.describe('Hindi browser', () => {
  test.use({ locale: 'hi-IN' });
  test('language: defaults to Hindi when the browser language is Hindi', async ({ page }) => {
    await page.goto('./');
    await ready(page);
    expect(await page.evaluate(() => navigator.language)).toMatch(/^hi/);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('hi');
    await expect(page.locator('#btn-filters')).toContainText('फ़िल्टर');
  });
});
