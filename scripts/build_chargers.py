#!/usr/bin/env python3
"""Merge charger research files into public/data/chargers.json.

Inputs (see README "Updating charger data"):
  research/rows2.json      merged DC-charger records (BEE public-charger registry via evgoo.io, Zevvy, Emitter)
  research/pack.json       final table incl. a few stations verified on Google Maps
  research/em_parsed.json  Emitter station pages (used for AC / <20 kW stations)
  research/osm.json        OpenStreetMap amenity=charging_station from Overpass (scripts/overpass.ql)
Only stations inside BBOX are kept. Nothing is invented: every record keeps its source URL(s).
"""
import json, math, hashlib, re, os, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
R = lambda p: os.path.join(ROOT, 'research', p)
BBOX = (80.6, 24.7, 85.6, 27.5)  # minLon, minLat, maxLon, maxLat

def inb(lat, lon):
    return BBOX[0] <= lon <= BBOX[2] and BBOX[1] <= lat <= BBOX[3]

def hav(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(x))

def fam(s):
    s = (s or '').lower()
    for k, v in [('tata', 'Tata Power'), ('bpcl', 'BPCL'), ('bharat petrol', 'BPCL'), ('hpcl', 'HPCL'), ('hindustan petroleum', 'HPCL'),
                 ('jio', 'Jio-bp pulse'), ('adani', 'Adani TotalEnergies'), ('chargezone', 'ChargeZone'), ('statiq', 'Statiq'),
                 ('iocl', 'IndianOil'), ('indianoil', 'IndianOil'), ('indian oil', 'IndianOil'), ('ather', 'Ather'), ('glida', 'GLIDA'),
                 ('bolt', 'Bolt.Earth'), ('kazam', 'Kazam'), ('ecoplug', 'Ecoplug'), ('thunder', 'Thunder Plus'), ('mahindra', 'Charge_iN (Mahindra)')]:
        if k in s:
            return v
    return None

out = []
def add(rec):
    if not inb(rec['lat'], rec['lon']):
        return
    for o in out:  # de-duplicate: same spot (<120 m) and same operator family
        if hav(o['lat'], o['lon'], rec['lat'], rec['lon']) < 120 and (o['operator'] == rec['operator'] or not rec['operator'] or not o['operator']):
            for s in rec['sources']:
                if s not in o['sources']:
                    o['sources'].append(s)
            for k in ('kw', 'ports', 'address', 'hours', 'phone', 'connectors'):
                if not o.get(k) and rec.get(k):
                    o[k] = rec[k]
            return
    out.append(rec)

# 1) merged DC research table
for r in json.load(open(R('rows2.json'))):
    notes = list(r.get('notes') or [])
    dc = r['cls'] in ('ok', 'low', 'unk')
    add(dict(name=r['name'], operator=r['op'] or '', lat=r['lat'], lon=r['lon'], city=r.get('city') or '', state=r.get('st') or '',
             address=r.get('addr') or '', kw=r.get('kw'), ports=r.get('ports'), connectors='CCS2' if dc else '', current='DC' if dc else '',
             hours=r.get('hours') or r.get('ghours') or '', phone=r.get('phone') or r.get('gphone') or '',
             sources=[{'name': s[0], 'url': s[1]} for s in r['src']], notes=notes,
             inactive=any('no longer active' in n.lower() for n in notes)))
# 2) Google-Maps-verified rows from the final table
for p in json.load(open(R('pack.json'))):
    if p[11] == 'Google Maps':
        add(dict(name=p[0], operator=p[1], lat=p[3], lon=p[4], city=p[2], state='', address='', kw=p[7], ports=p[8], connectors='', current='',
                 hours=p[9] or '', phone=p[10] or '', sources=[{'name': 'Google Maps listing', 'url': p[12]}], notes=[p[16]] if p[16] else [], inactive=False))
# 3) Emitter stations (adds AC / low-power ones not already present)
for m in json.load(open(R('em_parsed.json'))):
    pk = re.match(r'[\d.]+', m.get('peak') or '')
    ports = re.match(r'\d+', m.get('ports') or '')
    h = m.get('hours') or []
    vals = [h[i + 1] for i in range(1, len(h) - 1, 2)]
    add(dict(name=m['name'], operator=fam(m['operator'] + ' ' + m['name']) or m['operator'], lat=m['lat'], lon=m['lon'], city='', state='',
             address=(m.get('address') or ''), kw=float(pk.group(0)) if pk else None, ports=int(ports.group(0)) if ports else None,
             connectors=m.get('conn') or '', current='DC' if 'DC' in (m.get('ctype') or '') else 'AC',
             hours='24x7' if vals and all(v == '24x7' for v in vals) else '', phone=m.get('phone') or '',
             sources=[{'name': 'Emitter', 'url': m['url']}], notes=[], inactive=False))
# 4) OpenStreetMap
for e in json.load(open(R('osm.json')))['elements']:
    t = e['tags']; lat = e.get('lat') or e['center']['lat']; lon = e.get('lon') or e['center']['lon']
    socks = sorted({k.split(':')[1] for k in t if k.startswith('socket:') and k.count(':') == 1})
    kws = [float(re.match(r'[\d.]+', v).group(0)) for k, v in t.items() if k.startswith('socket:') and k.endswith(':output') and re.match(r'[\d.]+', v)]
    op = t.get('operator') or t.get('brand') or t.get('network') or ''
    add(dict(name=t.get('name') or (op + ' charging station' if op else 'EV charging station'), operator=fam(op) or op, lat=lat, lon=lon,
             city=t.get('addr:city', ''), state='', address=', '.join(x for x in [t.get('addr:street'), t.get('addr:city')] if x),
             kw=max(kws) if kws else None, ports=int(t['capacity']) if t.get('capacity', '').isdigit() else None,
             connectors=', '.join(socks), current='', hours=t.get('opening_hours', ''), phone=t.get('phone', ''),
             sources=[{'name': 'OpenStreetMap', 'url': f"https://www.openstreetmap.org/{e['type']}/{e['id']}"}], notes=[], inactive=False))

for o in out:
    o['lat'] = round(o['lat'], 5); o['lon'] = round(o['lon'], 5)
    o['name'] = re.sub(r'\s+', ' ', o['name']).strip(' ,')
    o['id'] = hashlib.sha1(f"{o['lat']:.4f},{o['lon']:.4f},{o['operator']}".encode()).hexdigest()[:10]
    if not o['notes']: del o['notes']
ids = [o['id'] for o in out]; assert len(ids) == len(set(ids)), 'id clash'
out.sort(key=lambda o: (o['lat'], o['lon']))
doc = {'generated': datetime.date.today().isoformat(), 'bbox': BBOX,
       'license_note': 'OpenStreetMap entries (c) OpenStreetMap contributors, ODbL. Other entries list their public source page.',
       'chargers': out}
os.makedirs(os.path.join(ROOT, 'public', 'data'), exist_ok=True)
json.dump(doc, open(os.path.join(ROOT, 'public', 'data', 'chargers.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
import collections
print(len(out), 'chargers')
print(collections.Counter(s['name'] for o in out for s in o['sources']))
print(collections.Counter(o['operator'] for o in out).most_common(12))
print('inactive', sum(o['inactive'] for o in out))
