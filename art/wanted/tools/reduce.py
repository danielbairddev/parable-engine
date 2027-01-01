"""Cut generated sheets into game sprites. Pixel reduction and cleanup only.
From the art folder run /usr/bin/python3 -B tools/reduce.py <raw stem>.
"""
import json
import sys
from collections import Counter
from pathlib import Path
from PIL import Image, ImageFilter

local=Path('local')
outline=(30,18,32,255)
def crop(im):
    # Identify the subject by silhouette, ignoring magenta bleed at the edge.
    bg=bytes(0 if min(r,b)-g>90 and abs(r-b)<110 else 255 for r,g,b in im.getdata())
    mask=Image.frombytes('L',im.size,bg)
    mask=mask.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    bounds=mask.getbbox()
    if not bounds:
        raise ValueError('Empty cell')
    im.putalpha(mask)
    return im.crop(bounds)

def reduce_pixels(im,size,colors):
    # Quantise once per sheet before choosing the dominant solid colour in each bin.
    pal=im.convert('RGB').quantize(palette=colors,dither=Image.Dither.NONE).convert('RGB')
    pal.putalpha(im.getchannel('A'))
    sx,sy=im.width/size[0],im.height/size[1]
    pixels=[]
    for y in range(size[1]):
        for x in range(size[0]):
            area=pal.crop((round(x*sx),round(y*sy),round((x+1)*sx),round((y+1)*sy)))
            count=Counter(area.getdata())
            empty=sum(v for col,v in count.items() if not col[3])
            if empty*2 >= area.width*area.height:
                pixels.append((0,0,0,0))
            else:
                pixels.append(max((c for c in count if c[3]), key=count.get))
    out=Image.new('RGBA',size)
    out.putdata(pixels)
    return out

def finish(im):
    # Clean up the outline only on the outside of the cutout.
    alpha=im.getchannel('A')
    edge=alpha.filter(ImageFilter.MinFilter(3))
    for y in range(im.height):
        for x in range(im.width):
            if not alpha.getpixel((x,y)): continue
            if (x in (0,im.width-1) or y in (0,im.height-1) or
                 (not edge.getpixel((x,y)) and any(not alpha.getpixel(q) for q in
                    ((x+1,y),(x-1,y),(x,y+1),(x,y-1))))):
                if sum(im.getpixel((x,y))[:3])<295 or (x in (0,im.width-1) or y in (0,im.height-1)):
                    im.putpixel((x,y),outline)
    return im

def save(im,key):
    im.save(local/(key+'.png'))
    print(key,im.size,im.getbbox(),len(set(im.getdata())))

def frames(im,columns,rows):
    for row in range(rows):
        for col in range(columns):
            yield crop(im.crop((round(col*im.width/columns),round(row*im.height/rows),
                                round((col+1)*im.width/columns),round((row+1)*im.height/rows))))

def process(key):
    stems=sorted((local/'raw').glob(key+'__*.png'))
    source=stems[-1] if stems else local/'raw'/(key+'.png')
    raw=Image.open(source).convert('RGB')
    records=json.load(open('queue.json'))
    record=next((e for e in records if e['files'][0]==key),None)
    if record and record['kind']=='surface':
        colors=raw.quantize(14,dither=0)
        out=reduce_pixels(raw.convert('RGBA'),(record['w'],record['h']),colors)
        save(out,key)
        tile=Image.new('RGBA',(out.width*3,out.height*3))
        for x in range(3):
            for y in range(3):tile.paste(out,(x*out.width,y*out.height))
        tile.resize((tile.width*3,tile.height*3),0).save(local/'review'/(key+'.png'))
        return
    colors=raw.quantize(44,dither=0)
    if key.endswith('_down_0'):
        name=key[:-7]
        parts=list(frames(raw,4,3))
        views=['down','up','left']
        sizes=[Image.open('reference/'+name+'_'+d+'.png').size for d in views]
        scale=min((h-1)/p.height for (_,h),p in zip(sizes,parts[::4]))
        for i,part in enumerate(parts):
            view=views[i//4]
            w,h=sizes[i//4]
            width=round(part.width*scale)
            height=sizes[i//4][1]-1
            assert width<=w and height<=h,(width,height,w,h)
            out=Image.new('RGBA',(w,h))
            small=finish(reduce_pixels(part,(width,height),colors))
            # Centre the stationary bun rather than the swinging hand or the toe.
            crown=part.crop((0,0,part.width,part.height//4)).getbbox()
            centre=(crown[0]+crown[2])*scale/2
            anchor=(w//2 if view!='left' else w//2+2) if name=='worker_a' else w//2
            offset=max(0,min(w-width,round(anchor-centre)))
            out.paste(small,(offset,h-height))
            save(out,record['files'][i])
    else:
        parts=list(frames(raw,3,1))
        if record and 'w' in record:
            dims=(record['w'],record['h'])
        else:
            source=next(f for f in (Path('local/now',key+'.png'),Path('local/old',key+'_by_script.png'),Path(key+'.png')) if f.exists())
            dims=Image.open(source).size
        scale=min(dims[0]/parts[0].width,dims[1]*1.2/parts[0].height)
        for i,part in enumerate(parts):
            size=tuple(round(a*scale) for a in part.size)
            if i==1:size=tuple(round(a*scale) for a in parts[0].size)
            small=finish(reduce_pixels(part,size,colors))
            save(small.crop(small.getbbox()),key+['','_damaged','_broken'][i])

if __name__=='__main__':
    for key in sys.argv[1:]:process(key)
