from common import *
def nearest(b,targets):
 tones=palette(b)
 return [min(tones,key=lambda c:sum((c[j]-t[j])**2 for j in range(3))) for t in targets]
def parts(index):
 return [base(stages[4][index*8+k]['base'])for k in range(4,8)]
def first(i,e,b,w,h):
 if i>=72:return bubbles(i,e,w,h)
 j=i//8;n=i%8
 guard=j==4;dwarf=j==8
 a=new(w,h);v=b.height
 # Plate gauntlets, bare fingers, and a darker complexion for the brewer and potter.
 warm=j in [0,6]
 cap=nearest(b,[(55,23,39),(103,52,56),(151,74,61),(201,112,81),(245,151,98)] if warm else
                 [(98,47,42),(154,72,65),(212,120,91),(252,178,126),(255,217,167)])
 sleeve=nearest(b,[[ (83,52,62),(152,121,108),(210,183,147),(249,226,180),(255,245,219)],
 [(28,50,64),(40,72,119),(50,111,156),(101,154,182),(157,205,205)],
 [(71,33,91),(95,58,132),(129,77,162),(166,118,176),(204,162,206)]][1 if j==5 else 2 if j==7 else 0])
 if guard:cap=nearest(b,[(45,39,54),(61,66,78),(93,100,110),(140,145,162),(208,214,222)]);sleeve=cap
 def fist(x,y,lift=False):
  ell(a,x-2,y-2,5,5,cap[1]);rect(a,x-1,y-1,3,3,cap[2]);rect(a,x-1,y-1,3,2,cap[3])
  rect(a,x-1,y-2,2,1,cap[4]);dot(a,x+1,y,cap[2]);dot(a,x-2,y,cap[3])
  if lift:rect(a,x-2,y-3,1,2,cap[3]);rect(a,x+1,y-3,1,2,cap[2]);dot(a,x+2,y-1,cap[4])
 def arm(p,q,t,hand=True):
  # Pull the shoulder cloth out from under a cuff. One ink contour per connected limb.
  for (x,y),(u,v),col in [(p,q,sleeve),(q,t,cap)]:
   path(a,K,(x,y),(u,v),width=7 if dwarf else 6)
   path(a,col[1],(x,y),(u,v),width=5 if dwarf else 4)
   path(a,col[2],(x-1,y),(u-1,v),width=3)
   path(a,col[3],(x-1,y-1),(u-1,v-1))
  x,y=q
  rect(a,x-2,y-1,5,3,sleeve[0]);rect(a,x-2,y-1,4,2,sleeve[2]);rect(a,x-2,y-1,2,1,sleeve[4])
  if hand:fist(*t,hand==2)
 if n>=4 and j in (4,8):return porter(i,e,b,a,w,h,j,n,arm,fist,cap,sleeve)
 if n>=4:return carry(i,e,b,a,w,h,j,n,arm,fist,cap,sleeve)
 if n==3:return sleep(i,e,b,a,w,h,j,n,arm,fist,cap,sleeve)
 # Shoulder seam, inside edge of each sleeve, cheek line relative to the visible crop.
 sy=[22,20,16,17,16,20,22,17,20][j]; eye=[13,13,9,10,15,13,13,10,13][j]
 if guard:cx,left,right=19,15,24
 elif dwarf:cx,left,right=13,7,20
 else:cx,left,right=b.width//2,5,b.width-5
 edge=[(b.width//2,6),(b.width//2,5)][dwarf]
 body=b.copy()
 rect(body,0,sy-2,left,v,X);rect(body,right,sy-2,b.width-right,v,X)
 if guard:
  rect(body,0,0,12,sy,X);rect(body,26,0,7,sy,X)
  for y in range(10,16):rect(body,12,y,2,1,X)
 if dwarf:
  rect(body,0,14,7,v-14,X);rect(body,24,12,7,v-12,X)
 # A gap between the brow and eye is left on both raised and pointing expressions.
 shift=w//2-cx
 if n in [0,2]:
  shift=(3 if n==0 else 0) if not guard else ((w//2 if n==0 else 17)-cx)
  paste(a,body,shift,h-v)
  if j==8:rect(a,shift+21,14,11,13,X)
  mid=cx+shift; y=h-v+sy
  reach=7 if not dwarf else 10
  if n==0:
   for side in [-1,1]:
    wrist=mid+side*(w//2-4)
    arm((mid+side*5,y),(wrist,y-4),(wrist+side,y-11 if not dwarf else y-9),2)
   # Gasps and glints.
   fy=eye+h-v
   if not dwarf and not guard:
    rect(a,mid-1,fy+3,2,2,K);dot(a,mid,fy+4,cap[2])
    for x in (mid-4,mid+2):dot(a,x,fy-1,M[4])
   if guard:rect(a,mid-1,fy+2,2,2,K)
   for x in [2,w-4]:
    rect(a,x,4,1,3,(255,215,126));dot(a,x+1,6,G[2])
   pts(a,G[3],(w//2-5,1),(w//2+4,0))
  else:
   arm((mid-5,y),(mid-7,y+4),(mid-6,y+8))
   fist(w-7,y)
   arm((mid+4,y),(w-11,y),(w-7,y))
   rect(a,w-7,y-2,6,2,cap[2]);rect(a,w-6,y-2,4,1,cap[4]);rect(a,w-7,y,2,2,cap[3])
   if not guard:
    path(a,K,(mid-4,eye-2),(mid-2,eye-1));path(a,K,(mid+4,eye-2),(mid+2,eye-1))
    if not dwarf:rect(a,mid-1,eye+3,3,1,K)
 else:
  mid=w//2; dx=mid-cx
  # Crouch with knees apart, tuck chin down between the folded sleeves.
  fragment(a,body,(dx,4),(0,0,b.width,sy+3))
  lower=base(e['base'])
  fragment(a,lower,(dx,h-5),(0,v-5,b.width,5))
  for sign in (-1,1):
   c=mid+(5 if not dwarf else 7)*sign
   ell(a,c-3,h-8,7,6,K);ell(a,c-2,h-7,5,4,body.getpixel((cx-3,v-8))[:3]);rect(a,c-1,h-7,2,1,sleeve[1])
   x=mid+sign*(7 if not dwarf else 10)
   arm((mid+sign*4,h-8),(x,h-13),(x,8 if sy>16 else 6))
   arm((x,10),(x,6),(mid+sign*2,4 if j not in (0,6) else 5))
  pts(a,cap[4],(mid-2,3),(mid+2,3))
 return stroke(a)

def carry(i,e,b,a,w,h,j,n,arm,fist,cap,sleeve):
 # Each direction uses its own sheet crop. In profile extend the forward wrist beyond the nose.
 v=b.height; wide=j in (4,8);high=[22,20,16,17,16,20,22,17,20][j]
 patch=b.copy()
 if n==4 or n==5:
  mid=w//2
  before= [19,16][n==5] if j==4 else (13 if j==8 and n==4 else 17 if j==8 else b.width//2)
  dx=mid-before
  if wide:
   lo,hi=(6,5) if j==4 else (7,7)
   rect(patch,0,0,before-lo,v,X);rect(patch,before+hi,0,b.width,v,X)
   if j==4:rect(patch,0,0,b.width,11,X);paste(patch,cut(b,before-6,0,13,15),before-6,0)
   if j==8:
    if n==4:paste(patch,cut(b,2,0,22,17),2,0)
    else:paste(patch,cut(b,8,0,21,20),8,0)
  for side in [-1,1]:
   x=before+side*(6 if not wide else 6)
   u=x if side==-1 else x-1
   if side<0:rect(patch,0,high, max(0,x+1),10,X)
   else:rect(patch,u,high,patch.width,10,X)
  if n==5:
   # The hands just peek out past the silhouette when seen from the back.
   for d in [-1,1]:arm((mid+4*d,high),(mid+7*d,high+4),(mid+8*d,high+1))
   paste(a,patch,dx,h-v)
  else:
   paste(a,patch,dx,h-v)
   for d in [-1,1]:
    arm((mid+5*d,high),(mid+d*7,high+5),(mid+d*4,high+6))
    rect(a,mid+d*4-1,high+5,3,1,cap[4])
  return stroke(a)
 facing=n==6
 if wide:
  # Remove the existing mug, weapon or shield. Rebuild the tunic below it.
  bounds={(4,6):(8,23,4),(4,7):(4,19,2),(8,6):(7,27,2),(8,7):(2,22,0)}
  x0,x1,foot=bounds[(j,n)]
  patch=cut(b,x0,0,x1-x0,v)
  at=w-patch.width-3 if facing else 3
  if j==4:
   rect(patch,0 if facing else patch.width-5,18,5,9,X)
   rect(patch,0 if facing else patch.width-5,23,4,2,M[0])
   rect(patch,1 if facing else patch.width-4,23,3,1,M[2])
   rect(patch,1 if facing else patch.width-5,19,5,4,(37,80,55))
  else:
   if facing:rect(patch,0,16,3,12,X)
   else:rect(patch,patch.width-4,15,6,12,X)
  paste(a,patch,at,h-v)
  x=at+patch.width//2
 else:
  xoff=4 if facing else 0
  paste(a,b,xoff,h-v)
  x=xoff+patch.width//2
 # Far arm, two palms, near elbow with a folded sleeve and a bare forearm.
 sg=-1 if facing else 1
 y=h-v+high+1
 if wide:y=h-16
 reach=3 if facing else w-4
 arm((x+sg*2,y),(x+sg*4,y+3),(reach,y+1))
 arm((x-sg*2,y+1),(x-sg,y+6),(reach-sg*2,y+6))
 if not wide:
  path(a,cap[1],(x,y+7),(reach-sg*2,y+7))
 rect(a,reach-1,y-1,3,1,cap[4]);return stroke(a)
def sleep(i,e,b,a,w,h,j,n,arm,fist,cap,sleeve):
 # Body tipped onto a hip, shoulders forward. Relax the eyelids and bring
 # the far boot forward. No shadow under the figure.
 q=b.copy(); H=b.height; B=b.width
 cx=19 if j==4 else 13 if j==8 else B//2
 sy=[22,20,16,17,16,20,22,17,20][j]
 eye=[13,13,9,10,15,13,13,10,13][j]
 for x in [cx-3,cx+2]:
  rect(q,x,eye-1,2,3,cap[3]);rect(q,x,eye,2,1,K)
 if j==4:
  rect(q,0,0,13,H,X);rect(q,26,0,7,H,X);rect(q,12,12,2,8,X)
 if j==8:rect(q,23,12,8,H,X)
 rect(q,0,sy, max(1,cx-5),11,X);rect(q,cx+6,sy,B,11,X)
 # Head at the left, toes at the right. Foot nearest us is slightly tucked in.
 spin=q.transpose(2)
 if j==8:cx=13
 x0=(w-H)//2; y0=h-8-cx
 if j==8:y0=h-11-cx
 paste(a,cut(spin,0,0,H-7,B),x0,y0)
 paste(a,cut(spin,H-8,cx-6,8,6),x0+H-8,y0+cx-5)
 paste(a,cut(spin,H-10,cx,10,7),x0+H-12,h-7)
 u=x0+sy
 arm((u,h-5),(u+4,h-4),(u+8,h-8))
 # Bent arm under the near cheek.
 arm((u-4,h-7),(u-7,h-4),(u-12,h-4))
 return stroke(a)













def porter(i,e,b,a,w,h,j,n,arm,fist,cap,sleeve):
 # Individual centres correspond to each helmet and the direction of the brewer's stride.
 c=[19,11,16,10][n-4] if j==4 else [13,18,18,12][n-4]
 y=h-b.height;mid=w//2
 if n<6:
  if j==4:
   yy=13 if n==4 else 17
   fragment(a,b,(mid-6,y),(c-6,0,13,yy))
   fragment(a,b,(mid-5,y+yy),(c-5,yy,10,b.height-yy))
   rect(a,mid+4,h-12,3,6,X)
   rect(a,mid+3,h-12,1,6,M[0])
   if n==5:
    # Plate at the shoulder, stitched belt on the reverse.
    rect(a,mid-5,19,10,4,(57,101,67));rect(a,mid-5,23,10,2,W[0])
  else:
   fragment(a,b,(mid-10,y),(c-10,0,20,19))
   fragment(a,b,(mid-6,y+18),(c-6,18,12,b.height-18))
   for x in [-1,1]:fragment(a,b,(mid-7 if x<0 else mid+2,h-6),(c-7 if x<0 else c+2,b.height-6,5,6))
  high=h-16
  saved=a.copy()
  for side in [-1,1]:
   arm((mid+side*5,high),(mid+side*8,high+4),(mid+side*5,high+5 if n==4 else high+1))
   if n==5:fist(mid+side*8,high+1)
  if n==5:paste(a,saved,0,0)
  return stroke(a)
 sg=1 if n==7 else -1
 # Retain both original side-view faces and tread. Replace only the cut away armament.
 mid=(14 if sg==1 else w-15)
 fragment(a,b,(mid-8,y),(c-8,0,16,16 if j==4 else 18))
 if j==4:
  rect(a,mid-5,16,11,11,(26,49,41))
  rect(a,mid-4,16,8,8,(52,88,65));rect(a,mid-3,17,6,3,(83,121,92));rect(a,mid-5,24,11,1,W[2])
  rect(a,mid-4,25,9,1,W[0])
  fragment(a,b,(mid-5,h-8),(c-5,b.height-8,10,8))
 else:
  fragment(a,b,(mid-6,17),(c-6,17,12,12))
  fragment(a,base(e['base']),(mid-9,h-7),(c-9,b.height-7,18,7))
  rect(a,mid-5,22,10,3,(159,137,116));rect(a,mid-4,23,9,1,(112,75,55))
 sy=h-16
 arm((mid+sg*3,sy),(mid+sg*5,sy+3),(mid+sg*9,sy+2))
 arm((mid-sg*3,sy),(mid-sg*2,sy+6),(mid+sg*6,sy+6))
 path(a,sleeve[4],(mid,sy),(mid-2*sg,sy+1),(mid-2*sg,sy+2))
 if j==8:fragment(a,b,(mid-6,11),(c-6,11,12,8))
 return stroke(a)



def bubbles(i,e,w,h):
 Ruby=[(112,21,51),(150,39,52),(196,49,59),(239,75,64),(255,165,115)]
 Blue=M;Ivory=M
 a=new(w,h)
 cream=(255,240,198);shade=(219,172,128);red=(189,51,46);blue=(79,148,204)
 poly(a,[(4,1),(13,1),(16,4),(16,11),(14,13),(10,13),(7,16),(7,13),(3,13),(1,11),(1,4)],shade)
 poly(a,[(4,1),(12,1),(15,4),(15,10),(13,12),(9,12),(7,14),(7,12),(3,12),(1,10),(1,4)],cream)
 path(a,(255,255,227),(2,6),(2,4),(4,2),(12,2))
 if i==72:
  rect(a,7,3,3,5,red);rect(a,8,5,2,3,red);rect(a,7,9,3,2,red)
  dot(a,7,3,C[3])
 if i==73:
  pixel(a,5,3,'.####./##..##/#...##/...##./..##../..##../....../..##..',{'#':A[0]})
 if i==74:
  path(a,Ruby[1],(4,7),(6,4),(8,10),(11,3),(12,4),(5,8),(10,9),(13,5),width=2);rect(a,4,5,9,1,K)
 if i==75:
  for x,y in [(4,4),(9,2)]:
   pixel(a,x,y,'..d../.cdd./.cld./clbbd/clbbd/.cdd.',dict(d=(63,80,145),c=blue,l=M[4],b=(123,198,230)))
 if i==76:
  rect(a,5,4,2,2,K);rect(a,11,4,2,2,K)
  pixel(a,4,7,'#.......#/.#.....#./..#####..',dict({'#':K}))
 if i==77:
  rect(a,7,4,1,6,K);rect(a,12,3,1,6,K);rect(a,7,3,6,2,K);ell(a,4,8,4,3,K);ell(a,9,7,4,3,K)
 if i==78:
  pixel(a,4,5,'####/...#/..#./.#../####',{'#':Blue[0]});pixel(a,9,3,'####/..#./.#../####',{'#':Blue[1]})
 if i==79:
  ell(a,4,3,9,9,G[0]);ell(a,4,3,8,8,G[2]);ell(a,5,4,6,6,G[1]);ell(a,6,5,4,4,G[2]);rect(a,7,5,2,3,G[3]);dot(a,5,5,Ivory[4])
 if i==80:
  pixel(a,4,3,'.#######./.mwwwwwm./#wwo#oww#/#wwoowow#/#mm#oomm#/#wwo#oww#/#ww#ooww#/.mmmmmmm./.#######.',{'#':K,'m':M[0],'o':W[0],'w':W[3]})
 if i==81:
  pixel(a,4,2,'....r..../...ro..../...roy.r./.r.royor./.roryyor./roryyuyor/roryuuyor/.roryyro./..rrorr..',dict(r=Ruby[1],o=C[2],y=G[2],u=G[3]))
 if i==82:
  for x in [4,8,12]:rect(a,x,7,2,2,K)
 if i==83:
  pixel(a,4,3,'.rrr.rrr./rhhrrrrrr/rhrrrrrrr/rrrrrrrrr/.rrrrrrr./..rrrrr../...rrr.../....r....',dict(r=Ruby[2],h=Ruby[4]))
 return stroke(a)


if __name__=='__main__':draw(4,first)
