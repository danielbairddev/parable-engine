"""Pixel-scale primitives. Run from art/objects, using the local reference sheets only."""
from PIL import Image, ImageDraw, ImageChops
from pathlib import Path
import json, math, ast, sys, subprocess, collections, random
R=Path('reference')
entries=json.load(open('list.json'))
atlas=json.load(open(R/'atlas.json'))
sheets={}
stages=[[],*[ [e for e in entries if e['stage']==s] for s in range(1,5)]]
for line in (R/'campaign.py').read_text().splitlines():
 if line.startswith(('INK =','WOOD =','CHAR =','STONE =','EARTH =','METAL =','COPPER =','GOLD =','LEAF =')):
  name,c=line.split(' = ');globals()[name]=ast.literal_eval(c)
K=INK; W=WOOD; A=CHAR; S=STONE; E=EARTH; M=METAL; C=COPPER; G=GOLD; L=LEAF
X=(0,0,0,0)
def base(id):
 s=atlas['sprites'][id]; file=s['sheet']
 if file not in sheets:sheets[file]=Image.open(R/file).convert('RGBA')
 x=s['x'];y=s['y'];im=sheets[file].crop((x,y,x+s.get('w',64),y+s.get('h',64)))
 return im.crop(im.getbbox())
def new(w,h):return Image.new('RGBA',(w,h))
def rect(a,x,y,w,h,c): ImageDraw.Draw(a).rectangle((x,y,x+w-1,y+h-1),fill=c)
def ell(a,x,y,w,h,c):ImageDraw.Draw(a).ellipse((x,y,x+w-1,y+h-1),fill=c)
def poly(a,pts,c):ImageDraw.Draw(a).polygon(pts,fill=c)
def path(a,c,*pts,width=1):ImageDraw.Draw(a).line(pts,fill=c,width=width)
def dot(a,x,y,c):rect(a,x,y,1,1,c)
def pts(a,c,*ps):
 for x,y in ps:dot(a,x,y,c)
def stroke(im,ink=K):
 b=new(*im.size)
 opaque=im.getchannel('A').point(lambda v:255 if v else 0)
 for x,y in [(1,0),(-1,0),(0,1),(0,-1)]:
  m=Image.new('L',im.size)
  m.paste(opaque,(x,y)); b.paste(ink,(0,0,*im.size),m)
 b.alpha_composite(im);return b
def paste(a,b,x,y):a.alpha_composite(b,(x,y))
def cut(a,x,y,w,h):return a.crop((x,y,x+w,y+h))
def palette(b):
 c=collections.Counter(p[:3] for p in b.getdata() if p[-1] and sum(p[:3])>115)
 return sorted(c,key=sum)
def fragment(a,b,dest,box,turn=0,points=None):
 x,y,w,h=box
 p=cut(b,x,y,w,h)
 if points:
  mask=Image.new('L',p.size)
  ImageDraw.Draw(mask).polygon(points,255)
  p.putalpha(ImageChops.darker(p.getchannel('A'),mask))
 if turn:p=p.transpose({1:2,2:3,3:4,4:0}[turn])
 paste(a,p,*dest)
def shard(a,x,y,length,color,up=0):
 path(a,color,(x,y),(x+length//2,y-up),(x+length,y-up))
 if length>3:path(a,color,(x+1,y+1),(x+length-2,y+1-up))
def plank(a,x,y,w,h,p=W):
 rect(a,x,y,w,h,p[1]);rect(a,x,y,w,h-1,p[2])
 rect(a,x,y,w-1,1,p[4]);rect(a,x+w-1,y,1,h,p[0])
 path(a,p[1],(x+1,y+h//2),(x+w//2,y+h//2));dot(a,x+w-3,y+1,p[3])
def pixel(a,x,y,rows,d):
 for j,row in enumerate(rows.split('/')):
  for i,t in enumerate(row):
   if t in d:dot(a,x+i,y+j,d[t])
def write(id,im):
 target=Path('out')/(id+'.png')
 if target.exists():
  old=Image.open(target).convert('RGBA')
  if old.size==im.size and old.tobytes()==im.tobytes():return
 im.save(target)
def part(i):return stages[int(sys.argv[1])][i]
def draw(stage,fn):
 start,end=map(int,sys.argv[2:4])
 for i in range(start,end):
  e=stages[stage][i]
  # The added front-facing rack and cask have their own bases outside the reference atlas.
  if e.get('base', e['name']) in ('barrel_end', 'kegs'):
   from kegs import picture
   write(e['name'],picture(e['name']))
   continue
  im=base(e['base']) if 'base' in e else None
  w,h=e['w'],e['h']
  if im and im.size!=(w,h) and e['name'].endswith(('_damaged','_burnt','_water','_open','_empty')) and im.width<=w and im.height<=h:
   z=new(w,h);paste(z,im,(w-im.width)//2,h-im.height);im=z
  result=fn(i,e,im if im else new(w,h),w,h)
  if result is None:raise Exception(e['name'])
  if not e.get('soft'):result.putalpha(result.getchannel('A').point(lambda x: 255 if x>126 else 0))
  write(e['name'],result)

