#!/usr/bin/env python3
"""Merge charger research files into public/data/chargers.json.

Inputs (see README "Updating charger data"):
  research/rows2.json      merged DC-charger records (BEE public-charger registry via evgoo.io, Zevvy, Emitter)
  research/pack.json       final table incl. a few stations verified on Google Maps
  research/em_parsed.json  Emitter station pages (used for AC / <20 kW stations)
  research/osm.json        OpenStreetMap amenity=charging_station from Overpass (scripts/overpass.ql)
Only stations inside BBOX are kept. Nothing is invented: every record keeps its source URL(s).
"""
import html, json, math, hashlib, re, os, datetime, collections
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
                 ('iocl', 'IndianOil'), ('indianoil', 'IndianOil'), ('indian oil', 'IndianOil'), ('hpecharge', 'HPCL'), ('hp e-charge', 'HPCL'),
                 ('e drive', 'BPCL'), ('edrive', 'BPCL'), ('e-drive', 'BPCL'), ('mercedes', 'Mercedes-Benz (dealer)'), ('kia', 'Kia (dealer)'), ('ather', 'Ather'), ('glida', 'GLIDA'),
                 ('bolt', 'Bolt.Earth'), ('kazam', 'Kazam'), ('ecoplug', 'Ecoplug'), ('thunder', 'Thunder Plus'), ('mahindra', 'Charge_iN (Mahindra)')]:
        if k in s:
            return v
    return None

out = []
def add(rec):
    if not inb(rec['lat'], rec['lon']):
        return
    for o in out:  # de-duplicate: same spot (<120 m) and same operator family
        dist = hav(o['lat'], o['lon'], rec['lat'], rec['lon'])
        generic = lambda x: (not x) or x in ('Not stated',) or x.endswith('Charging Station') or x.endswith('EV charging')
        if dist < 5 or (dist < 120 and (o['operator'] == rec['operator'] or generic(rec['operator']) or generic(o['operator']))):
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
# 3b) Zevvy stations in the bbox from the full sitemap crawl (scripts/fetch_zevvy.py) - covers towns the
#     earlier city-slug crawl skipped, e.g. the HPCL station at Kopaganj.
def zevvy_rec(r):
    L = r['L']
    def after(k):
        try: return L[L.index(k) + 1]
        except ValueError: return None
    title = L[0] if L else ''
    name = next((x for x in L[3:8] if 'Charging Station' in x or 'Charger' in x), title.split(' | ')[0])
    desc = next((x for x in L if ' is a ' in x and 'charger' in x), '')
    ctypes = []
    if 'Connectors' in L and 'Charge points' in L:
        ctypes = L[L.index('Connectors') + 1:L.index('Charge points')]
    tbl = []
    if 'Connector' in L and 'Points' in L:
        a = L.index('Points') + 1
        while a + 3 < len(L) and L[a] in ('CCS2', 'CHAdeMO', 'Type 2', 'GB/T', 'Type 1', 'CCS1', 'Bharat', 'Tesla', 'NACS', 'Bharat DC-001', 'LEV DC'):
            tbl.append(L[a:a + 4]); a += 4
    if 'Plug' in L and not ctypes:
        ctypes = [L[L.index('Plug') + 1]]
    peak = after('Highest output') or after('Top speed') or ''
    m = re.match(r'([\d.]+) kW (DC|AC)', peak)
    kw = float(m.group(1)) if m else None
    cur = m.group(2) if m else ('DC' if ' is a DC charger' in desc else 'AC' if ' is a AC charger' in desc else '')
    if kw is None:
        m2 = re.search(r'up to ([\d.]+) kW', desc)
        if m2: kw = float(m2.group(1))
    ctypes_s = ' '.join(ctypes) + ' ' + ' '.join(t[0] for t in tbl) + ' ' + desc
    conn = ', '.join(sorted({c for c in ('CCS2', 'CCS1', 'CHAdeMO', 'GB/T') if c in ctypes_s}))
    notes = []
    if not conn:
        others = [c for c in ('Bharat DC-001', 'LEV DC', 'Type 2', 'Type 7') if c in ctypes_s]
        if others: notes.append('Not CCS2: ' + ', '.join(others) + (f' {kw} kW' if kw else ''))
    dcrows = [t for t in tbl if t[1] == 'DC' and t[3].isdigit()]
    ports = sum(int(t[3]) for t in dcrows) if dcrows else (int(after('Charge points')) if (after('Charge points') or '').isdigit() else None)
    network = after('Network') or ''
    inactive = 'No longer active' in network or 'No longer active' in title
    if inactive: notes.append('Zevvy marks this network as no longer active.')
    addr = ''
    if 'Where it is' in ' '.join(L):
        i = next((j for j, x in enumerate(L) if x.startswith('Where it is')), None)
        if i is not None and i + 1 < len(L): addr = L[i + 1]
    op = fam(name + ' ' + title + ' ' + network + ' ' + desc) or ''
    return dict(name=name, operator=op or ('Not stated' if name.lower().startswith('electric vehicle') else name.split(',')[0]), lat=r['lat'], lon=r['lon'], city=after('City') or '', state='',
                address=addr, kw=kw, ports=ports, connectors=conn,
                current='DC' if (cur == 'DC' and conn) else cur, hours='', phone='',
                sources=[{'name': 'Zevvy', 'url': r['url']}], notes=notes, inactive=inactive)

