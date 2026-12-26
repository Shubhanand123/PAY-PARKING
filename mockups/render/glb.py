import sys,re;sys.path.insert(0,'.')
from veh2 import *
n=sys.argv[1]; T=int(sys.argv[2]) if len(sys.argv)>2 else 14000; TX=1024
reset(); s=bpy.context.scene
W='#f3f5f8'
{'bus':lambda:bus(),'truck':lambda:truck2(),'van':lambda:car2((0,0,0),0,'suv',W),'suv':lambda:car2((0,0,0),0,'suv',W),'car':lambda:car2((0,0,0),0,'hatch',W),'auto':lambda:auto2(),'bike':lambda:bike()}[n]()
for o in list(bpy.data.objects):
    if o.type=='FONT' and re.search(r'\d{3}',o.data.body): bpy.data.objects.remove(o)
bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); new=[]
src=[o for o in bpy.data.objects if o.type in('MESH','CURVE','FONT')]
tris=0
for o in src:
    me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg)
    if not me or not me.polygons: continue
    # the shell material works in object space, so keep parts apart until they are baked
    q=bpy.data.objects.new('p_'+o.name,me); q.matrix_world=o.matrix_world.copy(); bpy.context.collection.objects.link(q); new.append(q); tris+=sum(len(p.vertices)-2 for p in me.polygons)
for o in src: bpy.data.objects.remove(o)
print('TRIS',tris,len(new))
big=sum(sum(len(p.vertices)-2 for p in q.data.polygons)**.6 for q in new)
for q in new:
    c=sum(len(p.vertices)-2 for p in q.data.polygons); want=max(24,T*c**.6/big)
    bpy.context.view_layer.objects.active=q
    for o in bpy.context.selected_objects: o.select_set(False)
    q.select_set(True)
    if c>want: m=q.modifiers.new('d','DECIMATE'); m.ratio=want/c; bpy.ops.object.modifier_apply(modifier='d')
    for u in list(q.data.uv_layers): q.data.uv_layers.remove(u)
    q.data.uv_layers.new(name='UV')
for q in new: q.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=R(66),island_margin=.003); bpy.ops.object.mode_set(mode='OBJECT')
img=bpy.data.images.new('bk',TX,TX)
for m in {sl.material for q in new for sl in q.material_slots if sl.material}:
    m.use_nodes=True; t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=img; m.node_tree.nodes.active=t
    for b in m.node_tree.nodes:
        if b.type=='BSDF_PRINCIPLED':
            i=b.inputs['Metallic']
            for l in list(i.links): m.node_tree.links.remove(l)
            i.default_value=0
s.render.engine='CYCLES'; s.cycles.samples=4; s.render.bake.margin=6
bpy.ops.object.bake(type='DIFFUSE',pass_filter={'COLOR'})
mm=bpy.data.materials.new('v'); mm.use_nodes=True; nt=mm.node_tree; t=nt.nodes.new('ShaderNodeTexImage'); t.image=img; b=nt.nodes['Principled BSDF']; nt.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.36; img.pack()
bpy.context.view_layer.objects.active=new[0]; bpy.ops.object.join(); o=bpy.context.object; o.data.materials.clear(); o.data.materials.append(mm)
for p in o.data.polygons: p.material_index=0
bpy.ops.export_scene.gltf(filepath='glb_'+n+'.glb',export_format='GLB',use_selection=True,export_image_format='WEBP',export_image_quality=82,export_apply=True)
import os; print('DONE',n,sum(len(p.vertices)-2 for p in o.data.polygons),os.path.getsize('glb_'+n+'.glb'),[round(x,2) for x in o.dimensions])
