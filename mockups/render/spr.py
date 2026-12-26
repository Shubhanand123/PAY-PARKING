import sys;sys.path.insert(0,'.');from veh import *
n=sys.argv[1]; reset(); world('#dfe9ff',.7); sun((30,-24,0),3.6,2,(1,.96,.9))
W,H={'bus':(11.6,3.3),'truck':(7.2,2.9),'van':(5.4,2.5),'suv':(5.2,2.4),'car':(4.8,2.3),'auto':(3.2,1.9),'bike':(2.4,1.2)}[n]
{'bus':lambda:bus((-.1,0,0)),'truck':lambda:truck(),'van':lambda:car2((0,0,0),0,'suv','#f3f5f8'),'suv':lambda:car2((0,0,0),0,'suv','#0c3ab4'),'car':lambda:car2((0,0,0),0,'hatch','#0c3ab4'),'auto':lambda:auto(),'bike':lambda:bike()}[n]()
cam((0,0,40),(0,0,0),50,ortho=W); render('v_'+n+'.png',900,int(900*H/W),.9,56,True)
