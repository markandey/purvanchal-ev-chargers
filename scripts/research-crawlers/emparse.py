import json,re
R=json.load(open('em_raw.json'))
out=[]
for r in R:
    L=r['L']
    try: i=L.index('All Stations')
    except: continue
    d={'src':'emitter','url':r['url'],'lat':r['lat'],'lon':r['lon']}
    d['name']=L[i+1]; d['operator']=L[i+2]
    def after(k,start=0):
        try: return L[L.index(k,start)+1]
        except: return None
    d['review_line']=L[i+3:i+6]
    d['ctype']=after('Charger Type'); d['peak']=after('Max Power'); d['conn']=after('Connectors'); d['ports']=after('Charging Ports')
    ov=[x for x in L if x.startswith('Check ')]
    d['overview']=ov[0] if ov else None
    try:
        k=L.index('Location'); d['address']=L[k+1]
    except: d['address']=None
    try:
        k=L.index('Contact Details'); d['phone']=next((x for x in L[k:k+8] if re.match(r'^[\d\s+-]{8,}$',x)),None)
    except: d['phone']=None
    try:
        k=L.index('Pricing'); d['pricing']=L[k+1]
    except: d['pricing']=None
    try:
        k=L.index('Operating Hours'); seg=L[k+1:k+17]; d['hours']=seg
    except: d['hours']=None
    try:
        k=L.index('Reviews Summary'); d['revsum']=L[k+1:k+4]
    except: d['revsum']=None
    out.append(d)
json.dump(out,open('em_parsed.json','w'),indent=1)
import collections
print(len(out))
print(collections.Counter(d['operator'] for d in out).most_common(20))
print(collections.Counter(d['ctype'] for d in out).most_common(10))
print(collections.Counter(d['pricing'] for d in out).most_common(10))
print(collections.Counter(tuple(d['review_line']) for d in out).most_common(6))
print(collections.Counter(d['peak'] for d in out).most_common(12))
print(collections.Counter(d['conn'] for d in out).most_common(12))
