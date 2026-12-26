from lib import *
import numpy as np, os
from PIL import Image, ImageDraw, ImageFont
def pchip(xs,ys):
    xs=np.array(xs,float); ys=np.array(ys,float); h=np.diff(xs); d=np.diff(ys)/h; m=np.zeros(len(xs)); 
    for i in range(1,len(xs)-1):
        if d[i-1]*d[i]>0: w1=2*h[i]+h[i-1]; w2=h[i]+2*h[i-1]; m[i]=(w1+w2)/(w1/d[i-1]+w2/d[i])
    m[0]=d[0]; m[-1]=d[-1]
    def f(x):
        x=np.clip(x,xs[0],xs[-1]); i=np.clip(np.searchsorted(xs,x)-1,0,len(xs)-2); t=(x-xs[i])/h[i]
        return (2*t**3-3*t**2+1)*ys[i]+(t**3-2*t**2+t)*h[i]*m[i]+(-2*t**3+3*t**2)*ys[i+1]+(t**3-t**2)*h[i]*m[i+1]
    return f
SPEC={
 'suv':dict(X0=-1.98,X1=2.0,W=.895,zb=.27,top=[(-1.98,1.12),(-1.86,1.33),(-1.72,1.56),(-1.45,1.615),(-.7,1.64),(.0,1.63),(.32,1.56),(1.02,1.10),(1.2,1.055),(1.6,1.0),(1.9,.90),(2.0,.84)],
   belt=[(-1.98,1.03),(-1.2,1.04),(.4,1.0),(1.1,.965),(1.6,.92),(2.0,.80)],roofw=.64,ax=(-1.24,1.26),R=.345,
   win=[(-1.56,1.105),(-1.50,1.43),(-1.38,1.515),(.08,1.525),(.30,1.47),(.90,1.055),(.86,1.04),(-1.50,1.075)],pil=[(-.40,.075),(-1.12,.06)],door=(.82,-.40,-1.17)),
 'hatch':dict(X0=-1.88,X1=1.92,W=.865,zb=.25,top=[(-1.88,1.02),(-1.76,1.22),(-1.58,1.44),(-1.3,1.505),(-.6,1.53),(.02,1.515),(.34,1.44),(1.04,1.0),(1.2,.965),(1.55,.89),(1.82,.78),(1.92,.72)],
   belt=[(-1.88,.94),(-1.2,.96),(.4,.915),(1.1,.875),(1.6,.80),(1.92,.68)],roofw=.60,ax=(-1.18,1.22),R=.315,
   win=[(-1.40,1.04),(-1.30,1.34),(-1.16,1.41),(.08,1.415),(.30,1.355),(.92,.965),(.88,.95),(-1.34,1.0)],pil=[(-.36,.075),(-1.02,.06)],door=(.84,-.36,-1.08)),
 'sedan':dict(X0=-2.16,X1=2.12,W=.885,zb=.245,top=[(-2.16,.99),(-2.0,1.045),(-1.55,1.085),(-1.2,1.24),(-.78,1.42),(-.4,1.465),(.05,1.455),(.40,1.375),(1.12,.97),(1.3,.94),(1.7,.87),(2.0,.77),(2.12,.70)],
   belt=[(-2.16,.91),(-1.2,.945),(.4,.90),(1.1,.86),(1.7,.80),(2.12,.67)],roofw=.60,ax=(-1.36,1.38),R=.325,
   win=[(-1.33,1.03),(-1.02,1.215),(-.72,1.325),(-.4,1.36),(.10,1.35),(.32,1.30),(.98,.945),(.94,.93),(-1.28,.985)],pil=[(-.40,.075),(-1.10,.045)],door=(.88,-.40,-1.16)),
}
PX=900
def masks(kind,plate,lights):
    """three projections. col RGBA (A=over paint), par RGB: R gloss, G emission, B depth"""
    sp=SPEC[kind]; out={}
    def layer(u0,u1,v0,v1):
        w=int((u1-u0)*PX); h=int((v1-v0)*PX); C=Image.new('RGBA',(w,h),(0,0,0,0)); P=Image.new('RGB',(w,h),(0,0,0)); dc=ImageDraw.Draw(C); dp=ImageDraw.Draw(P)
        T=lambda pts:[((u-u0)*PX,(v1-v)*PX) for u,v in pts]
        def poly(pts,c,p): dc.polygon(T(pts),fill=c); dp.polygon(T(pts),fill=p)
        def line(pts,w,c,p): dc.line(T(pts),fill=c,width=max(1,int(w*PX)),joint='curve'); dp.line(T(pts),fill=p,width=max(1,int(w*PX)),joint='curve')
        def rr(u,v,w,h,r,c,p):
            b=[*T([(u-w/2,v+h/2)])[0],*T([(u+w/2,v-h/2)])[0]]; dc.rounded_rectangle(b,r*PX,fill=c); dp.rounded_rectangle(b,r*PX,fill=p)
        return C,P,poly,line,rr
    GL=(7,10,14,255); BK=(10,11,13,255); GAP=(4,5,7,235); on=255 if lights else 110
    def smooth(pts,n=10,closed=True):
        a=np.array(pts); N=len(a); o=[]
        for i in range(N):
            p0,p1,p2=a[i-1],a[i],a[(i+1)%N]; r=.06; A=p1+(p0-p1)/np.linalg.norm(p0-p1)*min(r,np.linalg.norm(p0-p1)*.45); B=p1+(p2-p1)/np.linalg.norm(p2-p1)*min(r,np.linalg.norm(p2-p1)*.45)
            for t in np.linspace(0,1,n): o.append(tuple((1-t)**2*A+2*t*(1-t)*p1+t*t*B))
        return o
    # side (x,z)
    C,P,poly,line,rr=layer(-2.4,2.4,0,1.9); w=smooth(sp['win']); 
    poly(w,GL,(255,0,60)); line(w+w[:2],.018,(16,17,20,255),(200,0,40)); 
    zt=lambda x:pchip(*zip(*sp['belt']))(x)
    for x,wd in sp['pil']: poly([(x-wd/2,2),(x+wd/2,2),(x+wd/2+.01,.96),(x-wd/2+.01,.96)],BK,(150,0,30)) if 0 else line([(x,sp['win'][3][1]+.0),(x+.015,zt(x)+.075)],wd,BK,(210,0,30))
    belt=[(x,float(zt(x))+.055) for x in np.linspace(sp['win'][0][0]+.03,sp['win'][5][0]-.02,30)]; line(belt,.014,(190,196,205,255),(255,0,0))
    d0,d1,d2=sp['door']; zb=sp['zb']+.13; tp=sp['win'][3][1]+.05
    line([(d0-.02,zt(d0)+.09),(d0+.02,.75),(d0-.05,zb+.03),(d0-.12,zb),(d1+.02,zb)],.007,GAP,(0,0,255)); line([(d1+.005,tp-.05),(d1+.01,zt(d1)),(d1+.02,zb)],.007,GAP,(0,0,255))
    ax,R=sp['ax'][0],sp['R']; line([(d2,tp-.09),(d2-.05,zt(d2)-.02),(d2+.0,.80),(ax+.40,.60),(ax+.52,zb),(d1,zb)],.007,GAP,(0,0,255))
    line([(d0+.02,zt(1.0)+.01),(sp['X1']-.36,float(zt(sp['X1']-.36))+.02)],.006,GAP,(0,0,255))
    for hx in(d1+.17,d2+.21): rr(hx,zt(hx)-.075,.2,.034,.016,(150,156,166,255),(255,0,0)); rr(hx+.005,zt(hx)-.098,.17,.014,.006,(8,8,10,255),(0,0,120))
    # cladding
    poly([(-2.4,0),(2.4,0),(2.4,zb-.035),(-2.4,zb-.035)],(19,20,22,255),(20,0,60))
    if kind=='suv':
        for a in sp['ax']:
            poly([(a+(R+.115)*math.cos(t),R+(R+.105)*math.sin(t)) for t in np.linspace(-.6,math.pi+.6,60)],(19,20,22,255),(20,0,60))
        line([(sp['X0']+.35,tp+.075),(.0,tp+.09)],.02,(30,31,34,255),(120,0,0))
    # front/rear lamp wrap
    zf=float(zt(sp['X1']-.2)); xf=sp['X1']; poly(smooth([(xf-.42,zf-.015),(xf+.1,zf-.05),(xf+.1,zf-.14),(xf-.30,zf-.115)]),(26,30,38,255),(255,0,30)); line([(xf-.39,zf-.03),(xf+.1,zf-.066)],.017,(255,250,238,255),(255,on,0))
    zr=float(zt(sp['X0']+.1)); xr=sp['X0']; poly(smooth([(xr-.1,zr+.0),(xr+.36,zr-.012),(xr+.24,zr-.13),(xr-.1,zr-.15)]),(120,6,10,255),(255,40,20)); line([(xr-.1,zr-.05),(xr+.29,zr-.05)],.02,(255,40,30,255),(255,170 if lights else 70,0))
    rr(sp['ax'][0]+.05,zt(-1.2)-.10,.15,.13,.03,(0,0,0,0),(0,0,0)); out['side']=(C,P,-2.4,2.4,0,1.9)
    # front (y,z)
    C,P,poly,line,rr=layer(-1,1,0,1.9); 
    for s in(-1,1):
        poly(smooth([(s*1.0,zf-.02),(s*.40,zf-.085),(s*.44,zf-.165),(s*1.0,zf-.15)]),(24,28,36,255),(255,0,40)); line([(s*1.,zf-.035),(s*.43,zf-.097)],.017,(255,250,238,255),(255,on,0))
        for k in(.56,.68): 
            rr(s*k,zf-.122+(.0 if k<.6 else .008),.078,.05,.02,(205,215,232,255),(255,int(on*.75),0)); rr(s*k,zf-.122+(.0 if k<.6 else .008),.045,.028,.012,(255,252,244,255),(255,on,0))
        rr(s*.68,sp['zb']+.13,.17,.075,.03,(12,13,15,255),(80,0,120)); rr(s*.68,sp['zb']+.13,.06,.05,.02,(200,205,215,255),(255,int(on*.4),0))
    poly(smooth([(-.40,zf-.075),(.40,zf-.075),(.36,zf-.185),(-.36,zf-.185)]),(9,10,12,255),(120,0,160))
    for k in range(4): line([(-.36,zf-.093-.022*k),(.36,zf-.093-.022*k)],.005,(120,126,136,255),(255,0,40))
    rr(0,zf-.127,.13,.066,.03,(215,220,228,255),(255,0,0)); 
    poly(smooth([(-.55,sp['zb']+.21),(.55,sp['zb']+.21),(.46,sp['zb']+.07),(-.46,sp['zb']+.07)]),(11,12,14,255),(40,0,150)); poly([(-1,0),(1,0),(1,sp['zb']+.055),(-1,sp['zb']+.055)],(19,20,22,255),(20,0,60))
    line([(-.72,zf+.0),(0,zf+.028),(.72,zf+.0)],.007,GAP,(0,0,255)); out['front']=(C,P,-1,1,0,1.9)
    # rear (y,z)
    C,P,poly,line,rr=layer(-1,1,0,1.9)
    for s in(-1,1): poly(smooth([(s*1,zr+0),(s*.5,zr-.01),(s*.46,zr-.13),(s*1,zr-.15)]),(120,6,10,255),(255,40,20)); line([(s*1,zr-.05),(s*.5,zr-.05),(s*.485,zr-.10)],.02,(255,40,30,255),(255,170 if lights else 70,0))
    if kind=='suv': line([(-.5,zr-.05),(.5,zr-.05)],.014,(255,40,30,255),(255,170 if lights else 60,0))
    if kind!='sedan': poly(smooth([(-.60,zr+.10),(.60,zr+.10),(.50,zr+.40),(-.50,zr+.40)]),GL,(255,0,50)); line([(0,zr+.12),(.33,zr+.14)],.013,(15,15,17,255),(80,0,0))
    rr(0,zr-.19,.72,.18,.03,(16,17,19,255),(60,0,120)); line([(-.86,.62),(.86,.62)],.007,GAP,(0,0,255)); poly([(-1,0),(1,0),(1,sp['zb']+.16),(-1,sp['zb']+.16)],(19,20,22,255),(20,0,60)); out['rear']=(C,P,-1,1,0,1.9)
    # top (x,y)
    C,P,poly,line,rr=layer(-2.4,2.4,-1,1); t=sp['top']; ix=[p[0] for p in t]
    if kind=='sedan': r1,r2,f1,f2=-1.5,-.86,.16,1.08
    else: r1,r2=(-1.93,-1.62) if kind=='suv' else (-1.8,-1.46); f1,f2=(.10,1.0)
    ws=[(f1,.0),(f1-.02,.42),(f1-.06,.585),(f2-.10,.70),(f2-.02,.45),(f2+.02,0)]; full=[(x,y) for x,y in ws]+[(x,-y) for x,y in reversed(ws[1:-1])]
    poly(smooth(full),GL,(255,0,50)); 
    for s in(-.36,.30): line([(f2+.0,s),(f2-.10,s+.42)],.013,(14,14,16,255),(70,0,0))
    if kind=='sedan': poly(smooth([(r1,-.62),(r2,-.52),(r2,.52),(r1,.62)]),GL,(255,0,50)); line([(-1.58,-.72),(-1.58,.72)],.007,GAP,(0,0,255))
    if kind=='suv': poly(smooth([(-.95,-.42),(-.05,-.42),(-.05,.42),(-.95,.42)]),(9,12,17,255),(255,0,20))
    line([(f2+.06,-.74),(f2+.10,0),(f2+.06,.74)],.012,(9,9,11,255),(20,0,200)); 
    for s in(-1,1): line([(f2+.06,s*.73),(sp['X1']-.3,s*.66),(sp['X1']-.13,s*.55)],.007,GAP,(0,0,255))
    out['top']=(C,P,-2.4,2.4,-1,1); return out
