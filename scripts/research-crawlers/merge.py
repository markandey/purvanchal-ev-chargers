import json,re,math,collections
def hav(a,b,c,d):
    p=math.pi/180
    x=math.sin((c-a)*p/2)**2+math.cos(a*p)*math.cos(c*p)*math.sin((d-b)*p/2)**2
    return 2*6371*math.asin(math.sqrt(x))
Z=json.load(open('zv_raw.json'))
zs=[]
for r in Z:
    L=r['L']
    def after(k):
        try: return L[L.index(k)+1]
        except: return None
    d={'src':'zevvy','url':r['url'],'lat':r['lat'],'lon':r['lon']}
    d['title']=L[9] if len(L)>9 else ''
    d['name']=L[8] if len(L)>8 else ''
    try:
        i=L.index('Connectors'); j=L.index('Charge points')
        d['ctypes']=L[i+1:j]
    except: d['ctypes']=[]
    d['points']=after('Charge points'); d['peak']=after('Highest output'); d['network']=after('Network')
    d['city']=after('City')
    try:
        k=L.index('Locality'); d['address']=L[k-1]
    except: d['address']=None
    # connector table rows
    tbl=[]
    if 'Connector' in L and 'Points' in L:
        a=L.index('Points')+1
        while a+3<len(L) and L[a] in ('CCS2','CHAdeMO','Type 2','GB/T','Type 1','CCS1','Bharat','Tesla','NACS'):
            tbl.append(L[a:a+4]); a+=4
    d['tbl']=tbl
    d['district_state']=after('State')
    zs.append(d)
json.dump(zs,open('zv_parsed.json','w'),indent=1)
c=collections.Counter(z['network'] for z in zs); print(c.most_common(30))
c=collections.Counter(z['peak'] for z in zs); print(c.most_common(30))
c=collections.Counter(tuple(z['ctypes']) for z in zs); print(c.most_common(20))
print(zs[5])
