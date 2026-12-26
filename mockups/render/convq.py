# top-view phone pictures, matched to the page blue
from PIL import Image
import numpy as np
D='/home/claude/pay-parking/mockups/phone/img/'
for f in ('s2q_a','s2q_z'):
    a=Image.open(f+'.png').convert('RGB'); x=np.asarray(a).astype(float); w=np.clip((x[...,2]-x[...,0])/np.maximum(x[...,2],1)*2-.55,0,1)[...,None]
    y=x*np.array([.60,.70,.98]); a=Image.fromarray((x*(1-w)+y*w).clip(0,255).astype('uint8')); a.resize((1080,round(1080*a.height/a.width)),Image.LANCZOS).save(D+f+'.webp',quality=84,method=5); print(f,a.size,a.getpixel((4,a.height//2)))