cache={}
def paintmat(kind,color,plate,lights):
    key=f'P{kind}{color}{bool(lights)}'
    if key in cache: return cache[key]
    m=bpy.data.materials.new(key); m.use_nodes=True; nt=m.node_tree; n=nt.nodes; l=nt.links; b=n['Principled BSDF']; b.inputs['Coat Weight'].default_value=1; b.inputs['Coat Roughness'].default_value=.03
    tc=n.new('ShaderNodeTexCoord'); sx=n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'],sx.inputs[0]); g=n.new('ShaderNodeNewGeometry'); vt=n.new('ShaderNodeVectorTransform'); vt.vector_type='NORMAL'; vt.convert_from='WORLD'; vt.convert_to='OBJECT'; l.new(g.outputs['Normal'],vt.inputs[0]); sn=n.new('ShaderNodeSeparateXYZ'); l.new(vt.outputs[0],sn.inputs[0])
    def M(op,a,b_,c=None):
        q=n.new('ShaderNodeMath'); q.operation=op
        for i,v in enumerate((a,b_)):
            if isinstance(v,(int,float)): q.inputs[i].default_value=v
            else: l.new(v,q.inputs[i])
        return q.outputs[0]
    def pick(name,U,V):
        C,P,u0,u1,v0,v1=mk[name]; r=[]
        cb=n.new('ShaderNodeCombineXYZ'); l.new(M('DIVIDE',M('SUBTRACT',U,u0),u1-u0),cb.inputs[0]); l.new(M('DIVIDE',M('SUBTRACT',V,v0),v1-v0),cb.inputs[1])
        for im,sf,cs in((C,'c','sRGB'),(P,'p','Non-Color')):
            f=f'{os.getcwd()}/tx_{key.replace("#","")}_{name}_{sf}.png'; im.save(f); t=n.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(f); t.image.colorspace_settings.name=cs; t.image.alpha_mode='CHANNEL_PACKED'; t.extension='EXTEND'; l.new(cb.outputs[0],t.inputs[0]); r.append(t)
        return r[0].outputs[0],r[0].outputs[1],r[1].outputs[0]
    mk=masks(kind,plate,lights); X,Y,Z=sx.outputs; NX,NY,NZ=sn.outputs
    S=pick('side',X,Z);F=pick('front',Y,Z);Rr=pick('rear',Y,Z);T=pick('top',X,Y)
    ANY=M('ABSOLUTE',NY,0); isF=M('GREATER_THAN',NX,M('MAXIMUM',ANY,M('MULTIPLY',NZ,1.05))); isR=M('GREATER_THAN',M('MULTIPLY',NX,-1),M('MAXIMUM',ANY,M('MULTIPLY',NZ,.55 if kind!='sedan' else 1.2))); isT=M('GREATER_THAN',NZ,M('MAXIMUM',M('MULTIPLY',ANY,.98),M('ABSOLUTE',NX,0) if 0 else M('MULTIPLY',NX,.9)))
    def mix(f,a,b_,ty='RGBA'):
        q=n.new('ShaderNodeMix'); q.data_type=ty; i=(6,7) if ty=='RGBA' else (2,3); l.new(f,q.inputs[0]) ; l.new(a,q.inputs[i[0]]) if not isinstance(a,(tuple,float,int)) else setattr(q.inputs[i[0]],'default_value',a); l.new(b_,q.inputs[i[1]]) if not isinstance(b_,(tuple,float,int)) else setattr(q.inputs[i[1]],'default_value',b_); return q.outputs[2 if ty=='RGBA' else 0]
    def sel(i,ty):
        r=mix(isT,S[i],T[i],ty); r=mix(isR,r,Rr[i],ty); return mix(isF,r,F[i],ty)
    c,a,p=sel(0,'RGBA'),sel(1,'FLOAT'),sel(2,'RGBA'); sp_=n.new('ShaderNodeSeparateColor'); l.new(p,sp_.inputs[0]); gl,em,dp=sp_.outputs
    lw=n.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value=.35; h=hexc(color); pc=mix(lw.outputs[1],h,tuple(x*.55 for x in h[:3])+(1,))
    l.new(mix(a,pc,c),b.inputs['Base Color']); inv=M('SUBTRACT',1,gl); l.new(mix(a,.32,M('ADD',M('MULTIPLY',inv,.62),.04),'FLOAT'),b.inputs['Roughness'])
    l.new(mix(a,.12 if color not in('#f3f5f8',) else 0.,0.,'FLOAT'),b.inputs['Metallic']); l.new(mix(a,1.,gl,'FLOAT'),b.inputs['Coat Weight']); l.new(c,b.inputs['Emission Color']); l.new(M('MULTIPLY',em,14. if lights else 1.1),b.inputs['Emission Strength'])
    bp=n.new('ShaderNodeBump'); bp.invert=True; bp.inputs['Strength'].default_value=.55; bp.inputs['Distance'].default_value=.012; l.new(dp,bp.inputs['Height']); l.new(bp.outputs[0],b.inputs['Normal']); l.new(bp.outputs[0],b.inputs['Coat Normal'])
    cache[key]=m; return m
