"""Validate every replay frame, check mass accounting, summarize spatial sensitivity."""
from pathlib import Path
import numpy as np,json,gzip
def read(p):return json.loads(Path(p).read_bytes())
table={}
for dx in [32,16,8]:
 j=read(f'run-mean{dx}/report.json')
 a=np.array(j['data'][-149:],float)
 assert np.allclose(np.diff(a[:,0]),300,atol=1.)
 harmonic=2*np.mean(a[:,1:5]*np.exp(-1j*2*np.pi*a[:,0,None]/44700),axis=0)
 phase=-np.angle(harmonic/harmonic[1])*745/(2*np.pi)
 low=a[:,1:5].min(axis=0)/.3048
 table[dx]=dict(budgetFraction=j['maxBudgetError'],lowFt=low.round(3).tolist(),amplitudeFt=(abs(harmonic)/.3048).round(3).tolist(),lagMin=phase.round(2).tolist())
print('Columns: boundary, bay, main channel, Bass Hole vicinity')
print(json.dumps(table,indent=1))
run=Path('run-dec2416')
j=read(run/'report.json')
a=np.array(j['data'][-289:],float)
assert j['maxBudgetError']<.002
files=sorted(run.glob('*.gz'))
assert len(files)==len(a)==289
assert a[0,0]==180000 and a[-1,0]==266400
assert np.isfinite(a[:,1:5]).all()
for r,path in zip(a,files):
 assert int(path.stem)*.4==r[0]
 code=np.frombuffer(gzip.decompress(path.read_bytes()),'u1').reshape(448,1280)
 for i,key in enumerate(j['columns'][2:],2):
  sample=code[tuple(j['samples'][key])]
  if np.isnan(r[i]):assert not sample
  else:assert sample and abs((int(sample)-126)*.02-r[i])<=.01001
print('289 frames decoded. Every sample checks within quantization. Peak mass residual as fraction of initial volume',j['maxBudgetError'])
print('05:00 EST stage, ft NAVD88',dict(zip(j['columns'][1:],(a[60,1:]/.3048).round(3).tolist())))
print('Morning minimum stage, ft NAVD88',dict(zip(j['columns'][1:],(np.nanmin(a[:144,1:],axis=0)/.3048).round(3).tolist())))
print('Minutes after midnight EST at morning minimum',dict(zip(j['columns'][1:],(5*np.nanargmin(a[:144,1:],axis=0)).tolist())))
