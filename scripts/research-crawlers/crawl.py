import re,json,math,subprocess,sys
from concurrent.futures import ThreadPoolExecutor
import urllib.request
def get(u):
    for _ in range(3):
        try:
            r=urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'})
            return urllib.request.urlopen(r,timeout=30).read().decode('utf8','ignore')
        except Exception as e: err=e
    return ''
slugs=open('slugs.txt').read().split()
def hav(a,b,c,d):
    R=6371;p=math.pi/180
    x=math.sin((c-a)*p/2)**2+math.cos(a*p)*math.cos(c*p)*math.sin((d-b)*p/2)**2
    return 2*R*math.asin(math.sqrt(x))
def city(s):
    h=get('https://evgoo.io/charging-stations/'+s)
    rows=[]
    for m in re.finditer(r'<tr class="border-b[^>]*>(.*?)</tr>',h,flags=re.S):
        r=m.group(1)
        a=re.search(r'href="(/charging-stations/[^"]+)">(.*?)</a>',r)
        if not a: continue
        tds=re.findall(r'<td[^>]*>(.*?)</td>',r,flags=re.S)
        tx=[re.sub(r'<[^>]+>','|',t).strip('|') for t in tds]
        u=a.group(1)
        mm=re.search(r'-b(\d+)-(\d+)-(\d+)-(\d+)$',u)
        lat=lon=None
        if mm: lat=float(mm.group(1)+'.'+mm.group(2)); lon=float(mm.group(3)+'.'+mm.group(4))
        rows.append(dict(city=s,url=u,name=a.group(2),tx=tx,lat=lat,lon=lon))
    return s,rows
out={}
with ThreadPoolExecutor(8) as ex:
    for s,rows in ex.map(city,slugs):
        out[s]=rows
allr=[]
for s,rows in out.items(): allr+=rows
print(len(allr))
json.dump(allr,open('allrows.json','w'))
