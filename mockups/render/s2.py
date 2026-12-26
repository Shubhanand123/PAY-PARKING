import sys;sys.path.insert(0,'.');from veh import *
q=float(sys.argv[1]); por=sys.argv[2]=='p'; reset(); world('#cfe0ff',.55); sun((38,-34,0),4.2,1.5,(1,.94,.84))
fl=mat('blue','#1b46b8',.62,noise=.10,scale=1.5,bump=.12); box((0,0,-.5),(120,120,1),fl,bev=0); wl=mat('pl','#f6f8fc',.55,noise=.05,scale=9); random.seed(4)
def arrow(x,y,a):
    r=empty((x,y,.004),a,'ar'); box((-.55,0,0),(1.5,.2,.006),wl,r,bev=0); obj('t',[(.2,-.42,.003),(1.1,0,.003),(.2,.42,.003)],[(0,1,2)],wl,r,smooth=False)
def line(x,y,w,h): box((x,y,.004),(w,h,.006),wl,bev=0)
def two(x,y,n,step,d=1):
    for i in range(n):
        f=[bike,scooter][(i+(n>4))%2]; c=['#c4281f','#f0b323','#1f2937','#e9edf3','#0f8a7a'][i%5]; f((x+random.uniform(-.06,.06),y+(i-(n-1)/2)*step,0),R(random.uniform(-3,3))+(0 if d>0 else math.pi),c)
if not por:
    for s in(1,-1):
        for i in range(10): line(-12.6+2.8*i,s*5.7,.11,5.4)
        box((0,s*8.4,.006),(25.31,.11,.006),wl,bev=0)
    X=lambda i:-11.2+2.8*i
    two(X(0),5.75,5,1.02); two(X(4),-5.7,5,1.02,-1)
    for i,y,k,c in((3,1,'sedan','#2a2e36'),(6,1,'hatch','#f3f5f8'),(8,1,'suv','#c9ced8'),(1,-1,'hatch','#d3352b'),(6,-1,'sedan','#f3f5f8'),(8,-1,'hatch','#f0a31c')): car2((X(i),y*5.6,0),R(90 if (i+y)%4 else -90)+R(random.uniform(-1.5,1.5)),k,c)
    bus((-.6,0,0),0); car2((-9.9,0,0),0,'suv','#0c3ab4'); arrow(8.6,0,0); cam((0,0,60),(0,0,0),50,ortho=28); render('s2.png',2048,1280,q,56)
else:
    Y=lambda i:11.4-3.2*i if i<3 else -1.8-3.2*(i-3)
    for i in range(7):
        for x in(-3.35,3.35): line(x,Y(i)+1.6,4.9,.11)
    for x in(-3.35,3.35): line(x,Y(2)-1.6,4.9,.11); line(x,Y(6)-1.6,4.9,.11)
    two(-4.5,Y(1),3,.98); two(-2.15,Y(1),3,.98)
    for i,sx,k,c in((2,1,'sedan','#f3f5f8'),(4,-1,'hatch','#d3352b'),(5,1,'suv','#0c3ab4')): car2((sx*3.35,Y(i),0),R(180 if sx<0 else 0),k,c)
    bus((-.15,1.6,0),0); arrow(0,10.6,R(90)); arrow(0,-11,R(90)); cam((0,0,60),(0,0,0),50,ortho=26); render('s2p.png',1000,2167,q,56)
