"""Retrieve 14 short time slices per scan in one byte-range request per PDS file."""
import requests,re,concurrent.futures,time,threading,random
from pathlib import Path
url='https://sbnarchive.psi.edu/pds4/orex/orex.ola_v5_0/data_calibrated_l2a_v21/orbit_b/'
cache=Path('source/survey')
cache.mkdir(exist_ok=True)
directory=Path('source/flight/list.html')
if not directory.exists():directory.write_text(requests.get(url,timeout=60).text)
files=re.findall(r'href="([0-9]+_ola_scil2Aid[0-9]+_v[0-9]+\.dat)"',directory.read_text())
assert len(files)==892
local=threading.local()
def read(name):
    dest=cache/name
    if dest.exists() and dest.stat().st_size==14*96*186:return
    rng=random.Random(name)
    starts=[3600]+[round(3343000*j/13)+rng.randrange(-3300,3300) for j in range(1,13)]+[3346300]
    ranges=','.join(str(i*186)+'-'+str((i+96)*186-1) for i in starts)
    if not hasattr(local,'client'):local.client=requests.Session()
    for n in range(4):
        try:
            with local.client.get(url+name,headers={'Range':'bytes='+ranges},timeout=30,stream=True) as r:
                assert r.status_code==206,(r.status_code,name)
                boundary=r.headers['Content-Type'].split('boundary=')[1].strip('"')
                data=r.content.split(b'--'+boundary.encode())[1:-1]
                assert len(data)==len(starts)
                records=[]
                for pos,part in zip(starts,data):
                    header,payload=part.split(b'\r\n\r\n',1)
                    assert ('bytes '+str(pos*186)+'-').encode() in header
                    assert len(payload)==96*186+2
                    records.append(payload[:-2])
                dest.write_bytes(b''.join(records))
                return
        except Exception as e:
            if n==3:return str(e)+' '+name
            time.sleep(1+2**n)
if __name__=='__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for i,err in enumerate(pool.map(read,files)):
            if err:print('ERROR',err,flush=True)
            if i%50==0:print(i,flush=True)
    print(len(list(cache.glob('*.dat'))),'scans')
