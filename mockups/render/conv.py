from PIL import Image;import os,sys
import numpy as np
def grade(f,a):
    if f in('s4','s4p'):
        from PIL import ImageFilter
        a=a.convert('RGB'); x=np.asarray(a).copy(); m=x.max(2)<115; m[:, int(a.width*.3):]=False
        if m.any():
            ys,xs=np.where(m); print('patch',xs.min(),xs.max(),ys.min(),ys.max()); k=Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.GaussianBlur(5)); h=xs.max()-xs.min()+30
            a.paste(a.getpixel(((int(xs.min())+int(xs.max()))//2+15,int(ys.min())-22)),(0,0,a.width,a.height),k)
        return a
    if f not in('s2','s2p'): return a
    x=np.asarray(a.convert('RGB')).astype(float); w=np.clip((x[...,2]-x[...,0])/np.maximum(x[...,2],1)*2-.55,0,1)[...,None]
    y=x*np.array([.60,.70,.98]); return Image.fromarray((x*(1-w)+y*w).clip(0,255).astype('uint8'))
D='/home/claude/pay-parking/mockups/first-page/img/'
for f in ['s1','s2','s3','s4','s5','s1p','s2p','s4p']:
    if os.path.exists(f+'.png'):
        a=grade(f,Image.open(f+'.png')); a.save(D+f+'.webp',quality=86,method=5); print(f,a.size,os.path.getsize(D+f+'.webp')//1024)
import glob
for f in glob.glob('v_*.png'):
    a=Image.open(f); a=a.resize((640,round(640*a.height/a.width)),Image.LANCZOS)
    for d in (D,D.replace('first-page','passes')):
        if 'passes' in d and f!='v_van.png': continue
        a.save(d+f[:-4]+'.webp',quality=86,method=5)
P=D.replace('first-page','passes')
for k in ('bay','tag','card','tyre','plate','gate','meter','sign'):   # 24 views in one 6 x 4 sheet, and the first view alone
    a=Image.new('RGBA',(3360,2240),(0,0,0,0))
    for i in range(24): a.paste(Image.open(f'pv/{k}_{i:02d}.png'),(i%6*560,i//6*560))
    a.save(P+k+'.webp',quality=82,method=5); Image.open(f'pv/{k}_01.png').save(P+k+'_first.webp',quality=84)
