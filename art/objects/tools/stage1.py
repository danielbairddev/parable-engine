from common import *
def split(a,x,y,w,h,shine=W[4],side=1):
 # A fork along a raised seam, with exposed end-grain on the lit side.
 d=side
 line=[(x,y),(x-d,y+h//3),(x+d*2,y+h//2),(x+d,y+h//2+1),(x+d*w,y+h)]
 path(a,shine,*[(u+d,v) for u,v in line])
 path(a,K,*line)
 path(a,K,line[2],(x-2*d,y+h//2+2),(x-2*d,y+h//2+4))
def chop(a,x,y,w,h,side=0):
 # Pointed breaks leave the sound boards exactly where they stood.
 holes=new(*a.size)
 pts0=[(0,0),(w,0),(w,h//3),(w-2,h//3),(w-2,h-1),(w-4,h//2),(w-5,h-2),(w-5,h//3),(w//4,h//2),(1,h//3)]
 def turn(i,j):return [(i,j),(j,i),(-i,j),(i,-j)][side]
 coords=[(x+turn(i,j)[0],y+turn(i,j)[1]) for i,j in pts0]
 poly(holes,coords,W[1])
 mask=a.getchannel("A")
 a.paste(X,(0,0,*a.size),holes.getchannel('A'))
 for shift,col in [(2,W[4]),(1,K)]:
  r=new(*a.size)
  paste(r,holes,*turn(0,shift))
  a.paste(col,(0,0,*a.size),ImageChops.darker(mask,r.getchannel('A')))
 a.paste(X,(0,0,*a.size),holes.getchannel('A'))
def loop(a,x,y,w,h,gap=None,p=M):
 ell(a,x,y,w,h,p[0]);ell(a,x+1,y+1,w-2,h-2,X)
 path(a,p[2],(x+2,y+1),(x+w//2,y));path(a,p[1],(x+w//2-2,y+h-1),(x+w-4,y+h-2))
 if gap:rect(a,*gap,X)
def stave(a,x,y,t,h,p=W,lean=1):
 poly(a,[(x+t,y),(x+t+2,y),(x+4,y+h//2),(x+t+2,y+h-1),(x+t,y+h-1),(x,y+h//2)],p[1])
 path(a,p[3],(x+t,y),(x+1,y+h//2),(x+t,y+h-3));rect(a,x+t,y,2,1,p[4])
 path(a,p[0],(x,y+3),(x+3,y+4));dot(a,x+t+2,y+3,M[2])
def drumBits(a,b,c=False):
 w,h=a.size;q=W if not c else C
 u=base(stages[1][0]['base']) if not c else b
 # Lower section and a chunk of the original lid with broken teeth.
 fragment(a,b,(2,2),(max(0,b.width//2-8),0,16,min(11,b.height)),points=[(0,1),(14,0),(15,4),(11,4),(11,7),(8,6),(6,9),(2,7),(0,5)])
 fragment(a,b,(3,8),(max(0,b.width//2-7),max(0,b.height-8),14,7),points=[(0,1),(6,2),(7,0),(9,2),(13,3),(11,6),(1,6)])
 path(a,q[4],(5,4),(10,4),(11,3));path(a,K,(7,6),(11,6),(12,4))
 stave(a,18,3,2,13,q);stave(a,13,6,1,11,q)
 loop(a,1,10,15,8,(2,9,7,4))
 rect(a,9,10,4,1,M[2]);dot(a,2,14,M[3])
 path(a,q[3],(4,8),(1,9));pts(a,q[1],(4,17),(5,18),(12,17),(1,4))
 return stroke(a)
def first(i,e,b,w,h):
 a=b.copy(); k=new(w,h)
 if i<10:
  if i%2:
   if i==1:return drumBits(k,b)
   if i==3:
    r=drumBits(k,b);r2=new(w,h)
    fragment(r2,r,(1,1),(1,2,21,14),4)
    loop(r2,7,8,16,9,(15,6,5,6));rect(r2,12,8,4,1,M[3]);return stroke(r2)
   if i==5:
    fragment(k,b,(1,1),(0,3,17,16),points=[(0,0),(15,0),(11,6),(13,7),(7,9),(8,15),(1,15)])
    path(k,W[4],(8,9),(12,6));loop(k,9,4,14,13,(10,5,7,6))
    stave(k,13,9,1,9);stave(k,18,7,1,10);return stroke(k)
   if i==7:
    fragment(k,b,(4,2),(1,0,12,7));stave(k,16,2,1,13);stave(k,8,8,1,10)
    loop(k,1,9,13,7,(9,7,6,5));shard(k,14,16,7,W[3],1);return stroke(k)
   for off,x,y in [(0,1,1),(16,8,7)]:
    fragment(k,b,(x,y),(1,off+2,14,12),points=[(0,1),(11,0),(8,4),(12,5),(6,7),(5,11),(0,10)])
   loop(k,12,1,11,6,(15,0,5,2));stave(k,17,7,1,10);stave(k,2,10,1,8);return stroke(k)
  if i==0:
   chop(a,8,0,9,9);split(a,13,8,3,17)
   poly(a,[(0,22),(3,25),(2,29),(0,30)],X)
   path(a,K,(1,22),(4,25),(3,29),(1,30))
   path(a,M[0],(16,14),(21,14),(24,12),(24,15),(19,17),(16,16))
   path(a,M[2],(17,14),(22,14),(23,13));pts(a,M[4],(19,14),(23,13))
  if i==2:
   chop(a,6,0,10,7);split(a,16,8,2,10)
   path(a,K,(4,4),(8,7),(6,12),(1,14));path(a,S[1],(3,4),(7,7),(5,11))
  if i==4:
   chop(a,9,0,9,8);split(a,9,7,5,13)
   path(a,K,(18,9),(16,14),(12,15));path(a,M[2],(17,3),(21,5),(22,7))
  if i==6:
   chop(a,2,0,8,7);split(a,7,6,2,12)
   path(a,K,(1,15),(6,17),(14,16));path(a,M[2],(2,16),(6,18),(9,18))
  if i==8:
   chop(a,8,0,8,7);split(a,9,5,3,9)
   chop(a,w-1,19,9,6,1);split(a,6,18,1,10)
  return a
 return later(i,e,a,k,w,h)

def chiplid(a,b,x,y,width,deep):
 fragment(a,b,(x,y),(1,1,width,deep),points=[(0,0),(width-1,0),(width-2,2),(width-4,2),(width-5,deep-1),(width-6,deep-3),(2,deep-2),(0,4)])
def scattered(a,b,n,top=1):
 # Planks broken across the grain, with one intact sawn edge.
 row=3+n%6
 fragment(a,b,(2,top),(1,row,16,9),points=[(0,0),(15,0),(12,3),(14,4),(7,5),(9,8),(1,8)])
 fragment(a,b,(9,10),(2,b.height-12,14,9),points=[(0,6),(3,5),(4,0),(6,3),(10,3),(12,0),(13,7),(1,7)])
 rect(a,11,14,11,1,K)
 path(a,W[3],(1,13),(5,12),(8,11));rect(a,2,14,5,1,W[1])
 path(a,W[3],(18,4),(20,3),(22,3));pts(a,E[1],(4,17),(5,17),(17,6))
 return stroke(a)
def coins(a,x,y):
 for i,j in [(0,2),(6,3),(10,0),(3,0),(14,3),(8,5)]:
  rect(a,x+i,y+j+1,3,2,G[0]);rect(a,x+i,y+j,3,2,G[2]);dot(a,x+i,y+j,G[3])
def later(i,e,a,k,w,h):
 if i<14:
  if i%2:
   r=scattered(k,a,i,4 if i==11 else 2)
   if i==11:
    fragment(r,a,(3,0),(1,0,18,7),points=[(1,0),(17,0),(16,5),(9,4),(8,6),(1,5)])
    rect(r,15,6,7,3,W[0]);path(r,W[4],(15,6),(20,6))
   return r
  if i==10:
   chop(a,11,0,9,8);split(a,12,6,-5,12);chop(a,0,22,10,6,1);split(a,11,24,5,16)
  else:
   chop(a,w-1,7,11,7,1);split(a,9,1,3,11,-1 if False else W[4],-1)
   path(a,K,(7,24),(12,21),(16,17),(20,16));path(a,W[4],(7,25),(12,22),(16,18))
  return a
 if i<18:
  if i%2:
   fragment(k,a,(1,1),(2,0,21,8),points=[(0,1),(20,0),(17,3),(19,5),(11,5),(10,7),(1,6)])
   fragment(k,a,(4,11),(2,h-8,16,7),points=[(1,1),(6,0),(7,2),(12,1),(15,3),(14,6),(0,6)])
   fragment(k,a,(18,6),(w-5,h-11,4,10))
   coins(k,2,6)
   fragment(k,a,(i==17 and 11 or 5,10),(10,h-12,7,7))
   pts(k,G[1],(1,16),(2,16),(13,18));return stroke(k)
  shift=h-28
  chop(a,17,0,9,7);split(a,9,9,2,10);chop(a,27,h-13,9,6,1)
  if shift:rect(a,7,19,9,2,G[0]);coins(a,8,19)
  rect(a,10,h-13,9,8,K);path(a,M[1],(11,h-11),(16,h-10),(15,h-6),(12,h-7),(11,h-11))
  path(a,M[3],(11,h-11),(14,h-10));dot(a,M and 13,h-8,M[3])
  return a
 if i<=29:return tables(i,e,a,k,w,h)
 return next1(i,e,a,k,w,h)

def glass(a,x,y,c):
 path(a,c,(x,y),(x+2,y-1),(x+2,y+1),(x+4,y))
 dot(a,x+1,y,(201,216,228));dot(a,x+6,y+2,c)
def tables(i,e,a,k,w,h):
 if i<24:
  if i%2:
   fragment(k,a,(2,1),(1,2,24,16),points=[(0,0),(20,0),(23,6),(17,7),(20,10),(12,10),(14,13),(6,11),(8,15),(0,15)])
   fragment(k,a,(28,3),(24,2,16,13),points=[(2,0),(15,0),(15,11),(3,12),(0,8),(4,7),(1,4),(6,2)])
   rect(k,28,4,4,2,W[3]);rect(k,2,10,17,1,W[0]);rect(k,2,11,14,1,W[4]);rect(k,32,8,11,1,W[0])
   fragment(k,a,(17,14),(2,h-10,10,9),1)
   fragment(k,a,(36,13),(w-9,h-10,9,8),3)
   path(k,W[4],(27,9),(23,11),(24,11))
   if i==19:glass(k,31,6,(104,130,156));glass(k,8,5,(118,60,52))
   elif i==21:
    fragment(k,a,(5,3),(15,0,12,9));glass(k,17,6,S[3]);ell(k,32,7,7,3,E[1]);ell(k,33,7,5,2,S[2])
   else:path(k,W[1],(7,3),(11,3),(13,5),(17,5))
   return stroke(k)
  q=[26,13,31][(i-18)//2]
  chop(a,q-3,0,10,7);split(a,q,5,6 if i==20 else 1,15)
  chop(a,8,21,10,5,3)
  path(a,W[1],(4,2),(10,2),(12,4));path(a,W[4],(5,3),(9,3))
  if i==20:
   path(a,K,(20,1),(17,4),(22,7));glass(a,12,9,M[3])
  return a
 if not i%2:
  for x,y in ([(5,0),(7,38),(12,75)] if i==24 else [(13,0),(4,28)] if i==26 else [(2,0),(1,72),(2,104)]):
   if i==28:
    chop(a,0,y+3,10,5,1);split(a,6,y+9,1,15)
   else:
    chop(a,x,y,9,9);split(a,x+5,y+8,2,19, W[3],-1);chop(a,23,y+14,12,8,1)
  if i==26:glass(a,10,42,(112,127,169))
  return a
 if i==29:
  for y in (1,38,75,104,127):
   depth=min(29,h-y-2)
   fragment(k,a,(2,y),(0,y,6,depth),points=[(0,1),(5,0),(3,depth-1),(1,depth-6),(0,depth-3)])
   fragment(k,a,(9+(y//13)%3,y+5),(5,y,5,depth-4),2,[(0,0),(4,0),(4,depth-6),(1,depth-10)])
   pts(k,W[2],(1,y+depth+1),(16,y+2))
  return stroke(k)
 for j,y in enumerate(range(2,h-12,23)):
  side=j%2
  fragment(k,a,(2+10*side,y),(2+8*side,2+j*19,10,14),points=[(0,1),(7,0),(9,11),(5,8),(3,13),(1,11)])
  fragment(k,a,(13-11*side,y+6),(5,7+j*17,9,13),points=[(1,1),(5,3),(8,0),(8,10),(2,11)])
  path(k,W[4],(3,y+18),(8,y+17),(9,y+17))
  if i==25:fragment(k,a,(7,y+9),(6,j%2*42+25,7,9),1)
  else:glass(k,10,y+4,(92,103,152))
 fragment(k,a,(3,h-10),(1,a.height-9,21,8))
 return stroke(k)


def next1(i,e,a,k,w,h):
 if i<40:
  dark=i>=38
  p=A if dark else W
  if i%2==0:
   if i==30:chop(a,6,6,9,7);split(a,17,15,2,16)
   if i==32:
    chop(a,10,0,8,7);split(a,9,6,3,8)
    rect(a,13,15,7,9,X);path(a,K,(13,16),(17,17),(18,16))
    rect(a,3,14,6,2,K);rect(a,3,14,3,1,p[3])
   if i==34:
    chop(a,10,0,11,7);split(a,17,6,4,10)
    chop(a,19,14,11,5,3);path(a,K,(39,16),(37,18),(37,20))
   if i>=36:
    chop(a,6,0,8,7);split(a,6,6,1,12,p[4],-1)
    poly(a,[(10,18),(w,18),(w,h),(11,h)],X)
    path(a,K,(9,18),(13,17),(15,17));rect(a,10,17,4,1,p[3])
    path(a,p[1],(10,12),(10,15),(13,16))
   return a
  if i==31:
   fragment(k,a,(1,1),(1,0,18,14),points=[(0,1),(17,0),(15,8),(11,7),(9,12),(7,9),(4,11),(0,11)])
   fragment(k,a,(5,13),(0,h-6,19,6))
   fragment(k,a,(17,6),(20,13,5,8))
   glass(k,3,10,(118,134,92));shard(k,11,10,4,E[3],1)
   return stroke(k)
  if i==33:
   fragment(k,a,(1,2),(0,0,13,13),points=[(0,0),(12,0),(9,4),(11,5),(8,7),(9,12),(0,12)])
   fragment(k,a,(14,3),(13,1,7,11))
   path(k,K,(15,4),(14,7),(14,10))
   fragment(k,a,(3,13),(8,15,4,10),1)
   fragment(k,a,(18,11),(13,15,6,8))
   return stroke(k)
  if i==35:
   fragment(k,a,(2,4),(0,2,24,11),points=[(0,0),(20,0),(18,5),(22,6),(16,10),(0,10)])
   fragment(k,a,(26,7),(24,0,19,14),points=[(4,1),(18,1),(18,13),(1,13),(6,7),(0,6)])
   fragment(k,a,(5,14),(3,12,7,10),3)
   fragment(k,a,(28,1),(33,13,7,10),1)
   path(k,W[4],(25,4),(28,3),(31,3));return stroke(k)
  fragment(k,a,(1,1),(0,0,14,14),points=[(0,0),(13,0),(13,8),(8,9),(7,12),(5,8),(1,8)])
  fragment(k,a,(10,13),(1,13,13,5))
  fragment(k,a,(17,1),(2,6,4,11),4)
  fragment(k,a,(2,12),(10,17,4,7),1)
  path(k,p[3],(11,11),(14,10),(14,11))
  if dark:pts(k,A[2],(9,16),(3,18),(6,16),(21,12))
  return stroke(k)
 if i<44:
  if i%2:
   k=scattered(k,a,i)
   if i==41:
    poly(k,[(2,9),(7,8),(8,14),(3,15)],M[4]);rect(k,3,11,4,1,E[2]);rect(k,4,13,2,1,E[3])
    path(k,W[1],(15,8),(18,5));dot(k,17,5,M[3])
   else:
    fragment(k,a,(3,6),(5,3,14,7))
    path(k,E[2],(9,7),(9,13))
   return stroke(k)
  chop(a,0,14,10,6,1);split(a,15,9,2,18,W[3],-1)
  rect(a,17,23,9,5,K);rect(a,18,23,6,3,A[2]);rect(a,19,23,2,1,W[4])
  rect(a,4,25,10,4,W[0]);rect(a,5,25,8,2,W[3]);rect(a,9,26,2,2,G[2])
  return a
 return shelves(i,e,a,k,w,h)





def shelves(i,e,a,k,w,h):
 if i<56:
  deep=i>=50
  n=(i-44)//2%3
  if not i%2:
   x=[6,12,3,9,5,13][(i-44)//2]
   y=6+(4 if deep else 0)
   chop(a,x,0,9,7)
   # A bowed shelf with books sliding off, a second shelf split at its dowel.
   ax=2 if n!=1 else 7
   rect(a,ax,y,13,9,A[0]);rect(a,ax+2,y,10,1,W[0])
   fragment(a,base(e['base']),(ax,y+1),(ax+1,y,4,7))
   fragment(a,base(e['base']),(ax+4,y+5),(ax+5,y+1,4,8),1)
   path(a,W[3],(ax,y+8),(ax+6,y+9),(ax+10,y+9));path(a,K,(ax,y+9),(ax+6,y+10),(ax+9,y+10))
   chop(a,0 if n==1 else 23,y+15,10,6,1 if n==1 else 1) if n==1 else chop(a,0,y+14,11,7,1)
   split(a,14,y+10,3,16,W[4],1 if n!=1 else -1)
   if deep:rect(a,17,23,6,6,K);rect(a,17,25,3,2,W[0])
   return a
  b=a; j=6+deep*4
  if n==0:
   fragment(k,b,(1,2),(0,j,16,9),points=[(0,0),(14,0),(11,4),(14,5),(10,8),(0,8)])
   fragment(k,b,(14,4),(16,0,8,13))
   fragment(k,b,(5,12),(2,j+20,14,9),3)
  if n==1:
   fragment(k,b,(1,3),(0,0,21,5))
   fragment(k,b,(10,7),(12,j+10,12,11),points=[(5,0),(11,0),(11,10),(3,10),(0,6)])
   fragment(k,b,(1,12),(2,j,7,9),3)
  if n==2:
   fragment(k,b,(6,1),(6,j+10,18,10),points=[(3,1),(17,0),(17,9),(0,9),(4,7),(1,4)])
   fragment(k,b,(1,10),(0,j+18,13,9))
   fragment(k,b,(1,2),(1,j,6,8))
  if deep:fragment(k,b,(3+n,14),(1,0,15,4))
  for m in range(3):
   x,y=[[(9,6),(2,13),(13,11)],[(1,5),(9,1),(13,11)],[(13,4),(3,7),(10,13)]][n][m]
   u=3+((i+3*m)%15)
   p=cut(b,u,j+m*10,3,7).transpose(2)
   rect(k,x-1,y-1,9,5,K);paste(k,p,x,y)
   rect(k,x,y+1,6,1,(205,171,126))
   dot(k,x+5,y, G[1])
  return stroke(k)
 if i<62:
  n=(i-56)//2
  if i%2:
   r=scattered(k,a,i)
   # Cabinet front with a single recessed panel, cracked serving surface above it.
   fragment(r,a,(3,8),(4,h-12,10,10),points=[(1,1),(9,1),(9,8),(0,8)])
   rect(r,3,9,1,7,W[0]);fragment(r,a,(9,1),(0,h-27,14,7))
   return r
  chop(a,5+4*n,h-27,9,7);split(a,7+5*n,h-21,4,17,W[4],-1 if n==2 else 1)
  rect(a,5+n*4,h-9,5,6,K);rect(a,5+n*4,h-9,4,1,W[4]);dot(a,5+n*4,h-8,W[3])
  chop(a,23,h-14,9,6,1);return a
 return forge(i,e,a,k,w,h)

def sword(a,x,y,broken=False):
 rect(a,x+2,y,2,2,G[0]);rect(a,x+2,y+2,2,5,M[0]);rect(a,x,y+6,6,2,W[3]);rect(a,x,y+6,5,1,G[3])
 rect(a,x+1,y+8,4,6 if broken else 9,M[1]);rect(a,x+2,y+8,2,5 if broken else 9,M[3]);rect(a,x+2,y+9,1,4 if broken else 7,M[4]);dot(a,x+3,y+13 if broken else y+17,M[2])
def scraps(a,x,y):
 path(a,M[1],(x,y),(x+2,y-1),(x+3,y+1),(x+6,y+1));dot(a,x+1,y-1,M[3])
 rect(a,x+4,y-3,5,1,M[0]);rect(a,x+6,y-4,3,1,M[2])
def ding(a,x,y,q=C):
 pixel(a,x,y,'.000./01110/0010./42..4/.344.',{str(z):c for z,c in enumerate(q)})
def forge(i,e,a,k,w,h):
 if i==62:
  # Lost central blade; a snapped hilt is still held in the brackets.
  rect(a,11,14,9,18,X)
  path(a,K,(12,13),(14,15),(16,12),(18,14));rect(a,14,12,2,2,M[2])
  chop(a,22,h-1,7,6,3);split(a,7,31,2,6);rect(a,0,11,8,3,K);rect(a,0,11,6,1,W[4]);return a
 if i==63:
  fragment(k,a,(3,2),(1,30,15,7))
  fragment(k,a,(1,12),(12,30,17,7),points=[(4,1),(16,1),(16,6),(1,6),(5,4),(0,2)])
  sword(k,16,1);sword(k,4,1,True)
  path(k,W[4],(9,9),(13,8));rect(k,9,13,6,2,W[2]);return stroke(k)
 if i==64:
  chop(a,6,1,8,5);split(a,9,6,1,7)
  path(a,K,(2,4),(2,8),(5,9),(13,8));path(a,M[2],(1,6),(1,9),(5,10),(9,10));return a
 if i==65:
  fragment(k,a,(8,2),(2,2,10,11),points=[(0,0),(9,1),(7,4),(9,5),(3,10),(0,8)])
  loop(k,3,7,14,6,(4,6,6,3));stave(k,18,4,1,8)
  path(k,W[3],(7,10),(4,13),(1,13))
  return stroke(k)
 if i==66:
  chop(a,8,0,8,5);split(a,9,5,2,16,C[4])
  poly(a,[(10,9),(15,12),(14,16),(11,17),(8,14)],K);path(a,C[3],(8,14),(10,18),(14,17))
  pts(a,E[4],(15,10),(7,16));return a
 if i==67:
  fragment(k,a,(2,2),(1,8,13,16),points=[(0,0),(6,3),(5,5),(9,6),(7,9),(12,10),(11,15),(0,15)])
  fragment(k,a,(14,4),(12,9,9,15),points=[(2,1),(8,2),(8,14),(0,12),(3,8)])
  fragment(k,a,(6,2),(3,0,15,7),points=[(2,0),(13,0),(12,6),(4,6)])
  for x,y in [(4,11),(12,15),(16,17),(8,9)]:shard(k,x,y,4,C[3],2)
  return stroke(k)
 if i==68:
  chop(a,5,0,8,6);split(a,7,9,4,16,C[4]);ding(a,3,14);ding(a,13,8)
  path(a,K,(11,20),(16,19),(19,16));path(a,C[4],(12,21),(17,20),(19,19));return a
 if i==69:
  z=drumBits(k,a,True);ding(z,5,10)
  path(z,C[4],(1,5),(3,2),(8,1),(11,2));path(z,K,(9,11),(12,10));return z
 if i==70:
  chop(a,45,15,13,11,1);split(a,32,18,4,23,C[3])
  ding(a,23,23);ding(a,26,28);ding(a,15,32)
  poly(a,[(3,33),(6,29),(10,30),(13,35),(9,38),(3,37)],C[0])
  path(a,C[4],(4,37),(9,39),(12,37));path(a,C[2],(4,35),(8,31),(11,31))
  path(a,K,(15,41),(22,41),(27,43));rect(a,19,41,5,3,K);rect(a,19,41,4,1,G[0])
  return a
 if i==71:
  fragment(k,a,(2,1),(1,6,23,24),points=[(0,1),(21,1),(13,6),(16,7),(11,9),(15,10),(8,14),(10,15),(2,15)])
  fragment(k,a,(26,3),(25,9,21,18),points=[(6,1),(19,1),(19,11),(2,13),(5,8),(1,8),(7,5)])
  loop(k,10,9,29,9,(15,8,13,5),C)
  fragment(k,a,(18,10),(18,37,10,11));rect(k,20,16,6,2,G[1]);dot(k,20,16,G[3])
  ding(k,6,9);ding(k,34,6);scraps(k,36,15);fragment(k,a,(1,12),(3,h-7,7,7))
  return stroke(k)
 return other(i,e,a,k,w,h)

def other(i,e,a,k,w,h):
 if i<76:
  if i==72:
   # Missing coals, broken right trivet leg and exposed black interior.
   rect(a,0,0,30,16,X)
   poly(a,[(3,19),(19,15),(26,17),(23,23),(18,24),(7,23)],K)
   path(a,M[1],(3,20),(9,17),(15,17),(18,17));rect(a,12,18,10,2,X)
   pixel(a,7,17,'...r.../..ryr../.ooyr.r/ooyyyro/oyyygoo',dict(r=C[1],y=G[2],o=C[2],g=G[3]))
   rect(a,21,31,9,9,X)
   path(a,M[0],(20,31),(24,34),(27,33));path(a,M[2],(21,31),(24,33));split(a,17,23,1,8,M[2])
   return stroke(a)
  if i==73:
   fragment(k,a,(1,1),(0,20,19,14),points=[(0,3),(18,1),(17,4),(14,6),(12,12),(1,10)])
   fragment(k,a,(14,7),(17,22,14,10))
   path(k,M[2],(2,3),(10,5),(16,4));path(k,M[0],(18,8),(21,12),(20,16))
   rect(k,1,14,9,2,M[0]);rect(k,2,14,6,1,M[2])
   ell(k,6,8,9,6,A[0]);rect(k,7,9,3,2,C[3]);rect(k,11,11,3,1,G[2])
   pts(k,S[1],(4,6),(11,8),(8,12),(3,10))
   return stroke(k)
  if i==74:
   rect(a,0,0,11,19,X)
   pixel(a,2,10,'...3.../..32..2/..34.1./.24313./1344321/2344432/1344431/.12221./..001..',{str(z):v for z,v in enumerate([(121,39,36),C[1],C[2],G[2],G[3]])})
   path(a,K,(2,22),(5,26),(9,25));path(a,M[2],(3,22),(5,25),(9,24))
   return stroke(a)
  fragment(k,a,(2,4),(2,18,7,9));fragment(k,a,(8,9),(3,22,5,14),1)
  path(k,W[2],(8,11),(13,11),(14,10));pts(k,A[3],(4,14),(8,15),(19,14),(2,11))
  path(k,C[3],(4,8),(5,6),(6,7));scraps(k,13,6);return stroke(k)
 if i<=78:
  seeds=(230,192,121)
  if i==76:
   chop(a,16,2,7,6,0)
   path(a,K,(4,12),(7,13),(6,15),(1,16));path(a,E[4],(4,13),(6,14),(3,16))
   path(a,K,(15,15),(11,17),(13,20),(9,21));path(a,E[4],(14,16),(12,17),(14,20))
   pts(a,seeds,(12,18),(6,15),(11,19),(3,14));return a
  if i==77:
   fragment(k,a,(1,1),(1,6,13,13),points=[(0,3),(8,0),(10,3),(7,5),(10,7),(3,12),(0,11)])
   fragment(k,a,(11,4),(14,4,12,13),points=[(2,1),(10,1),(11,10),(6,13),(9,7),(4,8),(1,7)])
   fragment(k,a,(3,9),(7,15,11,10))
  else:fragment(k,a,(1,1),(0,1,13,13),points=[(0,0),(9,0),(10,6),(6,7),(10,11),(0,11)])
  x,y=(9,10) if i==77 else (11,8)
  for j,n in enumerate([3,6,10,12]):
   rect(k,x-n//2+4,y-2+j,n,1,[E[4],seeds,E[4],E[2]][j])
  for u,v in [(1,5),(-3,4),(10,3),(6,-4),(0,2),(5,3),(8,1),(2,-1),(-1,-2)]:dot(k,x+u,y+v,seeds)
  return stroke(k)
 return bottles(i,e,a,k,w,h)



def gemshards(a,x,y,p,angle):
 u=[[(0,0),(5,-2),(3,2)],[(0,0),(2,-5),(3,-2)],[(1,1),(6,1),(7,-2),(4,-2)],[(-1,0),(1,-3),(2,0)]][angle%4]
 poly(a,[(x+i,y+j)for i,j in u],p)
 path(a,M[4],(x+1,y-1),(x+2,y-2 if angle%2 else y-1))
def curl(a,x,y):
 path(a,M[1],(x,y+1),(x+1,y),(x+3,y),(x+4,y+1),(x+4,y+3),(x,y+3),(x,y+1))
 rect(a,x+1,y,2,1,M[3]);dot(a,x+4,y+2,M[0])
def rod(a,x,y,w):
 rect(a,x,y,w,3,M[0]);rect(a,x,y,w-1,1,M[2]);rect(a,x+1,y+1,w-2,1,M[1]);dot(a,x,y,M[4])
def bottles(i,e,a,k,w,h):
 if i==79:
  rect(a,8,3,9,11,E[0]);fragment(a,base(e['base']),(9,9),(9,4,4,8),3)
  rect(a,31,17,10,11,E[0]);fragment(a,base(e['base']),(32,24),(32,20,4,8),1)
  chop(a,24,0,10,6);chop(a,0,17,13,7,1)
  split(a,23,13,2,17);glass(a,30,17,L[2]);glass(a,9,24,M[2]);return a
 if i==80:
  fragment(k,a,(1,5),(2,12,26,4),points=[(0,0),(23,0),(19,2),(25,3),(1,3)])
  fragment(k,a,(24,10),(21,28,21,4))
  for x,y,j in [(6,10,0),(21,1,1),(32,3,3)]:
   fragment(k,a,(x,y),(5+j*6,19 if not j else 5,4,9),1 if j!=1 else 3,[(0,1),(3,1),(3,8),(1,6),(0,8)])
  for x,y,r in [(14,11,1),(28,6,2),(38,8,3),(3,4,0),(18,4,3)]:gemshards(k,x,y,[L[2],(102,132,180),G[1],C[2]][r],r)
  return stroke(k)
 if i==81:
  chop(a,11,0,13,9)
  # Two long vertical rents in a tattered hem.
  for x,y in [(7,23),(20,17),(25,28)]:
   poly(a,[(x,y),(x+2,y+7),(x+1,y+12),(x+4,y+9),(x+3,42),(x-3,42),(x,y+12)],X)
   path(a,K,(x,y),(x-1,y+9),(x,y+11),(x-3,41))
   path(a,K,(x+1,y+1),(x+3,y+7),(x+2,y+10),(x+4,y+8),(x+4,39))
   path(a,L[1],(x-1,y+2),(x-2,y+7))
  for x in range(11,21):
   for y in range(35,h):
    if a.getpixel((x,y))[3]:dot(a,x,y,X)
  return stroke(a)
 if i==82:
  fragment(k,a,(2,2),(8,9,14,20),1,[(1,0),(12,3),(11,14),(7,13),(10,18),(1,16)])
  fragment(k,a,(5,9),(1,14,22,9),points=[(0,0),(16,1),(13,4),(15,6),(4,4),(0,6)])
  path(k,K,(5,5),(7,8),(5,11),(9,13),(12,13));path(k,L[1],(4,6),(6,8),(4,11))
  fragment(k,a,(14,2),(12,0,9,4));return stroke(k)
 if i==83:
  split(a,10,2,4,22,S[3]);path(a,K,(11,8),(6,12),(1,12));path(a,K,(12,15),(17,16),(21,14));chop(a,w-1,15,7,6,1);return a
 if i==84:
  for x,y,q in [(1,1,[(0,0),(8,0),(7,7),(0,9)]),(12,2,[(1,0),(8,0),(8,9),(1,6),(4,5)]),(5,9,[(0,2),(6,0),(11,3),(12,6),(0,6)])]:
   fragment(k,a,(x,y),(x-1,y+4,11,10),points=q)
  fragment(k,a,(19,7),(0,2,3,9))
  return stroke(k)
 if i==85:
  fragment(k,a,(2,2),(0,0,9,10))
  for x,y in [(10,4),(16,2),(7,12),(13,11),(18,9)]:curl(k,x,y)
  rect(k,5,8,1,5,M[2]);path(k,M[1],(13,8),(15,7),(16,9),(15,11));rect(k,3,4,2,3,M[3])
  return stroke(k)
 if i==86:
  # Two strips, compressed under three rolling folds.
  fragment(k,a,(1,1),(0,5,34,31),points=[(0,0),(33,0),(25,8),(29,9),(22,13),(28,14),(25,19),(31,20),(27,28),(0,29)])
  fragment(k,a,(34,2),(32,10,34,29),points=[(8,1),(33,1),(32,25),(3,28),(7,22),(0,22),(6,16),(1,15),(10,8),(5,7)])
  wine=(113,45,44);gold=(226,159,75)
  for x,y,n in [(7,8,19),(36,10,26),(15,23,15),(40,21,17)]:
   poly(k,[(x,y+2),(x+3,y),(x+n-2,y+1),(x+n,y+4),(x+7,y+2),(x+3,y+5)],(89,34,42))
   path(k,(154,69,53),(x,y+2),(x+3,y-1),(x+n-4,y),(x+n,y+2))
   path(k,gold,(x+2,y+1),(x+4,y-1),(x+6,y));rect(k,x+3,y+3,n-7,1,(61,25,36))
  for x,y in [(27,5),(29,20),(31,17),(29,26),(34,24),(32,8)]:path(k,wine,(x,y),(x+4,y-1))
  return stroke(k)
 return irons(i,e,a,k,w,h)

def irons(i,e,a,k,w,h):
 if i==87 or i==89:
  # Remove originals only in the gap between the two crosspieces.
  top=16;bot=35
  for x,dx in ([(10,-4),(17,-5),(25,5)] if i==87 else [(3,5),(31,-7)]):
   rect(a,x-2,top,5,bot-top,X)
   if x==3:rect(a,0,top,8,bot-top,X)
   for j in range(top,bot):
    z=x+int(dx*math.sin((j-top)*math.pi/(bot-top)))
    if i==87 and x==17 and j in range(23,31):continue
    rect(a,z-2,j,5,1,K);rect(a,z-1,j,3,1,M[0]);dot(a,z-1,j,M[2]);dot(a,z,j,M[1])
  chop(a,26,0,13,7);path(a,K,(28,13),(31,14),(35,12));return a
 if i==88:
  rod(k,1,1,30);rod(k,16,15,30)
  for x,y,n in [(6,6,28),(2,12,12),(18,10,28),(37,3,8)]:rod(k,x,y,n)
  path(k,M[1],(14,12),(15,10),(16,7),(21,5),(21,4));path(k,M[3],(34,6),(37,7),(40,6));scraps(k,4,17)
  return stroke(k)
 if i==90:
  # Folded against the floor. Keep the three bolted crossbars.
  fragment(k,a,(2,1),(0,1,w-4,5));fragment(k,a,(1,13),(0,10,44,5))
  for x in (4,11,18,25,32,41):
   at=x+(3 if x<20 else -3)
   path(k,M[0],(x,6),(at,10),(x,13),width=3);path(k,M[2],(x-1,6),(at-1,10),(x-1,12))
  rect(k,24,12,6,6,X);path(k,M[1],(21,13),(26,11),(28,11))
  scraps(k,35,11);return stroke(k)
 if i in (91,92):
  q=sorted(palette(a),key=lambda c:c[2]-c[0] if i==91 else c[0]-c[2])
  fragment(k,a,(2,3),(0,1,12,9),points=[(0,0),(8,0),(6,4),(11,5),(4,7),(0,6)])
  fragment(k,a,(14,2),(10,2,9,7),points=[(2,0),(7,2),(7,6),(2,4)])
  for j,(x,y) in enumerate([(3,13),(12,10),(11,15),(17,16),(6,17),(19,11),(1,9)]):
   gemshards(k,x,y,q[-1-j%3],j)
  if i==92:
   poly(k,[(3,9),(8,8),(11,11),(8,12),(9,15),(4,15)],(236,206,152));rect(k,6,11,3,2,C[2])
  return stroke(k)
 if i==93:
  for x,y,z in [(2,11,3),(7,5,5),(18,12,1),(24,3,3),(31,10,4)]:
   fragment(k,a,(x,y-2),(z+8,7+z,14,7),points=[(0,3),(9,1),(12,2),(5,6)])
  for x,y,n in [(0,14,7),(5,4,13),(10,11,14),(28,9,13),(38,4,9),(4,8,9),(2,17,5),(21,14,9),(27,17,17)]:
   path(k,E[1],(x,y),(x+n,y-2));path(k,G[2],(x,y-1),(x+n//2,y-2));path(k,G[3],(x+2,y-2),(x+4,y))
  return stroke(k)
 return doors(i,e,a,k,w,h)
def doors(i,e,a,k,w,h):
 if i==94:
  chop(a,13,31,8,4,3)
  for x in [3,14]:
   for y in [3,17]:
    rect(a,x,y,9,12,(24,21,41));rect(a,x+1,y,8,7,(32,28,54));rect(a,x+1,y,8,4,(40,37,67))
    pixel(a,x,y,'aa......b/.a.....ab/.......a./........./........./........./........./........./........./..a....../..ba..ab./aabbbabbb',dict(a=(122,167,198),b=(214,231,225)))
  pts(a,M[3],(18,11),(6,18));return a
 return frames(i,e,a,k,w,h)
def frames(i,e,a,k,w,h):
 if i==95:
  chop(a,7,42,12,19,3);poly(a,[(4,14),(4,43),(19,43),(19,11),(15,6),(10,5)],X);return stroke(a)
 if i==96:
  chop(a,0,12,10,8,1);chop(a,7,14,9,7,1);return a
 return more(i,e,a,k,w,h)



def more(i,e,a,k,w,h):
 if i==97:
  rect(a,5,0,16,h,X)
  poly(a,[(1,1),(8,1),(6,2),(9,4),(3,4)],W[2]);poly(a,[(17,1),(25,1),(24,5),(19,5),(20,4),(16,3),(21,3)],W[1])
  return stroke(a)
 if i==98:
  rect(a,5,h-1,2,1,X)
  for j,(x,y,n) in enumerate([(0,6,24),(3,15,23),(1,21,22)]):
   rect(a,x,y-1,n,7,K);plank(a,x,y,n,5);pts(a,K,(x+3,y+2),(x+n-3,y+2));pts(a,M[3],(x+3,y+1),(x+n-3,y+1))
  return a
 if i==99:
  chop(a,9,42,7,11,3);split(a,12,10,4,29)
  rect(a,4,15,7,4,K);path(a,M[1],(4,16),(9,16),(10,17));path(a,M[3],(5,16),(7,16))
  rect(a,4,30,7,4,K);path(a,M[2],(5,31),(10,32));dot(a,6,31,M[4]);return a
 if i==100:
  chop(a,7,10,10,4,1);split(a,4,3,1,13)
  rect(a,0,17,6,3,K);path(a,M[2],(1,18),(4,19));return a
 if i==101:
  fragment(k,a,(1,2),(3,9,16,18),points=[(0,0),(14,0),(8,8),(10,9),(5,11),(7,12),(1,17)])
  fragment(k,a,(8,6),(6,26,15,16),points=[(10,0),(14,0),(14,15),(0,15),(6,10),(5,8),(10,5),(7,4)])
  shard(k,3,20,5,W[3],1);shard(k,16,3,5,W[2],2)
  return stroke(k)
 if i<105:
  for x,y,n,dy in [[(2,4,9,1),(12,8,9,2),(4,10,5,0),(16,2,2,1)],[(6,2,6,0),(1,7,6,2),(9,10,6,2),(18,7,4,-2)],[(2,2,6,-2),(5,11,8,2),(12,6,10,2),(17,10,4,-1)]][i-102]:
   shard(k,x,y,n,W[2],dy);path(k,W[4],(x,y-1),(x+3,y-1-dy));dot(k,x+1,y+1,W[0])
  return stroke(k)
 if i<107:
  for x,y,t in ([(1,5,0),(8,6,1),(15,4,3),(14,7,2)] if i==105 else [(1,4,2),(7,6,3),(13,6,0),(18,6,1)]):gemshards(k,x,y,(106,149,176) if i==105 else (87,134,121),t)
  return stroke(k)
 for j,(x,y) in enumerate(([(2,4),(13,9)] if i==107 else [(4,9),(11,5)])):
  if j:scraps(k,x,y)
  else:
   rect(k,x,y,7,2,M[1]);rect(k,x+1,y-1,5,4,M[1]);rect(k,x+1,y-1,5,1,M[2]);rect(k,x+3,y,2,2,K)
 path(k,M[1],(10,2 if i==107 else 10),(13,6 if i==107 else 8),(19,3 if i==107 else 10))
 rect(k,9,2 if i==107 else 9,3,2,M[2]);return stroke(k)




if __name__=='__main__':draw(1,first)
