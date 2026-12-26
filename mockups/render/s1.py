import sys;sys.path.insert(0,'.');from props import *
q=float(sys.argv[1]); por=sys.argv[2]=='p'; reset(); sky(1.9,62,.17); bpy.context.scene.view_settings.exposure=.95
box((0,0,-.5),(200,200,1),mat('asph','#34373e',.62,noise=.35,scale=3,bump=.35),bev=0)
car2((-.3,0,0),R(-90) if 0 else 0,'suv','#0c3ab4',lights=26)
barrier((2.95,2.05,0),R(-90),0,3.7)
box((2.6,3.0,.07),(6.5,1.5,.14),mat('kerb','#b9bcc3',.8,noise=.1),bev=.05); booth((1.2,3.1,.12),R(0),9); sign((3.9,3.55,.1),R(38),2.3,1.15,2.75,2.2)
for x in(-7,-2,3,8): box((x,-2.05,.004),(2.6,.12,.006),mat('pl','#e9ebf0',.6),bev=0)
cols=['#f3f5f8','#8d96a5','#b3271e','#f3f5f8','#2a2e36','#5d7fae']; ks=['hatch','sedan','hatch','suv','sedan','hatch']
for i in range(6): car2((-13+i*2.75-2,10.5,0),R(-90),ks[i],cols[i])
bays(-16.4,10.5,8,2.75,5.2)
for i,(x,y,s) in enumerate([(-9.5,6.4,2.0),(-4.6,14.8,2.3),(2.6,15.5,2.5),(7.2,9.5,2.1),(12,14,2.5),(-13.5,15,2.4),(-19,13,2.4),(17,20,2.8),(-1,19,2.7)]): palm((x,y,0),3.3,i+3,s)
hd=mat('hedge','#24452c',.9,noise=.5,scale=6,bump=1); 
for i in range(26): box((-36+i*3,18+random.random()*2,.8),(3.4,2.2,1.6+random.random()*1.2),hd,bev=.5)
for x,y in((-6.5,7.2),(5.6,7.4)):
    cyl((x,y,2.6),.05,5.2,mat('pole','#3b4152',.4,.7)); box((x,y-.5,5.2),(.22,1.1,.08),mat('pole','#3b4152',.4,.7),bev=.02); area((x,y-.7,5.1),(x,y-1.2,0),.5,150,(1,.84,.62)); box((x,y-.7,5.14),(.16,.6,.03),mat('lampe','#ffdca8',.5,emit=25),bev=0)
area((5,-9,5),(0,0,.6),6,520,(.70,.80,1)); area((8.5,-1.5,2.2),(1.5,0,.6),2.5,60,(1,.72,.5))
if por: cam((7.6,-6.6,1.45),(.55,.75,1.75),34)
else: cam((8.0,-6.6,1.25),(.35,.9,1.95),33)
render('s1p.png' if por else 's1.png',*((1000,1500) if por else (2000,1125)),q,64)
