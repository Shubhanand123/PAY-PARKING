# phone pictures: match the page blue, drop the faint shadow haze at the edges
from PIL import Image,ImageEnhance
import numpy as np,glob,sys
D='/home/claude/pay-parking/mockups/first-page/img/'
for f in ('m1_a','m1_c'):
    a=Image.open(f+'.png').convert('RGB'); x=np.asarray(a).astype(float); w=np.clip((x[...,2]-x[...,0])/np.maximum(x[...,2],1)*2-.55,0,1)[...,None]
    y=x*np.array([.60,.70,.98]); a=Image.fromarray((x*(1-w)+y*w).clip(0,255).astype('uint8')); print(f,a.size,[a.getpixel((a.width//2,k)) for k in(3,a.height-4)]); a.resize((1080,1080*a.height//a.width),Image.LANCZOS).save(D+f+'.webp',quality=84,method=5)
for f in glob.glob('q_*.png'):
    x=np.asarray(Image.open(f)).astype(float).copy(); h,w=x.shape[:2]; al=(np.clip(x[...,3]-22,0,255)*255/233)
    d=np.minimum(np.minimum(np.arange(w),np.arange(w)[::-1])[None,:]/(w*.05),np.minimum(np.arange(h),np.arange(h)[::-1])[:,None]/(h*.05)).clip(0,1)
    x[...,3]=np.where(al<200,al*d,al); ImageEnhance.Contrast(ImageEnhance.Color(Image.fromarray(x.astype('uint8')).resize((720,448),Image.LANCZOS)).enhance(1.55)).enhance(1.06).save(D+f[:-4]+'.webp',quality=84,method=5)
Image.open(D.replace('first-page','passes')+'bay_first.webp').resize((420,420),Image.LANCZOS).save(D+'q_bay.webp',quality=84)
