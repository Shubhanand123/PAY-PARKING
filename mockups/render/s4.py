import sys;sys.path.insert(0,'.');from props import *
q=float(sys.argv[1]); por=sys.argv[2]=='p'; reset(); world('#9fc0ff',.55); box((0,0,-.5),(80,80,1),mat('cob','#1f4fd0',.55),bev=0); sun((44,24,-20),4.6,.9,(1,.95,.86))
# units: 1 = 10cm
r=bpy.data.objects.new('pos',None); bpy.context.collection.objects.link(r); r.location=(0,0,.42); r.rotation_euler=(R(0),0,R(14 if not por else 8))
sh=mat('shell','#f1f3f7',.38,coat=.4); dk=mat('shd','#171a22',.4,coat=.5); nv=mat('navyb','#10205a',.4,coat=.4)
box((0,0,0),(1.62,3.6,.46),sh,r,bev=.17,seg=8); box((0,.0,.0),(1.65,3.63,.10),nv,r,bev=.045,seg=5); box((0,-.28,.225),(1.46,2.86,.05),dk,r,bev=.024,seg=4); img_plane(os.getcwd()+'/pos.png',1.32,2.347,(0,-.36,.2525),(0,0,0),.85,r,rough=.12)
box((0,1.42,.30),(1.62,.74,.42),sh,r,bev=.16,seg=8); box((0,1.40,.512),(1.24,.075,.02),dk,r,bev=.008); box((0,1.62,.50),(.5,.10,.03),nv,r,bev=.014)
# paper: rises from slot and curls back
v=[];f=[];n=60; L=2.55; w=1.12; x=y=0; ps=[]; p=V((0,1.40,.50)); ang=R(84)
for i in range(n+1):
    t=i/n; ps.append(p.copy()); a=ang-R(66)*t**1.5; p=p+V((0,math.cos(a)*(.0)+ (L/n)*math.cos(a),(L/n)*math.sin(a)))
for i,c in enumerate(ps):
    for k in range(9): s=(k/8-.5); v.append((s*w,c.y+.05*(s*2)**2*math.sin(i/n*3),c.z))
f=[(i*9+k,i*9+k+1,(i+1)*9+k+1,(i+1)*9+k) for i in range(n) for k in range(8)]
pm=bpy.data.materials.new('paper'); pm.use_nodes=True; N=pm.node_tree.nodes; t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.getcwd()+'/slip.png'); pm.node_tree.links.new(t.outputs[0],N['Principled BSDF'].inputs[0]); N['Principled BSDF'].inputs['Roughness'].default_value=.7
o=obj('paper',v,f,pm,r); uv=o.data.uv_layers.new()
for lp in o.data.loops: i,k=divmod(lp.vertex_index,9); uv.data[lp.index].uv=(k/8,(i/n)*1.0)
# palm shadow from outside the frame
palm((-7.6,4.6,-2.2) if not por else (-5.4,4.4,-2.2),3.6,5,2.5)
for o in bpy.data.objects:
    if o.parent and o.parent.name.startswith('palm'): o.visible_camera=False
if por: cam((.3,-7.6,8.2),(.0,1.75,.6),42)
else: cam((-.6,-7.6,7.6),(-2.35,2.15,.75),43)
render('s4p.png' if por else 's4.png',*((1000,1300) if por else (2000,1125)),q,64)
