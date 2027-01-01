"""Market and roadside sprites. All drawing coordinates are native pixels."""
from pathlib import Path
from PIL import Image, ImageDraw
import sys

ink='1e1220'
wood=['482633','784039','ac6140','df9655','ffcd7a']
iron=['363044','57506a','838299','bbb9bb','efdcbe']
leaf=['284039','437045','85a542','cae672']
earth=['452a38','684036','905340','b77a4b','dfa25e']
cloth=['652338','ad3641','df5940','ff9761','ffe9b7']
def canvas(w,h):
    global im,d
    im=Image.new('RGBA',(w,h))
    d=ImageDraw.Draw(im)

def box(x,y,r,b,c,o=None):
    d.rectangle((x,y,r,b),'#'+c,outline='#'+o if o else None)
def line(c,*pts):
    d.line(pts,'#'+c)
def poly(c,*pts,edge=ink):
    d.polygon(pts,'#'+c,outline='#'+edge if edge else None)
def oval(c,x,y,w,h,o=ink):
    d.ellipse((x,y,x+w-1,y+h-1),'#'+c,outline='#'+o if o else None)
def dot(x,y,c):
    d.point((x,y),'#'+c)
def save(name,broken=False):
    result=im.crop(im.getbbox()) if broken else im
    assert result.getbbox()==(0,0,*result.size),(name,result.getbbox())
    assert not Path(name+'.png').exists(),name
    result.save('local/'+name+'.png')

def board(x,y,w,h):
    box(x,y,x+w-1,y+h-1,wood[1],ink)
    line(wood[3],x+1,y+1,x+w-2,y+1)
    line(wood[2],x+1,y+2,x+w-3,y+2)
    dot(x+2,y+2,wood[0])

def hatch_open():
    canvas(26,26)
    # A short lid folded flat onto the boards behind the far rim.
    poly(wood[0],2,9,4,0,21,0,23,9)
    for i,x in enumerate([5,9,13,17]):
        box(x,1,x+2,8,wood[1+i%2])
        line(wood[3],x,1,x,6)
    for y in (2,6):
        box(4,y,21,y+1,iron[0])
        line(iron[2],5,y,20,y)
        for x in [5,12,20]: dot(x,y,iron[3])
    box(0,9,25,25,wood[0],ink)
    box(1,10,24,23,wood[2])
    line(wood[4],1,10,24,10)
    box(3,12,22,22,'100d1c',ink)
    box(4,13,21,14,'341e29')
    # The wood recedes into three successively darker bands in the opening.
    for x in [7,16]:
        box(x,9,x+2,22,ink)
        line(wood[3],x+1,10,x+1,15)
        line(wood[2],x+1,16,x+1,19)
        line(wood[1],x+1,20,x+1,22)
        dot(x+1,9,wood[4])
    for y,col in [(12,4),(16,3),(20,2)]:
        line(wood[col],9,y,16,y)
        line(wood[col-1],9,y+1,16,y+1)
    line(wood[3],1,23,24,23)
    line(wood[1],1,24,24,24)
    for x in (2,21):box(x,8,x+2,10,iron[2],ink)
    save('hatch_open')
    poly(wood[1],14,0,22,0,22,5,19,4,18,6,17,2)
    line(ink,14,12,13,13,11,14,11,15)
    line('100d1c',12,12,14,12)
    line(ink,20,25,18,23,20,22)
    save('hatch_open_damaged')
    canvas(28,14)
    box(3,3,24,12,'100d1c',ink)
    board(1,1,13,4)
    board(14,0,11,4)
    box(3,0,5,4,iron[1],ink)
    poly(wood[2],1,3,4,4,3,13,0,13)
    board(9,9,18,4)
    for x in (8,15):
        box(x,4,x+2,7,wood[2],ink)
    line(wood[3],10,5,15,5)
    poly(wood[2],24,4,25,8,21,10,22,7,20,6)
    save('hatch_open_broken',True)

