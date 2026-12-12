#!/usr/bin/env python3
"""Build public/data/highlight-roads.geojson (yellow highlight layer) from research/osm_highlight_raw.json.

Input: raw Overpass JSON from scripts/fetch_highlight_roads.sh (OpenStreetMap data, ODbL).
Output: simplified MultiLineString features, three kinds:
  purvanchal - Purvanchal Expressway (both carriageways)
  nh24       - ways whose ref contains NH 24 (current OSM numbering)
  divided    - other divided / dual-carriageway roads: motorway|trunk|primary with oneway=yes,
               secondary only if oneway + NH/SH ref; connected groups shorter than 2 km are dropped
               (short urban one-way stretches), as are one-way carriageways tagged lanes=1.
Both directions of a divided road are drawn (each carriageway is its own line).
Also writes research/highlight_roads_report.json with lengths per route.
"""
import json, math, re, os
from collections import Counter, defaultdict
from shapely.geometry import LineString, MultiLineString, box
from shapely.ops import linemerge

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'research/osm_highlight_raw.json')
OUT = os.path.join(ROOT, 'public/data/highlight-roads.geojson')
REPORT = os.path.join(ROOT, 'research/highlight_roads_report.json')
BBOX = box(80.6, 24.7, 85.6, 27.5)
MIN_GROUP_KM = 2.0
SIMPLIFY_DEG = 0.00012   # ~13 m

def hav(a, b):
    R = 6371.0088; p = math.pi / 180
    x = math.sin((b[1] - a[1]) * p / 2) ** 2 + math.cos(a[1] * p) * math.cos(b[1] * p) * math.sin((b[0] - a[0]) * p / 2) ** 2
    return 2 * R * math.asin(math.sqrt(x))

def length_km(coords):
    return sum(hav(a, b) for a, b in zip(coords, coords[1:]))

def geom_km(g):
    if g.is_empty: return 0.0
    if g.geom_type == 'LineString': return length_km(list(g.coords))
    if hasattr(g, 'geoms'): return sum(geom_km(p) for p in g.geoms)
    return 0.0

NH24 = re.compile(r'(^|; ?)NH ?-? ?24( *;|$)', re.I)

def kind_of(t):
    hw = t.get('highway', '')
    if 'Purvanchal Expressway' in (t.get('name', '') + ' ' + t.get('name:en', '')):
        return None if hw.endswith('_link') else 'purvanchal'
    if NH24.search(t.get('ref', '')):
        return None if hw.endswith('_link') else 'nh24'
    if hw.endswith('_link'): return None
    return 'divided'

def route_label(t):
    ref = (t.get('ref') or '').replace(' ', '')
    name = t.get('name') or t.get('name:en') or ''
    if ref and name: return f'{ref} ({name})'
    return ref or name or '(unnamed ' + t.get('highway', '') + ')'