if os.path.exists(R('zevvy_bbox.json')):
    for r in json.load(open(R('zevvy_bbox.json'))):
        if 'lat' in r:
            add(zevvy_rec(r))

# 3c) manual additions verified online (research/manual_additions.json), each with source URL and real coordinates
if os.path.exists(R('manual_additions.json')):
    for m in json.load(open(R('manual_additions.json'))):
        add(dict(name=m['name'], operator=m.get('operator', ''), lat=m['lat'], lon=m['lon'], city=m.get('city', ''), state='',
                 address=m.get('address', ''), kw=m.get('kw'), ports=m.get('ports'), connectors=m.get('connectors', ''),
                 current=m.get('current', ''), hours=m.get('hours', ''), phone=m.get('phone', ''),
                 sources=m['sources'], notes=m.get('notes', []), inactive=False))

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

# ---- keep only car DC fast chargers (CCS2, or clearly DC car fast CHAdeMO / GB/T / CCS1 at >= 20 kW)
import os
all_merged = list(out)
TWO_WHEELER_OPS = ('ather', 'suzuki', 'ola ', 'bounce', 'hero electric')
def classify(o):
    text = ' '.join([o.get('name') or '', o.get('operator') or '', o.get('connectors') or '', ' '.join(o.get('notes') or [])]).lower()
    if any(k in text for k in TWO_WHEELER_OPS) or 'motorcycle' in text or 'lev dc' in text or '2-wheeler' in text or 'two wheeler' in text:
        return '2-wheeler'
    if o.get('inactive'):
        return 'reported inactive (connector not listed)'
    if o.get('current') == 'AC':
        return 'slow / AC'
    if o.get('kw') and o['kw'] < 20 and not (o.get('operator') == 'HPCL' and 'ccs2' in (o.get('connectors') or '').lower()):
        return 'slow / AC' if o.get('current') == 'AC' or not o.get('connectors') else 'slow DC (<20 kW)'
    if 'bharat dc' in text or 'bharat ac' in text:
        return 'slow DC (Bharat DC-001, light EV)'
    conn = (o.get('connectors') or '').lower()
    if 'ccs2' in conn or 'ccs 2' in conn or 'combo' in conn or 'ccs1' in text:
        return None
    if any(k in text for k in ('chademo', 'gb/t', 'ccs1')) and (o.get('kw') or 0) >= 20:
        return None
    if o.get('current') == 'AC' or (o.get('kw') and o['kw'] < 20):
        return 'slow / AC'
    if o.get('operator') == 'HPCL' or 'hpcl' in text or 'hindustan petroleum' in text:
        o['type_note'] = 'type not listed (HPCL e-Charge)'
        return None
    return 'connector type not listed'
removed = collections.Counter()
kept = []
for o in out:
    why = classify(o)
    if why: removed[why] += 1
    else: kept.append(o)
out = kept
for o in out:  # normalise kept car-DC-fast records so the app can rely on current/connectors
    if not o.get('connectors'):
        m = re.search(r'Not CCS2: (CCS1|CHAdeMO|GB/T)', ' '.join(o.get('notes') or []))
        if m: o['connectors'] = m.group(1)
    o['current'] = 'DC'
os.makedirs(R('.'), exist_ok=True)
json.dump({'note': 'Full merged list before the car-DC-fast filter; the app ships only chargers kept by scripts/build_chargers.py.', 'chargers': all_merged},
          open(R('chargers_all_merged.json'), 'w'), ensure_ascii=False, indent=1)

for o in out:
    if 'kopaganj' in ' '.join(x['url'] for x in o['sources']) and o['operator'] == 'HPCL':
        o['name'] = 'HP e-Charge Charging Station, Kopaganj'
        o['city'] = 'Kopaganj'
for o in out:
    o['lat'] = round(o['lat'], 5); o['lon'] = round(o['lon'], 5)
    o['name'] = html.unescape(re.sub(r'\s+', ' ', o['name'])).strip(' ,')
    o['address'] = html.unescape(o.get('address') or '')
    # a few BEE/evgoo records have an empty name or a garbled (mis-encoded) name; label them by operator + district from the source
    garbled = lambda t: any(ord(ch) < 32 or (0x80 <= ord(ch) < 0x250 and not ('\u0900' <= ch <= '\u097f')) for ch in t)
    if not o['name'] or garbled(o['name']):
        url = o['sources'][0]['url'] if o['sources'] else ''
        m = re.search(r'evgoo\.io/charging-stations/([^/]+)/', url)
        place = (m.group(1).replace('-', ' ').title() if m else '') or o.get('city') or ''
        op = o['operator'] if o['operator'] and o['operator'] != 'Not stated' else 'EV'
        o['name'] = (op + ' Charging Station' + (', ' + place if place else '')).strip()
        if garbled(o['address']): o['address'] = ''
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
