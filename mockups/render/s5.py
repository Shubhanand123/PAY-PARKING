import sys;sys.path.insert(0,'.');from props import *
q=float(sys.argv[1]); reset(); world('#dcebff',.8); sun((46,10,38),4.0,2.5,(1,.95,.86))
box((0,0,-.55),(22,15,1.0),mat('grass','#5fae58',.9,noise=.15,scale=3),bev=.5,seg=8); box((0,0,-1.35),(22,15,.7),mat('earth','#16245c',.7),bev=.35,seg=6)
box((-1.6,.6,-.02),(16.6,11.6,.10),mat('lot','#3a4152',.7,noise=.08,scale=3),bev=.04); 
# entry/exit roads on +x short side (front right)
rd=mat('lot','#3a4152',.7); box((8.4,3.7,-.02),(5.4,3.0,.095),rd,bev=.02); box((8.4,-1.9,-.02),(5.4,3.0,.095),rd,bev=.02)
wl=mat('pl','#f6f8fc',.55); K=['hatch','suv','sedan','hatch','suv']; C=['#d3352b','#f3f5f8','#f0a31c','#f3f5f8','#2a2e36']
for i in range(6): box((-9.3+i*2.75,4.1,.035),(.1,4.6,.006),wl,bev=0); box((-9.3+i*2.75,-3.1,.035),(.1,4.6,.006),wl,bev=0)
for i,k in((0,0),(1,1),(3,2)): car2((-7.9+i*2.75,4.1,.035),R(-90),K[k],C[k])
for i,k in((0,3),(3,4)): car2((-7.9+i*2.75,-3.1,.035),R(90),K[k],C[k])
box((-5.15,-3.1,.034),(2.6,4.5,.004),mat('rsv','#2e5dcf',.6),bev=0); text('P',(-5.15,-3.1,.04),2.2,wl,rot=(0,0,0),font=PJ)
car2((9.1,3.7,.035),R(180),'suv','#0c3ab4'); car2((6.6,-1.9,.035),0,'hatch','#7fa3d8')
box((6.9,.9,.08),(4.4,1.9,.2),mat('kerb','#d5d8de',.8),bev=.06); booth((6.4,.9,.16),R(90),2.5); barrier((7.7 if 0 else 6.0,2.2 if 0 else 1.62,.16),R(90),0,3.2); barrier((8.6,.2,.16),R(-90),62,3.2)
sign((8.6,1.0,.16),R(90),2.0,1.0,.9,1.4)
for i,(x,y,s) in enumerate([(-10,6.6,1.05),(-3,6.9,1.2),(4.6,6.5,1.1),(9.9,6.4,1.0),(-10.1,-6.4,1.05),(10.0,-5.9,.8)]): palm((x,y,-.06),3.1,i+2,s)
f=box((0,0,-2.2),(120,120,1),mat('w','#ffffff',.9),bev=0); f.is_shadow_catcher=True
cam((27,-25,24),(.2,-.2,-1.1),50); render('s5.png',2000,1400,q,56,True)
