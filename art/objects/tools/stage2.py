from common import *
from stage1 import chop,split,ding,scraps
def fire(a,i,w,h):
 f=i%4;v=i//4
 red=(180,48,20);t=(232,70,22);o=(251,124,31);b=(255,171,38);y=(255,212,53);l=(255,240,104);u=(255,250,190)
 def flame(x,foot,xs,ht,sway,col):
  jj=math.pi*(2*f/4+x*2)
  # Lit strokes of decreasing width. Each tip leans independently.
  width=max(1,int(xs*w));high=int(ht*h+.5)
  for row in range(high):
   step=row/(high-1)
   c=round(x*w-0.5+sway*w*(math.sin((step-.25)*5)*.4+.65)*step)
   n=max(1,round(width*((1-step)**.92)*(.73+.33*math.sin(step*4+.25))))
   c+=int(0.053*w*math.sin(jj+step*10)*step) if v else 0
   rect(a,c-n//2,h-1-foot-row,n,1,col)
  return c,h-foot-high
 # Root glow does not slide as the tips break away.
 ell(a,1,h-1-max(4,h//4),w-2,max(5,h//4+1),red)
 for x,ht,dx in [(.18,[.46,.32,.41,.56][f],-.06),(.43,[.91,.83,.70,.82][f],[.09,.18,.06,-.16][f]),(.72,[.65,.81,.62,.46][f],.1),(.86,[.27,.37,.53,.29][f],.02)]:
  flame(x,2,.30,ht,dx,t)
  flame(x,2,.21,ht*.87,dx,o)
  if v:flame(x-.03,1,.12,ht*.56,dx*.5,b)
 for x,ht,dx in [(.3,[.52,.69,.43,.48][f],-.1),(.54,[.69,.54,.65,.75][f],.1),(.72,[.35,.31,.5,.33][f],.05)]:
  flame(x,0,.32,ht,dx,b);flame(x,0,.26,ht*.84,dx,y)
 ell(a,int(.2*w),h-int(h*.32),int(.60*w),int(h*.32),y)
 flame(.43,0,.36,[.43,.42,.58,.4][f],-.09,l);flame(.61,1,.28,.34,.1,l)
 flame(.5,0,.27,[.29,.19,.33,.36][f],.08,u)
 ell(a,int(.37*w),h-3,int(.36*w),3,u)
 for j,(x0,y0) in enumerate([(19,29),(72,8),(6,58),(86,28),(50,19),(31,38),(94,45)][:3+v*2]):
  x=int(w*x0/100);z=int(h*((y0-(f*9)+30)%46)/100)
  rect(a,x,z,1,1+v,o);dot(a,x,z+1,y)
 return a
def first(i,e,a,w,h):
 if i<12:return fire(a,i,w,h)
 return hazy(i,e,a,w,h)

def hazy(i,e,a,w,h):
 if i<16:
  j=i-12
  # Four rising lobes, phased so the oldest one fades while the new one is still low.
  for offset in [3,2,1,0]:
   t=(offset*.25+j/16)
   x=12+round(4*math.sin(t*8.6-.6));y=30-round(29*t)
   r=3+int(5*t);fade=(1-t)**.6
   for u,v,z in [(2,1,r),(-2,0,r-1),(0,-3,r-2)]:
    layer=new(w,h)
    ell(layer,x-z+u,y-z+v,z*2,z*2,(59,50,67,int(fade*161)))
    ell(layer,x-z+u+1,y-z+v,max(1,z*2-3),max(1,z*2-3),(115,111,126,int(fade*175)))
    rect(layer,x+u-z+2,y+v-z+1,z,1,(173,166,166,int(fade*149)))
    paste(a,layer,0,0)
  return a
 if i<19:
  f=i-16
  ell(a,2,8,20,7,A[2]);ell(a,5,6,13,6,A[1])
  for j,(x,y,n) in enumerate([(2,11,4),(8,12,6),(5,7,4),(11,8,7),(17,11,4),(9,5,3)]):
   rect(a,x,y,n,3,K);rect(a,x,y,n-1,2,A[3])
   rect(a,x+1,y,n-2,1,[C[0],C[2],G[2]][(j+f)%3]);dot(a,x+2,y+1,[G[2],C[2],C[1]][(j+f)%3])
  for j,x in enumerate([4,9,13,18,20]):
   y=1+(j*2-2*f)%6
   rect(a,x,y,1,2,C[2]);dot(a,x,y+1,G[3])
  return stroke(a)
 if i<23:
  f=i-19;shade=(60,96,142,176);body=(91,150,194,177);mid=(142,202,235,203);top=(218,242,255,224)
  r=[7,9,11,13][f]
  ell(a,14-r,15,r*2,8,shade);ell(a,15-r,15,r*2-2,6,mid);ell(a,17-r,16,r*2-6,4,(65,119,173,144))
  if f<3:
   for j,x in enumerate([1,7,11,18,24]):
    u=13+(x-13)*(f+1)//3
    y=[6,0,3,2,7][j]+[5,1,8][f]
    if f!=2:
     poly(a,[(u,y+2),(u+3,14),(16,18),(10,18),(u,10)],body)
     path(a,mid,(u,y+3),(u+1,12),(12,18));path(a,top,(u,y+2),(u+1,y+6))
    ell(a,u,y,3,4,body);rect(a,u,y,2,2,top)
  if f==2:
   pts(a,top,(1,9),(5,6),(23,7),(12,12),(19,9),(26,15));path(a,top,(1,16),(2,13),(5,18),(10,19),(13,16),(17,18),(21,16),(25,12),(26,16))
  if f==3:
   for x,y in [(3,14),(8,11),(22,13),(25,15),(14,11)]:rect(a,x,y,2,1,mid)
   rect(a,5,19,8,1,top);rect(a,14,16,5,1,top)
  return a
 return pool(i,e,a,w,h)



LIQ=[
 [(41,78,115),(73,132,178),(127,202,226),(207,244,255)],
 [(115,55,20),(187,97,26),(239,166,49),(255,233,163)],
 [(69,22,53),(107,27,64),(163,54,93),(228,123,123)],
 [(21,15,30),(39,29,40),(67,46,44),(125,88,70)],
 [(65,17,31),(112,19,35),(171,36,41),(225,81,65)],
 [(40,68,41),(77,133,35),(159,202,43),(229,251,104)]]
def pool(i,e,a,w,h):
 if i>40:return burnt(i,e,a,new(w,h),w,h)
 j=(i-23)//3;n=(i-23)%3;d,b,l,z=LIQ[j]
 def paint(c,u):return (*c,u if e.get('soft') else 255)
 # Six silhouettes: shallow splashes, thicker foam and a viscous tail for oil.
 centres=[
 [(40,45,59,78),(70,54,40,40),(17,52,32,33),(76,73,27,29)],
 [(57,44,56,73),(76,33,29,32),(24,56,39,48),(46,70,27,42)],
 [(46,47,62,80),(75,45,31,51),(76,61,23,34),(20,28,24,33)],
 [(55,52,66,82),(29,63,37,47),(23,39,29,33),(80,52,24,32)],
 [(57,47,65,73),(36,64,39,41),(10,50,24,25),(71,38,51,29)],
 [(41,47,63,69),(66,59,47,51),(54,28,36,40),(19,35,30,38)]][j]
 shapes=[]
 for x,y,m,r in centres:
  w1=max(3,round(m*(w-2)/100));h1=max(3,round(r*(h-1)/100));x=max(0,round(x*w/100-w1/2));y=max(0,round(y*h/100-h1/2))
  shapes.append((x,y,w1,h1))
 for x,y,u,v in shapes:ell(a,x,y+1,u,v,paint(d,192))
 for x,y,u,v in shapes:ell(a,x,y,u,v,paint(b,140 if j==0 else 206))
 for x,y,u,v in shapes[:2]:
  left=x+max(1,u//6);top=y+max(1,v//7)
  path(a,paint(l,192),(left,top+1),(left+2,top),(left+u//3,top))
  rect(a,left+2,top,max(1,u//7),1,paint(z,213))
 if n:
  x,y,u,v=shapes[0]
  rect(a,x+u//2,y+v-3,u//3,1,paint(d,150));rect(a,x+u//2+u//3+1,y+v-4,2,1,paint(l,177))
 for x,y in [(1,1),(w-5,h-3),(w-3,2)][:n+1]:
  ell(a,x,y,3,2,paint(d,200));rect(a,x,y,2,1,paint(l,217))
 if j==1:
  x,y,u,v=shapes[0]
  for t in range(3+n*4):
   p=x+1+t%(u-2);q=y+v//2-1-int(math.sqrt(max(0,1-((p-x-u/2)/(u/2))**2))*v*.4)+t%2
   rect(a,p,q,2 if t%2==0 else 1,2,paint(z if t%3 else l,242))
 if j==3:
  path(a,paint(d,198),(2,h-3),(9,h//2));rect(a,w//2,h//2,w//4,1,paint(l,185))
 if j==4:
  path(a,paint(b,234),(0,h-3),(w//3,h//2));pts(a,paint(d,203),(3,h-1),(w-2,h-2),(w-5,2))
 if j==5:
  for x,y in [(w//2,h//2),(w//3,h//2+2),(w//2+4,h//2+1)][:n+1]:
   ell(a,x-1,y-1,4,4,paint(d,180));ell(a,x-1,y-1,3,3,paint(l,223));dot(a,x,y-1,paint(z,255))
 if n:
  # Staggered translucent rims and broken highlights. These follow each lobe.
  mask=a.getchannel('A')
  for y in range(2,h-1):
   for x in range(1,w-1):
    if mask.getpixel((x,y)) and not mask.getpixel((x,y+1)):
     dot(a,x,y,paint(d,220))
    if mask.getpixel((x,y)) and not mask.getpixel((x,y-1)) and (x in range(w//5,w//2) or y%3==1):
     dot(a,x,y,paint(l,210))
  for x,y,u in ([(7,9,4),(14,6,3),(4,6,5)] if n==1 else [(9,19,9),(6,15,4),(11,22,7),(27,13,9),(32,11,6),(23,24,9),(17,10,5),(34,22,3)]):
   for t in range(u):
    if mask.getpixel((x+t,y))>0:
     dot(a,x+t,y,paint(l if t<u-1 else b,157))
     if t<u//3:dot(a,x+t,y-1,paint(z,196))
  if j==1:
   for x,y in ([(7,5),(20,6)] if n==1 else [(23,5),(20,7),(32,5),(38,10),(14,14)]):
    ell(a,x,y,4,3,paint(G[3],200));rect(a,x,y+1,3,1,paint((255,242,199),230))
  if j==2:
   for x,y in ([(6,4),(9,6)] if n==1 else [(10,12),(14,9),(23,27),(35,14)]):
    rect(a,x,y,5,1,paint((187,80,118),190))
    rect(a,x-2,y+1,4,1,paint((149,43,86),190))
 return a



coal=[K,(38,27,38),(47,35,43),(56,43,47),(70,56,56),(91,76,72),(117,103,98),(144,136,134)]
def ashline(a,x,y,length,up=False):
 for j in range(length):
  u,v=(x+j//4,y+j) if up else (x+j,y-j//5)
  for p,c in [((u,v),coal[5]),((u,v+1),A[1])]:
   if (0<=p[0]<a.width and 0<=p[1]<a.height and a.getpixel(p)[3]):dot(a,*p,c)
  if j%4==1:dot(a,u,v,coal[6])
def ashcrack(a,x,y,dx,h):
 path(a,K,(x,y),(x-1,y+h//3),(x+dx,y+h-1))
 path(a,coal[5],(x+1,y+1),(x,y+h//3),(x+dx+1,y+h-2))
 dot(a,x-2,y+h//3,K);dot(a,x-3,y+h//3+1,K)
def char(b,i):
 a=b.copy()
 for y in range(a.height):
  for x in range(a.width):
   c=a.getpixel((x,y))
   if not c[3] or c[:3]==K:continue
   v=sum(c[:3])//3
   n=1+(v>=55)+(v>=87)+(v>=110)+(v>=144)+(v>=178)
   if i==56 and c[2]>c[0]:n=max(2,n)
   elif i in (57,58):n=max(1,n-2)
   elif i in (54,55,56):n=min(5,n)
   elif i==59:n=2 if c[1]>c[0] else n
   if i==60:n=max(1,min(4,n+1))
   dot(a,x,y,coal[n])
 return a
def bite(a,x,y,n,t,o=0):
 chop(a,x,y,n,t,o)
 # Re-ink the peeled edges with cool pale clinker, never raw yellow wood.
 for q in range(a.width):
  for r in range(a.height):
   if a.getpixel((q,r))[:3]==W[4]:dot(a,q,r,coal[6])
def burnt(i,e,a,k,w,h):
 if i>=62:return finish(i,e,a,k,w,h)
 c=char(a,i)
 if i==41:
  bite(c,10,0,10,10);ashcrack(c,9,10,1,14);bite(c,24,18,12,7,1)
  path(c,K,(4,27),(10,26),(14,27),(18,27));ashline(c,5,7,6);ashline(c,14,8,4);ashline(c,3,23,8)
  rect(c,15,12,3,9,K);rect(c,15,13,2,6,A[0])
 if i==42:
  bite(c,14,0,9,9);bite(c,3,21,11,6,3)
  ashcrack(c,12,3,2,12);ashline(c,3,2,10);ashline(c,15,13,6);ashline(c,17,16,3)
 if i==43:
  bite(c,0,7,11,8,1);ashcrack(c,11,3,2,16);ashline(c,7,4,8);ashline(c,15,16,5)
  poly(c,[(7,15),(11,12),(11,17),(8,18)],K)
 if i==44:
  bite(c,4,0,9,7);bite(c,16,8,8,5,1)
  ashcrack(c,7,7,2,11);ashline(c,2,15,5);ashline(c,8,5,6)
 if i==45:
  bite(c,6,0,9,10);bite(c,w-2,20,10,7,1)
  for y in [3,18]:
   ashcrack(c,9,y+1,1,9);ashline(c,5,y+6,7)
 if i==46:
  bite(c,6,0,13,14);bite(c,w-1,20,14,6,1)
  ashline(c,3,14,5);ashline(c,4,21,11);ashcrack(c,10,23,-1,15)
  poly(c,[(6,8),(14,8),(8,16),(6,15)],K);ashline(c,10,30,6)
 if i==47:
  bite(c,0,5,11,7,1);bite(c,12,0,11,6)
  ashcrack(c,18,6,-3,17);ashline(c,5,11,8)
  rect(c,4,13,4,10,K);path(c,coal[5],(4,13),(8,13),(10,14))
 if i==48:
  bite(c,15,0,10,8);bite(c,0,12,10,7,1)
  ashline(c,3,4,11);ashcrack(c,19,12,2,13)
  rect(c,2,17,5,6,K);rect(c,3,17,4,1,coal[5]);rect(c,12,9,4,1,M[2])
 if i in (49,50,51):
  x=6 if i==50 else 16
  depth=13 if i==49 else 10
  bite(c,x,0,8 if i==50 else 12,depth)
  ashcrack(c,x+3,4,2,8 if i!=49 else 15)
  ashline(c,4,4,5);ashline(c,x+4,8,7)
  if i!=50:
   bite(c,w-1,4,10,9,1)
   ashline(c,27,2,10);ashline(c,4,12,14)
   path(c,K,(3,8),(7,7),(14,7),(12,8),(4,9))
  if i==50:rect(c,16,15,4,10,X)
 if i>=52:return chars(i,e,c,k,w,h)
 return c



def chars(i,e,c,k,w,h):
 r=c.copy()
 if i==52:
  chop(c,8,6,12,9);ashline(c,5,20,12);ashcrack(c,10,10,3,20)
  rect(c,4,h-12,6,8,K);rect(c,6,h-12,3,1,A[3])
 if i==53:
  chop(c,17,0,8,10);chop(c,0,17,11,8,1)
  rect(c,5,9,15,4,K);ashline(c,6,13,12);ashcrack(c,14,15,1,16)
 if i in (54,55):
  if i==54:chop(c,3,0,19,10)
  else:chop(c,12,0,9,13);chop(c,0,25,10,8,1)
  for j,y in enumerate([9,19,29,39]):
   x=[4,13,6,12][j]
   rect(c,x,y-4,6,6,K)
   ashline(c,x-2,y+2,8);pts(c,coal[6],(x,y-3),(x+1,y-4))
   if j==1:path(c,K,(2,y),(9,y+3),(19,y))
  ashcrack(c,16,25,2,16)
 if i==56:
  # Scorched stand with bare steel tips; timber crossbar caved in.
  chop(c,4,h-1,12,6,3);chop(c,10,11,9,5)
  for x in [6,15,24]:
   rect(c,x,19,1,9,coal[6]);rect(c,x-1,18,1,6,coal[5])
   path(c,K,(x-2,27),(x,25),(x+1,26))
  rect(c,13,0,5,7,X);rect(c,11,8,6,1,coal[6])
 if i==57:
  for x,y in [(4,11),(12,17),(16,8)]:
   poly(c,[(x,y),(x+2,y-1),(x+5,y+2),(x+4,y+4),(x+1,y+3)],K)
   path(c,coal[6],(x+1,y+4),(x+4,y+5),(x+6,y+2))
  chop(c,5,3,7,6)
  ashline(c,8,18,4)
 if i==58:
  # Short stubble around a bed of burnt spindles.
  rect(c,0,0,w,10,X);ell(c,6,13,32,15,A[1])
  for x,y,dx in [(12,18,3),(24,24,6),(21,17,-4),(9,22,-2),(29,17,5),(17,25,2),(6,21,4),(27,22,2)]:
   path(c,K,(x-1,y),(x+dx,y-3));path(c,coal[5],(x,y),(x+dx,y-4));rect(c,x+1,y+1,3,1,S[2])
  for x in range(3,38,4):rect(c,x,26+x%3,3,1,coal[3])
 if i==59:
  for x,y in [(4,12),(13,26),(20,18),(12,9)]:
   ell(c,x-1,y-1,7,9,K);ell(c,x,y,5,6,X);path(c,coal[6],(x,y+6),(x+3,y+6),(x+5,y+4))
  for x in [5,9,14,19,23]:chop(c,x,41,6,8+(x*7)%11,3)
  ashline(c,2,2,15)
  path(c,coal[2],(8,32),(6,38),(6,40));path(c,coal[5],(7,30),(7,37))
 if i==60:
  for x,y,r in [(7,14,9),(24,20,13),(40,10,7),(43,25,10)]:
   ell(c,x-1,y-1,r+2,r,K);ell(c,x,y,r,r-2,X)
   ashline(c,x+3,y+r-2,r-4)
  chop(c,0,19,16,14,1);chop(c,63,10,10,10,1)
  path(c,K,(28,41),(29,32),(37,26),(37,20));ashline(c,24,4,12)
 if i==61:
  # The stone surround survives the fire.
  raw=base(e['base'])
  for x in range(w):
   for y in range(h):
    v=raw.getpixel((x,y))
    if v[2]>v[0] and v[:3]!=K:dot(c,x,y,v)
  poly(c,[(10,3),(14,5),(14,13),(12,11),(11,15),(8,9)],X)
  poly(c,[(9,43),(10,34),(12,38),(14,27),(16,43)],X)
  ashcrack(c,16,13,-1,12);ashline(c,7,22,9)
  for x in [6,12,16]:rect(c,x,18,2,1,coal[6])
 for u,r in enumerate(c.getdata()):
  if r[:3]==W[4]:dot(c,u%w,u//w,coal[6])
 return stroke(c)


def finish(i,e,a,k,w,h):
 if i==62:
  ell(a,2,8,20,5,A[1]);ell(a,4,6,15,5,coal[4]);ell(a,8,3,8,6,coal[3])
  for x,y,n in [(1,10,4),(10,9,4),(4,7,6),(13,5,3),(6,6,4),(17,9,5),(8,3,3)]:
   rect(a,x,y,n,1,A[1]);rect(a,x,y+1,n-1,1,coal[3]);rect(a,x,y-1,n-2 if n>=3 else 1,1,coal[6])
  pts(a,coal[6],(2,5),(12,12),(21,8),(2,11),(15,7),(16,4),(3,7));return stroke(a)
 if i==63:
  rect(a,0,0,w,17,X);rect(a,3,16,5,4,A[1]);rect(a,4,15,3,1,A[3]);rect(a,4,17,1,2,A[3])
  return stroke(a)
 if i==64:
  rect(a,0,0,w,15,X)
  ell(a,0,13,30,12,K);ell(a,1,14,28,10,M[1]);ell(a,2,15,26,8,K);ell(a,3,16,24,6,A[1])
  path(a,M[3],(2,17),(5,15),(10,14),(17,14))
  for x,y in [(5,17),(12,17),(18,16),(8,19),(15,18),(21,18)]:
   rect(a,x,y,4,2,A[0]);rect(a,x,y,3,1,A[3]);dot(a,x,y,M[1])
  rect(a,3,24,24,5,M[0]);rect(a,5,24,4,4,K);rect(a,12,25,6,4,K);rect(a,21,24,4,4,K)
  path(a,M[2],(3,24),(9,25),(21,25),(26,23))
  return a
 if i==65:
  rect(a,4,2,8,1,(40,78,122));rect(a,3,3,10,2,(86,149,199))
  rect(a,4,3,4,1,(191,230,241));rect(a,9,4,2,1,(148,198,226))
  rect(a,4,5,8,1,W[0]);dot(a,3,5,X)
  return stroke(a)




if __name__=='__main__':draw(2,first)
