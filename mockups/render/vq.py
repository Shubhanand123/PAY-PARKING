import sys;sys.path.insert(0,'.');from veh2 import *
# every vehicle from the same raised corner, on nothing, for the phone rates
q=float(sys.argv[1])
for n in sys.argv[2:]:
    reset(); world('#dfe9ff',.75); sun((42,-20,20),3.6,3,(1,.96,.9)); f=box((0,0,-.5),(90,90,1),mat('w','#ffffff',.7),bev=0); f.is_shadow_catcher=True
    {'bus':lambda:bus(),'truck':lambda:truck2(),'van':lambda:car2((0,0,0),0,'suv','#f3f5f8'),'suv':lambda:car2((0,0,0),0,'suv','#0c3ab4'),'car':lambda:car2((0,0,0),0,'hatch','#d3352b'),'auto':lambda:auto2(),'bike':lambda:bike(),'book':bookobj,'msg':msgobj}[n]()
    L,h={'bus':(14.8,1.5),'truck':(9.8,1.35),'van':(6.5,.7),'suv':(6.5,.7),'car':(6.1,.7),'auto':(4.3,.8),'bike':(3.1,.5),'book':(6.0,.35),'msg':(7.2,1.7)}[n]
    cam((14,-24,9.5),(0,0,h),50,ortho=L); render('q_'+n+'.png',900,560,q,40,True)
