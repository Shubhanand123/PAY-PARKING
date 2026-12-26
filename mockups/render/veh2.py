from veh import *
SF=os.getcwd()+'/saira.ttf' if 'os' in globals() else 'saira.ttf'
# side-view versions of the auto and the truck, and two small objects for the buttons
def auto2(loc=(0,0,0),rotz=0):
    r=empty(loc,rotz,'auto2'); y=mat('ay2','#eda200',.3,coat=1); k=mat('ak2','#1a1c21',.7,bump=.12,scale=50); g=mat('gl2','#22324f',.05,0,coat=1); b=mat('blk','#0a0b0d',.6); al=mat('almn','#c5cbd6',.3,.9)
    for x,s in((-.82,-1),(-.82,1)): wheel(r,x,s*.56,.23,s)
    bwheel(r,1.02,.23,.12)
    body=prism([(-1.28,.30),(-1.36,.62),(-1.30,1.02),(-.62,1.02),(-.56,.52),(.42,.46),(.58,.92),(.86,.98),(1.16,.74),(1.24,.46),(1.10,.36),(.70,.27)],1.28,y,r,bev=.07,seg=5)
    c=cyl((-.82,0,.23),.30,3,b,r,rot=(R(90),0,0)); bool_cut(body,c)
    box((1.10,0,.42),(.50,.17,.10),y,r,bev=.05,rot=(0,R(8),0))
    prism([(-1.30,1.02),(-1.26,1.66),(-1.08,1.80),(.36,1.82),(.62,1.72),(.58,1.62),(-.62,1.58),(-.66,1.02)],1.30,k,r,bev=.05,seg=5)
    box((-.75,0,.98),(.24,1.14,.80),mat('st','#7a1f1a',.6),r,bev=.09,seg=5); box((-.38,0,.62),(.62,1.10,.20),mat('st','#7a1f1a',.6),r,bev=.08,seg=5); box((.36,0,.72),(.30,.48,.18),b,r,bev=.06)
    for s in(-1,1):
        tube([(.88,s*.56,.96),(.72,s*.58,1.36),(.56,s*.59,1.70)],.026,b,r); tube([(-.60,s*.62,1.02),(-.62,s*.62,1.58)],.022,b,r); box((-.1,s*.645,.36),(.9,.012,.05),mat('or','#f97316',.35,coat=.6),r,bev=.004)
        tube([(.80,s*.60,1.18),(.92,s*.76,1.26)],.012,b,r); box((.92,s*.80,1.30),(.05,.13,.17),b,r,bev=.03)
    box((.73,0,1.33),(.018,1.08,.68),g,r,bev=.006,rot=(0,-R(24),0)); cyl((1.13,0,.84),.10,.08,al,r,rot=(0,R(78),0),bev=.02); cyl((1.175,0,.832),.082,.02,mat('ahl','#fff6df',.1,emit=1.4),r,rot=(0,R(78),0),bev=.008)
    tube([(.76,-.30,1.02),(.70,0,.98),(.76,.30,1.02)],.02,al,r)
    return r
