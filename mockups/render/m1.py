import sys;sys.path.insert(0,'.');from veh import *
# phone pictures: a = first screen, c = the customer's own car after login
q=float(sys.argv[1]); v=sys.argv[2]; reset(); world('#cfe0ff',.6); sun((46,-26,20),4.2,2,(1,.94,.84)); SF=os.getcwd()+'/saira.ttf'
fl=mat('blue','#1b46b8',.62,noise=.08,scale=1.5,bump=.1); box((0,0,-.5),(200,200,1),fl,bev=0); wl=mat('pl','#f6f8fc',.55,noise=.05,scale=9)
if v=='a':
    for x in(-4.7,-1.45,1.45,4.7): box((x,-.4,.004),(.13,6.2,.006),wl,bev=0)
    car2((0,-.55,0),R(-90),'suv','#f3f5f8'); bus((-.6,5.6,0),0)
    scooter((2.35,-.9,0),R(-90),'#f0b323'); bike((3.55,-.9,0),R(-90),'#c4281f'); car2((-3.1,-.3,0),R(-90),'hatch','#d3352b',plate='GA 03 B 5678')
    cam((3.7,-12.4,5.3),(.1,.45,.95),59); render('m1_a.png',1200,1000,q,40)
else:
    for x in(-1.6,1.6): box((x,.2,.004),(.13,6.4,.006),wl,bev=0)
    box((0,3.4,.004),(3.33,.13,.006),wl,bev=0)
    car2((0,.1,0),R(-90),'hatch','#d3352b'); text('GA 07 AB 1234',(0,-3.75,.006),.98,wl,ext=.002,font=SF)
    cam((2.7,-13,6.8),(0,-.85,.45),66); render('m1_c.png',1200,900,q,40)
