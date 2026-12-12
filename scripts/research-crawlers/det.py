import re,json,html
from concurrent.futures import ThreadPoolExecutor
import urllib.request
def get(u):
    for _ in range(3):
        try:
            r=urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'})
            return urllib.request.urlopen(r,timeout=30).read().decode('utf8','ignore')
        except Exception as e: pass
    return ''
rows=json.load(open('dc_rows.json'))
def one(r):
    h=get('https://evgoo.io'+r['url'])
    t=re.sub(r'<script[^>]*>.*?</script>','',h,flags=re.S)
    t=re.sub(r'<style.*?</style>','',t,flags=re.S)
    t=re.sub(r'<[^>]+>','\n',t); t=html.unescape(re.sub(r'\n\s*\n+','\n',t))
    L=[x.strip() for x in t.split('\n') if x.strip()]
    d={}
    def after(k,off=1):
        try: return L[L.index(k)+off]
        except: return None
    d['peak']=after('Peak output'); d['points']=after('Charging points'); d['owner']=after('Ownership')
    d['operator']=after('Operator'); d['address']=after('Address'); d['district']=after('District'); d['state']=after('State')
    # connectors: after 'Type' following 'Connectors'
    try:
        i=L.index('Connectors'); j=L.index('Location')
        seg=L[i+1:j]
        # header: Connector Level kW Qty Type
        seg=seg[5:]
        d['conns']=[seg[k:k+5] for k in range(0,len(seg),5)]
    except Exception as e: d['conns']=None
    d['updated']=[x for x in L if 'Record last updated' in x]
    ld=re.search(r'"latitude":([\d.]+),"longitude":([\d.]+)',h)
    if ld: d['lat'],d['lon']=float(ld.group(1)),float(ld.group(2))
    return {**r,**d}
with ThreadPoolExecutor(8) as ex: res=list(ex.map(one,rows))
json.dump(res,open('dc_det.json','w'),indent=1)
print(len(res))
import collections
for r in res[:6]: print({k:r[k] for k in ['name','peak','points','operator','conns','owner','address']})
