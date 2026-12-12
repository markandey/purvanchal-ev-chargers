import { chromium } from '@playwright/test';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, geolocation: { latitude: 25.94, longitude: 83.56, accuracy: 40 }, permissions: ['geolocation'] });
const p = await ctx.newPage();
const reqs = [];
p.on('request', r => { if (r.url().includes('osrm')) reqs.push(r.url().slice(0, 80)); });
const resp = [];
p.on('response', r => { if (r.url().includes('osrm')) resp.push(r.status() + ' ' + (r.fromServiceWorker() ? 'fromSW' : 'network')); });
await p.goto(process.argv[2] || 'http://localhost:8080/');
await p.waitForSelector('body[data-ready="1"]'); await p.waitForTimeout(1500);
await p.evaluate(() => navigator.serviceWorker.ready);
await p.click('#btn-locate');
await p.waitForTimeout(9000);
const out = await p.evaluate(() => {
  const s = window.__pev;
  const straight = s.chargers.filter(c => !s.hidden.has(c.id)).map(c => ({ n: c.name, op: c.operator, d: Math.hypot(c.lat - 25.94, (c.lon - 83.56) * Math.cos(25.94 * Math.PI / 180)) * 111.0 })).sort((a, b) => a.d - b.d).slice(0, 10);
  return { nearest: s.byId[s.nearest.id].name, road: s.nearest.road, straightKm: s.nearest.straight, card: document.querySelector('#nearest-card').innerText, head: document.querySelector('#nearby-head').textContent,
    list: [...document.querySelectorAll('#nearby-list li')].slice(0, 10).map(li => li.querySelector('.nm').textContent + ' => ' + li.querySelector('.km').innerText.replace('\n', ' ')), straightTop: straight.map(x => x.n + ' (' + x.op + ') ~' + x.d.toFixed(2)) };
});
console.log(JSON.stringify(out, null, 1));
console.log('osrm requests', reqs.length, resp);
await p.screenshot({ path: process.argv[3] || '/workspace/purvanchal-ev-chargers-screens/09-road-distance-live-mau.png' });
await b.close();
