import sys;sys.path.insert(0,'.');from props import *
q=float(sys.argv[1]); reset(); world('#ffffff',.55); f=box((0,0,-.5),(60,60,1),mat('w','#ffffff',.7),bev=0); f.is_shadow_catcher=True
car2((0,0,0),0,'suv','#0c3ab4',steer=0); area((0,-7,6),(0,0,.6),5,420); area((-5,3,5),(0,0,.8),4,300); area((6,-3,3),(1.5,0,.7),2.5,120); cam((7.4,-9.2,1.35),(0,0,.76),86)
bpy.context.scene.view_settings.exposure=.1
render('s3.png',2000,1000,q,72,True)
