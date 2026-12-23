from crop import *
import base64,gzip,triangle as tri
from scipy import ndimage
import index
from shapely.ops import transform
from pyproj import Transformer
arr=np.load('source/crop.npy')
valid=np.isfinite(arr)
assert not (rf.rasterize([town],out_shape=(H,W),transform=tr,dtype='uint8').astype(bool)&~valid).any()
hyd=g.read_file('zip://source/hydro25k.zip!HYDRO25K_POLY.shp',bbox=tuple(t.total_bounds))
hyd=hyd[hyd.POLY_CODE==6].to_crs(6348)
water=rf.rasterize(hyd.geometry,out_shape=(H,W),transform=tr,dtype='uint8')&valid
# Duplicate the nearest inside samples for texture filtering at the rim, never use neighboring elevations.
for i in range(5):
 alt=ndimage.maximum_filter(np.nan_to_num(arr,nan=-999.),size=3)
 fill=~np.isfinite(arr)&(alt>-999.)
 arr[fill]=alt[fill]
q=np.nan_to_num(np.rint((arr+10)*100)).astype('<u2')
assert q.max()<16384
q|=(water.astype('<u2')<<14)
mats=[];points=[];faces=[];rings=[];offset=0
for p in town.geoms:
 p=shapely.segmentize(p,13.)
 ring=np.array(p.exterior.coords)[:-1]
 rings.append([offset,len(ring)])
 x0,y0,x1,y1=p.bounds
 x,y=np.meshgrid(np.arange(x0+8,x1,16.),np.arange(y0+8,y1,16.))
 inner=p.buffer(-2)
 shapely.prepare(inner)
 keep=shapely.contains_xy(inner,x,y)
 xy=np.vstack([ring,np.stack((x[keep],y[keep]),axis=1)])
 ids=np.arange(len(ring))
 T=tri.triangulate(dict(vertices=xy,segments=np.column_stack([ids,np.roll(ids,-1)])),'pQ')
 vrt=T['vertices'];idx=T['triangles'].astype('i4')
 assert np.array_equal(vrt[:len(ring)],ring)
 coords=vrt[idx];a,b,c=coords.transpose(1,0,2);area=np.sum((b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b[:,1]-a[:,1])*(c[:,0]-a[:,0]))*.5
 print(round(p.area,3),round(area,3),len(vrt),len(idx))
 assert abs(p.area-area)<.001
 faces.append(idx+offset);points.append(vrt);offset+=len(vrt)
xyz=np.vstack(points)
grid=np.column_stack([(xyz[:,0]-rootx)/2.5,(rooty-xyz[:,1])/2.5]).astype('f4')
idx=np.vstack(faces).astype('<i4')
def enc(a):return base64.b64encode(gzip.compress(a.tobytes(),compresslevel=5,mtime=0)).decode()
# Delta-code each row of the height texture. 14 bits of elevation plus one water flag.
delta=np.diff(q,axis=1,prepend=np.zeros((H,1),dtype=q.dtype)).astype('<i2')
out=dict(W=W,H=H,rings=rings,xy=enc(grid),idx=enc(idx),dem=enc(delta.view('u1').reshape(-1,2).T.copy()))
Path('data.json').write_text(json.dumps(out,separators=(',',':')))
bounds=town.bounds
# Standalone true-north outline in Massachusetts state plane coordinates
geom=t.geometry.iloc[0];x0,y0,x1,y1=geom.bounds;d=[]
for part in geom.geoms:
 d.append('M'+' L'.join('%.3f %.3f'%(x-x0,y1-y) for x,y in part.exterior.coords)+' Z')
Path('sandwich-border.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-90 -90 %.3f %.3f"><title>Sandwich, Massachusetts | MassGIS town 261</title><path d="%s" fill="none" stroke="#177886" stroke-width="24" stroke-linejoin="round"/></svg>'%(x1-x0+180,y1-y0+180,' '.join(d)))
stats=json.loads(Path('source/coverage.json').read_text())
assert len(stats)==len(files)==75 and sum(row[1] for row in stats)==0
for f,row in zip(files,stats):
 f['masked_pixel_count']=row[0]
sources=dict(municipality='Sandwich, Barnstable County, Massachusetts',town_id=261,agency='MassGIS / USGS 3DEP',acquired='Spring 2021',boundary='https://www.mass.gov/info-details/massgis-data-municipalities',terrain='https://www.mass.gov/info-details/massgis-data-lidar-terrain-data',hydro='https://www.mass.gov/info-details/massgis-data-massdep-hydrography-125000',vector_files=[index.BASE+n for n in index.sources+['hydro25k.zip']],parts=3,original_pixels=sum(row[0] for row in stats),missing_pixels=0,bounds_utm19n=list(bounds),crs='NAD83(2011) / UTM zone 19N, EPSG:6348',vertical='NAVD88 meters (GEOID18), converted to international feet for display',method='MassGIS TOWNSSURVEY_POLYM filtered by town 261. Intersecting 2021 Central-Eastern Massachusetts lidar DEM tiles clipped at native 0.5 m by cell center. In-town cells averaged into 2.5 m texture, encoded to nearest centimeter. Elevation tint and multiscale hillshade on a constrained triangular mesh with a 16 m interior grid. MassDEP POLY_CODE 6 marks water. Perimeter and bottom are illustrative. No ocean floor, surrounding land, tree or building layer.',tiles=files)
Path('manifest.json').write_text(json.dumps(sources,indent=2))
