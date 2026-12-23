from kernels import root,get,base
weeks=['190701_190707_v02','190708_190714_v01','190715_190721_v01','190722_190728_v02','190729_190804_v02','190805_190811_v02']
for week in weeks:
 name='orx_sc_rel_'+week+'.bc'
 print(name,flush=True)
 get(base+'ck/'+name,root/name)
