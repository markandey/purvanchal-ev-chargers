import json,math,re,collections
from build import hav,fam
from olc2 import recover
MAU=(25.94,83.56)
C=json.load(open('clusters.json'))
HUBS={ # name:(lat,lon,state)
'Mau':(25.94,83.56,'UP'),'Ghazipur':(25.58,83.58,'UP'),'Azamgarh':(26.07,83.19,'UP'),'Ballia':(25.76,84.15,'UP'),'Varanasi':(25.32,83.00,'UP'),
'Jaunpur':(25.75,82.68,'UP'),'Gorakhpur':(26.76,83.37,'UP'),'Deoria':(26.50,83.78,'UP'),'Kushinagar':(26.74,83.89,'UP'),'Basti':(26.80,82.73,'UP'),
'Khalilabad (Sant Kabir Nagar)':(26.77,83.07,'UP'),'Ayodhya':(26.80,82.20,'UP'),'Sultanpur':(26.26,82.07,'UP'),'Lucknow':(26.85,80.95,'UP'),
'Prayagraj':(25.43,81.85,'UP'),'Mirzapur':(25.15,82.57,'UP'),'Bhadohi':(25.40,82.57,'UP'),'Chandauli':(25.27,83.27,'UP'),'Robertsganj (Sonbhadra)':(24.69,83.07,'UP'),
'Ambedkar Nagar':(26.43,82.54,'UP'),'Amethi':(26.15,81.81,'UP'),'Pratapgarh':(25.90,81.99,'UP'),'Rae Bareli':(26.23,81.24,'UP'),'Unnao':(26.55,80.49,'UP'),
'Kanpur':(26.45,80.33,'UP'),'Barabanki':(26.92,81.19,'UP'),'Fatehpur':(25.93,80.81,'UP'),'Kaushambi':(25.53,81.38,'UP'),'Maharajganj':(27.14,83.56,'UP'),
'Siddharthnagar':(27.29,83.09,'UP'),'Gonda':(27.13,81.96,'UP'),'Bahraich':(27.57,81.60,'UP'),'Sitapur':(27.57,80.68,'UP'),'Hardoi':(27.40,80.13,'UP'),
'Buxar':(25.57,83.98,'BR'),'Arrah':(25.56,84.66,'BR'),'Sasaram':(24.95,84.03,'BR'),'Bhabua':(25.05,83.61,'BR'),'Patna':(25.60,85.14,'BR'),
'Gopalganj':(26.47,84.44,'BR'),'Siwan':(26.22,84.36,'BR'),'Motihari':(26.65,84.92,'BR'),'Chhapra':(25.78,84.74,'BR'),'Hajipur':(25.69,85.21,'BR'),
'Aurangabad (Bihar)':(24.75,84.37,'BR'),'Gaya':(24.80,85.00,'BR'),'Muzaffarpur':(26.12,85.39,'BR'),'Begusarai':(25.42,86.13,'BR'),'Bihta/Danapur':(25.57,84.87,'BR'),
'Bettiah':(26.80,84.50,'BR'),'Bhagalpur':(25.24,86.97,'BR'),'Purnia':(25.78,87.47,'BR'),'Araria':(26.13,87.47,'BR'),'Darbhanga':(26.15,85.90,'BR'),'Nalanda/Bihar Sharif':(25.20,85.52,'BR'),
'Ranchi':(23.34,85.31,'JH'),'Dhanbad':(23.80,86.43,'JH'),'Hazaribagh':(23.99,85.36,'JH'),'Daltonganj':(24.04,84.07,'JH'),'Garhwa':(24.16,83.80,'JH'),'Jamtara':(23.96,86.80,'JH'),'Giridih':(24.19,86.30,'JH'),'Bokaro':(23.67,86.15,'JH'),
'Rewa':(24.53,81.30,'MP'),'Satna':(24.60,80.83,'MP'),'Sidhi':(24.40,81.88,'MP'),'Singrauli':(24.20,82.67,'MP'),'Chhatarpur':(24.92,79.58,'MP'),'Panna':(24.72,80.19,'MP'),
'Ambikapur':(23.12,83.20,'CG'),'Surajpur':(23.22,82.87,'CG'),'Jhansi':(25.45,78.57,'UP'),'Etawah':(26.78,79.02,'UP'),'Kannauj':(27.05,79.92,'UP'),'Banda':(25.48,80.34,'UP'),
}
def hub(lat,lon):
    best=min(HUBS.items(),key=lambda kv:hav(lat,lon,kv[1][0],kv[1][1]))
    return best[0],best[1][2],hav(lat,lon,best[1][0],best[1][1])
