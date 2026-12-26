import sys;sys.path.insert(0,'.');from veh import *
# the laptop parking floor, laid out again for a phone. a = whole floor (4 bays wide), z = one bay up close
q=float(sys.argv[1]); v=sys.argv[2]; reset(); world('#cfe0ff',.55); sun((38,-34,0),4.2,1.5,(1,.94,.84))
fl=mat('blue','#1b46b8',.62,noise=.10,scale=1.5,bump=.12); box((0,0,-.5),(120,120,1),fl,bev=0); wl=mat('pl','#f6f8fc',.55,noise=.05,scale=9); random.seed(4)
def line(x,y,w,h): box((x,y,.004),(w,h,.006),wl,bev=0)
def arrow(x,y,a):
    r=empty((x,y,.004),a,'ar'); box((-.55,0,0),(1.5,.2,.006),wl,r,bev=0); obj('t',[(.2,-.42,.003),(1.1,0,.003),(.2,.42,.003)],[(0,1,2)],wl,r,smooth=False)
def two(x,y,n,step,d=1):
    for i in range(n):
        f=[bike,scooter][(i+(n>4))%2]; c=['#c4281f','#f0b323','#1f2937','#e9edf3','#0f8a7a'][i%5]; f((x+random.uniform(-.06,.06),y+(i-(n-1)/2)*step,0),R(random.uniform(-3,3))+(0 if d>0 else math.pi),c)
if v=='a':
    X=lambda i:-4.2+2.8*i
    for y in(11.1,2.5,-2.5,-11.1):
        for i in range(5): line(-5.6+2.8*i,y,.12,5.0)
    for y in(13.6,0,-13.6): box((0,y,.006),(11.32,.12,.006),wl,bev=0)
    for x,y,k,c,d in((1,11.1,'sedan','#2a2e36',-1),(2,2.5,'suv','#f3f5f8',1),(0,-2.5,'hatch','#d3352b',-1),(1,-11.1,'hatch','#f0a31c',1)): car2((X(x),y,0),R(90*d)+R(random.uniform(-1.5,1.5)),k,c)
    two(X(3),11.1,4,1.12); two(X(3),-2.5,4,1.12,-1)
    bus((-.35,6.8,0),0); car2((-3.3,-6.8,0),0,'suv','#0c3ab4'); arrow(3.2,-6.8,0)
    cam((0,0,60),(0,0,0),50,ortho=27.8); render('s2q_a.png',1080,2502,q,56)
else:
    for x in(-1.55,1.55): line(x,.9,.12,5.6)
    box((0,3.7,.006),(9,.12,.006),wl,bev=0); car2((0,.95,0),R(90),'suv','#f3f5f8'); car2((-3.05,.8,0),R(-90),'hatch','#d3352b'); two(3.0,1.0,5,1.05,-1)
    cam((0,0,60),(0,0,0),50,ortho=8.4); render('s2q_z.png',1080,1620,q,56)
