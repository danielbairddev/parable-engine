import sys,subprocess
from PIL import Image
from pathlib import Path
import json
stage,start,end=map(int,sys.argv[1:4])
d=[e for e in json.load(open('list.json')) if e['stage']==stage]
p=subprocess.run([sys.executable,'check.py','--stage',str(stage)],capture_output=True,text=True)
for line in p.stdout.splitlines():
 if any(line.startswith(e['name']+' ')for e in d) or len(line)<104 and not 'Missing:' in line:print(line[:113])
if p.stderr:print(p.stderr[-320:])
if start<end:
 im=Image.open('preview_%s.png'%stage).convert('RGB')
 x=y=row=0; cut=[]
 for i,e in enumerate(d[:end]):
  size=tuple(e[k] for k in ('w','h'))
  if 'base' in e:
   s=json.load(open('reference/atlas.json'))['sprites'][e['base']]
   dims=[s['size'],size]
  else:dims=[size]
  w=max(sum(q[0]*4+8 for q in dims),8+6*len(e['name']))+12
  h=max(q[1] for q in dims)*4+24
  if x+w>im.width:x=0;y+=row;row=0
  if i>=start:cut.append(im.crop((x,y,x+w,y+h)))
  x+=w;row=max(row,h)
 pages=[];x=y=row=0
 for cell in cut:
  if x+cell.width>1100:x=0;y+=row;row=0
  pages.append((cell,x,y));x+=cell.width;row=max(row,cell.height)
 w=max(x+c.width for c,x,y in pages);h=y+row
 z=Image.new('RGB',(w,h),(88,84,98))
 for c,x,y in pages:z.paste(c,(x,y))
 z.resize((w//2,h//2),0).save('tools/look.png')

