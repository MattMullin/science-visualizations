"""Decode shared boundaries, clip USDM maps and compute D2+ by equal-area overlay."""
from downloads import dates,Path,json
import sys,zipfile
sys.path.insert(0,"cache/deps")
import shapefile, shapely as sh
from shapely.geometry import shape,mapping,GeometryCollection
from shapely.ops import transform
import pyproj
to_area=pyproj.Transformer.from_crs(4326,5070,always_xy=True).transform
def write(key,data):
    Path("data/"+key+".json").write_text(json.dumps(data,separators=(',',':'),allow_nan=False))
atlas=json.loads(Path("cache/us.json").read_text())
sx,sy=atlas['transform']['scale']
tx,ty=atlas['transform']['translate']
def points(arc):
    x=y=0
    for dx,dy in arc:
        x+=dx
        y+=dy
        yield round(tx+sx*x,6),round(ty+sy*y,6)
arcs=[list(points(arc)) for arc in atlas['arcs']]
def ring(ids):
    line=[]
    for i in ids:
        part=arcs[i] if i>=0 else arcs[~i][::-1]
        line.extend(part[1:] if line else part)
    return line
def decode(obj):
    aa=obj['arcs']
    if obj['type']=='Polygon': aa=[aa]
    g=shape({'type':'MultiPolygon','coordinates':[[ring(r) for r in p] for p in aa]})
    return sh.buffer(g,0) if not g.is_valid else g
def geom(g):
    return mapping(sh.orient_polygons(g,exterior_cw=True))
def features(kind,states):
    for obj in atlas['objects'][kind]['geometries']:
        if obj['id'][:2] in states:
            yield {'type':'Feature','id':obj['id'],'properties':obj['properties'],'geometry':geom(decode(obj))}
states=['17','19']
counties=list(features('counties',states))
context=list(features('states',states+' 20 31 46 27 55 26 18 39 21 29 47 05 40 38 08 54 42'.split()))
assert len(counties)==201
for k,ff in [('counties',counties),('context',context)]:
    write(k,{'type':'FeatureCollection','features':ff})
areas={f['id']:shape(f['geometry']) for f in counties+context if f['id'][:2] in states}
region=sh.union_all([areas[s] for s in states])
projected={k:transform(to_area,g) for k,g in areas.items()}
frames=[]
for date in dates:
    path='cache/'+date+'.zip'
    with zipfile.ZipFile(path) as z:
        assert b'WGS_1984' in z.read(next(n for n in z.namelist() if n.endswith('.prj')))
    shapes={i:[] for i in range(5)}
    with shapefile.Reader(path) as reader:
        for row in reader.iterShapeRecords():
            poly=shape(row.shape.__geo_interface__)
            part=sh.intersection(sh.clip_by_rect(poly,-98,36,-86,45).buffer(0),region)
            if not part.is_empty:shapes[row.record.DM].append(part)
    layers=[]
    for level in range(5):
        merged=sh.union_all([g for k,v in shapes.items() if k>=level for g in v])
        if level==2: severe=transform(to_area,merged)
        if not merged.is_empty:
            display=sh.set_precision(merged.simplify(.004),.0001)
            layers.append({'type':'Feature','properties':{'dm':level},'geometry':geom(display)})
    pct={k:round(min(100,g.intersection(severe).area/g.area*100),2) for k,g in projected.items()}
    print(date, pct['17'],pct['19'],flush=True)
    frames.append({'date':date[:4]+'-'+date[4:6]+'-'+date[6:], 'features':layers,'severe':pct,'source':'cache/'+date+'.zip'})
write('drought',{'source':{'title':'U.S. Drought Monitor · NDMC, USDA and NOAA','url':'https://droughtmonitor.unl.edu/Data/shapefiles_m/','units':'Percent of mapped area in D2–D4. EPSG:5070 intersection with Census 2018 1:10m cartographic boundaries via us-atlas. Approximate, not official USDM area figures. Geometry simplified for display only. Dates are valid Tuesdays.'},'frames':frames})
