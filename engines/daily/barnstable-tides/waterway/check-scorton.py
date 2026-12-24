"""Check actual rendered connectivity across the mouth, with a negative control.
Run after both versions of test-scorton.mjs. This validates the visible symbol
only. It cannot validate a water level or velocity in the field.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

tests=[]
for edition in ['','full-']:
    for width in [1440,390]:
        # Confine the check to the middle of the inlet. Exclude the HUD.
        bounds=(506,21,830,635) if width==1440 else (101,181,282,520)
        for name in ['start','low','without','high','replay']:
            frame=Path(f'proof/scorton-{edition}{width}-{name}.jpg')
            with Image.open(frame) as image:
                assert image.width==width
                r,g,b=np.asarray(image.crop(bounds),dtype='i2').transpose(2,0,1)
            # Flood-fill cyan and blue screen pixels between opposite edges.
            labels,_=ndi.label((g-r>20)&(b-r>20),np.ones((3,3)))
            connected=bool((set(labels[0])&set(labels[-1]))-{0})
            assert connected==(name!='without'),frame
            tests.append(dict(frame=frame.name,connected=connected))
Path('proof/scorton-pixel-tests.json').write_text(json.dumps(dict(tests=tests,errors=[]),indent=1))
print('Rendered inlet checks passed',len(tests))
