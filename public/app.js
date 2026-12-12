/* Purvanchal EV Chargers - offline PWA */
'use strict';
(function () {
  const BASE = new URL('./', location.href).href;
  const MAP_URL = BASE + 'map/purvanchal-z13.pmtiles';
  const MAP_CACHE = 'pev-map-v1';
  const HIDDEN_KEY = 'pev-hidden-v1';
  const MAU = [83.56, 25.94];
  const isWide = () => window.innerWidth >= 800;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = { chargers: [], byId: {}, hidden: new Set(), hiddenOps: new Set(), me: null, nearest: null, mapInfo: null, mapCached: false };
  window.__pev = state;

  // ---------- helpers ----------
  function hav(lat1, lon1, lat2, lon2) {
    const p = Math.PI / 180, a = Math.sin((lat2 - lat1) * p / 2) ** 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin((lon2 - lon1) * p / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a));
  }
  function bearing(lat1, lon1, lat2, lon2) {
    const p = Math.PI / 180, y = Math.sin((lon2 - lon1) * p) * Math.cos(lat2 * p),
      x = Math.cos(lat1 * p) * Math.sin(lat2 * p) - Math.sin(lat1 * p) * Math.cos(lat2 * p) * Math.cos((lon2 - lon1) * p);
    return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(y, x) / p + 360) % 360) / 45) % 8];
  }
  const fmtKm = (d) => d < 1 ? Math.round(d * 1000) + ' m' : d < 10 ? d.toFixed(1) + ' km' : Math.round(d) + ' km';
  const kind = (c) => c.inactive ? 'inactive' : 'dc';
  const COLORS = { dc: '#0b7a4d', inactive: '#c4c4c4' };
  const LABEL = { dc: 'Car DC fast', inactive: 'Reported inactive' };
  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms || 2600);
  }
  function specLine(c) {
    return [c.kw ? c.kw + ' kW' : '', c.connectors || '', c.ports ? c.ports + (c.ports > 1 ? ' ports' : ' port') : ''].filter(Boolean).join(' · ');
  }

  // ---------- PMTiles from a cached Blob (offline) ----------
  class BlobSource {
    constructor(blob, key) { this.blob = blob; this.key = key; }
    getKey() { return this.key; }
    async getBytes(offset, length) { return { data: await this.blob.slice(offset, offset + length).arrayBuffer() }; }
  }
  const protocol = new pmtiles.Protocol();
  maplibregl.addProtocol('pmtiles', protocol.tile);

  async function cachedMap() {
    if (!('caches' in window)) return null;
    const c = await caches.open(MAP_CACHE);
    const r = await c.match(MAP_URL);
    return r ? r.blob() : null;
  }

  // ---------- hidden list ----------
  function loadHidden() {
    const raw = localStorage.getItem(HIDDEN_KEY);
    if (raw == null) return new Set(state.chargers.filter((c) => c.inactive).map((c) => c.id));
    try { return new Set(JSON.parse(raw)); } catch (e) { return new Set(); }
  }
  function saveHidden() { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...state.hidden])); }
  // ---------- operator toggles (Jio-bp pulse, Tata Power) ----------
  const OP_KEY = 'pev-hidden-ops-v1';
  const OP_GROUPS = [
    { key: 'jio', label: 'Jio-bp pulse', short: 'Jio-bp', test: (s) => /jio\s*-?\s*bp/i.test(s) },
    { key: 'tata', label: 'Tata Power EZ Charge', short: 'Tata Power', test: (s) => /tata\s*power|tata\s*ez/i.test(s) }
  ];
  function opGroup(c) { const s = (c.operator || '') + ' ' + (c.name || ''); return OP_GROUPS.find((g) => g.test(s)) || null; }
  function loadOps() { try { return new Set(JSON.parse(localStorage.getItem(OP_KEY) || '[]')); } catch (e) { return new Set(); } }
  function saveOps() { localStorage.setItem(OP_KEY, JSON.stringify([...state.hiddenOps])); }
  const opHidden = (c) => { const g = opGroup(c); return !!g && state.hiddenOps.has(g.key); };
  // a charger is shown only if it was not hidden individually AND its operator group is not switched off
  const visible = () => state.chargers.filter((c) => !state.hidden.has(c.id) && !opHidden(c));
  function renderOpChips() {
    for (const g of OP_GROUPS) {
      const n = state.chargers.filter((c) => opGroup(c) === g).length;
      const off = state.hiddenOps.has(g.key);
      document.querySelectorAll('[data-op="' + g.key + '"]').forEach((b) => {
        b.classList.toggle('off', off);
        b.setAttribute('aria-pressed', String(!off));
        b.innerHTML = '<span class="ck">' + (off ? '✕' : '✓') + '</span> ' + esc(g.short) + ' <span class="cnt">' + n + '</span>' + (off ? ' <span class="st">hidden</span>' : '');
        b.title = (off ? 'Show ' : 'Hide ') + g.label + ' stations (' + n + ')';
      });
    }
  }
  function toggleOp(key) {
    if (state.hiddenOps.has(key)) state.hiddenOps.delete(key); else state.hiddenOps.add(key);
    saveOps(); refreshMapData(); renderManage();
    const g = OP_GROUPS.find((x) => x.key === key);
    toast(state.hiddenOps.has(key) ? g.label + ' stations hidden' : g.label + ' stations shown');
  }

  // ---------- map ----------
  let map;
  async function initMap() {
    const blob = await cachedMap().catch(() => null);
    if (blob) { protocol.add(new pmtiles.PMTiles(new BlobSource(blob, MAP_URL))); state.mapCached = true; }
    else protocol.add(new pmtiles.PMTiles(MAP_URL));
    const style = {
      version: 8,
      glyphs: BASE + 'vendor/fonts/{fontstack}/{range}.pbf',
      sprite: BASE + 'vendor/sprites/light',
      sources: { protomaps: { type: 'vector', url: 'pmtiles://' + MAP_URL, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a>' } },
      layers: basemaps.layers('protomaps', basemaps.namedFlavor('light'), { lang: 'en' })
    };
    map = new maplibregl.Map({
      container: 'map', style, ...(isWide() ? { bounds: [[80.6, 25.3], [86.5, 26.6]] } : { center: MAU, zoom: 7.3 }), fitBoundsOptions: { padding: isWide() ? { top: 70, bottom: 20, left: 400, right: 20 } : { top: 70, bottom: 200, left: 2, right: 2 } }, // centred on Mau, Lucknow..Patna
      minZoom: 5.5, maxZoom: 17,
      maxBounds: [[76.5, 20.5], [90.5, 31.5]], attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    state.map = map;
    await new Promise((res) => map.on('load', res));
  }

  function chargerFC() {
    return {
      type: 'FeatureCollection',
      features: visible().map((c) => ({ type: 'Feature', id: undefined, geometry: { type: 'Point', coordinates: [c.lon, c.lat] }, properties: { id: c.id, k: kind(c), name: c.name } }))
    };
  }
  function accuracyCircle(lon, lat, m) {
    const pts = [], n = 48, dLat = m / 111320, dLon = m / (111320 * Math.cos(lat * Math.PI / 180));
    for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI; pts.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]); }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} };
  }
  const empty = { type: 'FeatureCollection', features: [] };

  function addLayers() {
    map.addSource('chargers', { type: 'geojson', data: chargerFC() });
    map.addSource('nearest', { type: 'geojson', data: empty });
    map.addSource('me', { type: 'geojson', data: empty });
    map.addSource('me-acc', { type: 'geojson', data: empty });
    map.addLayer({ id: 'me-acc', type: 'fill', source: 'me-acc', paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.15 } });
    map.addLayer({ id: 'me-acc-line', type: 'line', source: 'me-acc', paint: { 'line-color': '#3b82f6', 'line-opacity': 0.5, 'line-width': 1 } });
    map.addLayer({ id: 'nearest-halo', type: 'circle', source: 'nearest', paint: { 'circle-radius': 18, 'circle-color': '#f97316', 'circle-opacity': 0.25, 'circle-stroke-color': '#f97316', 'circle-stroke-width': 2 } });
    map.addLayer({
      id: 'chargers', type: 'circle', source: 'chargers',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4, 10, 6.5, 14, 9],
        'circle-color': ['match', ['get', 'k'], 'inactive', COLORS.inactive, COLORS.dc],
        'circle-stroke-color': '#fff', 'circle-stroke-width': 1.6
      }
    });
    map.addLayer({
      id: 'charger-labels', type: 'symbol', source: 'chargers', minzoom: 12.5,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 10, 'text-optional': true },
      paint: { 'text-color': '#065f46', 'text-halo-color': '#fff', 'text-halo-width': 1.5 }
    });
    map.addLayer({ id: 'nearest-dot', type: 'circle', source: 'nearest', paint: { 'circle-radius': 10, 'circle-color': '#f97316', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
    map.addLayer({
      id: 'nearest-label', type: 'symbol', source: 'nearest',
      layout: { 'text-field': 'Nearest', 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-offset': [0, -1.7], 'text-anchor': 'bottom', 'text-allow-overlap': true },
      paint: { 'text-color': '#c2410c', 'text-halo-color': '#fff', 'text-halo-width': 2 }
    });
    map.addLayer({ id: 'me-dot', type: 'circle', source: 'me', paint: { 'circle-radius': 8, 'circle-color': '#2563eb', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });

    const onClick = (e) => { const f = e.features && e.features[0]; if (f) openCharger(f.properties.id, false); };
    map.on('click', 'chargers', onClick);
    map.on('click', 'nearest-dot', onClick);
    for (const l of ['chargers', 'nearest-dot']) {
      map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', l, () => (map.getCanvas().style.cursor = ''));
    }
    map.on('moveend', () => { if (!state.me) renderNearby(); });
  }

  let popup;
  function openCharger(id, fly) {
    const c = state.byId[id]; if (!c) return;
    if (fly) {
      // centre the marker in the visible map area (cameraForBounds keeps the padding even if zoom is clamped)
      const z = Math.max(map.getZoom(), 14.5);
      const cam = map.cameraForBounds([[c.lon, c.lat], [c.lon, c.lat]], { padding: viewPad(0), maxZoom: z });
      map.flyTo({ center: cam ? cam.center : [c.lon, c.lat], zoom: z, speed: 1.6 });
    }
    const k = kind(c);
    const rr = state.me && roadDataFor() ? roadDataFor().byId[c.id] : null;
    const d = state.me ? (rr ? fmtKm(rr.km) + ' by road' + (rr.sec != null ? ' · ' + fmtMin(rr.sec) : '') + ' (' + fmtKm(hav(state.me.lat, state.me.lon, c.lat, c.lon)) + ' straight-line)' : '~' + fmtKm(hav(state.me.lat, state.me.lon, c.lat, c.lon)) + ' straight-line from you') : '';
    const html = '<div class="pop"><h3>' + esc(c.name) + '</h3>' +
      '<div class="meta"><span class="badge" style="background:' + COLORS[k] + '">' + LABEL[k] + '</span>' + esc(c.operator || '') + '</div>' +
      (specLine(c) ? '<div class="kv">⚡ ' + esc(specLine(c)) + '</div>' : '') +
      (c.type_note ? '<div class="kv muted">' + esc(c.type_note) + '</div>' : '') +
      (c.address ? '<div class="kv">📍 ' + esc(c.address) + '</div>' : (c.city ? '<div class="kv">📍 ' + esc(c.city) + '</div>' : '')) +
      (c.hours ? '<div class="kv">🕒 ' + esc(c.hours) + '</div>' : '') +
      (c.phone ? '<div class="kv">📞 <a href="tel:' + esc(c.phone.replace(/\s/g, '')) + '">' + esc(c.phone) + '</a></div>' : '') +
      (d ? '<div class="kv">↔ ' + d + '</div>' : '') +
      (c.notes ? '<div class="kv muted">' + esc(c.notes.join(' ')) + '</div>' : '') +
      '<div class="src">Source: ' + c.sources.map((s) => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.name) + '</a>').join(', ') + '</div>' +
      '<button class="btn" data-hide="' + esc(c.id) + '">Hide this charger</button></div>';
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ offset: 12, maxWidth: '290px' }).setLngLat([c.lon, c.lat]).setHTML(html).addTo(map);
    const b = popup.getElement().querySelector('[data-hide]');
    b.addEventListener('click', () => { setHidden(c.id, true); popup.remove(); toast('Hidden. Restore it in ⚙ Manage.'); });
  }

  // ---------- sheet (nearby list) collapse / expand ----------
  const isCollapsed = () => $('#sheet').classList.contains('collapsed');
  function setSheet(expanded) {
    const s = $('#sheet');
    s.classList.toggle('collapsed', !expanded);
    document.body.classList.toggle('sheet-open', expanded && !isWide());
    $('#sheet-toggle').setAttribute('aria-expanded', String(expanded));
    $('#sheet-toggle').textContent = expanded ? 'Hide ⌄' : 'List ⌃';
    $('#sheet-handle').setAttribute('aria-expanded', String(expanded));
    layoutChrome();
  }
  // Floating buttons follow the real sheet height (measured, so no guessing).
  function layoutChrome() {
    const h = Math.round($('#sheet').getBoundingClientRect().height);
    document.documentElement.style.setProperty('--sheet-h', h + 'px');
  }
  function sheetHeight() { return Math.round($('#sheet').getBoundingClientRect().height); }
  // Padding that keeps content clear of the top bar, the floating buttons and the bottom sheet.
  function viewPad(extra) {
    const e = extra || 0;
    if (isWide()) return { top: 90 + e, bottom: 60 + e, left: 420 + e, right: 80 + e };
    return { top: 120 + e, bottom: sheetHeight() + 30 + e, left: 44 + e, right: 92 + e };
  }

  // ---------- nearest + list ----------
  function refreshMapData() {
    if (map.getSource('chargers')) map.getSource('chargers').setData(chargerFC());
    computeNearest();
    renderNearby();
    scheduleRoad();
    $('#count-label').textContent = visible().length + ' of ' + state.chargers.length + ' chargers shown';
    renderOpChips();
  }
  function computeNearest() {
    state.nearest = null;
    if (state.me) {
      let best = null, bd = Infinity;
      for (const c of visible()) { const d = hav(state.me.lat, state.me.lon, c.lat, c.lon); if (d < bd) { bd = d; best = c; } }
      if (best) state.nearest = { id: best.id, d: bd, straight: bd, road: null };
      const rd = roadDataFor();
      if (rd) {
        let rb = null, rbd = Infinity;
        for (const c of visible()) { const r = rd.byId[c.id]; if (r && r.km < rbd) { rbd = r.km; rb = c; } }
        if (rb) state.nearest = { id: rb.id, d: rbd, straight: hav(state.me.lat, state.me.lon, rb.lat, rb.lon), road: rd.byId[rb.id] };
      }
    }
    const src = map.getSource('nearest');
    if (src) {
      const c = state.nearest && state.byId[state.nearest.id];
      src.setData(c ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [c.lon, c.lat] }, properties: { id: c.id } }] } : empty);
    }
  }
  const fmtMin = (sec) => { if (sec == null) return ''; const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  function renderNearby() {
    const from = state.me ? state.me : (() => { const m = map.getCenter(); return { lat: m.lat, lon: m.lng }; })();
    const rd = state.me ? roadDataFor() : null;
    let list = visible().map((c) => ({ c, d: hav(from.lat, from.lon, c.lat, c.lon), r: rd ? rd.byId[c.id] : null }));
    // routed chargers first, ordered by road distance; then the rest by straight line
    list.sort((a, b) => (a.r && b.r) ? a.r.km - b.r.km : a.r ? -1 : b.r ? 1 : a.d - b.d);
    list = list.slice(0, 40);
    const card = $('#nearest-card');
    if (state.nearest) {
      const c = state.byId[state.nearest.id];
      const dir = bearing(state.me.lat, state.me.lon, c.lat, c.lon);
      card.dataset.id = c.id;
      const dist = state.nearest.road
        ? '<span class="dist">' + fmtKm(state.nearest.road.km) + ' by road · ' + fmtMin(state.nearest.road.sec) + '</span>'
        : '<span class="dist">~' + fmtKm(state.nearest.d) + ' ' + dir + '</span>';
      const sub = state.nearest.road
        ? '(' + fmtKm(state.nearest.straight) + ' straight) · ' + [c.operator, specLine(c)].filter(Boolean).join(' · ')
        : [c.operator, specLine(c)].filter(Boolean).join(' · ') + (state.me ? ' · straight-line' + (navigator.onLine ? '' : ' (offline)') : '');
      card.innerHTML = dist + '<span class="tag">NEAREST</span>' +
        '<div class="nm">' + esc(c.name) + '</div><div class="muted small">' + esc(sub) + '</div>';
    } else {
      delete card.dataset.id;
      card.innerHTML = visible().length ? '<p class="muted" style="margin:0">Tap ◎ to find the nearest charger to you.</p>' : '<p class="muted" style="margin:0">All chargers are hidden. Open ☰ to show some.</p>';
    }
    $('#nearby-head').textContent = !list.length ? '' : !state.me ? 'Chargers near the map centre'
      : rd ? 'Nearby chargers · road distance for the closest ' + Object.keys(rd.byId).length + ', ~ = straight-line'
      : 'Nearby chargers · ~ straight-line distance from you' + (navigator.onLine ? (roadState.status === 'loading' ? ' · getting road distances…' : ' · road distances unavailable') : ' (offline)');
    $('#nearby-list').innerHTML = list.map(({ c, d, r }) =>
      '<li data-id="' + esc(c.id) + '"><span class="dot" style="background:' + COLORS[kind(c)] + '"></span><div class="txt"><div class="nm">' + esc(c.name) + '</div>' +
      '<div class="sub">' + esc([c.operator, specLine(c), c.city].filter(Boolean).join(' · ')) + '</div></div><span class="km">' +
      (r ? fmtKm(r.km) + '<small>' + fmtMin(r.sec) + '</small>' : '~' + fmtKm(d)) + '</span></li>').join('');
  }

  // ---------- road distances (OSRM table, online only) ----------
  const roadState = { status: 'idle', key: null, data: null, lastLoc: null, visKey: null, timer: null, seq: 0 };
  const roadCache = new Map();
  const OSRM = 'https://router.project-osrm.org/table/v1/driving/';
  const ROAD_N = 10;
  function visKey() { return visible().map((c) => c.id).sort().join(','); }
  function locKey(m) { return m.lat.toFixed(3) + ',' + m.lon.toFixed(3); } // ~100 m grid
  function roadDataFor() {
    if (!state.me || !roadState.data) return null;
    const d = roadState.data;
    if (d.vis !== visKey()) return null;
    if (hav(state.me.lat, state.me.lon, d.lat, d.lon) > 0.3) return null;
    return d;
  }
  function scheduleRoad(force) {
    if (!state.me) return;
    clearTimeout(roadState.timer);
    roadState.timer = setTimeout(() => fetchRoad(force), 600);
  }
  async function fetchRoad() {
    if (!state.me) return;
    const me = { lat: state.me.lat, lon: state.me.lon };
    const vk = visKey();
    if (roadState.lastLoc && roadState.visKey === vk && hav(me.lat, me.lon, roadState.lastLoc.lat, roadState.lastLoc.lon) <= 0.3 && roadState.status !== 'failed') return;
    const cands = visible().map((c) => ({ c, d: hav(me.lat, me.lon, c.lat, c.lon) })).sort((a, b) => a.d - b.d).slice(0, ROAD_N);
    if (!cands.length) { roadState.data = null; return; }
    const key = locKey(me) + '|' + cands.map((x) => x.c.id).join(',');
    const cached = roadCache.get(key) || (() => { try { return JSON.parse(sessionStorage.getItem('pev-road-' + key) || 'null'); } catch (e) { return null; } })();
    roadState.lastLoc = me; roadState.visKey = vk;
    if (cached) { roadState.data = { ...cached, vis: vk }; roadState.status = 'ok'; computeNearest(); renderNearby(); return; }
    if (!navigator.onLine) { roadState.status = 'offline'; roadState.data = null; renderNearby(); return; }
    const seq = ++roadState.seq;
    roadState.status = 'loading'; renderNearby();
    const coords = [me.lon.toFixed(5) + ',' + me.lat.toFixed(5)].concat(cands.map((x) => x.c.lon.toFixed(5) + ',' + x.c.lat.toFixed(5))).join(';');
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(OSRM + coords + '?sources=0&annotations=distance,duration', { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (j.code !== 'Ok' || !j.distances || !j.distances[0]) throw new Error('bad response');
      const byId = {};
      cands.forEach((x, i) => {
        const dist = j.distances[0][i + 1], dur = j.durations && j.durations[0] ? j.durations[0][i + 1] : null;
        if (typeof dist === 'number') byId[x.c.id] = { km: dist / 1000, sec: typeof dur === 'number' ? dur : null };
      });
      if (seq !== roadState.seq) return;
      const data = { lat: me.lat, lon: me.lon, byId };
      roadCache.set(key, data);
      try { sessionStorage.setItem('pev-road-' + key, JSON.stringify(data)); } catch (e) {}
      roadState.data = { ...data, vis: vk }; roadState.status = 'ok';
    } catch (err) {
      if (seq !== roadState.seq) return;
      roadState.status = navigator.onLine ? 'failed' : 'offline'; roadState.data = null;
    } finally {
      clearTimeout(to);
      computeNearest(); renderNearby();
    }
  }
  window.addEventListener('online', () => scheduleRoad());
  window.addEventListener('offline', () => { roadState.data = null; roadState.status = 'offline'; computeNearest(); renderNearby(); });

  // ---------- geolocation ----------
  let pendingList = false;
  function fitMeAndNearest(duration) {
    if (!state.me) return;
    const { lat, lon } = state.me;
    const n = state.nearest && state.byId[state.nearest.id];
    if (n && state.nearest.d < 80) {
      const b = new maplibregl.LngLatBounds([lon, lat], [lon, lat]); b.extend([n.lon, n.lat]);
      // cameraForBounds keeps the padding even when maxZoom clamps the zoom
      const cam = map.cameraForBounds(b, { padding: viewPad(24), maxZoom: 15 });
      map.easeTo({ center: cam.center, zoom: cam.zoom, duration });
    } else {
      map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 13), padding: viewPad(0), duration });
    }
  }

  let watchId = null, firstFix = true;
  function onPos(p) {
    const { latitude: lat, longitude: lon, accuracy } = p.coords;
    state.me = { lat, lon, acc: accuracy };
    map.getSource('me').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} }] });
    map.getSource('me-acc').setData({ type: 'FeatureCollection', features: [accuracyCircle(lon, lat, Math.max(accuracy || 0, 5))] });
    computeNearest(); renderNearby();
    scheduleRoad();
    if (firstFix) {
      firstFix = false;
      setSheet(false); // keep the map visible: compact bar with just the NEAREST card
      fitMeAndNearest(1200);
      if (pendingList) { pendingList = false; setSheet(true); }
    }
  }
  function locate() {
    if (state.me && !firstFix) { setSheet(false); fitMeAndNearest(900); return; }
    if (watchId != null) { toast('Getting your location…'); return; }
    if (!('geolocation' in navigator)) { toast('Location is not available on this device'); return; }
    $('#btn-locate').classList.add('active');
    navigator.geolocation.getCurrentPosition(onPos, (e) => {
      $('#btn-locate').classList.remove('active');
      toast(e.code === 1 ? 'Location permission denied. Allow it in Settings → Safari → Location.' : 'Could not get your location');
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
    if (watchId == null) watchId = navigator.geolocation.watchPosition(onPos, () => {}, { enableHighAccuracy: true, maximumAge: 15000 });
  }

  // ---------- manage list ----------
  function setHidden(id, hide) {
    if (hide) state.hidden.add(id); else state.hidden.delete(id);
    saveHidden(); refreshMapData(); renderManage();
  }
  function filtered() {
    const q = $('#manage-search').value.trim().toLowerCase();
    return state.sorted.filter((c) => !q || (c.name + ' ' + c.operator + ' ' + (c.city || '') + ' ' + (c.address || '')).toLowerCase().includes(q));
  }
  function renderManage() {
    if ($('#manage').hidden) return;
    const f = filtered();
    $('#manage-count').textContent = visible().length + ' shown · ' + (state.chargers.length - visible().length) + ' hidden' + (f.length !== state.chargers.length ? ' · ' + f.length + ' match' : '');
    $('#manage-list').innerHTML = f.map((c) => {
      const off = state.hidden.has(c.id);
      const opOff = opHidden(c);
      return '<li class="' + (off || opOff ? 'off' : '') + '"><label><input type="checkbox" data-id="' + esc(c.id) + '"' + (off || opOff ? '' : ' checked') + (opOff ? ' disabled' : '') + '>' +
        '<span class="mdot" style="background:' + COLORS[kind(c)] + '"></span><span><div class="nm">' + esc(c.name) + '</div>' +
        '<div class="sub">' + esc([c.operator, specLine(c), c.city || (c.address || '').split(',').slice(-2).join(',')].filter(Boolean).join(' · ') + (opOff ? ' · hidden by operator toggle' : '')) + '</div></span></label></li>';
    }).join('');
  }

  // ---------- offline download ----------
  async function offlineStatus() {
    const s = $('#offline-status'), btn = $('#btn-offline');
    const mb = state.mapInfo ? (state.mapInfo.bytes / 1048576).toFixed(0) + ' MB' : '';
    let cachedSize = 0;
    if ('caches' in window) {
      const r = await (await caches.open(MAP_CACHE)).match(MAP_URL);
      if (r) cachedSize = +(r.headers.get('content-length') || 0) || (await r.clone().blob()).size;
    }
    state.mapCached = cachedSize > 0;
    const outdated = state.mapCached && state.mapInfo && cachedSize !== state.mapInfo.bytes;
    if (state.mapCached) {
      s.innerHTML = '✅ Road map saved on this device (' + (cachedSize / 1048576).toFixed(0) + ' MB). Works with no network.' + (outdated ? '<br>A newer map (' + mb + ') is available.' : '');
      btn.textContent = '✓ Offline ready'; btn.classList.add('ready');
      $('#btn-download').textContent = outdated ? 'Update map (' + mb + ')' : 'Re-download';
      $('#btn-delete').hidden = false;
    } else {
      s.textContent = 'The road map is not saved yet. Download it once on Wi-Fi to use the map with no network.';
      btn.textContent = '⬇ Offline map'; btn.classList.remove('ready');
      $('#btn-download').textContent = 'Download map' + (mb ? ' (' + mb + ')' : '');
      $('#btn-delete').hidden = true;
    }
  }
  async function downloadMap() {
    const btn = $('#btn-download'); btn.disabled = true;
    $('#progress').hidden = false;
    try {
      const res = await fetch(MAP_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const total = +res.headers.get('content-length') || (state.mapInfo && state.mapInfo.bytes) || 0;
      const reader = res.body.getReader(); const chunks = []; let got = 0;
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        chunks.push(value); got += value.length;
        const pct = total ? Math.min(100, (got / total) * 100) : 0;
        $('#progress-bar').style.width = pct.toFixed(1) + '%';
        $('#progress-text').textContent = (got / 1048576).toFixed(1) + ' / ' + (total / 1048576).toFixed(1) + ' MB';
      }
      const blob = new Blob(chunks, { type: 'application/octet-stream' });
      const cache = await caches.open(MAP_CACHE);
      await cache.put(MAP_URL, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(blob.size) } }));
      protocol.add(new pmtiles.PMTiles(new BlobSource(blob, MAP_URL)));
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      $('#progress-text').textContent = 'Saved ' + (blob.size / 1048576).toFixed(1) + ' MB';
      toast('Map saved for offline use');
    } catch (e) {
      $('#progress-text').textContent = 'Download failed: ' + e.message + '. Try again on a better connection.';
    } finally {
      btn.disabled = false; offlineStatus();
    }
  }
  async function deleteMap() {
    await caches.delete(MAP_CACHE);
    protocol.add(new pmtiles.PMTiles(MAP_URL));
    $('#progress').hidden = true; $('#progress-text').textContent = '';
    offlineStatus(); toast('Offline map deleted');
  }

  // ---------- UI wiring ----------
  function wire() {
    $('#btn-locate').addEventListener('click', locate);
    document.querySelectorAll('[data-op]').forEach((b) => b.addEventListener('click', () => toggleOp(b.dataset.op)));
    $('#btn-manage').addEventListener('click', () => { $('#manage').hidden = false; renderManage(); });
    $('#manage-close').addEventListener('click', () => ($('#manage').hidden = true));
    $('#btn-offline').addEventListener('click', () => { $('#offline').hidden = false; offlineStatus(); });
    $('#offline-close').addEventListener('click', () => ($('#offline').hidden = true));
    $('#btn-download').addEventListener('click', downloadMap);
    $('#btn-delete').addEventListener('click', deleteMap);
    $('#manage-search').addEventListener('input', renderManage);
    $('#manage-list').addEventListener('change', (e) => { const id = e.target.dataset && e.target.dataset.id; if (id) setHidden(id, !e.target.checked); });
    $('#show-all').addEventListener('click', () => { filtered().forEach((c) => state.hidden.delete(c.id)); saveHidden(); refreshMapData(); renderManage(); });
    $('#hide-all').addEventListener('click', () => { filtered().forEach((c) => state.hidden.add(c.id)); saveHidden(); refreshMapData(); renderManage(); });
    $('#reset-default').addEventListener('click', () => { localStorage.removeItem(OP_KEY); state.hiddenOps = new Set(); localStorage.removeItem(HIDDEN_KEY); state.hidden = loadHidden(); refreshMapData(); renderManage(); });
    const toggleSheet = () => setSheet(isCollapsed());
    $('#sheet-handle').addEventListener('click', toggleSheet);
    $('#sheet-toggle').addEventListener('click', toggleSheet);
    // swipe up on the handle/card expands, swipe down collapses (touch)
    let ty = null;
    const sw = $('#sheet');
    sw.addEventListener('touchstart', (e) => { ty = e.target.closest('#nearby-list') ? null : e.touches[0].clientY; }, { passive: true });
    sw.addEventListener('touchend', (e) => {
      if (ty == null) return;
      const dy = e.changedTouches[0].clientY - ty; ty = null;
      if (dy < -30) setSheet(true); else if (dy > 30) setSheet(false);
    }, { passive: true });
    $('#nearby-list').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) { setSheet(false); openCharger(li.dataset.id, true); } });
    $('#nearest-card').addEventListener('click', () => { const id = $('#nearest-card').dataset.id; if (id) { setSheet(false); openCharger(id, true); } });
    $('#btn-list').addEventListener('click', () => {
      if (!state.me && watchId == null) { pendingList = true; locate(); return; }
      setSheet(true);
    });
    if (window.ResizeObserver) new ResizeObserver(layoutChrome).observe($('#sheet'));
    window.addEventListener('resize', layoutChrome);
    window.addEventListener('orientationchange', () => setTimeout(layoutChrome, 300));
    setSheet(false);
  }

  // ---------- app updates (service worker) ----------
  function setupUpdates() {
    if (!('serviceWorker' in navigator)) return;
    // Was this page ever controlled by a service worker? (On a first visit the old SW may claim the page after load.)
    let hadController = !!navigator.serviceWorker.controller;
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // first install: no previous controller, nothing to reload
      if (!hadController) { hadController = true; return; }
      if (refreshing) return;
      // loop guard: at most one auto-reload per 30 s
      const last = +(sessionStorage.getItem('pev-sw-reload') || 0);
      if (Date.now() - last < 30000) return;
      sessionStorage.setItem('pev-sw-reload', String(Date.now()));
      sessionStorage.setItem('pev-sw-updated', '1');
      refreshing = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      state.swReg = reg;
      const check = () => reg.update().catch(() => {});
      check();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      window.addEventListener('focus', check);
      setInterval(check, 30 * 60 * 1000);
    }).catch((e) => console.warn('SW', e));
  }
  async function showVersion() {
    const el = $('#app-version'); if (!el) return;
    let v = null;
    try { v = await fetch('version.json', { cache: 'no-cache' }).then((r) => r.json()); } catch (e) {}
    const n = state.chargers.length;
    el.textContent = 'App version ' + (v ? v.version + (v.built ? ' · built ' + v.built : '') : 'unknown') + ' · ' + n + ' chargers in list';
    if (sessionStorage.getItem('pev-sw-updated')) { sessionStorage.removeItem('pev-sw-updated'); toast('Updated to the latest version'); }
  }

  async function main() {
    wire();
    setupUpdates();
    const [data, info] = await Promise.all([
      fetch('data/chargers.json').then((r) => r.json()),
      fetch('map/map.json').then((r) => r.json()).catch(() => null),
      initMap()
    ]);
    state.mapInfo = info;
    state.chargers = data.chargers.filter((c) => c.current === 'DC' && !/ather|suzuki|motorcycle/i.test((c.operator || '') + ' ' + c.name)); // DC fast only (defensive; dataset is pre-filtered)
    state.chargers.forEach((c) => (state.byId[c.id] = c));
    state.sorted = [...state.chargers].sort((a, b) => a.name.localeCompare(b.name));
    state.hidden = loadHidden();
    state.hiddenOps = loadOps();
    addLayers();
    refreshMapData();
    offlineStatus();
    // tapping the map collapses the expanded list
    map.on('click', (e) => {
      const hit = map.queryRenderedFeatures(e.point, { layers: ['chargers', 'nearest-dot'] }).length;
      if (!isCollapsed() && !isWide()) setSheet(false);
      if (!hit && popup) { popup.remove(); popup = null; }
    });
    showVersion();
    state.ready = true;
    document.body.dataset.ready = '1';
  }
  main().catch((e) => { console.error(e); toast('Failed to start: ' + e.message, 8000); });
})();
