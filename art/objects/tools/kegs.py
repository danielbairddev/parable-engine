"""Casks lying in a cradle, drawn from the front with a little of the top, like everything else.
They replace the round ends that looked like lids seen from above. Run from art/objects."""
import math, random
from PIL import Image
INK = (30, 18, 32); WOOD = [(96, 48, 40), (128, 72, 48), (168, 112, 72), (184, 124, 76), (204, 148, 92)]; CHAR = [(34, 26, 32), (52, 40, 42), (72, 54, 50), (88, 66, 56), (104, 80, 66)]
METAL = [(64, 64, 88), (104, 110, 128), (144, 152, 168), (196, 204, 216)]; GOLD = [(120, 72, 24), (184, 120, 36), (232, 176, 64)]; ALE = [(150, 92, 28), (214, 150, 54)]


def cask(im, cx, base, r, back, seed):
    """One cask: a round head at the front, its staves running away behind it. `base` is its lowest row, `back` how much of its top shows."""
    rnd = random.Random(seed); cy = base - r; px = im.load()
    def put(x, y, c):
        if 0 <= x < im.width and 0 <= y < im.height: px[x, y] = (*c, 255)
    edge = lambda v: math.sqrt(max(0, 1 - v * v))
    # The staves, from the far end to the head. The belly is a little wider than the ends.
    for x in range(im.width):
        u = (x + 0.5 - cx) / (r + 0.5)
        if abs(u) > 1: continue
        front = cy - r * edge(u); top = front - back
        for y in range(max(0, math.floor(top)), cy + 1):
            k = (y - top) / back if back else 1
            if y < top: continue
            tone = 3 if u < -0.15 else 2 if u < 0.55 else 1; seam = round((u + 1) * 3.5 * 2) % 2 == 0 and abs(u) < 0.9 and int((u + 1) * 4) != int((u + 1 - 1 / r) * 4)
            c = WOOD[max(0, tone - (1 if seam else 0))]
            if 0.16 < k < 0.34: c = METAL[2 if u < 0 else 1]
            if 0.34 <= k < 0.42: c = WOOD[0]
            put(x, y, INK if y < top + 1 or abs(u) > 1 - 1.1 / r else c)
    # The head: an iron rim with boards set in it.
    for y in range(cy - r, cy + r + 1):
        for x in range(im.width):
            d = math.hypot(x + 0.5 - cx, (y - cy))
            if d > r + 0.3: continue
            a = (x + 0.5 - cx) + (y - cy)
            if d > r - 0.7: c = INK
            elif d > r - 2.5: c = METAL[3 if a < -r * 0.8 else 2 if a < r * 0.3 else 1]
            elif d > r - 3.4: c = WOOD[0]
            else:
                b = int((x + 0.5 - cx + r) // 3.4); c = WOOD[[3, 2, 3, 4, 2, 3, 2][(b + seed) % 7]]
                if (x + 0.5 - cx + r) % 3.4 < 1: c = WOOD[1]
                if y - cy < -r + 5: c = WOOD[1]
                elif rnd.random() < 0.06: c = WOOD[1]
            put(x, y, c)
    return cy


def tap(im, cx, cy):
    for x, y, c in [(-2, 0, INK), (-1, 0, GOLD[2]), (0, 0, GOLD[1]), (1, 0, INK), (-2, 1, INK), (-1, 1, GOLD[2]), (0, 1, GOLD[0]), (1, 1, INK), (-1, 2, GOLD[1]), (0, 2, INK), (-1, 3, INK), (-3, -1, INK), (-2, -1, GOLD[2]), (-1, -1, GOLD[2]), (0, -1, GOLD[1]), (1, -1, GOLD[0]), (2, -1, INK)]: im.putpixel((cx + x, cy + y), (*c, 255))


def box(im, x, y, w, h, tones=(4, 2, 1)):
    for j in range(h):
        for i in range(w):
            e = i in (0, w - 1) or j in (0, h - 1); im.putpixel((x + i, y + j), (*(INK if e else WOOD[tones[0]] if j == 1 else WOOD[tones[2]] if j == h - 2 and h > 4 else WOOD[tones[1]]), 255))


def cradle(im, y, w):
    """A beam across the front with a wedge on each side, so the cask can't roll."""
    for s in (0, 1):
        for j in range(4):
            for i in range(5 - j): im.putpixel(((i if not s else w - 1 - i), y - 1 - j), (*(INK if i == 4 - j or i == 0 else WOOD[3]), 255))
    box(im, 0, y, w, 5)
    for x in (2, w - 6): box(im, x, y + 4, 4, 3, (1, 1, 1))


def one():
    im = Image.new('RGBA', (24, 33)); cy = cask(im, 12, 27, 9, 8, 1); cradle(im, 26, 24); tap(im, 12, cy + 3); return im


def two():
    im = Image.new('RGBA', (24, 47)); a = cask(im, 12, 21, 8, 7, 4); box(im, 0, 21, 24, 5); b = cask(im, 12, 41, 8, 0, 2)
    for x in (0, 21): box(im, x, 8, 3, 39, (3, 2, 1))
    box(im, 0, 21, 24, 4); box(im, 0, 41, 24, 4); tap(im, 12, a + 2); tap(im, 12, b + 2); return im


def worn(im, cracks, drips):
    """Split boards, a hole into the dark, and ale running out."""
    im = im.copy()
    for pts in cracks:
        for (x, y), (u, v) in zip(pts, pts[1:]):
            n = max(abs(u - x), abs(v - y))
            for i in range(n + 1): im.putpixel((round(x + (u - x) * i / n), round(y + (v - y) * i / n)), (*INK, 255))
    for x, y, n in drips:
        for (i, j) in [(0, 0), (1, 0), (-1, 1), (0, 1), (1, 1), (2, 1), (0, 2), (1, 2)]: im.putpixel((x + i, y + j), (*INK, 255))
        for i in range(n): im.putpixel((x, y + 3 + i), (*ALE[1 if i % 3 else 0], 255))
    return im


def burnt(im, holes):
    out = im.copy()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = im.getpixel((x, y))
            if a and (r, g, b) != INK: out.putpixel((x, y), (*CHAR[min(4, max(0, int((r + g + b) / 3 / 38) - 1))], 255))
    for cx, cy, r in holes:
        for y in range(im.height):
            for x in range(im.width):
                d = math.hypot(x - cx, (y - cy) * 1.15) + ((x * 7 + y * 5) % 3) * 0.5
                if d < r and im.getpixel((x, y))[3]: out.putpixel((x, y), (0, 0, 0, 0) if d < r - 1.4 and cy < 4 else (*INK, 255))
    return out


def heap(names, w, h):
    im = Image.new('RGBA', (w, h))
    for n, x, y, flip in names:
        p = Image.open(f'out/{n}.png').convert('RGBA'); p = p.transpose(0) if flip else p; im.alpha_composite(p, (x, y))
    few = im.convert('RGB').quantize(40, dither=Image.Dither.NONE).convert('RGBA'); few.putalpha(im.getchannel('A')); return few


a, b = one(), two(); made = {
    'barrel_end': a, 'kegs': b,
    'barrel_end_damaged': worn(a, [[(7, 12), (9, 15), (8, 19), (10, 23)], [(16, 11), (15, 15), (17, 18)]], [(14, 19, 5)]),
    'kegs_damaged': worn(b, [[(8, 8), (9, 12), (8, 17)], [(15, 28), (14, 31), (16, 36)], [(3, 24), (7, 22)]], [(14, 14, 5), (8, 34, 5)]),
    'barrel_end_burnt': burnt(a, [(17, 2, 5), (8, 19, 3.4)]), 'kegs_burnt': burnt(b, [(6, 1, 5), (14, 14, 3.2), (9, 34, 3)]),
}


def picture(name):
    # Loading a single variant should neither write files nor require unrelated rubble.
    if name == 'barrel_end_broken':
        with Image.open('out/barrel_broken.png') as src:
            s = src.size
        return heap([('barrel_broken', 0, 0, 1)], *s)
    if name == 'kegs_broken':
        with Image.open('out/barrel_small_broken.png') as src:
            t = src.size
        return heap([('barrel_small_broken', 0, 0, 1), ('barrel_small_broken', 3, 4, 0)], t[0] + 3, t[1] + 4)
    return made[name]


if __name__ == '__main__':
    for key in ('barrel_end_broken', 'kegs_broken'):
        made[key] = picture(key)
    for n, im in made.items(): im.save(f'out/{n}.png')
    import sys
    if len(sys.argv) > 1:
        sheet = Image.new('RGBA', (1100, 330), (88, 84, 96, 255)); x = 8
        for n in ['barrel_end', 'barrel_end_damaged', 'barrel_end_burnt', 'barrel_end_broken', 'kegs', 'kegs_damaged', 'kegs_burnt', 'kegs_broken', 'barrel_damaged']:
            p = made.get(n) or Image.open(f'out/{n}.png').convert('RGBA'); p = p.resize((p.width * 5, p.height * 5), 0); sheet.alpha_composite(p, (x, 300 - p.height)); x += p.width + 10
        sheet.save(sys.argv[1])
