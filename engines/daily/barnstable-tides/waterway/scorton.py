"""Trace the low Scorton Creek channel in the existing 4 m USACE overview.
The resulting symbol encodes surface continuity only. No heights are modified.
"""
import numpy as np
from scipy import ndimage as ndi
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

def scorton(z,candidate,out,phase):
    # Bay through the inlet to the existing aerial layer near Route 6A.
    box=np.s_[250:1160,270:580]
    bed=z[box].astype(float)/100
    photos=candidate[box]
    active=(bed> -10)&(bed<-.30)
    ids=np.full(bed.shape,-1,'i4')
    ids[active]=np.arange(active.sum())
    # Prefer deeper cells, with a secondary preference for water on both image
    # dates. Keep the historical seaward bend registered to the 2018 sandbar.
    cost=1+np.exp(np.clip((ndi.gaussian_filter(bed,1)+1.4)*3,-6,6))+.45*(~photos)
    links=[]
    for dy,dx in [(0,1),(1,0)]:
        i,j=np.nonzero(active)
        ok=(i+dy<ids.shape[0])&(j+dx<ids.shape[1])
        a,b=(i[ok],j[ok]),(i[ok]+dy,j[ok]+dx)
        both=active[b]
        links.append((ids[a][both],ids[b][both],(cost[a]+cost[b])[both]))
    a,b,w=[np.concatenate(k) for k in zip(*links)]
    graph=csr_matrix((w,(a,b)),shape=(active.sum(),)*2)
    # Coordinates in metres east and south of the survey window NW corner.
    def node(x,y):
        i=ids[y//2-250,x//2-270]
        assert i>=0
        return i
    sea=node(848,605)
    bridge=node(1032,2260)
    dist,prev=dijkstra(graph,directed=False,indices=sea,return_predecessors=True)
    assert np.isfinite(dist[bridge])
    path=[bridge]
    while path[-1]!=sea:path.append(prev[path[-1]])
    r,c=np.array(np.nonzero(active))[:,path[::-1]]
    # Approximate along-channel distance only controls ripple phase.
    xy=ndi.gaussian_filter1d(np.stack([r,c]).astype(float),7,axis=1,mode='nearest')
    meters=np.r_[0,2*np.cumsum(np.hypot(*np.diff(xy)))]
    from scipy.spatial import cKDTree
    radius,nearest=cKDTree(2*xy.T).query(2*np.moveaxis(np.indices(bed.shape),0,-1))
    along=ndi.gaussian_filter(meters[nearest],2)
    # Feather the surface symbol along the banks of the measured channel.
    # Its width is illustrative, not a prediction of the local waterline.
    diff=ndi.gaussian_filter(bed,1.5)-ndi.gaussian_filter1d(bed[r,c],7)[nearest]
    spread=11+np.clip(4*(-bed-1.2),-2,3)-np.clip(diff*6,0,6)
    amount=np.clip((spread+6-radius)/12,0,1)
    amount=ndi.gaussian_filter(amount,1)
    band=(amount>.02)&active
    out[box][band]=np.maximum(out[box][band],np.rint(128+127*amount[band]).astype('u1'))
    phase[box][band]=(1+np.floor(np.mod(along[band],108)*254/108)).astype('u1')
    # Require a connected interior wider than one display pixel across the bar.
    cc,_=ndi.label(ndi.binary_erosion(out[box]>=155,iterations=2))
    assert cc[r[0],c[0]] and cc[r[0],c[0]]==cc[r[-1],c[-1]]
    assert (out[box][r,c]>=155).all() and out[box][r[-1],c[-1]]==255
    report=dict(reach='Scorton Creek, East Sandwich. Cape Cod Bay to Route 6A.',
        method='Four-neighbor least-cost trace on surveyed low ground, weighted toward deeper cells and repeated aerial water. Display width varies with terrain. Local observation supports a continuous wet channel at low tide. Width, ripples and tide proxy do not measure local stage, depth or flow.',
        source='https://www.mass.gov/doc/scorton-creek-estuarine-system-sandwich-ma-2015/download',
        traceCells=len(r),maxTraceElevationNAVD88_m=float(bed[r,c].max()),
        bayEndpointNAVD88_m=float(bed[r[0],c[0]]),displayCells=int(band.sum()),
        photoMatches=int(photos[r,c].sum()),endpointsXY_m=[[849,605],[1033,2261]])
    print(report,flush=True)
    return report
