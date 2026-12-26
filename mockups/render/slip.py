from PIL import Image,ImageDraw,ImageFont,ImageOps;import segno,io
F=lambda s:ImageFont.truetype('pjs.ttf',s)
im=Image.new('RGB',(760,1500),'#fdfdfb');d=ImageDraw.Draw(im);k='#14161c'
lg=Image.open('/home/claude/pay-parking/public/parker-logo.png').convert('RGBA');a=lg.split()[3].resize((420,211));im.paste(Image.new('RGB',a.size,k),(170,60),a)
c=lambda y,t,s:d.text((380,y),t,font=F(s),fill=k,anchor='ma')
c(290,'Parking slip',40);d.line((50,370,710,370),fill=k,width=4)
c(400,'GA 07 AB 1234',82);c(520,'Car',40);d.line((50,600,710,600),fill=k,width=4)
for i,(x,y) in enumerate((('Ticket','T-000118'),('Entry','26 Dec, 5:40 pm'),('First 2 hours','₹30'))): d.text((55,630+i*62),x,font=F(38),fill=k);d.text((705,630+i*62),y.replace('₹','Rs '),font=F(38),fill=k,anchor='ra')
b=io.BytesIO();segno.make('PARKER sample slip T-000118',error='m').save(b,kind='png',scale=14,border=0);q=Image.open(b).convert('RGB').resize((440,440),0);im.paste(q,(160,850));c(1320,'Scan to see your bill',44);c(1390,'Keep this slip for the exit',32);im.save('slip.png')
im=Image.new('RGB',(720,1280),'#eef2fb');d=ImageDraw.Draw(im);d.rectangle((0,0,720,190),fill='#10205a');a=lg.resize((240,120));im.paste(a,(36,40),a);d.text((684,78),'Entry',font=F(46),fill='#fff',anchor='ra')
d.rounded_rectangle((36,240,684,500),36,fill='#fff');d.text((360,275),'Number plate',font=F(34),fill='#5a678c',anchor='ma');d.text((360,350),'GA 07 AB 1234',font=F(80),fill='#10205a',anchor='ma')
for i,t in enumerate(('Two-wheeler','Car','SUV','Van')):
    x=36+(i%2)*334;y=540+(i//2)*190;on=i==1;d.rounded_rectangle((x,y,x+314,y+166),30,fill='#2e5dcf' if on else '#fff');d.text((x+157,y+56),t,font=F(42),fill='#fff' if on else '#16245c',anchor='ma')
d.rounded_rectangle((36,960,684,1120),40,fill='#1f9d57');d.text((360,1004),'Print slip',font=F(58),fill='#fff',anchor='ma');im.save('pos.png')
