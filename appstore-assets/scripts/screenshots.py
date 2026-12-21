"""Reproducible illustrative marketing compositions; not live device captures."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
R=Path(__file__).resolve().parents[1]
PAPER='#fcf8ee'; INK='#2c352b'; RUST='#a83f21'; DIM='#716755'
F='/System/Library/Fonts/Supplemental/'
DATA=[('01-trips','The road is calling.','Bring your next chapter together.','Your trips',[('Pacific Coast escape','6 days · San Francisco to Big Sur'),('Desert days','4 days · Joshua Tree & beyond'),('A weekend out west','3 days · Open roads, new stories')]),('02-itinerary','A little less planning.','A little more wandering.','Your itinerary',[('San Francisco','Day 1 · The adventure begins'),('Half Moon Bay','Day 2 · Take the coast road'),('Big Sur','Day 3 · Stay for the sunset')]),('03-explore','Take the scenic route.','Find a reason to stop along the way.','Explore nearby',[('Coastal trails','Stretch your legs. Find a new view.'),('Places to pause','A good stop makes a great day.'),('Around the next bend','Leave room for a little discovery.')]),('04-logbook','Miles become memories.','Keep the moments that made the trip.','Your logbook',[('Golden hour on the coast','Pacific Coast escape · Day 3'),('The long way was worth it','Pacific Coast escape · Day 2'),('First coffee. Open road.','Pacific Coast escape · Day 1')])]
def render(item,size,path):
 name,head,sub,title,rows=item
 # Consistent design space fitted to each device aspect ratio.
 W,H=size; base=1000; bh=H/W*base
 im=Image.new('RGB',(base,round(bh)),PAPER);d=ImageDraw.Draw(im)
 def txt(x,y,s,n=28,c=INK,serif=False): d.text((x,y),s,font=ImageFont.truetype(F+('Georgia.ttf' if serif else 'Arial.ttf'),n),fill=c)
 def box(x,y,w,h,c,rad=24): d.rounded_rectangle((x,y,x+w,y+h),rad,fill=c)
 txt(60,55,'WANDERWHEEL',24,RUST)
 txt(60,128,head,53,serif=True)
 txt(63,210,sub,27,DIM)
 # Graphic landscape, using the app's warm atlas palette.
 top=300; height=bh*.27
 box(60,top,880,height,'#ffdfab',30)
 d.ellipse((650,top+30,760,top+140),fill='#ef8039')
 d.polygon([(60,top+height*.7),(230,top+75),(430,top+height*.75),(630,top+100),(940,top+height*.7),(940,top+height),(60,top+height)],fill='#afbea1')
 d.polygon([(60,top+height*.9),(330,top+height*.5),(560,top+height*.85),(790,top+height*.5),(940,top+height*.85),(940,top+height),(60,top+height)],fill='#286144')
 points=[(170,top+height-35),(420,top+height-65),(570,top+height*.56),(800,top+height*.5)]
 d.line(points,fill='#fff7dc',width=12,joint='curve')
 for x,y in points:
  d.ellipse((x-12,y-12,x+12,y+12),fill=RUST,outline=PAPER,width=3)
 txt(95,top+25,'PACIFIC COAST / CALIFORNIA',18,INK)
 y=top+height+45
 txt(65,y,title,40,serif=True); y+=75
 available=bh-y-170; rowh=min(180,available/3-15)
 for i,(a,b) in enumerate(rows):
  box(60,y,880,rowh,'#fffdf7')
  d.rounded_rectangle((60,y,940,y+rowh),24,outline='#dfd6c4',width=2)
  box(82,y+25,54,54,'#fae2d6',15);txt(97,y+36,str(i+1),24,RUST)
  txt(160,y+24,a,29);txt(160,y+70,b,22,DIM)
  y+=rowh+15
 d.line((60,bh-105,940,bh-105),fill='#dfd6c4',width=2)
 for i,label in enumerate(['Today','Itinerary','Explore','Logbook']):txt(75+i*225,bh-76,label,23,RUST if i==DATA.index(item) else DIM)
 im.resize(size,Image.Resampling.LANCZOS).save(path)
for folder,size in [('iPhone',(1320,2868)),('iPhone-6.3-inch',(1206,2622)),('iPad',(2064,2752))]:
 for item in DATA:
  p=R/folder/(item[0]+'.png');render(item,size,p)
  with Image.open(p) as im: assert im.size==size and im.mode=='RGB';im.verify()
 print(folder,size,'4 RGB PNGs verified')
 (R/folder/'README.md').write_text('# Screenshot graphics\n\nFour illustrative marketing compositions with fictional Pacific Coast trip content, using Wanderwheel colors and app-inspired cards. These are designed graphics, not live device captures. Regenerate with `python3 appstore-assets/scripts/screenshots.py`. Verify against the release UI before submission.\n')
p=R/'README.md';s=p.read_text().replace('capture destinations; see each folder\'s README.','four illustrative screenshot graphics per size; see each folder\'s README.')
s=s.replace('Device screenshots have deliberately not been fabricated. Capture the submitted app with representative sample trips before uploading screenshot slots.','Device folders now contain illustrative app-inspired marketing compositions with sample trip content, not live device captures. Regenerate them with `python3 appstore-assets/scripts/screenshots.py`. Verify these graphics against the release UI before submission.')
p.write_text(s)