def tc(s):
    if s and s.upper()==s and len(s)>6: return s.title()
    return s
rows=[]
for c in C:
    srcs={x['src']:x for x in c}
    allr=c
    kws=[(x['src'],x['kw']) for x in allr if x['kw']]
    ccsany=any(x['ccs'] for x in allr)
    inactive=any(x.get('inactive') for x in allr)
    lat=sum(x['lat'] for x in allr if x['src']!='E')/max(1,len([x for x in allr if x['src']!='E'])) if any(x['src']!='E' for x in allr) else allr[0]['lat']
    lon=sum(x['lon'] for x in allr if x['src']!='E')/max(1,len([x for x in allr if x['src']!='E'])) if any(x['src']!='E' for x in allr) else allr[0]['lon']
    # operator
    ops=[x['op'] for x in allr if fam(x['op'])]
    op=collections.Counter(ops).most_common(1)[0][0] if ops else allr[0]['op']
    # name
    z=srcs.get('Z'); m=srcs.get('M'); e=srcs.get('E')
    if z: name=z['name']; 
    elif m: name=m['name']
    else: name=tc(e['name'])
    name=re.sub(r'\s+',' ',name)[:70]
    # address
    addr=None
    if z and z.get('addr'): addr=z['addr']
    elif m and m.get('addr'): addr=m['addr']
    elif e: addr=tc(e['name'])
    h,st,dh=hub(lat,lon)
    # kW
    kw=max([k for _,k in kws],default=None)
    kwn=''
    if len(set(k for _,k in kws))>1:
        nm={'E':'evgoo/BEE registry','Z':'Zevvy','M':'Emitter'}
        kwn='Sources differ: '+'; '.join(f"{nm[s]} {k:g} kW" for s,k in kws)
    # ports
    pl=[(x['src'],x['ports']) for x in allr if x.get('ports')]
    ports=max([p for _,p in pl],default=None)
    other=[o for x in allr for o in (x.get('other') or [])]
    # hours
    hours=''
    if m and m.get('hours'):
        hh=m['hours']; vals=[hh[i+1] for i in range(1,len(hh)-1,2)]
        hours='24x7' if vals and all(v=='24x7' for v in vals) else ', '.join(f"{hh[i]} {hh[i+1]}" for i in range(1,len(hh)-1,2))
    phone=(m or {}).get('phone') or ''
    srclist=[]
    if e: srclist.append(['BEE registry via evgoo',e['url']])
    if z: srclist.append(['Zevvy',z['url']])
    if m: srclist.append(['Emitter',m['url']])
    # class
    if inactive and not any(x['ccs'] for x in allr if not x.get('inactive')): cls='no'
    elif ccsany and kw and kw>=30: cls='ok'
    elif ccsany and kw and kw>=20: cls='low'
    elif ccsany: cls='unk'
    else: cls='no'
    notes=[]
    if inactive: notes.append('Zevvy marks this network as no longer active.')
    if cls=='no' and other: notes.append('Not CCS2: '+', '.join(f"{a} {b} kW" for a,b in other))
    imprecise = e and not z and not m and (round(e['lat'],2)==e['lat'] or round(e['lon'],2)==e['lon'])
    if imprecise: notes.append('Registry coordinates are rounded; real site may be a few km away.')
    rows.append(dict(name=name,op=op,city=h,st=st,lat=round(lat,5),lon=round(lon,5),d=hav(*MAU,lat,lon),kw=kw,kwn=kwn,ports=ports,
        hours=hours,phone=phone,addr=addr,src=srclist,cls=cls,notes=notes,rating=None,rev=None,ghours='',gphone='',gsrc=''))
rows=[r for r in rows if r['d']<=400]
json.dump(rows,open('rows0.json','w'))
print(len(rows),collections.Counter(r['cls'] for r in rows))