def lathe(prof,n,m,parent):
    v=[];f=[];k=len(prof)
    for i in range(n):
        a=2*math.pi*i/n
        for r,z in prof: v.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(n):
        for j in range(k-1): f.append((i*k+j,((i+1)%n)*k+j,((i+1)%n)*k+j+1,i*k+j+1))
    return obj('lathe',v,f,m,parent)
def wheel(root,x,y,R_,side):
    w=bpy.data.objects.new('w',None); bpy.context.collection.objects.link(w); w.parent=root; w.location=(x,y,R_); w.rotation_euler=(R(-90*side),0,0)
    ty=mat('tyre2','#101114',.72,bump=.15,scale=90); al=mat('alloy','#b9c0cb',.24,1); dk=mat('alloyd','#17191e',.35,.6); disc=mat('disc','#8d929b',.35,1); r=R_*.69; h=.108
    lathe([(r-.004,-h),(r+.02,-h-.004),(R_*.9,-h+.004),(R_-.012,-h+.02),(R_,-h+.045),(R_,-.034),(R_-.008,-.03),(R_-.008,-.022),(R_,-.018),(R_,.018),(R_-.008,.022),(R_-.008,.03),(R_,.034),(R_,h-.045),(R_-.012,h-.02),(R_*.9,h-.004),(r+.02,h+.004),(r-.004,h)],96,ty,w)
    lathe([(r-.002,-h),(r-.006,h-.012),(r+.006,h+.002),(r-.012,h+.004),(r-.022,h-.008),(r-.03,h-.05),(r-.034,-h)],96,al,w); cyl((0,0,-.02),r*.98,.02,dk,w,n=64); cyl((0,0,.01),r*.72,.018,disc,w,n=64)
    for k in range(5):
        for d in(-.115,.115):
            a=2*math.pi*k/5; p0=V((.05*math.cos(a+d*2.4),.05*math.sin(a+d*2.4),h-.022)); p1=V(((r-.014)*math.cos(a+d*1.55),(r-.014)*math.sin(a+d*1.55),h-.010)); d_=p1-p0
            o=box((p0+p1)/2,(d_.length,.026,.03),al,w,bev=.007,rot=(0,0,math.atan2(d_.y,d_.x)),seg=3)
    cyl((0,0,h-.02),.062,.03,al,w,bev=.01); cyl((0,0,h-.003),.03,.006,dk,w,bev=.002)
