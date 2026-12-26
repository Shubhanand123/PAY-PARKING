from props import *
def empty(loc,rotz,name):
    r=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(r); r.location=loc; r.rotation_euler=(0,0,rotz); return r
def tube(pts,r,m,parent,cyc=False):
    cu=bpy.data.curves.new('tb','CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=4; cu.resolution_u=8; s=cu.splines.new('BEZIER'); s.bezier_points.add(len(pts)-1); s.use_cyclic_u=cyc
    for b,p in zip(s.bezier_points,pts): b.co=p; b.handle_left_type=b.handle_right_type='AUTO'
    cu.use_fill_caps=True; o=bpy.data.objects.new('tb',cu); bpy.context.collection.objects.link(o); o.data.materials.append(m); o.parent=parent; return o
def blob(secs,m,parent,sub=2):
    """loft: list of (x,z,halfwidth,halfheight)"""
    v=[];f=[];k=8
    for x,z,w,h in secs:
        for j in range(k): a=2*math.pi*(j+.5)/k; v.append((x,w*math.cos(a)*1.12,z+h*math.sin(a)*1.12))
    n=len(secs); f=[(i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j) for i in range(n-1) for j in range(k)]+[tuple(range(k)),tuple((n-1)*k+j for j in range(k))]
    return obj('blob',v,f,m,parent,sub=sub)
def bwheel(root,x,R_,w,rimc='#aeb6c2',spokes=6):
    q=empty((0,0,0),0,'bw'); q.parent=root; q.location=(x,0,R_); q.rotation_euler=(R(90),0,0); ty=mat('tyre2','#101114',.72); al=mat('ral'+rimc,rimc,.28,.9); dk=mat('alloyd','#17191e',.35,.6)
    torus((0,0,0),R_-w*.5,w*.55,ty,q,a=56,b=14); torus((0,0,0),R_-w*1.15,.014,al,q); cyl((0,0,0),.05,w*1.1,al,q,bev=.008); cyl((0,0,.03),R_*.42,.008,mat('disc','#8d929b',.35,1),q)
    for k in range(spokes): a=2*math.pi*k/spokes; L=R_-w*1.1; box((L/2*math.cos(a),L/2*math.sin(a),0),(L,.026,.022),dk if rimc!='#aeb6c2' else al,q,bev=.006,rot=(0,0,a))
def bike(loc=(0,0,0),rotz=0,color='#c4281f',plate='GA 07 K 4821'):
    r=empty(loc,rotz,'bike'); p=mat('bk'+color,color,.25,.15,coat=1); blk=mat('bblk','#121317',.5); seat=mat('seat','#1c1a1a',.65,bump=.15,scale=80); ch=mat('chrome','#dfe4ee',.18,1); eng=mat('eng','#7d838d',.4,.8); hl=mat('bhl','#fff8ea',.1,emit=1.6)
    bwheel(r,.70,.30,.10); bwheel(r,-.66,.30,.125)
    blob([(-.02,.80,.05,.05),(.05,.82,.125,.09),(.20,.85,.165,.115),(.36,.87,.15,.11),(.46,.86,.07,.06)],p,r); cyl((.24,0,.975),.035,.014,ch,r,bev=.004)
    blob([(-.80,.86,.05,.02),(-.72,.855,.10,.035),(-.42,.80,.13,.045),(-.12,.765,.12,.05),(.03,.80,.06,.04)],seat,r)
    blob([(-.92,.86,.03,.02),(-.80,.80,.085,.05),(-.50,.70,.11,.07),(-.20,.66,.09,.06)],p,r); box((-.94,0,.83),(.03,.13,.05),mat('btl','#e0190f',.2,emit=1),r,bev=.012)
    blob([(-.10,.42,.10,.10),(.08,.42,.14,.16),(.26,.46,.12,.14),(.34,.46,.05,.06)],eng,r); 
    for z in(.50,.54,.58,.62,.66): box((.17,0,z),(.22,.26,.014),eng,r,bev=.004)
    tube([(.42,-.06,.62),(.30,-.11,.28),(-.10,-.13,.24),(-.75,-.17,.38)],.032,ch,r); cyl((-.62,-.17,.36),.048,.42,blk,r,rot=(0,R(98),0),bev=.012)
    for s in(-1,1):
        tube([(.70,s*.085,.30),(.60,s*.085,.62),(.50,s*.085,.94)],.024,ch,r); tube([(-.66,s*.09,.30),(-.35,s*.08,.36),(-.1,s*.06,.40)],.022,blk,r); tube([(-.60,s*.11,.36),(-.50,s*.11,.70)],.03,p if 0 else ch,r)
        tube([(.50,0,1.00),(.46,s*.14,1.03),(.40,s*.30,1.045)],.014,ch,r); tube([(.41,s*.27,1.045),(.36,s*.39,1.045)],.022,blk,r); tube([(.44,s*.24,1.05),(.46,s*.30,1.17)],.007,blk,r); blob([(.44,1.20,.03,.02),(.46,1.20,.065,.04),(.48,1.20,.03,.02)],blk,r,1).location=(0,s*.32,0)
        tube([(.44,s*.30,1.035),(.46,s*.39,1.03)],.007,ch,r)
    cyl((.60,0,.92),.088,.12,blk,r,rot=(0,R(90),0),bev=.03); cyl((.665,0,.92),.074,.02,hl,r,rot=(0,R(90),0),bev=.008); box((.50,0,1.02),(.09,.15,.05),blk,r,bev=.02); cyl((.49,-.035,1.05),.032,.01,ch,r); cyl((.49,.035,1.05),.032,.01,ch,r)
    blob([(.42,.60,.045,.012),(.56,.645,.06,.014),(.72,.65,.062,.014),(.90,.57,.05,.012)],p,r,2); box((-.97,0,.66),(.012,.20,.13),mat('plate','#f7f7f2',.35),r,bev=.004); return r
def scooter(loc=(0,0,0),rotz=0,color='#f0b323'):
    r=empty(loc,rotz,'scooter'); p=mat('sc'+color,color,.25,.0,coat=1); blk=mat('bblk','#121317',.5); seat=mat('seat2','#3a2a22',.6); ch=mat('chrome','#dfe4ee',.18,1); hl=mat('bhl','#fff8ea',.1,emit=1.6)
    bwheel(r,.62,.225,.10); bwheel(r,-.52,.225,.11)
    blob([(-.88,.62,.05,.05),(-.78,.60,.15,.13),(-.52,.55,.20,.20),(-.22,.52,.17,.19),(-.10,.44,.12,.12)],p,r); blob([(-.80,.80,.07,.02),(-.68,.80,.14,.045),(-.38,.79,.155,.05),(-.12,.77,.12,.045),(-.05,.75,.05,.02)],seat,r)
    box((.12,0,.30),(.52,.34,.06),p,r,bev=.025); box((.12,0,.335),(.44,.28,.012),blk,r,bev=.004)
    v=[];f=[]
    for i,(x,z,w) in enumerate([(.36,.30,.17),(.44,.45,.20),(.47,.62,.21),(.44,.80,.17),(.40,.92,.09)]):
        for y in(-1,-.6,0,.6,1): v.append((x+.06*(1-y*y),y*w,z))
    for i in range(4):
        for j in range(4): f.append((i*5+j,i*5+j+1,(i+1)*5+j+1,(i+1)*5+j))
    o=obj('apron',v,f,p,r,sub=2); x=o.modifiers.new('so','SOLIDIFY'); x.thickness=.035
    blob([(.44,.44,.05,.02),(.56,.47,.075,.03),(.70,.46,.075,.03),(.84,.36,.05,.02)],p,r); blob([(.32,.98,.05,.03),(.40,1.0,.13,.07),(.50,.99,.12,.075),(.56,.97,.06,.05)],p,r); cyl((.55,0,.98),.062,.03,hl,r,rot=(0,R(90),0),bev=.01)
    for s in(-1,1):
        tube([(.40,s*.1,1.0),(.34,s*.24,1.02)],.016,ch,r); tube([(.35,s*.22,1.02),(.29,s*.35,1.015)],.024,blk,r); tube([(.38,s*.2,1.03),(.40,s*.26,1.18)],.007,ch,r); cyl((.40,s*.27,1.2),.055,.016,ch,r,rot=(0,R(80),0),bev=.004)
    tube([(-.86,-.1,.76),(-.98,0,.78),(-.86,.1,.76)],.012,ch,r); box((-.90,0,.64),(.03,.12,.06),mat('btl','#e0190f',.2,emit=1),r,bev=.012); box((-.93,0,.50),(.012,.2,.13),mat('plate','#f7f7f2',.35),r,bev=.004); return r
def bus(loc=(0,0,0),rotz=0,color='#f4f6fa',band='#0c3ab4',plate='GA 03 T 2040'):
    """front +x, 10.6 long, 2.5 wide, 3.15 high"""
    r=empty(loc,rotz,'bus'); L=10.6;W=2.5; p=mat('bs'+color,color,.28,coat=1); b=mat('bb'+band,band,.28,coat=1); gl=mat('glass','#0b1220',.05,0,coat=1); blk=mat('blk','#0a0b0d',.6); al=mat('almn','#c5cbd6',.3,.9); hl=mat('bhl','#fff8ea',.1,emit=1.6); tl=mat('btl','#e0190f',.2,emit=1)
    h=L/2; prof=[(-h,.42),(-h-.03,1.4),(-h+.10,2.75),(-h+.38,3.02),(h-.75,3.02),(h-.32,2.86),(h-.05,1.7),(h+.03,1.1),(h,.42)]
    body=prism(prof,W,p,r,bev=.13,seg=6)
    for x in(-2.9,3.05):
        c=cyl((x,0,.50),.60,3,blk,r,rot=(R(90),0,0)); bool_cut(body,c); box((x,0,.7),(1.25,2.1,.7),blk,r,bev=.05)
        for s in(-1,1): wheel(r,x,s*1.10,.49,s)
    for s in(-1,1):
        y=s*(W/2+.004); box((-.15,y,2.06),(9.0,.03,.92),gl,r,bev=.012)
        for k in range(1,7): box((-4.65+k*1.285,y+s*.006,2.06),(.06,.03,.92),blk,r,bev=.004)
        box((-.05,y,1.22),(10.2,.022,.34),b,r,bev=.005); box((-.05,y,.97),(10.2,.022,.05),mat('or','#f97316',.35,coat=.6),r,bev=.003)
        for k in range(5): box((-4.4+k*.95 if k<1 else -1.6+k*.95,y,.70),(.8,.012,.32),mat('hatch','#e1e5ec',.35),r,bev=.004)
        o=img_plane(LOGO,2.0,1.0,(-.0,y+s*.016,1.24),(R(90),0,0 if s<0 else R(180)),.2,r,alpha=True); o.scale=(.62,.62,.62)
        tube([(h-.10,s*1.15,2.55),(h+.28,s*1.36,2.62),(h+.34,s*1.40,2.35)],.03,blk,r); box((h+.32,s*1.42,2.12),(.10,.22,.46),blk,r,bev=.04)
    d=V((h-.05,0,1.7))-V((h-.32,0,2.86)); a=math.atan2(h-.05-(h-.32),2.86-1.7); box((h-.165,0,2.26),(.05,2.24,1.16),gl,r,bev=.02,rot=(0,-a,0)); box((h-.012,0,1.55),(.05,2.24,.32),gl,r,bev=.02,rot=(0,-R(6),0))
    box((h-.385,0,2.84),(.09,1.5,.2),blk,r,bev=.02,rot=(0,-R(40),0)); 
    for s in(-1,1): box((h+.012,s*.92,.84),(.07,.42,.18),hl,r,bev=.05); box((-h-.03,s*1.02,1.05),(.05,.22,.42),tl,r,bev=.03); tube([(h-.01,s*.12,1.62),(h-.1,s*.62,2.25)],.012,blk,r)
    box((h+.03,0,.55),(.09,2.3,.2),blk,r,bev=.04); box((-h-.03,0,.55),(.09,2.3,.2),blk,r,bev=.04); box((-h+.03,0,2.15),(.05,1.9,.8),gl,r,bev=.02,rot=(0,R(5),0))
    # roof
    rf=mat('roofw','#e6eaf1',.4,coat=.4); box((-1.9,0,3.12),(2.7,1.65,.24),rf,r,bev=.09,seg=5)
    for y in(-.45,.45):
        cyl((-1.35,y,3.245),.30,.03,blk,r,bev=.008); cyl((-2.45,y,3.245),.30,.03,blk,r,bev=.008)
        for x in(-1.35,-2.45):
            for q in range(3): torus((x,y,3.262),.09+.08*q,.007,al,r,a=30,b=6)
            box((x,y,3.262),(.58,.03,.012),al,r,bev=.003); box((x,y,3.262),(.03,.58,.012),al,r,bev=.003)
    box((1.05,0,3.035),(2.9,1.6,.04),b,r,bev=.015); img_plane(LOGO,2.5,1.25,(1.05,0,3.062),(0,0,0),.3,r,alpha=True); box((3.35,0,3.05),(.75,.75,.10),rf,r,bev=.035)
    for y in(-.98,.98): box((.1,y,3.035),(8.6,.05,.035),b,r,bev=.01)
    text('PARKER',(-4.25,0,3.03),.62,b,r,rot=(0,0,R(90)),font=PJ) if 0 else None
    for s,x in((1,h+.075),(-1,-h-.08)): box((x,0,.72),(.012,.56,.13),mat('plate','#f7f7f2',.35),r,bev=.004); text(plate,(x+s*.008,0,.72),.085,mat('ink','#08080a',.5),r,rot=(R(90),0,R(90*s)),font=BOLD)
    return r

def auto(loc=(0,0,0),rotz=0):
    r=empty(loc,rotz,'auto'); y=mat('ay','#f2b10e',.3,coat=1); k=mat('ak','#17181c',.75,bump=.2,scale=40); g=mat('glass','#0b1220',.05,0,coat=1); bwheel(r,1.05,.22,.1)
    prism([(-1.3,.35),(-1.36,.9),(-1.2,1.05),(.45,1.0),(.95,.95),(1.25,.6),(1.2,.35)],1.25,y,r,bev=.1,seg=5); prism([(-1.25,1.0),(-1.2,1.62),(-1.0,1.74),(.35,1.74),(.55,1.64),(.86,1.05)],1.27,k,r,bev=.12,seg=5); box((.72,0,1.33),(.03,1.0,.5),g,r,rot=(0,-R(28),0)); box((.98,0,.96),(.36,.34,.06),y,r,bev=.03)
    for s in(-1,1): blob([(.60,1.2,.03,.04),(.66,1.2,.07,.07),(.72,1.2,.03,.04)],k,r,1).location=(0,s*.76,0)
    return r
def truck(loc=(0,0,0),rotz=0):
    r=empty(loc,rotz,'truck'); c=mat('tc','#d8571b',.3,coat=1); w=mat('tw','#dfe4ec',.45); g=mat('glass','#0b1220',.05,0,coat=1); k=mat('blk','#0a0b0d',.6); box((-1.0,0,1.75),(5.1,2.3,2.3),w,r,bev=.05)
    for i in range(9): box((-3.3+i*.58,0,2.91),(.05,2.24,.04),mat('tr','#b9c2d0',.5),r,bev=.01)
    prism([(1.65,.5),(1.65,2.35),(1.85,2.5),(2.75,2.45),(3.15,1.6),(3.2,.5)],2.15,c,r,bev=.1,seg=5); box((2.97,0,2.0),(.04,1.85,.86),g,r,rot=(0,-R(25),0))
    for s in(-1,1): box((2.95,s*1.24,1.9),(.1,.2,.4),k,r,bev=.04)
    return r
