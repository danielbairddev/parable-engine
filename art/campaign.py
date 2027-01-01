"""Draws the furniture, floor pieces and icons the campaign map needs, in the style of the cut sheets.
Usage: python campaign.py, after cut.py, shrink.py and edges.py (needs pillow).
Everything faces the viewer squarely. Pieces are drawn pixel by pixel, then given the same dark outline."""
import json, os, random
from PIL import Image, ImageDraw, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__)); G = f'{HERE}/game'
meta = json.load(open(f'{G}/atlas.json'))
INK = (30, 18, 32)
WOOD = [(96, 48, 40), (128, 72, 48), (168, 112, 72), (184, 124, 76), (204, 148, 92)]
CHAR = [(34, 26, 32), (52, 40, 42), (72, 54, 50), (88, 66, 56), (104, 80, 66)]
STONE = [(56, 64, 80), (88, 96, 112), (112, 120, 132), (140, 146, 156), (168, 174, 182)]
EARTH = [(74, 52, 44), (104, 76, 60), (128, 100, 78), (150, 122, 96), (172, 146, 118)]
METAL = [(64, 64, 88), (104, 110, 128), (144, 152, 168), (196, 204, 216), (232, 238, 244)]
COPPER = [(92, 36, 28), (142, 62, 36), (190, 94, 48), (226, 138, 74), (250, 192, 122)]
GOLD = [(120, 72, 24), (184, 120, 36), (232, 176, 64), (250, 222, 128)]
LEAF = [(40, 70, 48), (64, 104, 60), (104, 148, 76)]