shells={}
def shell(sp,kind,X0,X1,W,zb,ft,fb,e):
    t=np.sin(np.linspace(0,math.pi/2,46)); mid=np.linspace(X0+e,X1-e,250); us=np.concatenate([X0+e-e*t[::-1][:-1],mid,X1-e+e*t[1:]])
    tt=np.concatenate([t[::-1][:-1],np.zeros(250),t[1:]]); s=(1-tt**2.7)**(1/2.7); s[0]=s[-1]=0
    K=120; vs=np.linspace(0,1,K); verts=[]; zc=.52
    cab=pchip([-2.3,sp['win'][0][0]-.35,sp['win'][1][0],.05,sp['win'][5][0]+.12,2.3],[.93,.90 if kind!='sedan' else .84,sp['roofw']/W,sp['roofw']/W,.86,.83])
    for u,sc in zip(us,s):
        zt=float(ft(u)); zs=min(float(fb(u)),zt-.05); wt=W*float(cab(u)); W_=W
        hipp=.012*math.exp(-((u-sp['ax'][0])/.42)**2)+.010*math.exp(-((u-sp['ax'][1])/.40)**2)
        c=np.array([(0,zb-.02),(W_*.55,zb-.02),(W_*.88,zb-.005),(W_*.955,zb+.06),(W_*.965,zb+.17),(W_*.955,zb+.27),(W_*.985+hipp,zs-.17),(W_*1.0+hipp,zs-.075),(W_*.985+hipp*.8,zs-.01),(W_*.945,zs+.035)])
        hh=zt-zs; k=min(1,max(0,(hh-.10)/.25)); up=[(W_*.945+(wt-W_*.945)*.5,zs+.035+(hh-.035)*(.42*k+.55*(1-k))),(wt+.02*k,zt-.085*k-.035*(1-k)),(wt*.86,zt-.028),(wt*.45,zt-.006),(0,zt)]
        c=np.vstack([c,up]); 
        # uniform cubic b-spline w/ clamped ends
        P=np.vstack([2*c[0]-c[1],c,2*c[-1]-c[-2]]); n=len(c)-1; q=vs*n; i=np.minimum(q.astype(int),n-1); f=(q-i)[:,None]
        p=((1-f)**3*P[i]+(3*f**3-6*f**2+4)*P[i+1]+(-3*f**3+3*f**2+3*f+1)*P[i+2]+f**3*P[np.minimum(i+3,len(P)-1)])/6
        y=p[:,0]*(.25+.75*sc) if 0 else p[:,0]*sc; z=zc+(p[:,1]-zc)*sc
        end=np.clip((abs(u)-1.05)/.95,0,1)**2
        x=u-np.sign(u)*(y/W)**2*(.20 if u>0 else .13)*end; 
        if u>0: x=x-end*np.clip(z-.62,0,1)*.22-end*np.clip(.42-z,0,1)*.35
        else: x=x+end*np.clip(.45-z,0,1)*.45
        verts.append(np.stack([x,y,z],1))
    A=np.array(verts); N=len(us); B=A[:,::-1].copy(); B[:,:,1]*=-1; ring=np.concatenate([A,B[:,1:-1]],1); m_=ring.shape[1]; v=ring.reshape(-1,3).tolist()
    f=[(i*m_+j,(i+1)*m_+j,(i+1)*m_+(j+1)%m_,i*m_+(j+1)%m_) for i in range(N-1) for j in range(m_)]
    me=bpy.data.meshes.new('shell'); me.from_pydata(v,[],f); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('shell',me); bpy.context.collection.objects.link(o); 0
    for p in me.polygons:p.use_smooth=True
    blk=mat('blk','#0a0b0d',.6); Rw=sp['R']; cs=[]
    for ax in sp['ax']:
        for sd in(-1,1):
            c=cyl((ax,sd*.93,Rw+.012),Rw+.052,.62,blk,None,rot=(R(90),0,0),n=96); c.modifiers.clear(); x=o.modifiers.new('cut','BOOLEAN'); x.object=c; x.operation='DIFFERENCE'; x.solver='EXACT'; cs.append(c)
    x=o.modifiers.new('e','EDGE_SPLIT'); x.split_angle=R(50); bpy.context.view_layer.update()
    ev=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); out=bpy.data.meshes.new_from_object(ev)
    for q in cs+[o]: bpy.data.objects.remove(q)
    return out
