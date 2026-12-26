import sys;sys.path.insert(0,'.');from props import *
q=float(sys.argv[1]); por=sys.argv[2]=='p'; reset(); world('#cfe0ff',.55); sun((38,-34,0),4.2,1.5,(1,.94,.84))
fl=mat('blue','#1b46b8',.62,noise=.10,scale=1.5,bump=.12); box((0,0,-.5),(120,120,1),fl,bev=0); W=2.8; D=5.6
C=['#f3f5f8','#2a2e36','#c9ced8','#d3352b','#f3f5f8','#f0a31c','#6f7a8c','#f3f5f8']; K=['suv','sedan','hatch','hatch','sedan','hatch','suv','hatch']; wl=mat('pl','#f6f8fc',.55,noise=.05,scale=9)
def arrow(x,y,a):
    r=bpy.data.objects.new('ar',None); bpy.context.collection.objects.link(r); r.location=(x,y,.004); r.rotation_euler=(0,0,a); box((-.55,0,0),(1.5,.2,.006),wl,r,bev=0); obj('t',[(.2,-.42,.003),(1.1,0,.003),(.2,.42,.003)],[(0,1,2)],wl,r,smooth=False)
if not por:
    # 8 x 2 bays, 22.4 wide; frame 25.6 x 16
    for y,b in((5.0,1),(-5.0,-1)): bays(-11.2,y,8,W,D,'#f6f8fc',.11,back=b)
    n=0
    for i in(0,3,7): car2((-9.8+i*W,5.0,0),R(90 if i%2 else -90)+R(random.uniform(-1.5,1.5)),K[n],C[n]); n+=1
    for i in(1,4,7): car2((-9.8+i*W,-5.0,0),R(90 if i%2 else -90)+R(1),K[n],C[n]); n+=1
    car2((-6.6,.0,0),0,'suv','#0c3ab4'); 
    arrow(8,0,0); cam((0,0,60),(0,0,0),50,ortho=25.6); 
    for x,y,s in((-13.3,8.6,1.1),(13.4,-8.4,1.2),(13.2,8.8,.9)): palm((x,y,-1),3.4,int(x*y)%9+2,s*1.35)
    render('s2.png',2048,1280,q,56)
else:
    for x,b in((-3.35,0),(3.35,0)): 
        for i in range(8): box((x,-11.2+i*3.2,.004),(4.9,.11,.006),wl,bev=0)
    n=0
    for sx,i in((-1,0),(1,2),(-1,4),(1,5)): car2((sx*3.35,9.6-i*3.2 if 0 else -9.6+(6-i)*3.2,0),R(180 if sx<0 else 0),K[n],C[n]); n+=1
    cam((0,0,60),(0,0,0),50,ortho=22.4); arrow(0,-9,R(90)); arrow(0,7.6,R(90)); render('s2p.png',1000,1867,q,56)