def truck2(loc=(0,0,0),rotz=0):
    r=empty(loc,rotz,'truck2'); c=mat('tc','#d4480c',.3,coat=1); w=mat('tw','#eef1f6',.4,coat=.3); g=mat('glass','#0b1220',.05,0,coat=1); k=mat('blk','#0a0b0d',.6); al=mat('almn','#c5cbd6',.3,.9); b=mat('bb#0c3ab4','#0c3ab4',.28,coat=1)
    box((-.2,0,.66),(6.4,.9,.24),k,r,bev=.03); box((-1.0,0,1.92),(5.0,2.3,2.16),w,r,bev=.05)
    for s in(-1,1):
        for i in range(12): box((-3.3+i*.42,s*1.156,1.92),(.035,.02,1.96),mat('tr','#ccd4e0',.5),r,bev=.006)
        box((-1.0,s*1.166,1.02),(4.9,.02,.20),b,r,bev=.005); o=img_plane(LOGO,2.0,1.0,(-1.0,s*1.176,1.95),(R(90),0,0 if s<0 else R(180)),0,r,alpha=True)
    bp=box((-1.0,-1.170,1.95),(2.3,.012,1.15),b,r,bev=.02); box((-1.0,1.170,1.95),(2.3,.012,1.15),b,r,bev=.02)
    cab=prism([(1.62,.52),(1.62,2.42),(1.82,2.60),(2.72,2.54),(3.12,1.55),(3.22,1.35),(3.22,.52)],2.16,c,r,bev=.10,seg=6)
    for x in(-2.35,2.45):
        if x>0: bool_cut(cab,cyl((x,0,.46),.60,3,k,r,rot=(R(90),0,0)))
        for s in(-1,1): wheel(r,x,s*.98,.47,s)
    box((-2.35,0,.72),(.9,1.5,.3),k,r,bev=.05)
    d=math.atan2(.40,.99); box((2.935,0,2.05),(.03,1.86,.92),g,r,bev=.01,rot=(0,-d,0))
    for s in(-1,1):
        prism([(1.85,1.55),(1.85,2.32),(2.62,2.32),(2.92,1.55)],.02,g,r,bev=.006).location=(0,s*1.082,0)
        box((2.1,s*1.09,1.32),(.22,.02,.05),k,r,bev=.008); tube([(2.86,s*1.06,2.2),(3.0,s*1.26,2.25)],.02,k,r); box((3.0,s*1.30,2.0),(.08,.2,.48),k,r,bev=.04)
        box((3.225,s*.82,.98),(.05,.36,.17),mat('bhl','#fff8ea',.1,emit=1.6),r,bev=.03)
    box((3.225,0,1.0),(.04,1.1,.22),k,r,bev=.02); box((3.25,0,.60),(.12,2.16,.22),k,r,bev=.04)
    return r
def tile(w,h,c='#1b46b8'):
    p=[]
    for cx,cy,a in((w/2-.3,h/2-.3,0),(-w/2+.3,h/2-.3,90),(-w/2+.3,-h/2+.3,180),(w/2-.3,-h/2+.3,270)):
        for i in range(11): t=R(a+9*i); p.append((cx+.3*math.cos(t),cy+.3*math.sin(t)))
    n=len(p); return obj('tile',[(x,y,0) for x,y in p]+[(x,y,.34) for x,y in p],[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],mat('tl2'+c,c,.6,coat=.3),None,bev=.06,seg=5)
def bookobj():
    tile(4.6,3.2); wl=mat('pl2','#f6f8fc',.5); z=.345
    box((0,1.2,z),(3.8,.13,.012),wl,bev=.003); box((0,-1.2,z),(3.8,.13,.012),wl,bev=.003); box((-1.84,0,z),(.13,2.5,.012),wl,bev=.003)
    for x,y in((1.35,-.62),(1.35,.62)):
        o=mat('cone','#ee5a08',.4,coat=.4); box((x,y,.39),(.62,.62,.08),o,bev=.03); cyl((x,y,.88),.235,.92,o,r2=.05,bev=.01); cyl((x,y,.92),.172,.22,mat('pl3','#ffffff',.4),r2=.128)
    text('P',(-.55,0,z),2.0,wl,rot=(0,0,0),ext=.02,font=SF)
def msgobj():
    p=[];w,h=3.6,2.4
    for cx,cy,a in((w/2-.55,h/2-.55,0),(-w/2+.55,h/2-.55,90),(-w/2+.55,-h/2+.55,180),(w/2-.55,-h/2+.55,270)):
        if a==270: p+= [(-.95,-h/2),(-1.0,-h/2-.75),(-.1,-h/2)]
        for i in range(11): t=R(a+9*i); p.append((cx+.55*math.cos(t),cy+.55*math.sin(t)))
    r=empty((0,0,2.0),R(-14),'m'); prism(p,.62,mat('mo','#ee5a08',.35,coat=.6),r,bev=.12,seg=6)
    for x in(-.85,0,.85): o=cyl((x,-.36,0),.25,.16,mat('pl3','#ffffff',.4),r,rot=(R(90),0,0),bev=.05)
