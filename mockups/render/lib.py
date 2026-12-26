import bpy,bmesh,math,random,sys,os
from mathutils import Vector as V, Matrix
R=math.radians
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.use_denoising=True; s.cycles.denoiser='OPENIMAGEDENOISE'
    s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'; s.cycles.max_bounces=4; s.render.threads_mode='AUTO'
    return s
def hexc(h):
    h=h.lstrip('#'); return tuple((lambda c:c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4)(int(h[i:i+2],16)/255) for i in (0,2,4))+(1,)
M={}
def mat(name,col='#ffffff',rough=.5,metal=0,emit=0,coat=0,trans=0,noise=0,scale=60,bump=0):
    if name in M and M[name].name: return M[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; b=n['Principled BSDF']
    b.inputs['Base Color'].default_value=hexc(col); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.04; b.inputs['Transmission Weight'].default_value=trans
    if emit: b.inputs['Emission Color'].default_value=hexc(col); b.inputs['Emission Strength'].default_value=emit
    if noise or bump:
        t=n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=8; tc=n.new('ShaderNodeTexCoord'); l.new(tc.outputs['Object'],t.inputs['Vector'])
        if noise:
            mx=n.new('ShaderNodeMix'); mx.data_type='RGBA'; c=hexc(col); mx.inputs[6].default_value=tuple(x*(1-noise) for x in c[:3])+(1,); mx.inputs[7].default_value=tuple(min(1,x*(1+noise)) for x in c[:3])+(1,); l.new(t.outputs['Fac'],mx.inputs[0]); l.new(mx.outputs[2],b.inputs['Base Color'])
        if bump:
            bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.02; l.new(t.outputs['Fac'],bp.inputs['Height']); l.new(bp.outputs['Normal'],b.inputs['Normal'])
    M[name]=m; return m
def obj(name,verts,faces,m,parent=None,bev=0,seg=4,sub=0,smooth=True):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update(); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); me.materials.append(m); o.parent=parent
    if bev: x=o.modifiers.new('b','BEVEL'); x.width=bev; x.segments=seg; x.limit_method='ANGLE'; x.angle_limit=R(25); x.harden_normals=False
    if sub: x=o.modifiers.new('s','SUBSURF'); x.levels=x.render_levels=sub
    if smooth:
        for p in me.polygons: p.use_smooth=True
        if not sub: x=o.modifiers.new('w','WEIGHTED_NORMAL'); x.keep_sharp=True
    return o
def box(c,s,m,parent=None,bev=.02,rot=(0,0,0),seg=3,name='box'):
    x,y,z=[a/2 for a in s]; v=[(i*x,j*y,k*z) for i in(-1,1) for j in(-1,1) for k in(-1,1)]
    o=obj(name,v,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,parent,bev=min(bev,min(s)/2.05),seg=seg); o.location=c; o.rotation_euler=rot; return o
