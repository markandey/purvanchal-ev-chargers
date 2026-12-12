import re,json,html,math
from concurrent.futures import ThreadPoolExecutor
import urllib.request
def get(u):
    for _ in range(3):
        try:
            r=urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'})
            return urllib.request.urlopen(r,timeout=30).read().decode('utf8','ignore')
        except Exception as e: pass
    return ''
def hav(a,b,c,d):
    p=math.pi/180
    x=math.sin((c-a)*p/2)**2+math.cos(a*p)*math.cos(c*p)*math.sin((d-b)*p/2)**2
    return 2*6371*math.asin(math.sqrt(x))
U=open('em_sel.txt').read().split()
def one(u):
    h=get(u)
    if not h: return None
    t=re.sub(r'<script[^>]*>.*?</script>','',h,flags=re.S); t=re.sub(r'<style.*?</style>','',t,flags=re.S)
    t=re.sub(r'<[^>]+>','\n',t); t=html.unescape(re.sub(r'\n\s*\n+','\n',t))
    L=[x.strip() for x in t.split('\n') if x.strip()]
    d={'url':u,'L':L}
    m=re.search(r'Lat ([\d.]+), Long ([\d.]+)',t)
    if m: d['lat'],d['lon']=float(m.group(1)),float(m.group(2))
    return d
with ThreadPoolExecutor(8) as ex: R=[r for r in ex.map(one,U) if r]
out=[r for r in R if 'lat' in r and hav(25.94,83.56,r['lat'],r['lon'])<=405]
print(len(R),len(out))
json.dump(out,open('em_raw.json','w'))
