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
  // ---------- language (en / hi), see i18n.js ----------
  const I18N = window.PEV_I18N;
  const t = (k, v) => I18N.t(k, v);
  const placeName = (key, name) => I18N.place(key, name);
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
  const fmtKm = (d) => d < 1 ? Math.round(d * 1000) + ' ' + t('m') : (d < 10 ? d.toFixed(1) : Math.round(d)) + ' ' + t('km');
  const kind = (c) => c.inactive ? 'inactive' : 'dc';
  const COLORS = { dc: '#0b7a4d', inactive: '#c4c4c4' };
  const LABEL = { get dc() { return t('carDcFast'); }, get inactive() { return t('reportedInactive'); } };
  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); if (popup) { popupClearTries = 0; schedulePopupClear(popup, 30); } toast._t = setTimeout(() => (t.hidden = true), ms || 2600);
  }
  function specLine(c) {
    return [c.kw ? c.kw + ' kW' : '', c.connectors || '', c.ports ? t(c.ports > 1 ? 'portsN' : 'port1', { n: c.ports }) : ''].filter(Boolean).join(' · ');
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
  const baseVisible = () => state.chargers.filter((c) => !state.hidden.has(c.id) && !opHidden(c));
  let corridorCache = { key: null, list: [] };
  function tripCorridor() {
    if (!trip.dest || !trip.route) return null;
    const vis = baseVisible();
    const key = trip.seq + '|' + trip.buffer + '|' + vis.length + '|' + vis.map((c) => c.id).join(',');
    if (corridorCache.key !== key) corridorCache = { key, list: corridor(trip.route.coords, vis, trip.buffer) };
    return corridorCache.list;
  }
  const visible = () => { const cor = tripCorridor(); return cor ? cor.map((x) => x.c) : baseVisible(); };
  function renderOpChips() {
    for (const g of OP_GROUPS) {
      const n = state.chargers.filter((c) => opGroup(c) === g).length;
      const off = state.hiddenOps.has(g.key);
      document.querySelectorAll('[data-op="' + g.key + '"]').forEach((b) => {
        b.classList.toggle('off', off);
        b.setAttribute('aria-pressed', String(!off));
        b.innerHTML = '<span class="ck">' + (off ? '✕' : '✓') + '</span> ' + esc(g.short) + ' <span class="cnt">' + n + '</span>' + (off ? ' <span class="st">' + esc(t('hidden')) + '</span>' : '');
        b.title = t(off ? 'showOp' : 'hideOp', { op: g.label, n });
      });
    }
  }
  function toggleOp(key) {
    if (state.hiddenOps.has(key)) state.hiddenOps.delete(key); else state.hiddenOps.add(key);
    saveOps(); refreshMapData(); renderManage();
    const g = OP_GROUPS.find((x) => x.key === key);
    toast(t(state.hiddenOps.has(key) ? 'opHidden' : 'opShown', { op: g.label }));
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

  // ---------- highlighted highways (Purvanchal Expressway, NH 24, divided highways) ----------
  const HW_KEY = 'pev-highways-v1';
  function loadHighways() { try { return localStorage.getItem(HW_KEY) !== '0'; } catch (e) { return true; } }
  function renderHighwayChip() {
    const on = state.highwaysOn;
    const b = $('#chip-highways'); if (!b) return;
    b.classList.toggle('off', !on);
    b.setAttribute('aria-pressed', String(on));
    b.innerHTML = '<i class="sw" aria-hidden="true"></i><span class="ck">' + (on ? '✓' : '✕') + '</span> ' + esc(t('highways')) + (on ? '' : ' <span class="st">' + esc(t('hidden')) + '</span>');
    b.title = t('highwaysTitle');
    const lg = $('#legend-hw'); if (lg) lg.classList.toggle('off', !on);
    for (const l of ['highlight-casing', 'highlight-line']) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
  }
  function toggleHighways() {
    state.highwaysOn = !state.highwaysOn;
    try { localStorage.setItem(HW_KEY, state.highwaysOn ? '1' : '0'); } catch (e) {}
    renderHighwayChip();
    renderFiltersBadge();
    toast(t(state.highwaysOn ? 'hwShown' : 'hwHidden'));
  }
  async function addHighlightRoads() {
    let gj = null;
    try { gj = await fetch('data/highlight-roads.geojson').then((r) => (r.ok ? r.json() : null)); } catch (e) { gj = null; }
    if (!gj) return;
    state.highlight = gj;
    map.addSource('highlight', { type: 'geojson', data: gj });
    // above the road/bridge layers, below labels (first label layer is address_label) and charger markers
    const before = map.getLayer('address_label') ? 'address_label' : (map.getLayer('chargers') ? 'chargers' : undefined);
    const vis = state.highwaysOn ? 'visible' : 'none';
    map.addLayer({
      id: 'highlight-casing', type: 'line', source: 'highlight', layout: { 'line-join': 'round', 'line-cap': 'round', visibility: vis },
      paint: { 'line-color': '#8a6d00', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2.6, 9, 4, 12, 7, 15, 12] }
    }, before);
    map.addLayer({
      id: 'highlight-line', type: 'line', source: 'highlight', layout: { 'line-join': 'round', 'line-cap': 'round', visibility: vis },
      paint: { 'line-color': '#FFD400', 'line-opacity': 0.95, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.4, 9, 2.4, 12, 4.5, 15, 8] }
    }, before);
    renderHighwayChip();
    // tap a highlighted road (when no charger is under the finger) to see its name
    map.on('click', (e) => {
      if (!state.highwaysOn || !map.getLayer('highlight-line')) return;
      const pad = 6, bb = [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]];
      if (map.queryRenderedFeatures(bb, { layers: ['chargers', 'nearest-dot'].filter((l) => map.getLayer(l)) }).length) return;
      const hit = map.queryRenderedFeatures(bb, { layers: ['highlight-line'] })[0];
      if (!hit) return;
      const pr = hit.properties;
      const label = pr.kind === 'divided' ? pr.name + ' · ' + t('dividedHighway') : pr.name;
      if (popup) popup.remove();
      popup = new maplibregl.Popup({ offset: 6, closeButton: true, maxWidth: '240px' }).setLngLat(e.lngLat)
        .setHTML('<div class="pop"><b>' + esc(label) + '</b><div class="kv muted small">' + esc(t('highlightedHighway')) + ' · © OpenStreetMap</div></div>').addTo(map);
      keepPopupClear(popup); watchPopupSize(popup);
    });
  }

  // ---------- one-tap charger actions: Directions / Call / Open app ----------
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // Official store listings, checked 13 Dec 2026 (App Store IN via iTunes lookup, Play Store page titles).
  const OPERATOR_APPS = [
    { test: (s) => /tata\s*power|tata\s*ez/i.test(s), label: 'Tata Power EZ Charge', ios: 'https://apps.apple.com/in/app/tata-power-ez-charge/id1496350476', android: 'https://play.google.com/store/apps/details?id=com.tatapower.evapp' },
    { test: (s) => /jio\s*-?\s*bp/i.test(s), label: 'Jio-bp pulse', ios: 'https://apps.apple.com/in/app/jio-bp-pulse-charge-pro/id6503143542', android: 'https://play.google.com/store/apps/details?id=com.jiobp.pulse_charge' },
    { test: (s) => /hpcl|hindustan petroleum|hp\s*e-?charge|hp\s*pay/i.test(s), label: 'HP eCharge', ios: 'https://apps.apple.com/in/app/hp-echarge/id6446473854', android: 'https://play.google.com/store/apps/details?id=com.hpcl.ev' },
    { test: (s) => /bpcl|bharat petroleum|edrive/i.test(s), label: 'BPCL eDrive', ios: 'https://apps.apple.com/in/app/edrive-bpcl/id6502164392', android: 'https://play.google.com/store/apps/details?id=com.edrive.bpcl' },
    { test: (s) => /charge\s*zone/i.test(s), label: 'ChargeZone', ios: 'https://apps.apple.com/in/app/chargezone-ev-charging-india/id1627426498', android: 'https://play.google.com/store/apps/details?id=com.chargezone' },
    { test: (s) => /statiq/i.test(s), label: 'Statiq', ios: 'https://apps.apple.com/in/app/statiq-ev-charging-stations/id1520534378', android: 'https://play.google.com/store/apps/details?id=com.statiq' }
  ];
  function operatorApp(c) {
    const s = (c.operator || '') + ' ' + (c.name || '');
    // "Not stated" operators: fall back to the name only if it names the operator clearly
    return OPERATOR_APPS.find((a) => a.test(s)) || null;
  }
  function realPhone(c) {
    const p = String(c.phone || '').trim();
    const digits = p.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 13) return null;
    if (/^(\d)\1+$/.test(digits)) return null; // 0000000000 etc.
    return { text: p, tel: (p.startsWith('+') ? '+' : '') + digits };
  }
  const directionsUrl = (c) => 'https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lon;
  function actionsHTML(c) {
    if (!c) return '';
    const ph = realPhone(c), app = operatorApp(c);
    return '<div class="acts" data-id="' + esc(c.id) + '">' +
      '<a class="act dir" href="' + esc(directionsUrl(c)) + '" target="_blank" rel="noopener" data-act="directions">' + esc(t('directions')) + '</a>' +
      (ph ? '<a class="act call" href="tel:' + esc(ph.tel) + '" data-act="call" title="' + esc(ph.text) + '">' + esc(t('call')) + '</a>' : '') +
      (app ? '<a class="act app" href="' + esc(IS_IOS ? app.ios : app.android) + '" target="_blank" rel="noopener" data-act="app" title="' + esc(t('openAppTitle', { app: app.label, store: IS_IOS ? 'App Store' : 'Play Store' })) + '">' + esc(t('openApp')) + '</a>' : '') +
      '</div>';
  }

  // ---------- Trip: chargers along a corridor ----------
  const trip = { dest: null, buffer: 1, route: null, loading: false, seq: 0 };
  const TRIP_BUFFERS = [1, 3, 5, 10];
  Object.defineProperty(state, 'trip', { get: () => ({ dest: trip.dest && trip.dest.key, buffer: trip.buffer, route: trip.route }) });
  async function loadTripRoutes() {
    if (state.tripRoutes) return state.tripRoutes;
    try { state.tripRoutes = await fetch('data/trip-routes.json').then((r) => (r.ok ? r.json() : null)); } catch (e) { state.tripRoutes = null; }
    return state.tripRoutes;
  }
  // local equirectangular projection around the route (km)
  function projector(lat0) {
    const kx = 111.320 * Math.cos(lat0 * Math.PI / 180), ky = 110.574;
    return (lon, lat) => [lon * kx, lat * ky];
  }
  // distance from point to segment, and fraction along the segment
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = a[0] + t * dx, y = a[1] + t * dy;
    return { d: Math.hypot(p[0] - x, p[1] - y), t };
  }
  function corridor(coords, chargers, bufferKm) {
    if (!coords || coords.length < 2) return [];
    const pr = projector(coords[0][1]);
    const pts = coords.map((c) => pr(c[0], c[1]));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const out = [];
    for (const c of chargers) {
      const p = pr(c.lon, c.lat);
      let best = Infinity, along = 0;
      for (let i = 1; i < pts.length; i++) {
        const s = segDist(p, pts[i - 1], pts[i]);
        if (s.d < best) { best = s.d; along = cum[i - 1] + s.t * (cum[i] - cum[i - 1]); }
      }
      if (best <= bufferKm) out.push({ c, along, off: best });
    }
    out.sort((a, b) => a.along - b.along);
    out.total = cum[cum.length - 1];
    return out;
  }
  function drawTripRoute() {
    const src = map.getSource('trip');
    if (!src) return;
    src.setData(trip.route && trip.route.coords && trip.route.coords.length >= 2 ? { type: 'Feature', geometry: { type: 'LineString', coordinates: trip.route.coords }, properties: {} } : empty);
  }
  function renderTripBar() {
    const bar = $('#tripbar'); if (!bar) return;
    renderPeek();
    bar.hidden = !trip.dest;
    layoutTopChrome();
    const chip = $('#chip-trip');
    if (chip) { chip.classList.toggle('on', !!trip.dest); chip.setAttribute('aria-pressed', String(!!trip.dest)); }
    if (!trip.dest) return;
    const r = trip.route;
    let txt = trip.loading ? t('gettingRoute') : !r ? t('routeUnavailable') : r.arrived ? (r.noteInfo ? noteText(r) : t('alreadyMau')) :
      tripSummary(r) + ' · ' + t('chargersWithin', { n: trip._n || 0, km: trip.buffer });
    if (r && r.noteInfo && !r.arrived) txt += ' · ' + noteText(r);
    $('#trip-info').textContent = txt;
  }
  async function osrmRoute(a, b, via) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const url = 'https://router.project-osrm.org/route/v1/driving/' + a[0].toFixed(5) + ',' + a[1].toFixed(5) + ';' + (via || []).map((v) => v[0].toFixed(5) + ',' + v[1].toFixed(5) + ';').join('') + b[0].toFixed(5) + ',' + b[1].toFixed(5) + '?overview=full&geometries=geojson';
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) return null;
      const d = await res.json();
      if (d.code !== 'Ok' || !d.routes || !d.routes[0]) return null;
      return d.routes[0];
    } catch (e) { return null; } finally { clearTimeout(t); }
  }
  const viaPoints = (d) => ((d && d.via) || []).map((v) => v.coordinates);
  const viaNames = (list) => list.map((v) => v.name).filter(Boolean).join(', ');
  async function osrmRoutePreferVia(start, end, vias) {
    const direct = await osrmRoute(start, end);
    if (!vias || !vias.length) return { r: direct, via: [] };
    const withVia = await osrmRoute(start, end, viaPoints({ via: vias }));
    if (!withVia) return { r: direct, via: [] };
    if (!direct) return { r: withVia, via: vias };
    const ratio = Math.max(...vias.map((v) => v.max_ratio || 1.25));
    return withVia.distance <= direct.distance * ratio ? { r: withVia, via: vias } : { r: direct, via: [] };
  }
  // via-points that apply on the way home to Mau: those of destinations whose saved Mau route passes the via town
  // ...but only when starting near that destination (within 40 km), e.g. near Ayodhya, not from Lucknow.
  const mauVias = (data, here) => data.destinations
    .filter((d) => d.via && d.via.length && hav(here[1], here[0], d.dest[1], d.dest[0]) <= 40)
    .flatMap((d) => d.via);

  // Trip to Mau (return home). Online: OSRM from the current location. Offline: reverse the saved Mau -> town route
  // when you are near one of the saved towns, otherwise a straight line to Mau with a note.
  async function mauRoute(data, online) {
    const here = state.me ? [state.me.lon, state.me.lat] : null;
    const dMau = here ? hav(here[1], here[0], MAU[1], MAU[0]) : 0;
    if (!here || dMau <= 3) return { coords: [], km: 0, min: 0, from: here ? 'Your location' : 'Mau', arrived: true, noteInfo: { k: 'alreadyMau' } };
    if (online) {
      const { r, via } = await osrmRoutePreferVia(here, MAU, mauVias(data, here));
      if (r) return { coords: r.geometry.coordinates, km: r.distance / 1000, min: r.duration / 60, from: 'Your location', fromKey: 'me', bundled: false, via: viaNames(via) };
    }
    let best = null, bd = Infinity;
    for (const d of data.destinations) {
      if (d.key === 'mau' || !d.coordinates || d.coordinates.length < 2) continue;
      const dd = hav(here[1], here[0], d.dest[1], d.dest[0]);
      if (dd < bd) { bd = dd; best = d; }
    }
    const why = online ? 'routing unavailable' : 'offline';
    if (best && bd <= 15) {
      return { coords: best.coordinates.slice().reverse(), km: best.km, min: best.min, from: best.name, fromKey: best.key, bundled: true,
        via: viaNames(best.via || []),
        noteInfo: { k: 'savedReturn', name: best.name, key: best.key, online, far: bd > 2 ? Math.round(bd) : 0 } };
    }
    return { coords: [here, MAU], km: dMau, min: 0, from: 'Your location', fromKey: 'me', straight: true,
      noteInfo: { k: 'straightMau', online } };
  }

  async function setTrip(key) {
    const data = await loadTripRoutes();
    const dest = data && data.destinations.find((d) => d.key === key);
    if (!dest) { toast(t('routesUnavailable')); return; }
    trip.dest = dest;
    const seq = ++trip.seq;
    trip.loading = true; renderTripBar();
    const bundled = () => ({ coords: dest.coordinates, km: dest.km, min: dest.min, from: 'Mau', fromKey: 'mau', bundled: true, via: viaNames(dest.via || []) });
    let route = null;
    const online = navigator.onLine;
    if (dest.key === 'mau') {
      route = await mauRoute(data, online);
      if (seq !== trip.seq) return;
    } else {
    if (online) {
      const start = state.me ? [state.me.lon, state.me.lat] : MAU;
      const { r, via } = await osrmRoutePreferVia(start, dest.dest, dest.via || []);
      if (seq !== trip.seq) return;
      if (r) route = { coords: r.geometry.coordinates, km: r.distance / 1000, min: r.duration / 60, from: state.me ? 'Your location' : 'Mau', fromKey: state.me ? 'me' : 'mau', bundled: false, via: viaNames(via) };
    }
    }
    if (!route && dest.key !== 'mau') {
      route = bundled();
      const away = state.me && hav(state.me.lat, state.me.lon, 25.94, 83.56) > 2;
      route.noteInfo = { k: 'savedMau', online, away };
    }
    trip.route = route; trip.loading = false;
    rememberTrip({ key: dest.key, name: dest.name });
    if (!map.getSource('trip')) { renderResume(); return; }
    drawTripRoute();
    refreshMapData();
    fitTripRoute(route);
    setSheet(isWide());
    renderResume();
  }
  function clearTrip() {
    trip.seq++; trip.dest = null; trip.route = null; trip.loading = false;
    drawTripRoute();
    refreshMapData();
    renderResume();
    toast(t('tripCleared'));
  }
  function openTripPicker() {
    if (pick.on) exitPickMode(); else enterPickMode();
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
    map.addSource('trip', { type: 'geojson', data: empty });
    map.addSource('chargers', { type: 'geojson', data: chargerFC() });
    map.addSource('nearest', { type: 'geojson', data: empty });
    map.addSource('me', { type: 'geojson', data: empty });
    map.addSource('me-acc', { type: 'geojson', data: empty });
    map.addLayer({ id: 'trip-route-casing', type: 'line', source: 'trip', layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 9] } });
    map.addLayer({ id: 'trip-route', type: 'line', source: 'trip', layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#2563eb', 'line-opacity': 0.45, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 12, 6] } });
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
      layout: { 'text-field': t('mapNearest'), 'text-font': ['Noto Sans Medium', 'Noto Sans Devanagari Regular v1'], 'text-size': 12, 'text-offset': [0, -1.7], 'text-anchor': 'bottom', 'text-allow-overlap': true },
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
    map.on('moveend', () => { if (pick.on) spreadPickMarkers(); });
    map.on('moveend', () => { if (popup) { popupClearTries = 0; schedulePopupClear(popup, 30); } });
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
    const d = state.me ? (rr ? fmtKm(rr.km) + ' ' + t('byRoad') + (rr.sec != null ? ' · ' + fmtMin(rr.sec) : '') + ' ' + t('straightLineParen', { d: fmtKm(hav(state.me.lat, state.me.lon, c.lat, c.lon)) }) : t('straightFromYou', { d: fmtKm(hav(state.me.lat, state.me.lon, c.lat, c.lon)) })) : '';
    const html = '<div class="pop"><h3>' + esc(c.name) + '</h3>' +
      '<div class="meta"><span class="badge" style="background:' + COLORS[k] + '">' + LABEL[k] + '</span>' + esc(c.operator || '') + '</div>' +
      (specLine(c) ? '<div class="kv">⚡ ' + esc(specLine(c)) + '</div>' : '') +
      (c.type_note ? '<div class="kv muted">' + esc(c.type_note) + '</div>' : '') +
      (c.address ? '<div class="kv">📍 ' + esc(c.address) + '</div>' : (c.city ? '<div class="kv">📍 ' + esc(c.city) + '</div>' : '')) +
      (c.hours ? '<div class="kv">🕒 ' + esc(c.hours) + '</div>' : '') +
      (c.phone ? '<div class="kv">📞 <a href="tel:' + esc(c.phone.replace(/\s/g, '')) + '">' + esc(c.phone) + '</a></div>' : '') +
      (d ? '<div class="kv">↔ ' + d + '</div>' : '') +
      (c.notes ? '<div class="kv muted">' + esc(c.notes.join(' ')) + '</div>' : '') +
      '<div class="src">' + esc(t('source')) + ' ' + c.sources.map((s) => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.name) + '</a>').join(', ') + '</div>' +
      actionsHTML(c) +
      '<div class="pop-row"><button class="btn trip-here" data-trip-here="' + esc(c.id) + '">' + esc(t('tripHere')) + '</button>' +
      '<button class="btn" data-hide="' + esc(c.id) + '">' + esc(t('hideThis')) + '</button></div></div>';
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ offset: 12, maxWidth: '290px' }).setLngLat([c.lon, c.lat]).setHTML(html).addTo(map);
    keepPopupClear(popup); watchPopupSize(popup);
    const b = popup.getElement().querySelector('[data-hide]');
    b.addEventListener('click', () => { setHidden(c.id, true); popup.remove(); toast(t('hiddenRestore')); });
    const th = popup.getElement().querySelector('[data-trip-here]');
    if (th) th.addEventListener('click', () => { popup.remove(); popup = null; exitPickMode(); chooseDestination({ key: 'charger:' + c.id, name: c.name, dest: [c.lon, c.lat] }); });
  }

  // Keep a popup that opens near the top of the screen from sliding under the header, chip row or trip bar.
  function keepPopupClear(pp) {
    if (!pp) return;
    popupClearTries = 0;
    schedulePopupClear(pp);
  }
  let popupClearTries = 0, popupClearTimer = null;
  function schedulePopupClear(pp, delay) {
    clearTimeout(popupClearTimer);
    popupClearTimer = setTimeout(() => adjustPopupClear(pp), delay || 0);
  }
  function adjustPopupClear(pp) {
    const el = pp && pp.getElement && pp.getElement(); if (!el || !el.isConnected) return;
    // a fly-to / fit animation is still moving the popup: check again when it ends
    if (map.isMoving()) { map.once('moveend', () => schedulePopupClear(pp, 30)); return; }
    let limit = 0;
    for (const sel of ['#topbar .iconbtn', '#topbar .pillbtn', '#filters', '#tripbar', '#trip-pick', '#legend-intro', '#toast']) {
      document.querySelectorAll(sel).forEach((c) => { if (c.hidden) return; const r = c.getBoundingClientRect(); if (r.height && getComputedStyle(c).display !== 'none') limit = Math.max(limit, r.bottom); });
    }
    limit += 8;
    const r = el.getBoundingClientRect();
    if (r.top < limit && popupClearTries < 4) {
      popupClearTries++;
      map.panBy([0, r.top - limit], { duration: 300 });
      map.once('moveend', () => schedulePopupClear(pp, 30));
    }
  }
  // popup size can change after it opens (fonts, images, language): re-check
  function watchPopupSize(pp) {
    const el = pp.getElement && pp.getElement();
    if (!el || !window.ResizeObserver) return;
    const ro = new ResizeObserver(() => { popupClearTries = 0; schedulePopupClear(pp, 30); });
    ro.observe(el);
    pp.on('close', () => ro.disconnect());
  }

  // ---------- sheet (nearby list) collapse / expand ----------
  const isCollapsed = () => $('#sheet').classList.contains('collapsed');
  function setSheet(expanded) {
    const s = $('#sheet');
    s.classList.toggle('collapsed', !expanded);
    document.body.classList.toggle('sheet-open', expanded && !isWide());
    $('#sheet-toggle').setAttribute('aria-expanded', String(expanded));
    $('#sheet-toggle').textContent = expanded ? t('hideDown') : t('listUp');
    $('#sheet-handle').setAttribute('aria-expanded', String(expanded));
    const pm = $('#peek-main'); if (pm) pm.setAttribute('aria-expanded', String(expanded));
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
    const chrome = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chrome-b')) || 60;
    if (isWide()) return { top: chrome + 20 + e, bottom: 60 + e, left: (document.body.classList.contains('panel-folded') ? 80 : 420) + e, right: 80 + e };
    return { top: chrome + 16 + e, bottom: sheetHeight() + 30 + e, left: 44 + e, right: 92 + e };
  }

  // ---------- nearest + list ----------
  function refreshMapData() {
    if (map.getSource('chargers')) map.getSource('chargers').setData(chargerFC());
    computeNearest();
    renderNearby();
    scheduleRoad();
    $('#count-label').textContent = trip.dest ? t('countTrip', { n: visible().length, name: destName(trip.dest) }) : t('countShown', { n: visible().length, total: state.chargers.length });
    if (trip.dest) { trip._n = visible().length; renderTripBar(); } else renderTripBar();
    renderOpChips();
    renderPeek();
    renderFiltersBadge();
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
  const fmtMin = (sec) => { if (sec == null) return ''; const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? m + ' ' + t('min') : Math.floor(m / 60) + ' ' + t('h') + ' ' + (m % 60) + ' ' + t('min'); };
  function renderTripList() {
    const cor = tripCorridor() || [];
    const card = $('#nearest-card');
    // NEAREST card keeps showing the nearest charger to you (if located); otherwise a trip summary
    if (!(state.me && state.nearest)) {
      delete card.dataset.id;
      card.innerHTML = '<span class="tag trip">' + esc(t('tripTag')) + '</span><div class="nm">' + esc(trip.route ? fromName(trip.route) + ' → ' + destName(trip.dest) : destName(trip.dest)) + '</div>' +
        '<div class="muted small">' + esc(t('chargersWithinRoute', { n: cor.length, km: trip.buffer })) + '</div>';
    }
    $('#nearby-head').textContent = cor.length ? t('tripListHead')
      : (trip.loading ? t('gettingRoute') : t('noChargersRoute', { km: trip.buffer }));
    $('#nearby-list').innerHTML = cor.map(({ c, along, off }) =>
      '<li data-id="' + esc(c.id) + '"><span class="dot" style="background:' + COLORS[kind(c)] + '"></span><div class="txt"><div class="nm">' + esc(c.name) + '</div>' +
      '<div class="sub">' + esc([c.operator, specLine(c), c.city].filter(Boolean).join(' · ')) + '</div></div><span class="km">' +
      Math.round(along) + ' ' + esc(t('km')) + '<small>' + (off < 1 ? off.toFixed(1) : Math.round(off)) + ' ' + esc(t('off')) + '</small></span></li>').join('');
  }

  function renderNearby() {
    renderPeek();
    if (trip.dest && $('#nearby-list')) { renderTripList(); return; }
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
        ? '<span class="dist">' + esc(t('byRoadMin', { d: fmtKm(state.nearest.road.km), t: fmtMin(state.nearest.road.sec) })) + '</span>'
        : '<span class="dist">~' + fmtKm(state.nearest.d) + ' ' + dir + '</span>';
      const sub = state.nearest.road
        ? t('straight', { d: fmtKm(state.nearest.straight) }) + ' · ' + [c.operator, specLine(c)].filter(Boolean).join(' · ')
        : [c.operator, specLine(c)].filter(Boolean).join(' · ') + (state.me ? ' · ' + t('straightLine') + (navigator.onLine ? '' : ' ' + t('offlineParen')) : '');
      card.innerHTML = dist + '<span class="tag">' + esc(t('nearestTag')) + '</span>' +
        '<div class="nm">' + esc(c.name) + '</div><div class="muted small">' + esc(sub) + '</div>' + actionsHTML(c);
    } else {
      delete card.dataset.id;
      card.innerHTML = visible().length ? '<p class="muted" style="margin:0">' + esc(t('tapFind')) + '</p>' : '<p class="muted" style="margin:0">' + esc(t('allHiddenManage')) + '</p>';
    }
    $('#nearby-head').textContent = !list.length ? '' : !state.me ? t('chargersNearCentre')
      : rd ? t('nearbyRoad', { n: Object.keys(rd.byId).length })
      : t('nearbyStraight') + (navigator.onLine ? (roadState.status === 'loading' ? t('gettingRoad') : t('roadUnavailable')) : t('offlineSuffix'));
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
    if (watchId != null) { toast(t('gettingLocation')); return; }
    if (!('geolocation' in navigator)) { toast(t('noLocation')); return; }
    $('#btn-locate').classList.add('active');
    navigator.geolocation.getCurrentPosition(onPos, (e) => {
      $('#btn-locate').classList.remove('active');
      toast(e.code === 1 ? t('locationDenied') : t('locationFailed'));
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
    $('#manage-count').textContent = t('manageCount', { shown: visible().length, hidden: state.chargers.length - visible().length }) + (f.length !== state.chargers.length ? t('match', { n: f.length }) : '');
    $('#manage-list').innerHTML = f.map((c) => {
      const off = state.hidden.has(c.id);
      const opOff = opHidden(c);
      return '<li class="' + (off || opOff ? 'off' : '') + '"><label><input type="checkbox" data-id="' + esc(c.id) + '"' + (off || opOff ? '' : ' checked') + (opOff ? ' disabled' : '') + '>' +
        '<span class="mdot" style="background:' + COLORS[kind(c)] + '"></span><span><div class="nm">' + esc(c.name) + '</div>' +
        '<div class="sub">' + esc([c.operator, specLine(c), c.city || (c.address || '').split(',').slice(-2).join(',')].filter(Boolean).join(' · ') + (opOff ? t('hiddenByOp') : '')) + '</div></span></label></li>';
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
      s.innerHTML = esc(t('mapSaved', { mb: (cachedSize / 1048576).toFixed(0) })) + (outdated ? t('newerMap', { mb: mb.replace(' MB', '') }) : '');
      btn.textContent = t('offlineReady'); btn.classList.add('ready');
      $('#btn-download').textContent = outdated ? t('updateMap', { mb: mb.replace(' MB', '') }) : t('redownload');
      $('#btn-delete').hidden = false;
    } else {
      s.textContent = t('mapNotSaved');
      btn.textContent = t('offlineMapBtn'); btn.classList.remove('ready');
      $('#btn-download').textContent = mb ? t('downloadMapMb', { mb: mb.replace(' MB', '') }) : t('downloadMap');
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
      $('#progress-text').textContent = t('savedMb', { mb: (blob.size / 1048576).toFixed(1) });
      toast(t('mapSavedToast'));
    } catch (e) {
      $('#progress-text').textContent = t('downloadFailed', { err: e.message });
    } finally {
      btn.disabled = false; offlineStatus();
    }
  }
  async function deleteMap() {
    await caches.delete(MAP_CACHE);
    protocol.add(new pmtiles.PMTiles(MAP_URL));
    $('#progress').hidden = true; $('#progress-text').textContent = '';
    offlineStatus(); toast(t('mapDeleted'));
  }



  // ---------- trip picker on the main map, recent trips, resume, "Trip here" ----------
  const RECENT_KEY = 'pev-recent-trips-v1';
  const BUF_KEY = 'pev-trip-buffer-v1';
  const pick = { on: false, markers: [] };
  Object.defineProperty(state, 'picking', { get: () => pick.on });
  function loadRecent() {
    try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.key && x.name) : []; } catch (e) { return []; }
  }
  function saveRecent(list) { try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 3))); } catch (e) {} }
  function rememberTrip(entry) {
    const list = loadRecent().filter((x) => x.key !== entry.key);
    list.unshift(entry);
    saveRecent(list);
  }
  function loadBuffer() { try { const b = +localStorage.getItem(BUF_KEY); return TRIP_BUFFERS.includes(b) ? b : 1; } catch (e) { return 1; } }
  function setBuffer(b) {
    if (!TRIP_BUFFERS.includes(b)) return;
    trip.buffer = b;
    try { localStorage.setItem(BUF_KEY, String(b)); } catch (e) {}
    renderBufferSetting();
    refreshMapData();
  }
  function renderBufferSetting() {
    document.querySelectorAll('#corridor-setting [data-buf]').forEach((b) => { const on = +b.dataset.buf === trip.buffer; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
  }
  const farFromMau = () => !!state.me && hav(state.me.lat, state.me.lon, MAU[1], MAU[0]) > 3;

  function clearPickMarkers() { pick.markers.forEach((m) => m.remove()); pick.markers = []; }
  async function enterPickMode() {
    const data = await loadTripRoutes();
    if (!data) { toast(t('routesUnavailable')); return; }
    setFilters(false);
    if (popup) { popup.remove(); popup = null; }
    pick.on = true;
    // on phones the list sheet would cover the destination pins: fold it to the peek bar
    if (!isWide() && !$('#sheet').classList.contains('collapsed')) { pick.restoreSheet = true; setSheet(false); }
    document.body.classList.add('picking');
    $('#trip-pick').hidden = false;
    renderRecentRow(data);
    clearPickMarkers();
    const bounds = new maplibregl.LngLatBounds();
    for (const d of data.destinations) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'dest-pin' + (d.key === 'mau' ? ' home' : '') + (trip.dest && trip.dest.key === d.key ? ' current' : '');
      el.dataset.key = d.key;
      el.setAttribute('aria-label', t('tripTo', { name: d.key === 'mau' ? t('mauHome') : placeName(d.key, d.name) }));
      // label first (above the dot) so neighbouring pins to the south stay tappable
      el.innerHTML = '<span class="pin-label">' + esc(d.key === 'mau' ? t('mauHome') : placeName(d.key, d.name)) + '</span><span class="pin-dot"><span>' + (d.key === 'mau' ? '⌂' : '') + '</span></span>';
      el.addEventListener('click', (e) => { e.stopPropagation(); chooseDestination({ key: d.key, name: d.name }); });
      pick.markers.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(d.dest).addTo(map));
      bounds.extend(d.dest);
    }
    if (state.me) bounds.extend([state.me.lon, state.me.lat]);
    try { map.fitBounds(bounds, { padding: pickPad(), duration: 600, maxZoom: 11 }); } catch (e) {}
    map.once('moveend', () => spreadPickMarkers());
    setTimeout(() => spreadPickMarkers(), 800);
    layoutTopChrome();
    renderResume();
  }
  function pickPad() {
    const top = ($('#trip-pick').getBoundingClientRect().bottom || 110) + 30;
    if (isWide()) return { top, bottom: 70, left: 90, right: 90 };
    return { top, bottom: sheetHeight() + 50, left: 60, right: 60 };
  }
  // Nudge overlapping destination pins apart (small pixel offsets) so every pin and label stays visible and tappable.
  function spreadPickMarkers() {
    if (!pick.on || !pick.markers.length) return;
    const items = pick.markers.map((m) => {
      m.setOffset([0, 0]);
      const ll = m.getLngLat();
      const p = map.project(ll);
      const el = m.getElement();
      return { m, x: p.x, y: p.y, w: el.offsetWidth, h: el.offsetHeight, ox: 0, oy: 0 };
    });
    // element box: anchor bottom -> box is [x - w/2, y - h, x + w/2, y], plus offset
    const box = (it) => ({ l: it.x + it.ox - it.w / 2, r: it.x + it.ox + it.w / 2, t: it.y + it.oy - it.h, b: it.y + it.oy });
    for (let iter = 0; iter < 60; iter++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const A = box(items[i]), B = box(items[j]);
        const gap = 3;
        if (A.l < B.r + gap && B.l < A.r + gap && A.t < B.b + gap && B.t < A.b + gap) {
          const overlapX = Math.min(A.r, B.r) - Math.max(A.l, B.l) + gap;
          const overlapY = Math.min(A.b, B.b) - Math.max(A.t, B.t) + gap;
          if (overlapX < overlapY) {
            const dir = (items[i].x + items[i].ox) <= (items[j].x + items[j].ox) ? -1 : 1;
            items[i].ox += dir * overlapX / 2; items[j].ox -= dir * overlapX / 2;
          } else {
            const dir = (items[i].y + items[i].oy) <= (items[j].y + items[j].oy) ? -1 : 1;
            items[i].oy += dir * overlapY / 2; items[j].oy -= dir * overlapY / 2;
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
    items.forEach((it) => it.m.setOffset([Math.round(it.ox), Math.round(it.oy)]));
  }

  function exitPickMode() {
    if (!pick.on) return;
    pick.on = false;
    document.body.classList.remove('picking');
    if (pick.restoreSheet) { pick.restoreSheet = false; if (!isWide() && !trip.dest) setSheet(true); }
    $('#trip-pick').hidden = true;
    clearPickMarkers();
    layoutTopChrome();
    renderResume();
  }
  function renderRecentRow(data) {
    const row = $('#trip-recent');
    const names = {};
    (data.destinations || []).forEach((d) => (names[d.key] = d.name));
    const chips = [];
    for (const r of loadRecent()) {
      if (r.key === 'mau' && farFromMau()) continue; // the Mau chip below covers it
      chips.push('<button class="recent-chip" data-recent="' + esc(r.key) + '">' + esc(r.key === 'mau' ? t('mauHome') : (r.key.startsWith('charger:') ? r.name : placeName(r.key, names[r.key] || r.name))) + '</button>');
    }
    if (farFromMau() && !chips.some((c) => c.includes('data-recent="mau"'))) chips.push('<button class="recent-chip home" data-recent="mau">⌂ ' + esc(placeName('mau', 'Mau')) + '</button>');
    row.innerHTML = chips.length ? '<span class="muted small recent-lbl">' + esc(t('recent')) + '</span>' + chips.join('') : '';
    row.hidden = !chips.length;
    row.querySelectorAll('[data-recent]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.recent;
      const r = loadRecent().find((x) => x.key === k);
      if (k.startsWith('charger:') && r) chooseDestination(r); else chooseDestination({ key: k, name: names[k] || k });
    }));
  }
  async function chooseDestination(entry) {
    exitPickMode();
    if (entry.key.startsWith('charger:')) await setChargerTrip(entry);
    else await setTrip(entry.key);
  }

  // "Trip here": route to a charger's coordinates. Online: OSRM from your location (or Mau). Offline: straight line with a note.
  async function setChargerTrip(entry) {
    const dest = { key: entry.key, name: entry.name, dest: entry.dest, charger: true };
    trip.dest = dest;
    const seq = ++trip.seq;
    trip.loading = true; renderTripBar();
    const start = state.me ? [state.me.lon, state.me.lat] : MAU;
    const from = state.me ? 'Your location' : 'Mau';
    const fromKey = state.me ? 'me' : 'mau';
    let route = null;
    const online = navigator.onLine;
    if (hav(start[1], start[0], dest.dest[1], dest.dest[0]) <= 0.1) route = { coords: [], km: 0, min: 0, from, fromKey, arrived: true, noteInfo: { k: 'alreadyThere' } };
    if (!route && online) {
      const r = await osrmRoute(start, dest.dest);
      if (seq !== trip.seq) return;
      if (r) route = { coords: r.geometry.coordinates, km: r.distance / 1000, min: r.duration / 60, from, fromKey, bundled: false };
    }
    if (!route) {
      const why = online ? 'routing unavailable' : 'offline';
      route = { coords: [start, dest.dest], km: hav(start[1], start[0], dest.dest[1], dest.dest[0]), min: 0, from, fromKey, straight: true, noteInfo: { k: 'straight', online } };
    }
    trip.route = route; trip.loading = false;
    rememberTrip({ key: dest.key, name: dest.name, dest: dest.dest });
    if (!map.getSource('trip')) return;
    drawTripRoute();
    refreshMapData();
    fitTripRoute(route);
    setSheet(isWide());
    renderResume();
  }
  function fitTripRoute(route) {
    try {
      if (route && route.coords && route.coords.length >= 2) {
        const b = route.coords.reduce((bb, c) => [Math.min(bb[0], c[0]), Math.min(bb[1], c[1]), Math.max(bb[2], c[0]), Math.max(bb[3], c[1])], [Infinity, Infinity, -Infinity, -Infinity]);
        map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: viewPad(20), duration: 600 });
      }
    } catch (e) {}
  }

  // resume bar: last trip, when no trip is active and not picking
  let resumeDismissed = null;
  function renderResume() {
    const bar = $('#resume-bar'); if (!bar) return;
    const last = loadRecent()[0];
    const show = !!last && !trip.dest && !pick.on && resumeDismissed !== last.key + '|' + last.name;
    bar.hidden = !show;
    if (show) $('#resume-go').textContent = t('resumeTripTo', { name: last.key === 'mau' ? t('mauHome') : last.key.startsWith('charger:') ? last.name : placeName(last.key, last.name) });
    document.body.classList.toggle('has-resume', show);
    layoutChrome();
  }

  // ---------- language switching ----------
  const fromName = (r) => r.fromKey === 'me' || r.from === 'Your location' ? t('yourLocation') : placeName(r.fromKey, r.from);
  const destName = (d) => d ? (d.charger || String(d.key).startsWith('charger:') ? d.name : placeName(d.key, d.name)) : '';
  function tripSummary(r) {
    return fromName(r) + ' → ' + destName(trip.dest) + ' · ' + Math.round(r.km) + ' ' + t('km') + (r.min ? ' · ' + fmtMin(r.min * 60) : '') + (r.via ? ' · ' + t('via', { v: I18N.placeText(r.via) }) : '');
  }
  function noteText(r) {
    const n = r.noteInfo; if (!n) return r.note || '';
    const why = t(n.online ? 'whyOnline' : 'whyOffline');
    if (n.k === 'alreadyMau') return t('alreadyMau');
    if (n.k === 'alreadyThere') return t('alreadyThere');
    if (n.k === 'savedReturn') return t('noteSavedReturn', { name: placeName(n.key, n.name), why }) + (n.far ? t('noteStartsIn', { name: placeName(n.key, n.name), km: n.far }) : '');
    if (n.k === 'straightMau') return t('noteStraightMau', { why });
    if (n.k === 'savedMau') return t('noteSavedMau', { why }) + (n.away ? t('noteStartsMau') : '');
    if (n.k === 'straight') return t('noteStraight', { why });
    return '';
  }
  function applyStaticLang() {
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.setAttribute('title', t(el.dataset.i18nTitle)); });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.setAttribute('placeholder', t(el.dataset.i18nPh)); });
  }
  function renderLangSetting() {
    document.querySelectorAll('#lang-setting [data-lang]').forEach((b) => { const on = b.dataset.lang === I18N.lang; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
  }
  function setLang(l) {
    if (l === I18N.lang) return;
    I18N.set(l, true);
    applyStaticLang();
    renderLangSetting();
    setSheet(!isCollapsed());
    setFullscreenLabels();
    setFold(document.body.classList.contains('panel-folded'), false);
    renderHighwayChip();
    if (!state.chargers.length) return;
    refreshMapData();
    renderManage();
    offlineStatus();
    renderResume();
    if (state.versionLoaded) showVersion();
    const li = $('#legend-intro'); if (li && !li.hidden) li.innerHTML = $('#legend').innerHTML;
    if (pick.on) { loadTripRoutes().then((d) => { if (d && pick.on) { renderRecentRow(d); relabelPins(d); } }); }
    if (map.getLayer('nearest-label')) map.setLayoutProperty('nearest-label', 'text-field', t('mapNearest'));
    if (popup) { popup.remove(); popup = null; } // reopened in the new language on the next tap
    layoutTopChrome();
  }
  function setFullscreenLabels() {
    const on = document.body.classList.contains('fs');
    const b = $('#btn-full');
    b.setAttribute('aria-label', t(on ? 'exitFullScreen' : 'fullScreen'));
    b.title = t(on ? 'exitFullScreen' : 'fullScreen');
  }
  function relabelPins(data) {
    const byKey = {};
    data.destinations.forEach((d) => (byKey[d.key] = d));
    pick.markers.forEach((m) => {
      const el = m.getElement(), d = byKey[el.dataset.key]; if (!d) return;
      el.setAttribute('aria-label', t('tripTo', { name: d.key === 'mau' ? t('mauHome') : placeName(d.key, d.name) }));
      const lab = el.querySelector('.pin-label'); if (lab) lab.textContent = d.key === 'mau' ? t('mauHome') : placeName(d.key, d.name);
    });
    setTimeout(() => spreadPickMarkers(), 50);
  }

  // ---------- max-map UI: peek bar, Filters menu, full-screen map, legend intro, desktop panel fold ----------
  function renderPeek() {
    const txt = $('#peek-text'), acts = $('#peek-acts');
    if (!txt) return;
    let html = '', a = '';
    if (trip.dest) {
      const r = trip.route;
      const sum = trip.loading ? t('gettingRoute') : !r ? t('routeUnavailable') : r.arrived ? (r.noteInfo ? noteText(r) : t('alreadyMau')) : tripSummary(r);
      html = '<span class="pk trip">' + esc(t('peekTrip')) + '</span><b>' + esc(sum) + '</b> · ' + esc(t('chargersN', { n: trip._n || 0 }));
    } else if (state.nearest) {
      const c = state.byId[state.nearest.id];
      const d = state.nearest.road ? fmtKm(state.nearest.road.km) + (state.nearest.road.sec != null ? ' · ' + fmtMin(state.nearest.road.sec) : '')
        : '~' + fmtKm(state.nearest.d);
      html = '<span class="pk">' + esc(t('peekNearest')) + '</span><b>' + esc(c.name) + '</b> · ' + esc(d);
      a = '<div class="acts" data-id="' + esc(c.id) + '"><a class="act dir" href="' + esc(directionsUrl(c)) + '" target="_blank" rel="noopener" data-act="directions">' + esc(t('directions')) + '</a></div>';
    } else {
      html = visible().length ? esc(t('peekTap')) : esc(t('peekAllHidden'));
    }
    txt.innerHTML = html;
    if (acts.dataset.html !== a) { acts.innerHTML = a; acts.dataset.html = a; }
  }

  function setFilters(open) {
    const f = $('#filters'); if (!f) return;
    f.hidden = !open;
    $('#btn-filters').setAttribute('aria-expanded', String(open));
  }
  function renderFiltersBadge() {
    const b = $('#filters-badge'); if (!b) return;
    const n = state.hiddenOps.size; // Highways moved to settings: not a filter
    b.hidden = n === 0;
    b.textContent = String(n);
    $('#btn-filters').setAttribute('aria-label', n ? t('filtersN', { n }) : t('filters'));
  }

  // full-screen map (not remembered across reloads)
  function setFullscreen(on) {
    document.body.classList.toggle('fs', on);
    const b = $('#btn-full');
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', t(on ? 'exitFullScreen' : 'fullScreen'));
    b.title = t(on ? 'exitFullScreen' : 'fullScreen');
    b.textContent = on ? '✕' : '⛶';
    if (on) setFilters(false);
    const real = !IS_IOS && document.fullscreenEnabled && document.documentElement.requestFullscreen;
    if (real) {
      if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
    layoutTopChrome();
    setTimeout(() => { try { map.resize(); } catch (e) {} }, 50);
  }

  // legend: in the settings panel; shown briefly on the map only on the very first launch
  const LEGEND_KEY = 'pev-legend-seen-v1';
  function legendIntro() {
    let seen = true;
    try { seen = localStorage.getItem(LEGEND_KEY) === '1'; } catch (e) {}
    if (seen) return;
    try { localStorage.setItem(LEGEND_KEY, '1'); } catch (e) {}
    const el = $('#legend-intro');
    el.innerHTML = $('#legend').innerHTML;
    el.hidden = false;
    setTimeout(() => el.classList.add('fade'), 5000);
    setTimeout(() => { el.hidden = true; }, 5700);
  }

  // desktop side panel fold, remembered
  const FOLD_KEY = 'pev-panel-folded-v1';
  function setFold(folded, save) {
    document.body.classList.toggle('panel-folded', folded);
    const b = $('#panel-fold');
    b.textContent = folded ? '▶' : '◀';
    b.setAttribute('aria-expanded', String(!folded));
    b.setAttribute('aria-label', t(folded ? 'unfoldPanel' : 'foldPanel'));
    if (save) { try { localStorage.setItem(FOLD_KEY, folded ? '1' : '0'); } catch (e) {} }
    layoutChrome();
  }

  // ---------- UI wiring ----------
  function wire() {
    $('#btn-locate').addEventListener('click', locate);
    document.querySelectorAll('#lang-setting [data-lang]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
    applyStaticLang();
    renderLangSetting();
    document.querySelectorAll('[data-op]').forEach((b) => b.addEventListener('click', () => toggleOp(b.dataset.op)));
    $('#chip-highways').addEventListener('click', toggleHighways);
    $('#chip-trip').addEventListener('click', openTripPicker);
    $('#trip-pick-close').addEventListener('click', exitPickMode);
    $('#resume-go').addEventListener('click', () => { const last = loadRecent()[0]; if (last) chooseDestination(last); });
    $('#resume-dismiss').addEventListener('click', () => { const last = loadRecent()[0]; if (last) resumeDismissed = last.key + '|' + last.name; renderResume(); });
    document.querySelectorAll('#corridor-setting [data-buf]').forEach((b) => b.addEventListener('click', () => setBuffer(+b.dataset.buf)));
    $('#tripbar-clear').addEventListener('click', clearTrip);
    $('#tripbar-change').addEventListener('click', openTripPicker);
    $('#btn-manage').addEventListener('click', () => { setFilters(false); $('#manage').hidden = false; renderManage(); });
    $('#btn-filters').addEventListener('click', (e) => { e.stopPropagation(); setFilters($('#filters').hidden); });
    $('#filters-close').addEventListener('click', () => setFilters(false));
    document.addEventListener('click', (e) => { const f = $('#filters'); if (!f.hidden && !e.target.closest('#filters') && !e.target.closest('#btn-filters')) setFilters(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#filters').hidden) setFilters(false); });
    $('#peek-main').addEventListener('click', () => setSheet(true));
    $('#btn-full').addEventListener('click', () => setFullscreen(!document.body.classList.contains('fs')));
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('fs') && !IS_IOS) setFullscreen(false); });
    $('#panel-fold').addEventListener('click', () => setFold(!document.body.classList.contains('panel-folded'), true));
    try { setFold(localStorage.getItem(FOLD_KEY) === '1', false); } catch (e) { setFold(false, false); }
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
    $('#nearest-card').addEventListener('click', (e) => { if (e.target.closest('.acts')) return; const id = $('#nearest-card').dataset.id; if (id) { setSheet(false); openCharger(id, true); } });
    document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('.acts a'); if (a) e.stopPropagation(); });
    $('#btn-list').addEventListener('click', () => {
      if (!state.me && watchId == null) { pendingList = true; locate(); return; }
      setSheet(true);
    });
    if (window.ResizeObserver) new ResizeObserver(layoutChrome).observe($('#sheet'));
    if (window.ResizeObserver) { const ro = new ResizeObserver(layoutTopChrome); ro.observe($('#topbar')); ro.observe($('#tripbar')); }
    window.addEventListener('resize', layoutTopChrome);
    layoutTopChrome();
    window.addEventListener('resize', layoutChrome);
    window.addEventListener('orientationchange', () => setTimeout(layoutChrome, 300));
    setSheet(false);
  }

  // Bottom edge of the top chrome (header, chip row, trip bar when shown), used to keep the side panel / sheet below it.
  function layoutTopChrome() {
    let bottom = 0;
    for (const sel of ['#topbar .iconbtn', '#topbar .pillbtn']) {
      document.querySelectorAll(sel).forEach((el) => { const r = el.getBoundingClientRect(); if (r.height && getComputedStyle(el).display !== 'none') bottom = Math.max(bottom, r.bottom); });
    }
    const tb = $('#tripbar');
    if (tb && !tb.hidden) bottom = Math.max(bottom, tb.getBoundingClientRect().bottom);
    const tp = $('#trip-pick');
    if (tp && !tp.hidden) bottom = Math.max(bottom, tp.getBoundingClientRect().bottom);
    if (bottom > 0) document.documentElement.style.setProperty('--chrome-b', Math.round(bottom) + 'px');
    layoutChrome();
  }
  function layoutTripbar() { layoutTopChrome(); }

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
    state.version = v; state.versionLoaded = true;
    el.textContent = t('appVersion', { v: v ? v.version + (v.built ? ' · ' + t('built', { d: v.built }) : '') : t('unknown'), n });
    if (sessionStorage.getItem('pev-sw-updated')) { sessionStorage.removeItem('pev-sw-updated'); toast(t('updated')); }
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
    state.highwaysOn = loadHighways();
    renderHighwayChip();
    addLayers();
    addHighlightRoads();
    trip.buffer = loadBuffer();
    renderBufferSetting();
    loadTripRoutes().then(() => renderResume());
    refreshMapData();
    offlineStatus();
    legendIntro();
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
  main().catch((e) => { console.error(e); toast(t('failedStart', { err: e.message }), 8000); });
})();
