"""Walking loops. Rig coordinates are in standing-frame pixels, measured from the soles."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw

INK = (30, 18, 32)
PANTS = [(44, 30, 47), (68, 58, 69), (91, 80, 84)]
LEATHER = [(91, 44, 50), (141, 79, 57), (185, 118, 79)]
BARE = [(153, 67, 67), (223, 135, 99), (255, 189, 137)]
STEEL = [(55, 49, 69), (83, 94, 119), (150, 164, 184)]

# Centre between the feet from front and rear, centre of the hip in profile,
# boot material, height of the visible leg and boot width.
rigs = {
    'worker_a': (12, 12, 14, LEATHER, 5, 6),
    'worker_b': (11, 12, 13, LEATHER, 7, 5),
    'worker_c': (12, 12, 14, BARE, 6, 7),
    'worker_d': (12, 11, 16, BARE, 5, 6),
    'warden':   (21, 20, 20, STEEL, 5, 5),
    'farmer':   (11, 12, 13, LEATHER, 7, 5),
    'carter':   (12, 12, 14, LEATHER, 5, 6),
    'pedlar':   (12, 11, 16, BARE, 5, 6),
}

def palette(source):
    # The cutouts have hundreds of near-identical shades and soft edges.
    rgb = source.convert('RGB')
    mask = source.getchannel('A').point(lambda a: 255 if a >= 128 else 0)
    rgb.paste(INK, mask=mask.point(lambda a: 255-a))
    im = rgb.quantize(35, dither=0).convert('RGBA')
    im.putalpha(mask)
    for y in range(im.height):
        for x in range(im.width):
            if not mask.getpixel((x,y)):
                continue
            if any(0 <= i < im.width and 0 <= j < im.height and not mask.getpixel((i,j))
                   for i,j in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]):
                im.putpixel((x,y), INK+(255,))
    return im

def foot(im, x, y, rows, colors, far):
    shades = {'#': INK, 's': colors[0], 'm': colors[1], 'h': colors[2]}
    for j,row in enumerate(rows):
        for i,k in enumerate(row):
            if k == '.':
                continue
            col = shades[k]
            if far and k != '#':
                col = tuple((3*a+b)//4 for a,b in zip(col, INK))
            im.putpixel((x+i,y+j),col+(255,))

def walk(name, facing, phase, original):
    front, back, hip, colors, height, width = rigs[name]
    im = original.copy()
    floor = im.height-1
    start = im.height-height
    side = facing == 'left'
    mid = hip if side else front if facing=='down' else back
    d = ImageDraw.Draw(im)
    d.rectangle((mid-7,start,mid+7,floor),fill=(0,0,0,0))
    # Hide the join behind the hem of the apron, coat, mail or the belt.
    if side:
        boots = ['..#####.','.#hmmms#','#hhmmmss#','#########']
        if colors == BARE:
            boots = ['...####..','.##hhms#.','#mhmmhms#','.#######.']
        elif colors == STEEL:
            boots = ['..#hmms#','..#msss#','.#hhmms#','.######.']
        # Each pair is (offset of the toe, height above floor). Far leg first.
        poses = [
            [(-1,1),(-8,0)],
            [(-5,2),(-3,0)],
            [(-8,0),(-1,1)],
            [(-3,0),(-5,2)]
        ]
        for layer,(offset,lift) in enumerate(poses[phase]):
            x=mid+offset
            y=floor-lift
            ankle=x+5
            knee=mid-1 if phase%2 and lift else mid
            d.line([(mid,start-1),(knee,start),(ankle,y-2)],INK,5)
            d.line([(mid,start-1),(knee,start),(ankle,y-2)],PANTS[layer],3)
            if layer: d.line([(mid-1,start),(ankle-1,y-2)],PANTS[2],1)
            if phase%2 and lift:
                # The passing foot bends back, heel high, with the toe tucked under.
                x+=2
            foot(im,x,y-3,boots,colors,layer==0)
    else:
        # Stride, left passing, opposite stride, right passing.
        passing = phase%2
        raised = (0,1,1,0)[phase] ^ int(facing=='up')
        for leg in (raised,1-raised):
            lift=(1+passing) if leg==raised else 0
            sign=2*leg-1
            x=mid+sign*(2 if passing else 3)
            y=floor-lift
            ankle=x+(0 if passing else sign)
            trousers=STEEL if colors==STEEL else PANTS
            d.line([(mid+sign*2,start-1),(x,start),(ankle,y-2)],INK,5)
            d.line([(mid+sign*2,start),(ankle,y-2)],trousers[1 if lift else 2],3)
            w=width-int(bool(lift))
            if facing=='up':
                rows=['#'+'s'*(w-2)+'#','#'+'m'*(w-2)+'#','#'+'s'*(w-2)+'#','#'*w]
            else:
                rows=['#'+'s'*(w-2)+'#','#h'+'m'*(w-4)+'s#','#'+'m'*(w-3)+'s#','#'*w]
            if lift: rows=rows[1:]
            foot(im,ankle-w//2,y-len(rows)+1,rows,colors,False)
    assert im.getbbox()[3]==im.height
    return im

def render(name):
    for direction in ('down','up','left'):
        stem=name+'_'+direction
        ref=Image.open('reference/'+stem+'.png').convert('RGBA')
        standing=palette(ref)
        seen=set()
        for phase in range(4):
            frame=walk(name,direction,phase,standing)
            assert frame.size==ref.size and frame.tobytes() not in seen
            seen.add(frame.tobytes())
            out=Path('local',stem+'_'+str(phase)+'.png')
            if Path(out.name).exists():
                continue
            frame.save(out)

if __name__=='__main__':
    for name in sys.argv[1:]:
        render(name)