class Pic:
    def __init__(self, w, h, seed=1):
        self.w, self.h = w, h
        self.im = Image.new('RGBA', (w, h)); self.d = ImageDraw.Draw(self.im); self.r = random.Random(seed)

    def rect(self, x, y, w, h, c): self.d.rectangle((x, y, x + w - 1, y + h - 1), fill=c)
    def dot(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h: self.im.putpixel((int(x), int(y)), (*c, 255) if len(c) == 3 else c)
    def line(self, *p, c, w=1): self.d.line(p, fill=c, width=w)
    def poly(self, pts, c): self.d.polygon(pts, fill=c)
    def oval(self, x, y, w, h, c): self.d.ellipse((x, y, x + w - 1, y + h - 1), fill=c)

    def planks(self, x, y, w, h, tone=WOOD, size=6, down=False):
        """Boards with a light top edge, a dark gap and a little grain."""
        n = h if not down else w
        for k in range(0, n, size):
            s = min(size, n - k); base = tone[2 if self.r.random() < .6 else 3]
            if down:
                self.rect(x + k, y, s, h, base); self.rect(x + k, y, 1, h, tone[4]); self.rect(x + k + s - 1, y, 1, h, tone[1])
                for _ in range(max(1, h // 9)):
                    a = self.r.randrange(max(1, h - 4)); self.rect(x + k + 1 + self.r.randrange(max(1, s - 2)), y + a, 1, self.r.randint(2, 4), tone[1])
            else:
                self.rect(x, y + k, w, s, base); self.rect(x, y + k, w, 1, tone[4]); self.rect(x, y + k + s - 1, w, 1, tone[1])
                for _ in range(max(1, w // 9)):
                    a = self.r.randrange(max(1, w - 4)); self.rect(x + a, y + k + 1 + self.r.randrange(max(1, s - 2)), self.r.randint(2, 5), 1, tone[1])

    def stone(self, cx, cy, rx, ry, tone):
        """One rounded rock, lit from the top left."""
        for y in range(-ry, ry + 1):
            for x in range(-rx, rx + 1):
                d = (x / (rx + .4)) ** 2 + (y / (ry + .4)) ** 2
                if d > 1: continue
                v = -x / (rx + 1) * .5 - y / (ry + 1) + (self.r.random() - .5) * .35
                k = 4 if v > .75 else 3 if v > .3 else 2 if v > -.25 else 1
                self.dot(cx + x, cy + y, INK if d > .82 and (y > 0 or x > 0) else tone[k])

    def heap(self, x, base, w, h, n, tone, size=(2, 5)):
        """Rocks piled into a mound, back ones first."""
        rocks = []
        for _ in range(n):
            u = self.r.random() * 2 - 1; top = (1 - u * u) ** .7
            rocks.append((base - self.r.random() * h * top, x + w / 2 + u * w / 2 * .82))
        for y, a in sorted(rocks):
            s = self.r.randint(*size); self.stone(round(a), round(y) - s // 2, s, max(1, round(s * .78)), tone)

    def books(self, x, y, w, h, tones, gaps=.12):
        k = x
        while k < x + w:
            t = min(self.r.choice((2, 2, 3)), x + w - k); tall = h - self.r.choice((0, 0, 1, 2))
            if self.r.random() > gaps:
                c = self.r.choice(tones); self.rect(k, y + h - tall, t, tall, c)
                self.rect(k, y + h - tall, 1, tall, tuple(min(255, v + 34) for v in c))
                if t > 2: self.dot(k + 1, y + h - tall + 2, GOLD[2])
            k += t

    def outline(self, c=INK):
        src = self.im.copy(); a = src.getchannel('A').load(); out = Image.new('RGBA', (self.w + 2, self.h + 2)); out.alpha_composite(src, (1, 1)); px = out.load()
        for y in range(-1, self.h + 1):
            for x in range(-1, self.w + 1):
                if 0 <= x < self.w and 0 <= y < self.h and a[x, y]: continue
                if any(0 <= x + i < self.w and 0 <= y + j < self.h and a[x + i, y + j] for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))): px[x + 1, y + 1] = (*c, 255)
        return out


pics = {}      # name -> (image, anchor x, anchor y). The anchor is the middle of its feet.
def add(name, im, ax=None, ay=None): pics[name] = (im, im.width // 2 if ax is None else ax, im.height - 1 if ay is None else ay)
def old(name):
    s = meta['sprites'][name]
    im = Image.open(f"{G}/{s['sheet']}").convert('RGBA').crop((s['x'], s['y'], s['x'] + 64, s['y'] + 64)); return im.crop(im.getbbox())
def tint(im, mul, add_=(0, 0, 0)):
    im = im.copy(); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            p = px[x, y]
            if p[3]: px[x, y] = (*[max(0, min(255, int(p[i] * mul[i] + add_[i]))) for i in range(3)], p[3])
    return im

BOOKS = [(120, 44, 44), (52, 74, 112), (56, 92, 64), (118, 84, 46), (86, 54, 98), (70, 70, 84)]
BURNT = [(58, 34, 36), (42, 40, 48), (48, 50, 44), (66, 50, 40), (30, 26, 32)]

# ---- shelves, desks and tables ----
def bookcase(w, h, tones, wood, seed, rows=4):
    p = Pic(w, h, seed); p.rect(0, 0, w, h, wood[1]); p.rect(0, 0, w, 3, wood[4]); p.rect(0, 3, w, 1, wood[0])
    gap = (h - 6) // rows
    for i in range(rows):
        y = 5 + i * gap; p.rect(2, y, w - 4, gap - 2, wood[0]); p.books(3, y + 1, w - 6, gap - 3, tones); p.rect(2, y + gap - 2, w - 4, 1, wood[3])
    p.rect(0, 4, 1, h - 4, wood[3]); p.rect(w - 1, 4, 1, h - 4, wood[0]); return p.outline()
for i in range(3):
    add(f'bookcase_{i}', bookcase(22, 42, BURNT if i == 1 else BURNT + BOOKS[:3], CHAR if i == 1 else WOOD, 11 + i))
    add(f'bookcase_tall_{i}', bookcase(22, 46, BOOKS + BURNT, CHAR if i == 2 else WOOD, 31 + i))

def desk(w, wood, seed, clutter):
    p = Pic(w, 30, seed); p.planks(0, 9, w, 11, wood, 5); p.rect(1, 20, w - 2, 9, wood[1]); p.rect(1, 20, w - 2, 1, wood[0])
    p.rect(3, 22, w // 2 - 4, 6, wood[2]); p.rect(w // 2 + 1, 22, w // 2 - 4, 6, wood[2])
    p.dot(w // 4 + 1, 24, GOLD[2]); p.dot(3 * w // 4, 24, GOLD[2]); clutter(p); return p.outline()
def papers(p):
    p.rect(4, 11, 6, 5, (214, 204, 176)); p.line(5, 12, 8, 12, c=(120, 104, 92)); p.line(5, 14, 7, 14, c=(120, 104, 92)); p.rect(12, 12, 5, 6, (190, 176, 146)); p.rect(17, 7, 3, 6, METAL[2]); p.rect(17, 5, 3, 2, (90, 140, 150))
def openbook(p):
    p.rect(5, 11, 6, 6, (222, 212, 184)); p.rect(12, 11, 6, 6, (206, 194, 164)); p.rect(11, 11, 1, 6, (110, 60, 44))
    for i in (12, 14): p.line(6, i, 9, i, c=(130, 112, 98)); p.line(13, i, 16, i, c=(130, 112, 98))
def glassware(p):
    p.rect(3, 10, 4, 5, (150, 196, 190)); p.rect(4, 7, 2, 3, (186, 220, 214)); p.poly([(10, 16), (15, 16), (12, 9)], (120, 176, 96)); p.dot(12, 8, (190, 220, 210)); p.rect(17, 13, 4, 2, (170, 206, 204)); p.dot(19, 11, (220, 240, 236))
add('desk_papers', desk(24, WOOD, 3, papers)); add('desk_book', desk(24, CHAR, 4, openbook))
def chair(seed, wood):
    p = Pic(14, 22, seed); p.rect(1, 0, 12, 12, wood[1]); p.rect(3, 2, 8, 3, wood[3]); p.rect(3, 7, 8, 3, wood[2]); p.rect(1, 12, 12, 5, wood[3]); p.rect(1, 12, 12, 1, wood[4]); p.rect(1, 17, 2, 5, wood[1]); p.rect(11, 17, 2, 5, wood[1]); return p.outline()
add('chair', chair(5, WOOD)); add('chair_burnt', chair(6, CHAR))

def long_table(h, wood, seed, things):
    """A table running away from the viewer: mostly its top, then the front edge and legs."""
    p = Pic(22, h, seed); p.planks(0, 0, 22, h - 10, wood, 6, down=True); p.rect(0, h - 10, 22, 3, wood[1]); p.rect(0, h - 10, 22, 1, wood[4]); p.rect(1, h - 7, 4, 7, wood[1]); p.rect(17, h - 7, 4, 7, wood[1]); p.rect(1, h - 7, 1, 7, wood[3]); p.rect(17, h - 7, 1, 7, wood[3])
    things(p); return p.outline()
def bottle(p, x, y, c, broken=False):
    hi = tuple(min(255, v + 70) for v in c); p.rect(x, y + 3, 5, 6, INK); p.rect(x + 1, y, 3, 3, INK); p.rect(x + 1, y + 4, 3, 4, c); p.dot(x + 1, y + 4, hi); p.dot(x + 1, y + 5, hi)
    if broken: p.rect(x, y, 5, 4, (0, 0, 0, 0)); p.dot(x, y + 4, hi); p.dot(x + 3, y + 3, hi)
    else: p.rect(x + 2, y + 1, 1, 2, (196, 160, 110))
def store_things(p):
    p.rect(4, 6, 7, 6, (206, 194, 164)); p.rect(12, 9, 6, 6, (190, 176, 146)); bottle(p, 5, 24, (70, 120, 90), True); bottle(p, 14, 40, (80, 96, 150), True); bottle(p, 6, 58, (72, 128, 84), True)
    for x, y in ((12, 30), (4, 36), (16, 52), (9, 70), (15, 72)): p.dot(x, y, (200, 230, 226)); p.dot(x + 1, y, (120, 170, 170))
add('table_store', long_table(92, WOOD, 8, store_things))
def lab_things(p):
    glassware_at = [(4, 6, (120, 176, 96)), (12, 14, (150, 90, 70))]
    for x, y, c in glassware_at: bottle(p, x, y, c, True)
    p.rect(5, 26, 8, 7, (196, 182, 150)); p.line(6, 28, 11, 28, c=(120, 104, 92)); p.line(6, 30, 10, 30, c=(120, 104, 92))
    for x, y in ((14, 26), (4, 20), (17, 8), (10, 22)): p.dot(x, y, (200, 230, 226))
add('table_lab', long_table(50, CHAR, 9, lab_things))

p = Pic(8, 142, 12); p.rect(0, 0, 8, 142, WOOD[0]); p.rect(6, 0, 2, 142, WOOD[2])
for y in range(0, 142, 12):
    p.rect(0, y, 8, 2, WOOD[3]); p.rect(0, y + 2, 8, 1, WOOD[1])
    if p.r.random() < .45: c = p.r.choice([(96, 150, 140), (120, 140, 170), (150, 110, 90)]); p.rect(2, y + 5, 4, 6, c); p.rect(3, y + 3, 2, 2, tuple(v + 40 for v in c))
add('shelf_side', p.outline())
p = Pic(24, 34, 13); p.rect(0, 0, 24, 34, WOOD[1]); p.rect(0, 0, 24, 2, WOOD[4])
for y in (4, 14, 24): p.rect(2, y, 20, 8, WOOD[0]); p.rect(2, y + 7, 20, 1, WOOD[3])
for x, y, c in ((4, 6, STONE[2]), (10, 6, EARTH[2]), (16, 7, METAL[1]), (5, 16, EARTH[3]), (13, 16, STONE[1]), (8, 26, STONE[2]), (15, 26, EARTH[1])): p.rect(x, y, 4, 5, c); p.rect(x, y, 4, 1, tuple(v + 30 for v in c))
add('shelf_junk', p.outline())

p = Pic(42, 32); im = old('table')
for x, y in ((6, 4), (6, 10)): d = ImageDraw.Draw(im); d.ellipse((x, y, x + 7, y + 4), fill=METAL[1], outline=INK); d.ellipse((x + 2, y + 1, x + 5, y + 3), fill=METAL[3])
d.ellipse((17, 3, 25, 10), fill=(96, 120, 140), outline=INK); d.ellipse((19, 4, 23, 7), fill=(150, 176, 190)); d.ellipse((29, 4, 37, 10), fill=EARTH[1], outline=INK); d.ellipse((31, 5, 35, 8), fill=EARTH[0]); d.rectangle((26, 12, 33, 12), fill=METAL[2])
add('table_plates', im); im2 = old('table'); d = ImageDraw.Draw(im2); d.ellipse((17, 3, 25, 10), fill=(96, 120, 140), outline=INK); d.ellipse((19, 4, 23, 7), fill=(150, 176, 190)); d.ellipse((29, 4, 37, 10), fill=EARTH[1], outline=INK); d.ellipse((31, 5, 35, 8), fill=EARTH[0]); add('table_bare', im2)

# ---- barrels, kegs and sacks ----
b = old('barrel')
def barrel_side(w, h, wood, seed):
    p = Pic(w, h, seed)
    for y in range(h):
        bulge = round(2 * abs((y - h / 2) / (h / 2)) ** 2); v = 4 if y < 3 else 3 if y < h * .35 else 2 if y < h * .65 else 1 if y < h - 2 else 0
        p.rect(0 if 2 < y < h - 3 else 2, y, w - (0 if 2 < y < h - 3 else 4), 1, wood[v])
    for y in (4, 9, 14): p.rect(1, y, w - 2, 1, wood[1])
    for x in (3, w // 2 - 1, w - 5): p.rect(x, 0, 2, h, METAL[1]); p.rect(x, 1, 2, 3, METAL[3]); p.rect(x, h - 3, 2, 3, METAL[0])
    return p.outline()
def barrel_end(w, h, wood, seed, tap=False):
    p = Pic(w, h, seed); p.oval(0, 0, w, h, METAL[1]); p.oval(0, 0, w, h - 2, METAL[2]); p.oval(2, 2, w - 4, h - 4, wood[0]); top = Pic(w, h, seed); top.planks(0, 0, w, h, wood, 4, down=True)
    m = Image.new('L', (w, h)); ImageDraw.Draw(m).ellipse((3, 3, w - 4, h - 4), fill=255); p.im.paste(top.im, (0, 0), m); p.d.rectangle((4, h // 2 - 1, w - 5, h // 2), fill=wood[1])
    if tap: p.rect(w // 2 - 1, h - 9, 3, 5, GOLD[1]); p.rect(w // 2 - 2, h - 9, 5, 1, GOLD[3])
    return p.outline()
add('barrel_side', barrel_side(24, 20, WOOD, 1)); add('barrel_end', barrel_end(22, 22, WOOD, 2))
im = Image.new('RGBA', (22, 32)); a = barrel_end(18, 15, WOOD, 3); im.alpha_composite(a, (1, 15)); im.alpha_composite(barrel_end(18, 15, WOOD, 4), (1, 0)); add('kegs', im)
im = b.resize((17, 24), Image.NEAREST); add('barrel_small', im)
im = tint(b.resize((21, 30), Image.LANCZOS), (1.25, .8, .62), (18, 0, -6)); add('keg_copper', im)
def sack(p, x, y, w, h, tone):
    p.oval(x, y + 3, w, h - 3, tone[2]); p.oval(x + 1, y + 4, w - 5, h - 8, tone[3]); p.rect(x + w // 2 - 2, y, 4, 4, tone[2]); p.rect(x + w // 2 - 2, y + 3, 4, 1, WOOD[0]); p.line(x + 2, y + h - 3, x + w - 4, y + h - 2, c=tone[1])
SACK = [(90, 70, 50), (132, 106, 74), (172, 142, 100), (198, 170, 126), (220, 196, 154)]
p = Pic(24, 24, 1); sack(p, 0, 3, 12, 14, SACK); sack(p, 12, 2, 12, 15, SACK); im = p.outline(); p = Pic(26, 26, 1); p.im.alpha_composite(im); q = Pic(14, 15, 2); sack(q, 0, 0, 14, 15, SACK); p.im.alpha_composite(q.outline(), (5, 9)); add('sacks', p.im)
q = Pic(12, 14, 2); sack(q, 0, 0, 12, 14, SACK); add('sack', q.outline())

# ---- stone, rubble and rubbish ----
for i, (w, h, n) in enumerate(((26, 9, 16), (22, 6, 9), (16, 3, 5))):
    p = Pic(w + 6, h + 14, 20 + i); p.heap(3, h + 9, w, h, n, EARTH, (2, 4)); add(f'rubble_{i}', p.im)
p = Pic(40, 34, 30); p.heap(3, 28, 34, 22, 46, EARTH, (2, 5)); p.heap(6, 26, 26, 14, 12, STONE, (2, 4)); add('rubble_big', p.im)
p = Pic(30, 46, 31)
for i in range(5): p.rect(16 - i * 3, 40 - i * 7, 14 + i * 3, 7, STONE[2]); p.rect(16 - i * 3, 40 - i * 7, 14 + i * 3, 2, STONE[4]); p.rect(16 - i * 3, 46 - i * 7, 14 + i * 3, 1, STONE[0])
p.heap(0, 42, 28, 30, 44, EARTH, (2, 5)); p.heap(2, 40, 20, 20, 10, STONE, (2, 4)); add('stairs_collapsed', p.im)
p = Pic(44, 24, 32)
for k in range(9):
    x, y = p.r.randint(0, 22), 21 - k * 2; e = p.r.randint(16, 21); s = p.r.randint(-5, 4); p.line(x, y, x + e, y + s, c=WOOD[1], w=3); p.line(x, y - 1, x + e, y + s - 1, c=WOOD[p.r.choice((3, 4))])
add('wood_pile', p.outline())
p = Pic(42, 24, 33); p.heap(2, 20, 36, 14, 34, STONE, (1, 4)); p.heap(6, 19, 28, 10, 10, SACK, (1, 3)); add('scrap', p.im)
p = Pic(28, 9, 34); p.heap(2, 6, 24, 3, 22, [(28, 26, 32), (44, 42, 50), (62, 60, 68), (84, 82, 90), (112, 108, 112)], (1, 2)); p.rect(8, 3, 5, 2, (150, 136, 112)); p.rect(17, 4, 4, 2, (126, 110, 90)); add('ash', p.im)
p = Pic(18, 6, 35); p.line(1, 4, 13, 2, c=WOOD[2], w=2); p.rect(12, 0, 5, 5, METAL[1]); p.rect(12, 0, 5, 1, METAL[3]); add('hammer', p.outline())
p = Pic(18, 14, 36); p.line(3, 12, 13, 3, c=WOOD[2], w=2); p.line(8, 0, 16, 6, c=METAL[2], w=2); p.dot(16, 7, METAL[3]); add('pick', p.outline())
p = Pic(22, 10, 37)
for _ in range(15): x, y = p.r.randrange(20), p.r.randrange(9); c = p.r.choice([(168, 210, 214), (110, 160, 172), (214, 238, 238)]); p.dot(x, y, c); p.dot(x + 1, y, tuple(v // 2 for v in c))
add('glass', p.im)
def broken(c, seed):
    q = Pic(20, 12, seed); q.oval(4, 3, 10, 7, c); q.oval(5, 3, 5, 3, tuple(min(255, v + 60) for v in c)); q.rect(6, 5, 6, 3, (220, 214, 196)); q.line(7, 6, 10, 6, c=(110, 90, 90)); q.dot(16, 9, c); q.dot(17, 5, tuple(min(255, v + 60) for v in c)); q.dot(1, 8, c); return q.outline()
add('bottle_blue', broken((44, 62, 140), 1)); add('bottle_fire', broken((178, 70, 40), 2))
p = Pic(14, 13, 38); p.poly([(1, 1), (12, 1), (10, 12), (3, 12)], WOOD[2]); p.rect(1, 1, 12, 2, WOOD[4]); p.rect(2, 5, 10, 1, METAL[2]); p.rect(3, 9, 8, 1, METAL[1]); p.rect(3, 1, 8, 1, WOOD[0]); add('bucket', p.outline())

# ---- the well ----
p = Pic(38, 46, 40); p.oval(1, 22, 36, 22, STONE[1]); p.rect(1, 26, 36, 9, STONE[1])
for y, o in ((30, 0), (36, 4)):
    for x in range(-2, 38, 8):
        for j in range(5):
            for i in range(7):
                X, Y = x + i + o, y + j
                if 0 <= X < 38 and Y < 46 and p.im.getpixel((X, Y))[3]: p.dot(X, Y, STONE[4] if j == 0 else STONE[1] if j == 4 or i == 6 else STONE[2 + (x // 8 + y) % 2])
p.oval(1, 18, 36, 14, STONE[3]); p.oval(2, 18, 34, 12, STONE[4]); p.oval(6, 20, 26, 9, INK); p.oval(8, 23, 22, 5, (36, 52, 72))
for x in range(4, 36, 7): p.line(x, 28, x + 1, 31, c=STONE[1])
p.rect(3, 3, 3, 24, WOOD[1]); p.rect(3, 3, 1, 24, WOOD[3]); p.rect(32, 3, 3, 24, WOOD[1]); p.rect(32, 3, 1, 24, WOOD[3]); p.rect(3, 5, 32, 6, WOOD[2]); p.rect(3, 5, 32, 2, WOOD[4]); p.rect(3, 10, 32, 1, WOOD[0])
for x in range(13, 23, 3): p.rect(x, 4, 2, 8, SACK[2]); p.rect(x, 4, 1, 8, SACK[4])
p.line(18, 11, 18, 22, c=SACK[2]); p.dot(17, 23, SACK[1]); p.dot(19, 22, SACK[1]); add('well', p.outline())

# ---- brewery ----
p = Pic(44, 56, 50)
for x in range(44):
    v = x / 43; k = 1 if v < .06 else 3 if v < .16 else 4 if v < .24 else 3 if v < .42 else 2 if v < .72 else 1 if v < .93 else 0
    drop = round(5 * abs((x - 21.5) / 21.5) ** 2.4); p.rect(x, 12 + 5 - drop + drop * 0, 1, 36 - drop, COPPER[k])
p.oval(0, 6, 44, 17, COPPER[1]); p.oval(1, 6, 42, 14, COPPER[3]); p.oval(4, 8, 36, 10, (94, 60, 28)); p.oval(5, 9, 34, 8, (190, 128, 52)); p.oval(8, 9, 24, 5, (222, 170, 88))
for x, y, s in ((10, 11, 4), (18, 9, 5), (27, 11, 4), (22, 13, 3), (33, 10, 3), (14, 13, 2)): p.oval(x, y, s, s - 1, (250, 238, 206))
for y in (26, 44): p.rect(0, y, 44, 2, COPPER[0]); p.rect(2, y, 40, 1, COPPER[2])
for x in range(3, 42, 6): p.dot(x, 27, COPPER[4]); p.dot(x, 45, COPPER[4])
p.rect(3, 50, 5, 6, METAL[0]); p.rect(36, 50, 5, 6, METAL[0]); p.rect(19, 38, 6, 5, GOLD[1]); p.rect(19, 38, 6, 1, GOLD[3]); p.rect(21, 42, 2, 4, GOLD[2]); add('vat', p.outline())
def counter(seed, extra):
    p = Pic(24, 34, seed); p.planks(0, 8, 24, 10, WOOD, 5); p.rect(0, 18, 24, 16, WOOD[1]); p.rect(0, 18, 24, 1, WOOD[0])
    for x in (2, 13): p.rect(x, 21, 9, 10, WOOD[2]); p.rect(x, 21, 9, 1, WOOD[0]); p.rect(x, 30, 9, 1, WOOD[4])
    extra(p); return p.im
def mug(p, x, y): p.rect(x, y, 6, 7, INK); p.rect(x + 1, y + 1, 4, 5, WOOD[3]); p.rect(x + 1, y, 4, 2, (246, 238, 214)); p.rect(x + 6, y + 2, 1, 3, INK)
add('counter_0', counter(1, lambda p: (mug(p, 4, 5), mug(p, 13, 7)))); add('counter_1', counter(2, lambda p: None)); add('counter_2', counter(3, lambda p: mug(p, 9, 6)))
p = Pic(46, 30, 53); p.rect(0, 0, 46, 30, WOOD[0]); p.rect(0, 0, 46, 2, WOOD[3])
for y in (13, 28):
    p.rect(0, y, 46, 2, WOOD[3])
    x = 3
    while x < 42: c = p.r.choice([(66, 104, 70), (120, 66, 44), (170, 128, 60), (72, 88, 124)]); p.rect(x, y - 8, 4, 8, c); p.rect(x + 1, y - 10, 2, 2, c); p.dot(x, y - 7, tuple(min(255, v + 80) for v in c)); x += p.r.choice((5, 6, 7))
add('bottles', p.outline())
def hatch(is_open):
    p = Pic(26, 26, 54)
    if is_open:
        # The lid lies folded back behind the hole. The ladder leans on the far side and gets lost in the dark.
        p.rect(0, 0, 26, 7, WOOD[0]); p.planks(1, 1, 24, 5, WOOD, 6, down=True); p.rect(5, 0, 2, 7, METAL[1]); p.rect(19, 0, 2, 7, METAL[1])
        p.rect(0, 7, 26, 19, WOOD[1]); p.rect(0, 7, 26, 1, WOOD[3]); p.rect(0, 25, 26, 1, WOOD[0]); p.rect(2, 9, 22, 15, (12, 10, 18))
        for y in range(9, 18): p.rect(2, y, 22, 1, tuple(round(12 + (c - 12) * max(0, 1 - (y - 9) / 8)) for c in (78, 62, 60)))
        fade = lambda c, y: tuple(round(v * max(.16, 1 - max(0, y - 9) / 16)) for v in c)
        for y in range(5, 24):
            for x in (8, 16): p.rect(x, y, 1, 1, fade(WOOD[4], y)); p.rect(x + 1, y, 1, 1, fade(WOOD[1], y))
        for y in (8, 12, 16, 20): p.rect(10, y, 6, 1, fade(WOOD[4], y)); p.rect(10, y + 1, 6, 1, fade(WOOD[1], y))
    else:
        p.rect(0, 2, 26, 24, METAL[0]); p.planks(1, 3, 24, 22, WOOD, 6, down=True); p.rect(1, 7, 24, 2, METAL[1]); p.rect(1, 19, 24, 2, METAL[1]); p.d.ellipse((10, 11, 15, 16), outline=METAL[3])
    return p.im
add('hatch_closed', hatch(False), 13, 25); add('hatch_open', hatch(True), 13, 25)
p = Pic(28, 40, 55); p.poly([(0, 0), (28, 0), (28, 32), (14, 39), (0, 32)], (44, 84, 58)); p.rect(0, 0, 28, 3, GOLD[1]); p.poly([(10, 8), (18, 8), (19, 28), (9, 28)], STONE[3]); p.rect(9, 5, 2, 4, STONE[3]); p.rect(13, 5, 2, 4, STONE[3]); p.rect(17, 5, 2, 4, STONE[3]); p.rect(13, 14, 2, 5, INK); p.rect(12, 23, 4, 5, INK); add('banner', p.outline())
p = Pic(24, 30, 56); p.rect(0, 0, 24, 30, WOOD[1]); p.rect(2, 2, 20, 26, (240, 214, 150)); p.rect(3, 3, 18, 8, (252, 238, 194)); p.rect(11, 2, 2, 26, WOOD[1]); p.rect(2, 14, 20, 2, WOOD[1]); p.rect(0, 28, 24, 2, WOOD[4]); add('window', p.outline())
p = Pic(66, 44, 57); p.oval(0, 0, 66, 44, (112, 44, 46)); p.d.ellipse((3, 3, 62, 40), outline=GOLD[2]); p.d.ellipse((8, 7, 57, 36), outline=(150, 74, 62)); p.oval(20, 14, 26, 16, (140, 60, 54)); add('rug', p.im, 33, 22)
p = Pic(20, 26, 58); p.rect(0, 0, 20, 26, WOOD[1]); p.rect(2, 2, 16, 22, (40, 54, 48)); 
for y in (6, 10, 14, 18): p.line(4, y, 14 - y % 3, y, c=(206, 214, 200))
add('slate', p.outline())

# ---- creatures left over from the text ----
rat = old('giant_rat_left'); w = rat.width // 2
def gore(im, x0, x1, burnt=False):
    q = Image.new('RGBA', (x1 - x0 + 2, im.height + 2)); q.alpha_composite(im.crop((x0, 0, x1, im.height)), (1, 1)); return tint(q, (.45, .4, .4)) if burnt else q
small = rat.resize((36, 18), Image.NEAREST)
front, back = gore(small, 0, 17), gore(small, 19, 36)
for im, x in ((front, 17), (back, 1)):
    for y in range(im.height):
        if im.getpixel((x, y))[3]:
            for d in range(2):
                X = x - d if im is front else x + d
                if 0 <= X < im.width and im.getpixel((X, y))[3]: im.putpixel((X, y), ((150, 40, 46), (110, 26, 36))[d] + (255,))
add('rat_front', front); add('rat_back', back); add('rat_charred', gore(small, 18, 36, True))
for d in ('down', 'left', 'right', 'up'):
    s = old(f'giant_rat_small_{d}'); t = s.resize((max(8, round(s.width * .56)), max(7, round(s.height * .56))), Image.NEAREST); add(f'rat_{d}', tint(t, (.72, .72, .75)))
# ---- doors ----
def door_front(w=20, h=36):
    p = Pic(24, 44, 60); p.rect(0, 0, 24, 44, STONE[1])
    p.poly([(0, 44), (0, 8), (5, 2), (12, 0), (19, 2), (24, 8), (24, 44)], STONE[3])
    for y in range(8, 44, 7): p.rect(0, y, 3, 1, STONE[0]); p.rect(21, y, 3, 1, STONE[0])
    p.poly([(3, 44), (3, 11), (7, 6), (12, 4), (17, 6), (20, 11), (20, 44)], INK); return p
def shape(p): return [(4, 43), (4, 12), (8, 7), (12, 5), (16, 7), (19, 12), (19, 43)]
def front(is_open):
    p = door_front()
    if is_open:
        p.poly(shape(p), (10, 8, 16)); p.rect(4, 9, 3, 35, WOOD[1]); p.rect(4, 9, 1, 35, WOOD[3])
    else:
        top = Pic(24, 44, 61); top.planks(0, 0, 24, 44, WOOD, 4, down=True); m = Image.new('L', (24, 44)); ImageDraw.Draw(m).polygon(shape(p), fill=255); p.im.paste(top.im, (0, 0), m)
        for y in (15, 34): p.rect(4, y, 16, 2, METAL[0]); p.rect(4, y, 12, 1, METAL[2])
        p.rect(16, 25, 2, 3, METAL[3])
    return p.im
add('door_front_closed', front(False), 12, 43); add('door_front_open', front(True), 12, 43)
p = Pic(6, 24, 62); p.planks(0, 0, 6, 24, WOOD, 6, down=True); p.rect(0, 4, 6, 2, METAL[1]); p.rect(0, 18, 6, 2, METAL[1]); p.dot(4, 12, METAL[4]); add('door_side_closed', p.outline(), 4, 25)
p = Pic(20, 22, 63); p.planks(0, 0, 20, 5, WOOD, 5); p.rect(0, 5, 20, 17, WOOD[1]); p.planks(1, 6, 18, 15, WOOD, 5, down=True); p.rect(0, 9, 20, 2, METAL[1]); p.rect(0, 17, 20, 2, METAL[1]); p.dot(17, 13, METAL[4]); add('door_side_open', p.outline(), 1, 23)
p = Pic(24, 5, 64); p.planks(0, 0, 24, 5, WOOD, 5); add('door_low_closed', p.outline(), 13, 6)

def hole():
    p = Pic(30, 40, 66); edge = [(1, 40), (3, 33), (1, 26), (4, 20), (3, 13), (8, 9), (10, 4), (16, 5), (20, 2), (24, 8), (28, 13), (26, 20), (29, 27), (27, 33), (29, 40)]
    p.poly(edge, STONE[1]); p.poly([(round(15 + (x - 15) * .84), round(41 + (y - 41) * .9)) for x, y in edge], (10, 8, 16))
    for x, y in edge[1:-1]: p.rect(x - 1 if x > 15 else x, y, 3, 2, STONE[3]); p.rect(x - 1 if x > 15 else x, y, 3, 1, STONE[4])
    return p.outline()
add('hole', hole())

# ---- floor pieces, one square each ----
def tile(name, p): add(f'tile_{name}', p.im if hasattr(p, 'im') else p, 0, 0)
def noise(p, base, spread, n):
    p.rect(0, 0, p.w, p.h, base)
    for _ in range(n): k = p.r.randint(-spread, spread); p.dot(p.r.randrange(p.w), p.r.randrange(p.h), tuple(max(0, min(255, v + k)) for v in base))
for i in range(4):
    p = Pic(24, 24, 70 + i); noise(p, (112, 86, 66), 16, 260)
    for _ in range(4): x, y = p.r.randrange(21), p.r.randrange(21); p.rect(x, y, 2, 1, (146, 118, 92)); p.rect(x, y + 1, 2, 1, (76, 56, 48))
    tile(f'dirt_{i}', p)
p = Pic(24, 24, 75)
for i in range(4): y = i * 6; p.rect(0, y, 24, 5, WOOD[2]); p.rect(0, y, 24, 1, WOOD[4]); p.rect(0, y + 5, 24, 1, INK); p.rect(3 + i * 5, y + 2, 5, 1, WOOD[1]); p.dot(1, y + 2, METAL[2]); p.dot(22, y + 2, METAL[2])
tile('steps', p)
for i in range(4):   # the tower's patterned floor: white stone with small green-grey inlays
    p = Pic(24, 24, 80 + i); noise(p, (150, 158, 160), 7, 200)
    for ty in range(2):
        for tx in range(2):
            x, y = tx * 12, ty * 12; worn = p.r.random() < .3; c = (104, 126, 124) if not worn else (122, 134, 134); hi = tuple(v + 18 for v in c)
            p.poly([(x + 6, y + 1), (x + 8, y + 3), (x + 6, y + 5), (x + 4, y + 3)], c); p.poly([(x + 6, y + 7), (x + 8, y + 9), (x + 6, y + 11), (x + 4, y + 9)], c)
            p.poly([(x + 1, y + 6), (x + 3, y + 4), (x + 5, y + 6), (x + 3, y + 8)], hi); p.poly([(x + 7, y + 6), (x + 9, y + 4), (x + 11, y + 6), (x + 9, y + 8)], hi)
            p.rect(x + 11, y, 1, 12, (124, 132, 136)); p.rect(x, y + 11, 12, 1, (124, 132, 136))
    if i == 3: p.line(2, 20, 9, 13, 11, 6, 17, 2, c=(84, 92, 98)); p.line(9, 13, 15, 16, c=(96, 104, 110))
    tile(f'tower_{i}', p)
for i in range(3):   # wooden boards for the brewery
    p = Pic(24, 24, 90 + i); p.planks(0, 0, 24, 24, [(70, 44, 38), (92, 60, 46), (124, 84, 58), (132, 92, 64), (146, 104, 72)], 8); p.rect((i * 9 + 5) % 24, 8 * (i % 3), 1, 8, (60, 38, 34)); tile(f'boards_{i}', p)
# Four times of day. Every panel has sky, hill, river and a fire, so any of them can be stepped on.
SKY = [(236, 150, 110), (110, 180, 230), (196, 104, 110), (30, 36, 84)]; HILL = [(92, 124, 66), (112, 160, 70), (84, 104, 60), (34, 60, 52)]; RIVER = [(92, 140, 176), (66, 132, 200), (100, 92, 150), (34, 60, 116)]
for i in range(4):
    p = Pic(24, 24, 100 + i); p.rect(0, 0, 24, 24, SKY[i]); p.rect(0, 0, 24, 3, tuple(max(0, v - 20) for v in SKY[i]))
    p.poly([(0, 9), (6, 6), (13, 8), (23, 5), (23, 23), (0, 23)], HILL[i]); p.poly([(0, 9), (6, 6), (13, 8), (23, 5), (23, 7), (13, 10), (6, 8), (0, 11)], tuple(v + 24 for v in HILL[i]))
    p.poly([(15, 8), (18, 8), (13, 14), (20, 19), (22, 23), (12, 23), (12, 19), (8, 14)], RIVER[i]); p.line(16, 9, 11, 14, c=tuple(min(255, v + 40) for v in RIVER[i])); p.line(13, 17, 16, 21, c=tuple(min(255, v + 40) for v in RIVER[i]))
    if i < 3: x, y = ((3, 4), (10, 1), (18, 3))[i]; p.oval(x, y, 5, 4, (255, 226, 120)); p.dot(x + 2, y + 1, (255, 250, 210))
    else: p.oval(17, 1, 4, 4, (226, 230, 240)); [p.dot(x, y, (230, 234, 250)) for x, y in ((3, 2), (9, 4), (13, 1))]
    f = (255, 190, 70) if i == 3 else (226, 120, 60); p.rect(2, 19, 7, 1, WOOD[0]); p.poly([(3, 18), (8, 18), (6, 12 if i == 3 else 14)], (226, 96, 44)); p.poly([(4, 18), (7, 18), (5, 15)], f)
    for k in range(0, 24, 4):   # the lines between the little stones
        for j in range(24):
            for a, b_ in ((k, j), (j, k)): q = p.im.getpixel((a, b_)); p.dot(a, b_, tuple(int(v * .86) for v in q[:3]))
    p.d.rectangle((0, 0, 23, 23), outline=(70, 66, 70)); tile(f'mosaic_{i}', p)
def fade(name, w, h, c, n, seed):
    p = Pic(w, h, seed)
    for _ in range(n): a, r_ = p.r.random() * 6.28, p.r.random() ** .6; import math; p.dot(round(w / 2 + math.cos(a) * r_ * w / 2), round(h / 2 + math.sin(a) * r_ * h / 2), (*c, p.r.randint(60, 190)))
    add(name, p.im, w // 2, h // 2)
fade('scorch_0', 30, 20, (20, 14, 18), 420, 1); fade('scorch_1', 20, 14, (20, 14, 18), 200, 2); fade('dust', 34, 20, (120, 92, 70), 260, 3); fade('blood', 18, 11, (112, 22, 32), 110, 4)
p = Pic(26, 26, 110)
for k in range(5): p.line(0, 0, 25 - k * 6, k * 6 + 1, c=(206, 206, 214, 150))
for r_ in (8, 14, 20): pts = [(int(r_ * m), int(r_ * n)) for m, n in ((1, .04), (.82, .3), (.62, .56), (.36, .78), (.06, .98))]; p.line(*[v for q in pts for v in q], c=(206, 206, 214, 130))
add('cobweb', p.im, 0, 0)
p = Pic(34, 30, 111)
import math
for k in range(9): a = k * 6.28 / 9; p.line(17, 15, 17 + int(16 * math.cos(a)), 15 + int(14 * math.sin(a)), c=(250, 214, 160, 230))
for r_ in (.35, .65, .95): pts = [(17 + int(16 * r_ * math.cos(k * 6.28 / 9)), 15 + int(14 * r_ * math.sin(k * 6.28 / 9))) for k in range(10)]; p.line(*[v for q in pts for v in q], c=(255, 150, 70, 230))
add('web', p.im, 17, 28)
p = Pic(6, 20, 112)
for y in range(1, 19, 3): p.rect(1, y, 4, 1, GOLD[3]); p.dot(1 + y % 4, y + 1, GOLD[2])
add('writing', p.im, 3, 19)
for q, n in enumerate(((150, 120), (176, 60))): pass

# ---- pack ----
W = 256; x = y = row = 0; spots = {}
for name, (im, ax, ay) in sorted(pics.items(), key=lambda kv: -kv[1][0].height):
    if x + im.width > W: x, y, row = 0, y + row + 1, 0
    spots[name] = (x, y); x += im.width + 1; row = max(row, im.height)
sheet = Image.new('RGBA', (W, y + row))
meta['sprites'] = {k: v for k, v in meta['sprites'].items() if v['sheet'] != 'campaign.png'}
for name, (im, ax, ay) in pics.items():
    sx, sy = spots[name]; sheet.alpha_composite(im, (sx, sy)); meta['sprites'][name] = {'sheet': 'campaign.png', 'x': sx, 'y': sy, 'size': [im.width, im.height], 'w': im.width, 'h': im.height, 'ax': ax, 'ay': ay}
sheet.save(f'{G}/campaign.png'); json.dump(meta, open(f'{G}/atlas.json', 'w'), indent=1)
print(len(pics), 'pieces', sheet.size)