def dirt():
    # Two wet wheel ruts, the raised strip and the wood laid across the slope.
    canvas(28,23)
    poly(earth[1],5,0,21,0,24,4,23,8,26,10,26,15,27,18,24,20,19,20,17,22,11,21,7,22,0,20,0,15,2,13,1,8,4,6)
    poly(earth[2],6,1,21,1,23,5,21,8,24,12,25,18,21,19,17,20,5,20,1,18,4,13,3,10,5,6,edge=None)
    for x,y,w in [(6,2,16),(4,9,19),(2,16,23)]:
        board(x,y,w,4)
        line(earth[2],x+4,y+1,x+7,y+1)
    for side in (-1,1):
        x=13+side*5
        for y in range(1,21):
            k=x+side*(y//7)
            line(earth[0],k-1,y,k+1,y)
            dot(k+1,y,earth[3] if y%5 else earth[1])
            if y in (4,7,13,14,18):dot(k,y,'8da0aa')
    for x,y in [(11,7),(12,15),(20,5),(3,14),(14,5),(15,20)]:
        line(earth[4],x,y,x+1,y)
        dot(x,y+1,earth[0])
    save('dirt')
    poly(earth[0],13,9,16,8,15,12,10,13,12,11)
    line(wood[4],10,11,12,10,13,9)
    line(ink,17,18,15,17,13,18,12,16,10,16)
    line('8692ad',5,15,7,15,6,16,5,18,3,18)
    save('dirt_damaged')
    canvas(29,14)
    poly(earth[1],0,6,5,3,13,1,21,2,28,8,26,11,15,13,4,12)
    line('8290a2',8,6,12,6,14,5,17,5)
    poly(wood[2],1,5,11,0,14,0,8,5,10,5,2,8)
    line(wood[4],3,5,11,1)
    board(14,8,13,4)
    poly(wood[1],3,9,10,7,9,10,13,12,4,12)
    line(earth[3],19,3,24,5)
    save('dirt_broken',True)

def turnip(x,y):
    line(leaf[1],x-1,y-3,x,y,x+2,y-3)
    dot(x-2,y-3,leaf[3])
    oval('edcd9e',x-2,y-1,5,5)
    line('b04e69',x-1,y,x+1,y)
    dot(x-1,y+1,'fff1c5')
    dot(x,y+2,'be956b')

def stall():
    canvas(40,38)
    for x in (3,33):
        box(x,4,x+3,36,wood[1],ink)
        line(wood[3],x+1,6,x+1,34)
    box(2,25,37,37,wood[0],ink)
    for y in (26,30,34):
        board(3,y,34,4)
    for x in (5,32):
        box(x,26,x+2,36,wood[2],ink)
        for y in (27,35):dot(x+1,y,iron[3])
    for x,y in [(12,19),(18,18),(9,22),(15,22),(21,22)]:turnip(x,y)
    oval(wood[3],25,17,8,8)
    for y in (19,21,23): line(wood[1],26,y,31,y)
    line(wood[4],27,18,29,23,32,24)
    board(1,24,38,4)
    poly(ink,0,10,4,0,35,0,39,10,39,13,0,13)
    for i in range(6):
        x=2+6*i
        shades=cloth[:4] if not i%2 else ['75464b','b77861','eed297','fff0bf']
        poly(shades[2],x,9,4+5*i,1,8+5*i,1,x+5,9,edge=None)
        line(shades[3],4+5*i,1,x,9)
        oval(shades[1],x-1,8,8,8)
        box(x,9,x+5,11,shades[2])
        line(shades[3],x,10,x+4,10)
    save('stall')
    poly(ink,25,0,22,6,25,5,24,13,28,16,27,8,29,4)
    line(cloth[0],27,3,25,7,26,12)
    poly(wood[0],19,28,25,28,23,31,26,34,21,33,20,30,16,31)
    line(ink,21,29,22,32,20,36)
    turnip(30,33)
    save('stall_damaged')
    canvas(42,19)
    board(4,7,33,5)
    board(7,2,17,4)
    poly(wood[2],0,12,12,4,18,4,12,10,15,9,2,16)
    line(wood[4],2,12,12,5)
    for i in range(4):
        oval(cloth[1]if i%2 else 'deb483',15+i*5,4+i%2,8,9)
    line(cloth[0],17,9,26,8,34,10)
    board(11,11,20,4)
    for x,y in [(6,13),(14,8),(22,14),(36,10),(30,15)]:turnip(x,y)
    line('efbe73',3,16,9,18,15,16,18,17)
    save('stall_broken',True)

straw=['814036','bf7938','f5ba4e','ffe889']
coat=['273448','2b555d','398685','68b098']
def scarecrow():
    canvas(30,42)
    # Crosspiece, stick, boots tied on by their tongues.
    box(13,11,16,41,wood[1],ink)
    line(wood[3],14,22,14,40)
    for x in [7,17]:
        line(wood[0],x+3,26,x+3,31)
        box(x+1,30,x+5,36,wood[1],ink)
        oval(wood[0],x-1,34,8,5)
        line(wood[2],x+1,35,x+4,35)
        line(earth[1],x,37,x+5,37)
    for x in (1,9,18,25):
        for i in range(3):line(straw[1+i%2],x+i,14,x+i-1,19-i)
    box(0,13,29,16,wood[2],ink)
    line(straw[3],0,14,3,14)
    line(straw[2],26,15,29,16)
    poly(coat[1],5,11,22,11,26,12,26,18,21,18,22,27,18,26,17,29,9,28,7,29,9,18,4,18,3,12)
    line(coat[3],5,12,11,12,9,14,5,14)
    line(coat[2],9,15,10,20,9,25,12,26)
    line(coat[0],20,15,19,20,21,25,17,24)
    line(ink,13,16,13,27)
    for y in (18,21,24):dot(15,y,straw[2])
    box(17,21,19,23,wood[2])
    dot(17,22,straw[3])
    for x in [5,23]:line(coat[0],x,13,x,17)
    oval(straw[1],9,3,12,11)
    box(11,6,18,10,straw[2])
    for x in [12,17]:line(ink,x,7,x,8)
    line(wood[0],12,10,14,11,17,10)
    box(9,12,19,14,cloth[1],ink)
    line(cloth[3],10,13,16,13)
    poly(straw[1],8,6,10,1,14,0,19,1,20,6)
    box(10,3,19,4,wood[0])
    line(straw[3],11,2,15,1)
    box(6,5,23,6,straw[2],ink)
    line(straw[2],6,5,19,5)
    line(straw[1],20,6,22,6)
    save('scarecrow')
    poly(ink,16,17,20,15,18,20,16,19,15,20)
    line(straw[2],17,18,19,20,20,18)
    d.rectangle((23,11,29,19),fill=(0,0,0,0))
    line(wood[3],23,13,26,11)
    line(straw[2],22,14,26,16,29,17)
    line(wood[0],23,14,27,15)
    line(ink,12,6,14,7,13,9)
    save('scarecrow_damaged')
    canvas(31,18)
    for x in (5,15,22):
        line(straw[1],x-2,12,x+6,7)
        line(straw[2],x-3,11,x+7,13)
    board(0,6,26,4)
    poly(coat[1],5,5,21,7,25,11,20,13,18,11,14,15,6,13,1,9)
    line(coat[3],6,6,11,9,18,9)
    for x in (7,10,13):dot(x,10,straw[3])
    oval(straw[1],13,1,11,9)
    line(ink,15,6,16,7)
    box(12,6,24,7,cloth[1],ink)
    poly(straw[2],10,4,14,2,16,0,22,0,23,3,27,4,25,5,11,5)
    line(wood[0],15,2,23,2)
    for x,y in ((2,13),(23,11)):
        box(x+2,y-2,x+5,y+3,wood[1],ink)
        oval(wood[0],x,y,8,5)
        line(wood[2],x+2,y+1,x+4,y+1)
    save('scarecrow_broken',True)

def gravestone():
    canvas(18,24)
    poly(earth[1],0,20,5,17,13,17,17,20,17,22,13,23,2,23,0,22)
    poly(iron[1],2,19,2,5,4,2,7,0,11,0,14,2,15,5,15,20,3,20)
    poly(iron[2],3,18,3,5,5,2,8,1,10,1,13,3,13,18,edge=None)
    line(iron[4],3,12,3,5,5,3,8,2,10,2)
    line(iron[3],4,5,4,14,6,14)
    line(iron[1],6,7,6,6,7,5,10,5,11,7,11,14,6,14,6,8)
    line(iron[3],7,7,8,6,9,6)
    for x,y in [(4,3),(6,2),(8,2),(3,5),(4,4),(12,16),(10,17),(11,17),(13,15)]:
        dot(x,y,leaf[1]);dot(x,y+1,leaf[2])
    line(leaf[0],2,18,6,19,8,18,13,18,15,17)
    for x,y in [(2,21),(6,22),(12,21),(9,20),(15,21)]:
        line(earth[3],x,y,x+1,y)
    save('gravestone')
    poly(ink,15,2,11,1,11,4,9,5,14,6,16,4)
    d.rectangle((13,1,16,4),fill=(0,0,0,0))
    line(ink,11,4,9,7,10,9,7,13,8,16,7,18)
    line(iron[3],10,5,8,7,9,9,6,13)
    save('gravestone_damaged')
    canvas(23,11)
    box(3,5,19,10,earth[1],ink)
    poly(iron[2],0,7,1,3,6,0,10,0,13,3,10,5,10,7,3,9)
    line(iron[4],2,4,6,1,9,1)
    line(leaf[2],1,6,3,6,4,7,6,6)
    poly(iron[1],11,8,13,2,15,4,19,2,21,4,22,8,18,10)
    line(iron[3],13,6,15,5,17,6,19,4)
    line(iron[0],15,9,16,6,15,7)
    save('gravestone_broken',True)

def flint(x,y):
    oval(iron[1],x,y,6,5)
    line(iron[3],x+1,y+1,x+3,y+1)
    dot(x+1,y+2,iron[2])

def campfire():
    canvas(26,27)
    for x,y in [(1,17),(6,15),(13,14),(19,16),(20,20)]:flint(x,y)
    for x in (2,22):
        box(x,6,x+1,21,wood[0],ink)
        line(wood[3],x,8,x,18)
        line(wood[1],x,7,x-2,4)
        line(wood[1],x+1,7,x+3,4)
    box(0,5,25,6,wood[1],ink)
    line(wood[3],1,5,23,5)
    line(iron[1],12,4,12,7,13,7,13,4)
    oval('a84932',7,2,11,8)
    line('ed8d43',9,4,12,3,14,3)
    line('f7d599',16,5,19,3,19,1)
    dot(19,2,ink)
    oval(earth[0],2,18,22,8)
    poly('e55023',7,23,4,16,8,18,9,11,12,15,15,9,16,16,19,13,20,19,16,24,edge='7e2b30')
    poly('ffa12b',8,22,7,18,11,19,11,15,14,18,16,14,18,20,15,23,edge=None)
    poly('fff385',10,22,11,18,13,20,15,17,15,22,edge=None)
    for x,y in [(8,13),(18,11),(4,10),(14,0)]:dot(x,y,'ffc944')
    for x,y in [(0,20),(4,22),(9,22),(15,22),(20,20)]:flint(x,y)
    save('campfire')
    d.rectangle((20,5,25,14),fill=(0,0,0,0))
    line(ink,19,5,21,4,20,6)
    poly(wood[2],20,16,25,9,25,15,21,18)
    line(ink,11,3,12,5,14,7,15,6)
    line('903332',6,20,10,20,9,18,12,20,16,19)
    save('campfire_damaged')
    canvas(28,13)
    oval('362436',1,2,25,10)
    for x,y in [(4,1),(10,0),(17,0),(22,4),(0,6),(5,8),(16,7)]:flint(x,y)
    board(6,4,16,4)
    line(ink,16,5,12,6,19,6)
    line('e3532f',8,5,10,5,13,6)
    dot(13,6,'ffb935')
    oval('873634',11,6,9,6)
    line('d9633d',12,8,15,7)
    line('f7d599',19,9,22,8)
    line(wood[2],2,2,7,8)
    save('campfire_broken',True)

def tent():
    canvas(46,42)
    # Tension ropes to two little pegs behind the eaves.
    for x,direction in [(0,1),(45,-1)]:
        line(wood[1],x,38,x+14*direction,12)
        line(wood[4],x,37,x+14*direction,11)
        line(ink,x,36,x,40)
    poly('674238',2,37,21,1,23,0,26,3,43,38,41,41,5,41)
    poly('a76a43',3,36,21,2,23,2,41,37,35,39,15,39,6,38,edge=None)
    poly('e0a35f',4,36,21,3,22,2,14,31,7,37,edge=None)
    poly('ffc779',5,35,20,6,13,27,8,34,edge=None)
    poly('82503d',25,6,39,35,32,29,30,21,edge=None)
    poly('291627',12,39,22,7,24,9,34,39)
    poly('3f2332',15,37,22,10,24,16,21,29,22,36,edge=None)
    line(wood[3],14,38,31,38)
    line(wood[0],15,37,29,37)
    # Triangular flaps folded and tied back at the waist.
    poly('ffc77d',22,3,17,23,8,35,13,24,12,22)
    poly('d28c55',23,4,34,21,32,23,38,35,28,23)
    line('fff2b7',20,8,14,21,10,31)
    line('87413a',25,9,31,21,35,30)
    for x in (12,30):
        box(x,21,x+4,23,cloth[1],ink)
        dot(x+1,22,cloth[3])
    poly('aa6750',30,30,34,28,37,34,33,36)
    line('f6cd89',31,31,34,30,35,32)
    line('85503f',7,39,10,38,12,40)
    line('fadc90',5,37,9,37)
    box(21,0,24,2,wood[2],ink)
    save('tent')
    poly(ink,13,18,18,13,17,19,15,18,12,24,13,20,11,20)
    line('ffda8a',11,18,14,16,17,13)
    line(ink,25,7,28,11,27,14,32,17,33,21)
    poly('482537',33,31,37,30,38,37,35,35,33,36)
    save('tent_damaged')
    canvas(47,19)
    poly('804536',0,15,4,8,11,7,16,1,23,4,31,2,34,8,41,9,46,16,37,17,27,15,18,18,9,17)
    poly('eab26b',2,14,6,9,11,10,16,3,23,6,13,13,7,12,edge=None)
    poly('c1844e',14,14,27,5,30,4,34,10,41,11,45,15,37,16,29,13,23,16,edge=None)
    line(wood[4],4,12,12,10,16,5,18,5)
    line(wood[0],11,16,20,10,25,9,31,12,35,12)
    poly(ink,15,17,24,10,29,13,24,13,22,16)
    for x in (8,32):box(x,10,x+3,12,cloth[1],ink)
    board(18,6,24,4)
    line(wood[3],1,16,6,18,11,17)
    save('tent_broken',True)

def bell():
    canvas(26,31)
    brass=['5c3030','96502d','c88437','f0b958','ffe998']
    board(1,1,24,5)
    box(10,0,15,8,iron[1],ink)
    line(iron[3],11,1,11,6)
    for x in [4,20]:dot(x,3,iron[3])
    oval(brass[1],10,25,6,6)
    dot(12,28,brass[3])
    poly(brass[0],0,25,1,22,4,19,5,12,7,9,10,7,15,7,18,9,20,12,21,19,24,22,25,26,22,27,3,27,0,26)
    poly(brass[1],2,23,5,19,6,12,9,9,14,8,18,11,19,19,23,24,3,24,edge=None)
    poly(brass[2],4,22,7,16,7,12,10,9,15,9,15,17,18,23,edge=None)
    line(brass[4],11,9,8,12,8,16,6,21)
    line(brass[3],12,10,10,14,10,18,9,22)
    for y,x in ((12,6),(20,4),(24,1)):
        line(brass[0],x,y+1,25-x,y+1)
        line(brass[3],x,y,21-x//2,y)
        line(brass[4],x+2,y,x+6,y)
    line(ink,19,27,18,24,19,22,16,20,17,18)
    save('bell')
    poly(ink,16,26,18,23,14,20,16,16,14,15,18,13,19,10,17,17,21,23,19,27)
    line(brass[4],15,24,16,23,13,20,15,17)
    d.rectangle((16,25,19,27),fill=(0,0,0,0))
    line(ink,7,1,8,3,6,5,7,6)
    save('bell_damaged')
    canvas(31,16)
    board(4,2,23,4)
    poly(brass[1],1,11,7,8,10,3,16,1,20,3,16,6,15,10,8,13,3,14)
    line(brass[3],3,11,8,8,11,4,16,2)
    line(brass[4],6,11,9,9,13,3)
    poly(brass[0],13,13,16,9,19,8,20,4,25,6,30,11,29,14,23,15)
    line(brass[2],15,12,23,13,28,11)
    line(brass[3],21,6,25,9)
    oval(brass[1],8,10,6,6)
    dot(10,12,brass[3])
    save('bell_broken',True)

if __name__=='__main__':
    for name in sys.argv[1:]:
        globals()[name]()
