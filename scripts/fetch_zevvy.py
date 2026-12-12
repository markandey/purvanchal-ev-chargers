#!/usr/bin/env python3
"""Collect Zevvy (thezevvy.tech) charging-station pages inside the app bbox.

Why: the earlier research only crawled Zevvy stations whose URL city slug was in a fixed list, so
stations in small towns (e.g. the HPCL station at Kopaganj) were never collected.

Usage: python3 scripts/fetch_zevvy.py [path/to/zevvy_sitemap_urls.txt]
If no URL list is given, the Zevvy sitemap index is downloaded to research/zevvy_all_urls.txt.
Output: research/zevvy_bbox.json  (then run scripts/build_chargers.py)
Be polite: 4 parallel requests.
"""
import re, json, html, sys, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BBOX = (80.6, 24.7, 85.6, 27.5)
UA = {'User-Agent': 'Mozilla/5.0 (purvanchal-ev-chargers data refresh)'}

def get(u):
    for i in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read().decode('utf8', 'ignore')
        except Exception:
            time.sleep(2 * (i + 1))
    return ''

def sitemap():
    urls = []
    idx = get('https://thezevvy.tech/sitemap.xml')
    maps = re.findall(r'<loc>(.*?)</loc>', idx) or ['https://thezevvy.tech/sitemap.xml']
    for m in maps:
        body = get(m) if m.endswith('.xml') else ''
        urls += [u for u in re.findall(r'<loc>(.*?)</loc>', body) if '/ev-charging-station/' in u and u.count('/') >= 6]
    return sorted(set(urls))

def one(u):
    h = get(u)
    if not h:
        return None
    t = re.sub(r'<script[^>]*>.*?<\/script>', '', h, flags=re.S)
    t = re.sub(r'<style.*?</style>', '', t, flags=re.S)
    t = re.sub(r'<[^>]+>', '\n', t)
    t = html.unescape(re.sub(r'\n\s*\n+', '\n', t))
    L = [x.strip() for x in t.split('\n') if x.strip()]
    m = re.search(r'"latitude":\s*([\d.]+),\s*"longitude":\s*([\d.]+)', h) or re.search(r'Coordinates\s*\n?\s*([\d.]+), ([\d.]+)', t)
    if not m:
        return {'url': u, 'nocoord': True}
    return {'url': u, 'lat': float(m.group(1)), 'lon': float(m.group(2)), 'L': L[:160]}

if __name__ == '__main__':
    if len(sys.argv) > 1:
        urls = [u for u in open(sys.argv[1]).read().split() if '/ev-charging-station/' in u and u.count('/') >= 6]
    else:
        urls = sitemap()
        open(os.path.join(ROOT, 'research', 'zevvy_all_urls.txt'), 'w').write('\n'.join(urls))
    print(len(urls), 'station urls')
    with ThreadPoolExecutor(4) as ex:
        R = [r for r in ex.map(one, urls) if r]
    out = [r for r in R if 'lat' in r and BBOX[0] <= r['lon'] <= BBOX[2] and BBOX[1] <= r['lat'] <= BBOX[3]]
    json.dump(out, open(os.path.join(ROOT, 'research', 'zevvy_bbox.json'), 'w'), ensure_ascii=False)
    print(len(R), 'fetched,', len(out), 'in bbox')