def main():
    W = [w for w in json.load(open(SRC))['elements'] if w['type'] == 'way' and len(w.get('geometry', [])) >= 2]
    ways = []
    for w in W:
        k = kind_of(w['tags'])
        if not k: continue
        line = LineString([(p['lon'], p['lat']) for p in w['geometry']]).intersection(BBOX)
        if line.is_empty: continue
        ways.append({'id': w['id'], 'tags': w['tags'], 'kind': k, 'geom': line, 'pts': [(p['lon'], p['lat']) for p in w['geometry']]})

    # connected groups (shared OSM nodes ~ identical coordinates) among the divided candidates
    par = {}
    def f(x):
        while par[x] != x:
            par[x] = par[par[x]]; x = par[x]
        return x
    def u(a, b):
        par.setdefault(a, a); par.setdefault(b, b); par[f(a)] = f(b)
    for i, w in enumerate(ways):
        par.setdefault(('w', i), ('w', i))
        for p in w['pts']: u(('w', i), ('n', round(p[0], 6), round(p[1], 6)))
    groups = defaultdict(list)
    for i in range(len(ways)): groups[f(('w', i))].append(i)

    keep = set(); dropped_short = []; dropped_lane1 = 0
    for g, idx in groups.items():
        km = sum(geom_km(ways[i]['geom']) for i in idx)
        special = any(ways[i]['kind'] != 'divided' for i in idx)
        if km < MIN_GROUP_KM and not special:
            dropped_short.append(km); continue
        for i in idx:
            if ways[i]['kind'] == 'divided' and ways[i]['tags'].get('lanes') == '1':
                dropped_lane1 += 1; continue
            keep.add(i)

    # merge + simplify per (kind, label)
    buckets = defaultdict(list)
    stats = defaultdict(lambda: {'carriageway_km': 0.0, 'ways': 0, 'lanes': Counter(), 'oneway': Counter()})
    for i in sorted(keep):
        w = ways[i]; t = w['tags']
        label = {'purvanchal': 'Purvanchal Expressway', 'nh24': 'NH 24'}.get(w['kind']) or route_label(t)
        parts = [w['geom']] if w['geom'].geom_type == 'LineString' else [p for p in getattr(w['geom'], 'geoms', []) if p.geom_type == 'LineString']
        buckets[(w['kind'], label)].extend(parts)
        s = stats[(w['kind'], label)]
        s['carriageway_km'] += geom_km(w['geom']); s['ways'] += 1
        s['lanes'][t.get('lanes', '(none)')] += 1; s['oneway'][t.get('oneway', '(none)')] += 1

    feats = []; total_pts_before = total_pts_after = 0
    order = {'purvanchal': 0, 'nh24': 1, 'divided': 2}
    for (kind, label), lines in sorted(buckets.items(), key=lambda kv: (order[kv[0][0]], -stats[kv[0]]['carriageway_km'])):
        m = linemerge(MultiLineString(lines)) if len(lines) > 1 else lines[0]
        parts = [m] if m.geom_type == 'LineString' else list(m.geoms)
        coords = []
        for p in parts:
            total_pts_before += len(p.coords)
            s = p.simplify(SIMPLIFY_DEG, preserve_topology=False)
            c = [[round(x, 5), round(y, 5)] for x, y in s.coords]
            dedup = [c[0]] + [q for a, q in zip(c, c[1:]) if q != a]
            if len(dedup) >= 2:
                coords.append(dedup); total_pts_after += len(dedup)
        km = stats[(kind, label)]['carriageway_km']
        feats.append({'type': 'Feature', 'properties': {'kind': kind, 'name': label, 'km': round(km, 1)},
                      'geometry': {'type': 'MultiLineString', 'coordinates': coords}})

    fc = {'type': 'FeatureCollection',
          'attribution': '© OpenStreetMap contributors (ODbL)',
          'features': feats}
    with open(OUT, 'w') as fh:
        json.dump(fc, fh, separators=(',', ':'), ensure_ascii=False)

    rep = {'features': len(feats), 'bytes': os.path.getsize(OUT), 'points_before': total_pts_before, 'points_after': total_pts_after,
           'dropped_short_groups': len(dropped_short), 'dropped_short_km': round(sum(dropped_short), 1), 'dropped_lanes1_ways': dropped_lane1,
           'by_kind': {}, 'routes': []}
    for (kind, label), s in sorted(stats.items(), key=lambda kv: (order[kv[0][0]], -kv[1]['carriageway_km'])):
        rep['routes'].append({'kind': kind, 'name': label, 'carriageway_km': round(s['carriageway_km'], 1), 'ways': s['ways'],
                              'lanes': dict(s['lanes']), 'oneway': dict(s['oneway'])})
        bk = rep['by_kind'].setdefault(kind, {'carriageway_km': 0.0, 'routes': 0})
        bk['carriageway_km'] = round(bk['carriageway_km'] + s['carriageway_km'], 1); bk['routes'] += 1
    json.dump(rep, open(REPORT, 'w'), indent=1, ensure_ascii=False)
    print(json.dumps({k: v for k, v in rep.items() if k != 'routes'}, ensure_ascii=False))
    for r in rep['routes'][:45]: print(r['kind'], r['carriageway_km'], r['name'], r['lanes'])

if __name__ == '__main__':
    main()
