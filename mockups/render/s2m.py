import sys;sys.path.insert(0,'.');from veh import *
# phone picture for the parking floor: seen from a raised corner
q=float(sys.argv[1]); v=sys.argv[2]; reset(); world('#cfe0ff',.6); sun((44,-22,20),4.0,2,(1,.94,.84))
fl=mat('blue','#1b46b8',.62,noise=.08,scale=1.5,bump=.1); box((0,0,-.5),(200,200,1),fl,bev=0); wl=mat('pl','#f6f8fc',.55,noise=.05,scale=9)
for i in range(-3,8): box((-7.95+2.9*i,-.6,.004),(.12,5.6,.006),wl,bev=0)
bus((-1.2,5.2,0),R(180) if v=='b' else 0)
car2((-3.6,-.7,0),R(-90),'suv','#f3f5f8'); car2((-.7,-.8,0),R(-90),'hatch','#d3352b')
bike((1.3,-1.6,0),R(-90),'#1f2937'); scooter((2.2,-1.5,0),R(-90),'#f0b323'); bike((3.1,-1.55,0),R(-90),'#c4281f')
cam((7.6,-15.5,9.6) if v=='a' else (-8.5,-15.0,8.6),(-.55,1.6,.9),58)
render('s2m_%s.png'%v,1200,960,q,30)
