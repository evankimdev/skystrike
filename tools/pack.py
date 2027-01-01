from PIL import Image
from pathlib import Path
import gzip,sys
import numpy as np
out=Path(__file__).resolve().parents[1]/'src/maps/alpine'
for name in sys.argv[1:]:
    if name=='zenith':
        Image.frombytes('RGB',(1536,1536),Path('zenith.raw').read_bytes()).save(out/'zenith.png')
    elif name=='grid':
        grid=np.fromfile("grid.raw",dtype="<i2").reshape(2049,1537)
        grid[:,1:]=np.diff(grid,axis=1)
        (out/"height.bin").write_bytes(gzip.compress(grid.tobytes(),6,mtime=0))
    else:
        size={'land':(3072,4096),'sky':(8192,640)}[name]
        im=Image.frombytes('RGB',size,Path(name+'.raw').read_bytes())
        im.save(out/(name+'.webp'),quality=91,method=4)
        if name=='land':
            im.resize((1536,2048), Image.Resampling.LANCZOS).save(out/'land-low.webp', quality=86)
        if name=='sky':
            im.resize((4096,320), Image.Resampling.LANCZOS).save(out/'sky-low.webp', quality=88)
