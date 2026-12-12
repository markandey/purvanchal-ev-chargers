import json,re,math,collections
from olc2 import recover
MAU=(25.94,83.56)
def hav(a,b,c,d):
    p=math.pi/180
    x=math.sin((c-a)*p/2)**2+math.cos(a*p)*math.cos(c*p)*math.sin((d-b)*p/2)**2
    return 2*6371*math.asin(math.sqrt(x))
def fam(s):
    s=(s or '').lower()
    for k,v in [('tata','Tata Power'),('bpcl','BPCL'),('bharat petroleum','BPCL'),('bharat petrol','BPCL'),('hpcl','HPCL'),('hindustan petroleum','HPCL'),('hpc ','HPCL'),('hp petrol','HPCL'),('jio','Jio-bp pulse'),('adani','Adani TotalEnergies'),('chargezone','ChargeZone'),('statiq','Statiq'),('iocl','IndianOil'),('indianoil','IndianOil'),('indian oil','IndianOil'),('kia','Kia (dealer)'),('mercedes','Mercedes-Benz (dealer)'),('mahindra','Charge_iN (Mahindra)'),('charge_in','Charge_iN (Mahindra)'),('ather','Ather'),('suzuki','Suzuki'),('glida','GLIDA'),('thunder','Thunder Plus'),('bolt','Bolt.Earth'),('e-charge','E-Charge'),('ntpc','NTPC'),('zeon','Zeon'),('chargemod','ChargeMOD'),('1c','1C Charging'),('ge wattstation','GE WattStation')]:
        if k in s: return v
    return None
recs=[]
# ---- evgoo
E=json.load(open('dc_det.json'))
for r in E:
    conns=r['conns'] or []
    ccs=[c for c in conns if c[4]=='DC' and ('CCS' in c[0] or 'Combo' in c[0])]
    other=[c for c in conns if c[4]=='DC' and c not in ccs]
    kw=max([float(c[2]) for c in ccs],default=None)
    ports=sum(int(c[3]) for c in ccs) if ccs else None
    district=(re.search(r'District=([^,]*)',r['name']) or [None,None])[1]
    nm=r['name']
    # nicer name: strip City=... parts
    short=re.split(r', ?City=',nm)[0].strip(' ,#') if 'City=' in nm else nm
    recs.append(dict(src='E',name=short,op=fam(r['operator']) or r['operator'],lat=r['lat'],lon=r['lon'],kw=kw,ports=ports,
      ccs=bool(ccs),other=[(c[0],c[2]) for c in other],addr=r['address'],url='https://evgoo.io'+r['url'],district=r['district'],state=r['state'],
      ctext=', '.join(sorted(set(c[0] for c in ccs))),upd=r.get('updated')))
# ---- zevvy
Z=json.load(open('zv_parsed.json'))
for z in Z:
    name=z['name'] or ''
    op=fam(name+' '+(z['network'] or ''))
    peak=z['peak'] or ''
    ct=' '.join(z['ctypes'])
    kw=None;ports=None;ccs=False;other=[]
    m=re.match(r'([\d.]+) kW (DC|AC)',peak)
    pk=float(m.group(1)) if m else None; cur=m.group(2) if m else None
    if 'CCS2' in ct:
        dcrows=[t for t in z['tbl'] if t[0]=='CCS2' and t[1]=='DC']
        if dcrows:
            kw=max(float(re.match(r'[\d.]+',t[2]).group(0)) for t in dcrows); ports=sum(int(t[3]) for t in dcrows); ccs=True
        elif cur=='DC': kw=pk; ports=int(z['points']) if z['points'] and z['points'].isdigit() else None; ccs=True
    if not ccs and cur=='DC' and pk: other=[('CHAdeMO' if 'CHAdeMO' in ct else ct, str(pk))]
    if 'CHAdeMO' in ct and ccs: pass
    inactive='No longer active' in (z['network'] or '') or 'No longer active' in z['title']
    # address
    L=[]
    recs.append(dict(src='Z',name=name,op=op or name,lat=z['lat'],lon=z['lon'],kw=kw,ports=ports,ccs=ccs and not inactive,other=other,addr=z['address'],url=z['url'],
       district=z['city'],state=z['district_state'],ctext='CCS2' if ccs else ct,inactive=inactive,title=z['title']))
# ---- emitter
M=json.load(open('em_parsed.json'))
for m in M:
    pk=float(re.match(r'[\d.]+',m['peak']).group(0)) if m['peak'] else None
    if pk is None or pk<20: continue
    ports=int(re.match(r'\d+',m['ports']).group(0)) if m['ports'] and re.match(r'\d+',m['ports']) else None
    hrs=None
    if m['hours']:
        h=m['hours']; days=[h[i+1] for i in range(1,len(h)-1,2) if i+1<len(h)]
        hrs=h
    recs.append(dict(src='M',name=m['name'],op=fam(m['operator']+' '+m['name']) or m['operator'],lat=m['lat'],lon=m['lon'],kw=pk,ports=ports,ccs=True,other=[],addr=(m['address'] or '').replace(', Uttar Pradesh','').strip(),
       url=m['url'],phone=m['phone'],hours=hrs,pricing=m['pricing'],ctext='CCS2'))
for r in recs: r['d']=hav(*MAU,r['lat'],r['lon'])
recs=[r for r in recs if r['d']<=400]
print(len(recs),collections.Counter(r['src'] for r in recs))
json.dump(recs,open('recs.json','w'))
