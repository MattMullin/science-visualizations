from pathlib import Path
import subprocess
base='https://naif.jpl.nasa.gov/pub/naif/ORX/kernels/'
root=Path('source/flight')
root.mkdir(parents=True,exist_ok=True)
kernels=['lsk/naif0012.tls','fk/orx_v15.tf','ik/orx_ola_v01.ti','pck/bennu_v17.tpc','sclk/ORX_SCLKSCET.00120.tsc','ck/orx_sc_red_190701_v02.bc','spk/bennu_refdrmc_v1.bsp','spk/de424.bsp','spk/orx_struct_v04.bsp','ck/orx_sa_red_190701_v02.bc']
def get(u,file):
    if not file.exists():
        subprocess.run(['curl','-fLsS','--retry','2',u,'-o',str(file)],check=True)
def download():
    for k in kernels:
        print(k,flush=True)
        get(base+k,root/k.split('/')[-1])
if __name__=='__main__':download()