def car2(loc=(0,0,0),rotz=0,kind='suv',color='#1747c8',plate='GA 07 AB 1234',lights=0,steer=0):
    sp=SPEC[kind]; root=bpy.data.objects.new('car2',None); bpy.context.collection.objects.link(root); root.location=loc; root.rotation_euler=(0,0,rotz)
    X0,X1,W,zb=sp['X0'],sp['X1'],sp['W'],sp['zb']; ft=pchip(*zip(*sp['top'])); fb=pchip(*zip(*sp['belt'])); e=.20
    pm=paintmat(kind,color,plate,lights)
    if kind not in shells: shells[kind]=shell(sp,kind,X0,X1,W,zb,ft,fb,e)
    me=shells[kind].copy(); me.materials.clear(); me.materials.append(pm); o=bpy.data.objects.new('shell',me); bpy.context.collection.objects.link(o); o.parent=root
    blk=mat('blk','#0a0b0d',.6); Rw=sp['R']
    for ax in sp['ax']:
        for sd in(-1,1):
            av=[];af=[];nn=40
            for i in range(nn+1):
                a=math.pi*(1.10*i/nn-.05); av+=[(ax+(Rw+.047)*math.cos(a),sd*(W-.42),Rw+.012+(Rw+.047)*math.sin(a)),(ax+(Rw+.047)*math.cos(a),sd*(W-.045),Rw+.012+(Rw+.047)*math.sin(a))]
                if i: af.append((2*i-2,2*i-1,2*i+1,2*i))
            obj('liner',av,af,blk,root)
            wheel(root,ax,sd*(W-.142),Rw,sd)
    pb=mat('body'+color,color,.3,.2,coat=1); 
    for sd in(-1,1):
        mz=sp['win'][5][1]+.07; mx=sp['win'][5][0]-.12
        bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=24,radius=1,location=(0,0,0)); q=bpy.context.object; q.parent=root; q.location=(mx,sd*(W+.095),mz+.02); q.scale=(.085,.115,.072); q.data.materials.append(pb); [setattr(p,'use_smooth',True) for p in q.data.polygons]
        box((mx-.055,sd*(W+.10),mz+.02),(.07,.17,.105),mat('mir','#1a2028',.03,1),root,bev=.03); box((mx+.02,sd*(W+.0),mz-.04),(.07,.16,.03),blk,root,bev=.012)
    wp=mat('plate','#f7f7f2',.35); ink=mat('ink','#08080a',.5); ind=mat('ind','#1c4fb4',.4); zr=float(fb(X0+.1))
    for fx,s_,z in((X1+.012,1,zb+.145),(X0-.012,-1,zr-.19)):
        if s_>0: fx-=.35*max(0,.42-z)
        box((fx,0,z),(.016,.52,.115),wp,root,bev=.006); text(plate,(fx+s_*.0095,s_*.022,z),.072,ink,root,rot=(R(90),0,R(90*s_)),font=BOLD); box((fx+s_*.002,-s_*.238,z),(.016,.036,.105),ind,root,bev=.002)
    if lights:
        for sy in(-1,1):
            ld=bpy.data.lights.new('sp','SPOT'); ld.energy=lights; ld.color=(1,.94,.84); ld.spot_size=R(66); ld.spot_blend=.8; ld.shadow_soft_size=.05; q=bpy.data.objects.new('sp',ld); bpy.context.collection.objects.link(q); q.parent=root; q.location=(X1+.06,sy*.6,.72); q.rotation_euler=(R(84),0,R(-90))
    return root
def sky(elev=18,rot=120,strength=.12):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; n=w.node_tree.nodes; t=n.new('ShaderNodeTexSky')
    ty=[e.identifier for e in t.bl_rna.properties['sky_type'].enum_items]; t.sky_type='MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in ty else ('NISHITA' if 'NISHITA' in ty else ty[-1]); t.sun_elevation=R(elev); t.sun_rotation=R(rot); t.sun_size=R(1.5); w.node_tree.links.new(t.outputs[0],n['Background'].inputs[0]); n['Background'].inputs[1].default_value=strength; return t