def cyl(c,r,h,m,parent=None,rot=(0,0,0),n=48,bev=0,r2=None):
    r2=r if r2 is None else r2; v=[(r*math.cos(2*math.pi*i/n),r*math.sin(2*math.pi*i/n),-h/2) for i in range(n)]+[(r2*math.cos(2*math.pi*i/n),r2*math.sin(2*math.pi*i/n),h/2) for i in range(n)]
    f=[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    o=obj('cyl',v,f,m,parent,bev=bev,seg=3); 
    if not bev: x=o.modifiers.new('e','EDGE_SPLIT'); x.split_angle=R(40)
    o.location=c; o.rotation_euler=rot; return o
def prism(prof,w,m,parent=None,bev=.05,seg=5,top=None,name='prism'):
    """side profile [(x,z)] extruded over y; top(x,z)->half width factor"""
    n=len(prof); f=top or (lambda x,z:1); v=[(x,-w/2*f(x,z),z) for x,z in prof]+[(x,w/2*f(x,z),z) for x,z in prof]
    return obj(name,v,[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],m,parent,bev=bev,seg=seg)
def text(s,c,size,m,parent=None,rot=(0,0,0),ext=.002,font=None):
    cu=bpy.data.curves.new('t','FONT'); cu.body=s; cu.size=size; cu.align_x='CENTER'; cu.align_y='CENTER'; cu.extrude=ext
    if font: cu.font=bpy.data.fonts.load(font,check_existing=True)
    o=bpy.data.objects.new('t',cu); bpy.context.collection.objects.link(o); cu.materials.append(m); o.location=c; o.rotation_euler=rot; o.parent=parent; return o
BOLD='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def bool_cut(o,cutter):
    x=o.modifiers.new('cut','BOOLEAN'); x.object=cutter; x.operation='DIFFERENCE'; x.solver='EXACT'; cutter.hide_render=True; cutter.hide_viewport=True
    o.modifiers.move(len(o.modifiers)-1,0)
def car(loc=(0,0,0),rotz=0,color='#f4f6fb',plate='GA 07 AB 1234',lights=0,kind='hatch',name='c'):
    """front towards +x. about 3.9 long, 1.72 wide, 1.52 high"""
    root=bpy.data.objects.new('car',None); bpy.context.collection.objects.link(root); root.location=loc; root.rotation_euler=(0,0,rotz)
    paint=mat('paint'+color,color,.28,.0,coat=1); glass=mat('glass','#0b1220',.05,0,coat=1); blk=mat('blk','#0d0f14',.55); chrome=mat('chrome','#dfe4ee',.18,1); tyre=mat('tyre','#15161a',.8); rim=mat('rim','#c9cfdb',.25,1)
    L=3.9; tall=.12 if kind=='suv' else 0
    # lower body, belt line at .92, nose rounded
    prof=[(-1.93,.34),(-1.97,.62),(-1.90,.92+tall),(-1.2,.99+tall),(.62,.95+tall),(1.25,.86+tall),(1.72,.74+tall),(1.93,.56),(1.92,.34),(1.80,.24),(-1.82,.24)]
    tw=lambda x,z:(1-.13*max(0,(abs(x)-1.35)/.6)**2)*(1-.05*max(0,(z-.7)/.3))
    body=prism(prof,1.74,paint,root,bev=.075,seg=6,top=tw,name='body')
    for sx in(-1.18,1.2):
        c=cyl((sx,0,.33),.395,2.4,blk,root,rot=(R(90),0,0)); bool_cut(body,c)
        box((sx,0,.4),(.82,1.3,.5),blk,root,bev=.05)
        for sy in(-1,1):
            w=bpy.data.objects.new('w',None); bpy.context.collection.objects.link(w); w.parent=root; w.location=(sx,sy*.77,.33); w.rotation_euler=(R(-90*sy),0,0)
            cyl((0,0,0),.33,.21,tyre,w,bev=.045); cyl((0,0,.085),.225,.05,blk,w)
            for k in range(5):
                a=2*math.pi*k/5; box((.115*math.cos(a),.115*math.sin(a),.118),(.21,.055,.02),rim,w,bev=.008,rot=(0,0,a))
            cyl((0,0,.122),.05,.03,rim,w,bev=.01)
            o=torus((0,0,.115),.222,.014,rim,w)
    # cabin
    e=-1.78 if kind!='sedan' else -1.45
    cab=[(e,.93+tall),(e+.22,1.38+tall),(e+.42,1.47+tall),(.12,1.47+tall),(.34,1.42+tall),(.98,.92+tall)]
    tc=lambda x,z:1-.20*max(0,(z-.95-tall)/.5)
    prism(cab,1.6,glass,root,bev=.05,seg=5,top=tc,name='cab')
    roof=[(e+.18,1.40+tall),(e+.36,1.495+tall),(.14,1.50+tall),(.40,1.43+tall),(.36,1.405+tall),(.10,1.45+tall)]
    prism(roof,1.62,paint,root,bev=.02,seg=4,top=lambda x,z:.80,name='roof')
    for sy in(-1,1):
        def bar(x1,z1,x2,z2,w):
            y1=.8*tc(0,z1+0)*sy; y2=.8*tc(0,z2)*sy; p1=V((x1,y1,z1)); p2=V((x2,y2,z2)); d=p2-p1; o=box((p1+p2)/2,(d.length,.035,w),paint,root,bev=.012); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('X','Z')
        bar(.95,.95+tall,.33,1.44+tall,.055); bar(-.42,.95+tall,-.46,1.46+tall,.07); bar(e+.02,.95+tall,e+.30,1.44+tall,.14)
        box((.62,sy*.93,1.03+tall),(.13,.2,.13),paint,root,bev=.045,seg=5)
        for hx in(-.95,.02): box((hx,sy*.868,.82+tall),(.17,.03,.028),chrome,root,bev=.01)
        for lx in(-.42,.72): box((lx,sy*.862,.62),(.007,.012,.5),blk,root,bev=.002)
        box((0,sy*.855,.30),(1.62,.05,.09),blk,root,bev=.02)
        hl=mat('hl%d'%bool(lights),'#fff6e2',.1,0,emit=(26 if lights else .7),coat=1)
        o=box((1.755,sy*.60,.655+tall*.8),(.14,.33,.12),hl,root,bev=.045,seg=5,rot=(0,R(18),R(-20*sy)))
        tl=mat('tl%d'%bool(lights),'#e3150d',.2,0,emit=(5 if lights else .5),coat=1)
        box((-1.925,sy*.66,.74+tall*.7),(.07,.24,.20),tl,root,bev=.03,seg=4,rot=(0,0,R(14*sy)))
    box((1.88,0,.40),(.13,1.1,.16),blk,root,bev=.04); box((1.875,0,.60+tall*.5),(.09,.72,.075),blk,root,bev=.03); box((-1.93,0,.33),(.12,1.35,.16),blk,root,bev=.04)
    wp=mat('plate','#f7f7f2',.4); ink=mat('ink','#0a0a0a',.5); ind=mat('ind','#1c4fb4',.4)
    for sx,rz,z in((1.955,90,.43),(-1.995,-90,.56)):
        box((sx,0,z),(.018,.56,.13),wp,root,bev=.006); s=1 if sx>0 else -1
        text(plate,(sx+s*.0105,s*.025,z),.079,ink,root,rot=(R(90),0,R(rz)),font=BOLD); box((sx+s*.002,-s*.255,z),(.018,.04,.12),ind,root,bev=.002)
    if lights:
        for sy in(-1,1):
            ld=bpy.data.lights.new('sp','SPOT'); ld.energy=lights; ld.color=(1,.93,.8); ld.spot_size=R(62); ld.spot_blend=.7; ld.shadow_soft_size=.06
            o=bpy.data.objects.new('sp',ld); bpy.context.collection.objects.link(o); o.parent=root; o.location=(1.96,sy*.6,.66); o.rotation_euler=(R(90-5),0,R(-90)); 
    return root
def torus(c,r,t,m,parent=None,rot=(0,0,0),a=48,b=10):
    v=[];f=[]
    for i in range(a):
        for j in range(b):
            u=2*math.pi*i/a;w=2*math.pi*j/b; v.append(((r+t*math.cos(w))*math.cos(u),(r+t*math.cos(w))*math.sin(u),t*math.sin(w))); f.append((i*b+j,((i+1)%a)*b+j,((i+1)%a)*b+(j+1)%b,i*b+(j+1)%b))
    o=obj('tor',v,f,m,parent); o.location=c;o.rotation_euler=rot; return o
def barrier(loc,rotz=0,up=0,length=3.4,color='#e5352b'):
    root=bpy.data.objects.new('bar',None); bpy.context.collection.objects.link(root); root.location=loc; root.rotation_euler=(0,0,rotz)
    post=mat('post','#1747c8',.35,coat=.6); wh=mat('bw','#fbfbfb',.35,coat=.4); red=mat('br',color,.35,coat=.4); dk=mat('blk','#0d0f14',.55)
    box((0,0,.55),(.36,.36,1.06),post,root,bev=.05,seg=5); box((0,0,.03),(.52,.52,.06),dk,root,bev=.02); box((0,-.185,.62),(.2,.012,.3),wh,root,bev=.004); text('P',(0,-.195,.62),.26,post,root,rot=(R(90),0,0),font=BOLD)
    cyl((0,0,1.12),.07,.08,mat('beacon','#ffb21a',.3,emit=3),root,bev=.02)
    arm=bpy.data.objects.new('arm',None); bpy.context.collection.objects.link(arm); arm.parent=root; arm.location=(0,-.23,.92); arm.rotation_euler=(0,R(-up),0)
    cyl((0,.03,0),.1,.1,dk,arm,rot=(R(90),0,0),bev=.01); n=8; seg=length/n
    for i in range(n): box((.12+seg*(i+.5),0,0),(seg,.05,.1),red if i%2==0 else wh,arm,bev=.006 if i in(0,n-1) else .001)
    return root
def palm(loc,h=3.2,seed=1,s=1):
    random.seed(seed); root=bpy.data.objects.new('palm',None); bpy.context.collection.objects.link(root); root.location=loc; root.scale=(s,s,s); tr=mat('trunk','#9a7350',.85,bump=.6,scale=14,noise=.3); lf=mat('leaf','#2f8a4c',.5); lf2=mat('leaf2','#48a85c',.5)
    lean=random.uniform(.25,.6); a=random.uniform(0,6.28); P=lambda t:V((lean*t*t*math.cos(a),lean*t*t*math.sin(a),h*t))
    v=[];f=[];n=26;k=12
    for i in range(n+1):
        t=i/n; r=(.115-.05*t)*(1.12 if i%2 else .96); c=P(t)
        for j in range(k): v.append((c.x+r*math.cos(2*math.pi*j/k),c.y+r*math.sin(2*math.pi*j/k),c.z))
    for i in range(n):
        for j in range(k): f.append((i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j))
    obj('trunk',v,f,tr,root); top=P(1)
    for q in range(13):
        az=2*math.pi*q/13+random.uniform(-.15,.15); ln=random.uniform(1.25,1.6); rise=random.uniform(.15,.75) if q%2 else random.uniform(-.1,.3); v=[];f=[];n=16
        rib=lambda t:V((ln*t*math.cos(az),ln*t*math.sin(az),rise*t*1.3-1.35*t*t))+top
        side=V((-math.sin(az),math.cos(az),0))
        for i in range(n):
            t0=.08+.92*i/n; c=rib(t0); c2=rib(min(1,t0+.055)); w=.34*math.sin(math.pi*min(1,t0*.86+.1))+.03
            for s2 in(-1,1):
                b=len(v); tip=c2+side*s2*w+V((0,0,-w*.55)); v+=[tuple(c),tuple(c2),tuple(tip)]; f.append((b,b+1,b+2))
        obj('leaf',v,f,lf if q%3 else lf2,root,smooth=False)
    for q in range(4): 
        a2=q*1.57; bpy.ops.mesh.primitive_uv_sphere_add(radius=.085,location=(top.x+.12*math.cos(a2),top.y+.12*math.sin(a2),top.z-.1)); o=bpy.context.object; o.parent=root; o.data.materials.append(mat('coco','#6b4a2f',.7))
def cam(loc,target,lens=50,ortho=None,fstop=None,focus=None):
    c=bpy.data.cameras.new('cam'); o=bpy.data.objects.new('cam',c); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(V(target)-V(loc)).to_track_quat('-Z','Y').to_euler(); c.lens=lens
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    if fstop: c.dof.use_dof=True; c.dof.aperture_fstop=fstop; c.dof.focus_distance=focus or (V(target)-V(loc)).length
    bpy.context.scene.camera=o; return o
def sun(rot,e=4,ang=3,col=(1,.95,.87)):
    l=bpy.data.lights.new('sun','SUN'); l.energy=e; l.angle=R(ang); l.color=col; o=bpy.data.objects.new('sun',l); bpy.context.collection.objects.link(o); o.rotation_euler=[R(a) for a in rot]
def area(loc,target,size,e,col=(1,1,1)):
    l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=size; l.color=col; o=bpy.data.objects.new('a',l); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(V(target)-V(loc)).to_track_quat('-Z','Y').to_euler(); return o
def world(col,e=1):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=hexc(col); b.inputs[1].default_value=e
def render(path,w,h,q=1,samples=96,transparent=False):
    s=bpy.context.scene; s.render.resolution_x=int(w*q); s.render.resolution_y=int(h*q); s.cycles.samples=min(samples,30 if q>=.8 else 20); s.cycles.adaptive_threshold=.03; s.render.film_transparent=transparent; s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA' if transparent else 'RGB'; s.render.filepath=path; bpy.ops.render.render(write_still=True)
