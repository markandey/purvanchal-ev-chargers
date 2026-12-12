// Writes public/map/map.json and public/sw.js (precache list + content hash version).
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
const root = new URL('../public/', import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(root).map((p) => relative(root, p)).filter((f) => f !== 'sw.js' && f !== 'version.json' && !f.endsWith('.pmtiles') && !f.startsWith('.')).sort();
const pm = walk(join(root, 'map')).filter((p) => p.endsWith('.pmtiles'));
const mapInfo = { file: 'map/purvanchal-z13.pmtiles', bytes: statSync(join(root, 'map/purvanchal-z13.pmtiles')).size, maxzoom: 13,
  bbox: [80.6, 24.7, 85.6, 27.5], source: 'Protomaps daily planet build (OpenStreetMap)', built: process.env.MAP_BUILD_DATE || '2026-12-11' };
writeFileSync(join(root, 'map/map.json'), JSON.stringify(mapInfo, null, 1));
if (!files.includes('map/map.json')) files.push('map/map.json');
const h = createHash('sha1');
for (const f of files) h.update(f).update(readFileSync(join(root, f)));
const version = h.digest('hex').slice(0, 10);
// human-readable app version + charger count, shown in the Manage panel
const chargers = JSON.parse(readFileSync(join(root, 'data/chargers.json'), 'utf8')).chargers.length;
const stamp = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
writeFileSync(join(root, 'version.json'), JSON.stringify({ version: version, built: stamp + ' IST', chargers }, null, 1));
if (!files.includes('version.json')) files.push('version.json');
const list = ['./', ...files.map((f) => './' + f.split('/').map(encodeURIComponent).join('/'))];
const sw = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8').replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(list, null, 0));
writeFileSync(join(root, 'sw.js'), sw);
console.log('sw version', version, 'precache', list.length, 'files; map', (mapInfo.bytes / 1048576).toFixed(1), 'MB', pm.length, 'pmtiles');
