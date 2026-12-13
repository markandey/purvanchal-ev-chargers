#!/usr/bin/env python3
"""Precompute driving routes from Mau (83.56, 25.94) to the Trip destinations with the public OSRM
route API, simplify them, and write public/data/trip-routes.json for offline use.
Route data (c) OpenStreetMap contributors, routing by OSRM. Run at build time only (10 requests)."""
import json, math, os, time, urllib.request
from shapely.geometry import LineString

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public/data/trip-routes.json')
MAU = (83.56, 25.94)
DESTS = [
    ('lucknow', 'Lucknow', 80.9462, 26.8467),
    ('varanasi', 'Varanasi', 82.9739, 25.3176),
    ('prayagraj', 'Prayagraj', 81.8463, 25.4358),
    ('patna', 'Patna', 85.1376, 25.5941),
    ('ayodhya', 'Ayodhya', 82.1998, 26.7922),
    ('azamgarh', 'Azamgarh', 83.1859, 26.0737),
    ('gorakhpur', 'Gorakhpur', 83.3732, 26.7606),
    ('ghazipur', 'Ghazipur', 83.5820, 25.5840),
    ('ballia', 'Ballia', 84.1497, 25.7584),
    ('jaunpur', 'Jaunpur', 82.6837, 25.7464),
    ('varanasi-airport', 'Varanasi Airport', 82.8593, 25.4524),
]

def hav(a, b):
    R = 6371.0088; p = math.pi / 180
    x = math.sin((b[1] - a[1]) * p / 2) ** 2 + math.cos(a[1] * p) * math.cos(b[1] * p) * math.sin((b[0] - a[0]) * p / 2) ** 2
    return 2 * R * math.asin(math.sqrt(x))

routes = []
for key, name, lon, lat in DESTS:
    url = f'https://router.project-osrm.org/route/v1/driving/{MAU[0]},{MAU[1]};{lon},{lat}?overview=full&geometries=geojson'
    req = urllib.request.Request(url, headers={'User-Agent': 'purvanchal-ev-chargers build (github.com/markandey/purvanchal-ev-chargers)'})
    d = json.load(urllib.request.urlopen(req, timeout=30))
    if d.get('code') != 'Ok': raise SystemExit('OSRM failed for ' + name)
    r = d['routes'][0]
    coords = r['geometry']['coordinates']
    simp = LineString(coords).simplify(0.0002, preserve_topology=False)  # ~20 m
    sc = [[round(x, 5), round(y, 5)] for x, y in simp.coords]
    routes.append({'key': key, 'name': name, 'dest': [lon, lat], 'km': round(r['distance'] / 1000, 1), 'min': round(r['duration'] / 60),
                   'coordinates': sc})
    print(name, round(r['distance'] / 1000, 1), 'km', round(r['duration'] / 60), 'min', len(coords), '->', len(sc), 'pts')
    time.sleep(1)

out = {'from': {'name': 'Mau', 'coordinates': list(MAU)}, 'source': 'OSRM route API (router.project-osrm.org), (c) OpenStreetMap contributors',
       'destinations': routes}
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print('wrote', OUT, os.path.getsize(OUT), 'bytes')
