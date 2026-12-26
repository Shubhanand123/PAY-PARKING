import sys;sys.path.insert(0,'.');from veh import *
k=sys.argv[1]; F=[int(x) for x in sys.argv[2].split(',')]; RES=int(sys.argv[3]); N=24; SF=os.getcwd()+'/saira.ttf'
reset(); world('#dfe8ff',.55); s=bpy.context.scene
root=empty((0,0,0),0,'root')
def rr(w,h,r,n=10):
    p=[]
    for cx,cy,a in((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(n+1): t=R(a+90*i/n); p.append((cx+r*math.cos(t),cy+r*math.sin(t)))
    return p
def slab(poly,th,m,z0=0,bev=.02,seg=3,parent=root):
    """polygon in x,z; front faces -y"""
    n=len(poly); v=[(x,-th/2,z+z0) for x,z in poly]+[(x,th/2,z+z0) for x,z in poly]
    return obj('slab',v,[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],m,parent,bev=bev,seg=seg)
def skin(png,poly,w,h,y,z0,back=False,rough=.35,metal=0,coat=0,parent=root):
    n=len(poly); o=obj('skin',[(x,y,z+z0) for x,z in poly],[tuple(range(n))],bpy.data.materials.new('sk'+png),parent,smooth=False); me=o.data; uv=me.uv_layers.new()
    for l in me.loops:
        x,z=poly[l.vertex_index]; u=x/w+.5; uv.data[l.index].uv=(1-u if back else u,z/h+.5)
    m=me.materials[0]; m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.getcwd()+'/'+png); t.extension='EXTEND'; nt.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.05; return o
def raised(t,x,z,size,m,y,ext,z0):
    o=text(t,(x,y,z+z0),size,m,root,rot=(R(90),0,0),ext=ext,font=SF); o.data.bevel_depth=.006; o.data.bevel_resolution=3; return o
floor=True; tgt=(0,0,1.0); eye=(0,-7.4,2.1); lens=70
if k=='bay':
    root.rotation_euler=(0,0,0); w,h=3.6,5.2; side=mat('tile','#143a9c',.4,coat=.6); wl=mat('pl2','#f6f8fc',.5); pv=[(x,y) for x,y in rr(w,h,.3)]; n=len(pv)
    obj('tile',[(x,y,0) for x,y in pv]+[(x,y,.34) for x,y in pv],[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],mat('tl2','#1b46b8',.85),root,bev=.05,seg=5)
    z=.345; box((-1.45,.56,z),(.12,3.3,.012),wl,root,bev=.003); box((1.45,.56,z),(.12,3.3,.012),wl,root,bev=.003); box((0,2.27,z),(3.02,.12,.012),wl,root,bev=.003)
    text('GA 07 AB 1234',(0,-1.50,z),.80,wl,root,ext=.01,font=SF); text('1 month pass',(-.87,-2.17,z),.25,wl,root,ext=.006,font=PJ); text('Till 26 Jan 2027',(.68,-2.17,z),.25,wl,root,ext=.006,font=PJ)
    c=car2((0,.62,.34),R(-90),'suv','#f3f5f8'); c.parent=root; c.scale=(.7,.7,.7); tgt=(0,0,.45); eye=(0,-10.2,7.6); lens=74
elif k=='plate':
    w,h=4.0,1.2; P=rr(w,h,.12); al=mat('alu','#c9ced8',.32,1); slab(P,.07,al,.72,bev=.02); bl=mat('pb','#1b46b8',.3,coat=.8)
    skin('tx_plate_blank.png',P,w,h,-.037,.72,rough=.3,coat=.5); skin('tx_plate1.png',P,w,h,.037,.72,True,.38,.8)
    raised('GA 07 AB 1234',.5*0+w*(.25+.72/2-.5),h*(.5-.42),.80,bl,-.045,.018,.72)
    for x,z in((-.0,.505),(0,-.31)): pass
    for x in(-1.86,1.86): 
        cyl((x,-.05,.72+.34),.045,.03,al,root,rot=(R(90),0,0),bev=.008)
    tgt=(0,0,.70); eye=(0,-8.1,2.0)
elif k=='card':
    w,h=3.37,2.12; P=rr(w,h,.15); ed=mat('edge','#8fb0f2',.2,1); slab(P,.05,ed,1.1,bev=.012); skin('tx_card0.png',P,w,h,-.0262,1.1,rough=.3,metal=.75,coat=.5); skin('tx_card1.png',P,w,h,.0262,1.1,True,.34,.6,.4); tgt=(0,0,1.06); eye=(0,-8.4,2.3)
elif k=='tag':
    w,h=1.5,1.5*1150/520; P=rr(w,h,.135); hz=h*.5-(h*.036+.23*w); body=mat('tagm','#f97316',.35,coat=.5)
    hr=.23*w; ang=[R(30+i*6) for i in range(0,57)] # open slot at upper right
    out=[(x,z) for x,z in P]
    # key-hole outline: enter from the right edge through the slit, go round the hole, come back
    si=min(range(len(out)),key=lambda i:(abs(out[i][0]-w/2)+abs(out[i][1]-(h/2-.135))))
    hole=[(hr*math.cos(a),hz+hr*math.sin(a)) for a in [R(16+i*(352-16)/48) for i in range(48+1)]]
    # right side runs from bottom right up to (w/2, h/2-r); order of P is counter clockwise starting at right,top arc start
    poly=[(w/2,hole[0][1]+.10)]+out+[(w/2,hole[-1][1]+.10)]+hole[::-1]
    slab(poly,.05,body,h/2+.02,bev=.012); skin('tx_tag0.png',poly,w,h,-.0262,h/2+.02,rough=.35,coat=.5); skin('tx_tag1.png',poly,w,h,.0262,h/2+.02,True,.35,0,.5); tgt=(0,0,h/2+.02); eye=(0,-8.4,2.3)
elif k in('gate','meter','sign'):
    def tx(t,x,z,size,m,y,f=SF,back=False,p=None,ext=.008):
        o=text(t,(-x if back else x,-y if back else y,z),size,m,p or root,rot=(R(90),0,R(180) if back else 0),ext=ext,font=f); return o
    navy=mat('nv','#10205a',.35,coat=.6); blue=mat('bl','#1b46b8',.32,coat=.8); wh=mat('w8','#f6f8fc',.4,coat=.4); org=mat('og','#f97316',.35,coat=.5); dk=mat('dk8','#14161c',.55); al=mat('al8','#c5cbd6',.25,1)
    if k=='gate':
        cx=-1.25; pl=rr(3.9,1.5,.2)
        box((0,0,.07),(3.9,1.35,.14),navy,root,bev=.05,seg=5)
        box((cx,0,.86),(.52,.52,1.46),blue,root,bev=.09,seg=6); box((cx,0,1.62),(.40,.40,.07),dk,root,bev=.03); cyl((cx,0,1.72),.10,.13,mat('bcn','#ffb21a',.3,emit=2.2),root,bev=.04)
        for b in(0,1): tx('P',-cx if b else cx,.95,.62,wh,-.262,back=b)
        for y in(-.33,.33): cyl((cx,y,1.36),.14,.10,dk,root,rot=(R(90),0,0),bev=.02)
        for y in(-.33,): 
            n=9; seg=2.95/n
            for i in range(n): box((cx+.12+seg*(i+.5),y,1.36),(seg,.07,.17),org if i%2==0 else wh,root,bev=.008)
        for x in(-.35,1.25): box((x,-.33,1.16),(.045,.03,.28),al,root,bev=.006)
        slab(rr(2.36,.66,.09),.07,wh,.74,bev=.018).location=(.45,-.33,0)
        for b in(0,1): tx('GA 07 AB 1234',.45,.63 if 0 else .655,.50,navy,-.372 if not b else .288+.002,back=False) if not b else text('GA 07 AB 1234',(.45,-.33+.042,.655),.50,navy,root,rot=(R(90),0,R(180)),ext=.008,font=SF)
        box((1.62,-.33,.40),(.07,.07,.56),al,root,bev=.01)
        tgt=(0,0,.92); eye=(0,-8.7,2.6)
    elif k=='meter':
        w,h=3.3,2.5; slab(rr(w,h,.38),.95,navy,h/2+.02,bev=.09,seg=6)
        for b in(-1,1): slab(rr(w-.34,h-.34,.24),.05,blue,h/2+.02,bev=.015).location=(0,b*.475,0)
        slab(rr(2.1,1.16,.12),.06,dk,1.52,bev=.02).location=(0,-.49,0); D=[('2','3','4'),('0','1','2')]
        for q,(x,ds) in enumerate(((-.48,D[0]),(.48,D[1]))):
            cyl((x,-.17,1.52),.56,.90,wh,root,rot=(0,R(90),0),bev=.02)
            for j,d in enumerate(ds):
                a=R((j-1)*46); r=.568; text(d,(x,-.17-r*math.cos(a),1.52-r*math.sin(a)*1.0-.0),.86,navy,root,rot=(R(90)-(-a),0,0),ext=.004,font=SF)
        for z in(2.02,1.02): box((0,-.60,z),(2.1,.30,.16),dk,root,bev=.03)
        for x in(-1.0,1.0): box((x,-.60,1.52),(.12,.30,1.12),dk,root,bev=.03)
        box((0,-.60,1.52),(.07,.30,.95),dk,root,bev=.01)
        tx('days left',0,.70,.30,wh,-.507,PJ); tx('GA 07 AB 1234',0,.335,.34,wh,-.507)
        tx('GA 07 AB 1234',0,1.45,.50,wh,-.507,back=True); tx('1 month pass',0,1.05,.24,wh,-.507,PJ,True); tx('Till 26 Jan 2027',0,.72,.24,wh,-.507,PJ,True)
        tgt=(0,0,1.24); eye=(0,-8.3,2.6)
    else:
        cyl((0,0,.05),.55,.10,navy,root,bev=.03); cyl((0,0,1.75),.05,3.3,al,root,bev=.01)
        slab(rr(1.72,1.72,.2),.13,blue,2.60,bev=.02)
        for y in(-.066,.066):
            o=slab(rr(1.60,1.60,.16),.012,wh,2.60,bev=.002); o.location=(0,y,0); o=slab(rr(1.50,1.50,.13),.016,blue,2.60,bev=.002); o.location=(0,y,0)
        for b in(0,1): tx('P',0,2.60,1.62,wh,-.077,back=b)
        for zc,H in((1.22,.86),):
            slab(rr(2.62,H,.12),.13,wh,zc,bev=.02)
            for y in(-.066,.066): o=slab(rr(2.62-.14,H-.14,.08),.012,mat('rim','#1b46b8',.35),zc,bev=.002); o.location=(0,y,0); o=slab(rr(2.62-.20,H-.20,.06),.016,wh,zc,bev=.002); o.location=(0,y,0)
            for b in(0,1): tx('GA 07 AB 1234',0,zc+.09,.49,navy,-.077,back=b); tx('Till 26 Jan 2027',0,zc-.235,.17,navy,-.077,PJ,b)
        tgt=(0,0,1.76); eye=(0,-8.7,2.6)
elif k=='tyre':
    zc=1.16; g=empty((0,0,zc),0,'g'); g.parent=root; g.rotation_euler=(R(90),0,0); ty=mat('tyre3','#15161a',.62); al=mat('ral','#c5cbd6',.22,1)
    prof=[(.76,.17),(.84,.215),(.98,.20),(1.02,.15),(1.02,-.15),(.98,-.20),(.84,-.215),(.76,-.17)]; a=96; v=[];f=[]; m=len(prof)
    for i in range(a):
        t=2*math.pi*i/a
        for r,z in prof: v.append((r*math.cos(t),r*math.sin(t),z))
    for i in range(a):
        for j in range(m): f.append((i*m+j,((i+1)%a)*m+j,((i+1)%a)*m+(j+1)%m,i*m+(j+1)%m))
    obj('tyr',v,f,ty,g,bev=.02)
    for i in range(30):
        t=2*math.pi*i/30
        for sd in(-1,1): box((1.035*math.cos(t+sd*.045),1.035*math.sin(t+sd*.045),sd*.095),(.075,.135,.185),ty,g,bev=.018,rot=(0,0,t+sd*.35*0))
    torus((0,0,.17),.775,.022,al,g,a=96); torus((0,0,-.17),.775,.022,al,g,a=96)
    C=[(.765*math.cos(2*math.pi*i/96),.765*math.sin(2*math.pi*i/96)) for i in range(96)]; slab(C,.30,mat('dsc','#1b46b8',.4,coat=.6),zc,bev=.01); skin('tx_tyre0.png',C,1.53,1.53,-.1515,zc,rough=.28,coat=.6); skin('tx_tyre1.png',C,1.53,1.53,.1515,zc,True,.28,0,.6)
    box((0,0,zc+1.12),(.26,.12,.24),ty,root,bev=.05); torus((0,0,zc+1.40),.27,.03,al,root,rot=(R(90),0,R(24)),a=64); tgt=(0,0,1.40); eye=(0,-7.7,2.5)
fl=box((0,0,-.5),(60,60,1),mat('fl','#ffffff',.9),bev=0); fl.is_shadow_catcher=True
area((-4,-5,6),(0,0,1),3.2,340); area((5,-3.5,3.5),(0,0,1),2.2,170,(.9,.95,1)); area((0,5,5),(0,0,1),3,260); area((-1.5,-8,1.0),(0,0,1),1.5,50)
if k=='bay': area((-5,-6,9),(0,0,0),4,380)
cam(eye,tgt,lens); s.render.use_persistent_data=True
for i in F:
    if RES>400 and os.path.exists(f'pv/{k}_{i:02d}.png'): continue
    root.rotation_euler=(0,0,2*math.pi*i/N); render(f'pv/{k}_{i:02d}.png' if RES>400 else f'pt_{k}_{i:02d}.png',RES,RES,1,14,True)
