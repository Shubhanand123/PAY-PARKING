from car2 import *
PJ=os.getcwd()+'/pjs.ttf'; LOGO='/home/claude/pay-parking/public/parker-logo.png'
def img_plane(path,w,h,loc,rot,emit=0,parent=None,rough=.5,alpha=False,nonecolor=None):
    o=obj('img',[(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],[(0,1,2,3)],None or bpy.data.materials.new('im'),parent,smooth=False); m=o.data.materials[0]; m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; b=n['Principled BSDF']; t=n.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(path,check_existing=True)
    uv=o.data.uv_layers.new(); 
    for i,c in enumerate([(0,0),(1,0),(1,1),(0,1)]): uv.data[i].uv=c
    l.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough
    if alpha: l.new(t.outputs[1],b.inputs['Alpha'])
    if emit: l.new(t.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=emit
    o.location=loc; o.rotation_euler=rot; return o
def sign(loc,rotz=0,w=1.7,h=.85,emit=1.2,post=2.2):
    r=bpy.data.objects.new('sign',None); bpy.context.collection.objects.link(r); r.location=loc; r.rotation_euler=(0,0,rotz); nv=mat('navys','#1b3a9e',.7,emit=.35 if emit>1 else 0); al=mat('almn','#c5cbd6',.3,.9)
    if post:
        for x in(-w*.38,w*.38): box((x,.05,post/2),(.07,.07,post),al,r,bev=.01)
    box((0,0,post+h/2),(w,.12,h),nv,r,bev=.04); img_plane(LOGO,w*.82,w*.82*.5017,(0,-.066,post+h/2),(R(90),0,0),emit,r,alpha=True); return r
def booth(loc,rotz=0,lit=1):
    r=bpy.data.objects.new('booth',None); bpy.context.collection.objects.link(r); r.location=loc; r.rotation_euler=(0,0,rotz); wh=mat('boothw','#f2f4f8',.45,coat=.3); nv=mat('navyb','#10205a',.35,coat=.5); fr=mat('frame','#23283a',.4,.5); warm=mat('warm','#ffd9a0',.6,emit=lit)
    box((0,0,.06),(1.75,1.55,.12),mat('kerb','#c9ccd2',.8),r,bev=.02); box((0,0,.62),(1.5,1.3,1.02),wh,r,bev=.04); box((0,0,2.32),(1.95,1.75,.14),nv,r,bev=.05); box((0,0,2.18),(1.5,1.3,.16),wh,r,bev=.02)
    for x in(-.71,.71):
        for y in(-.61,.61): box((x,y,1.6),(.07,.07,1.05),fr,r,bev=.01)
    box((0,0,2.085),(1.3,1.1,.02),warm,r,bev=0); g=mat('bglass','#dfe9f5',.02,trans=1); 
    for c,s in(((0,-.62,1.6),(1.36,.012,.96)),((0,.62,1.6),(1.36,.012,.96)),((.72,0,1.6),(.012,1.16,.96)),((-.72,0,1.6),(.012,1.16,.96))): box(c,s,g,r,bev=0)
    box((0,-.30,1.16),(1.2,.4,.05),fr,r,bev=.01); box((.2,-.25,1.32),(.16,.05,.26),mat('blk','#0a0b0d',.6),r,bev=.02,rot=(R(-20),0,0)); box((0,-.655,.75),(1.5,.012,.22),nv,r,bev=0); return r
def bays(x0,y0,n,w=2.6,d=5.1,line='#f4f6fb',lw=.10,z=.004,back=None):
    m=mat('paintl'+line,line,.6,noise=.06,scale=8)
    for i in range(n+1): box((x0+i*w,y0,z),(lw,d,.006),m,bev=0)
    if back is not None: box((x0+n*w/2,y0+back*d/2,z),(n*w+lw,lw,.006),m,bev=0)
def threads():
    pass
