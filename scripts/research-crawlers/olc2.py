from olc import ALPHA,decode
def encode(lat,lng):
    lat=min(max(lat,-90),90-1e-9)+90; lng=(lng+180)%360
    code='';res=[20,1,0.05,0.0025,0.000125]
    for r in res:
        d=int(lat//r); lat-=d*r; code+=ALPHA[d]
        d=int(lng//r); lng-=d*r; code+=ALPHA[d]
    return code
def recover(short,rlat,rlng):
    before=len(short.split('+')[0]); s=short.replace('+','')
    pre=8-before
    full=(encode(rlat,rlng)[:pre]+s)[:10]
    lat,lng=decode(full)
    step=[20,1,0.05,0.0025][pre//2-1] if pre>=2 else 0.0025
    # shift by cell size to be nearest to reference
    best=(lat,lng)
    for a in (-1,0,1):
        for b in (-1,0,1):
            la,ln=lat+a*step,lng+b*step
            if abs(la-rlat)+abs(ln-rlng)<abs(best[0]-rlat)+abs(best[1]-rlng): best=(la,ln)
    return best
if __name__=='__main__':
    for c,ref in [('XJ9F+F5V',(25.94,83.56)),('354F+JM3',(26.05,83.17)),('8WX9+8V9',(26.1,83.1)),('Q393+464',(25.76,84.15)),('Q564+7V7',(25.76,84.15)),('X9V+QFP',(25.37,82.99))]:
        print(c,recover(c,*ref))
