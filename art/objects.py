"""Packs the pictures in objects/out into one sheet and adds them to the game's atlas.
Every state of an object keeps the spot of the picture it replaces, so nothing jumps when it is hit."""
import json, os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); G = f'{HERE}/game'; O = f'{HERE}/objects'; INK = (30, 18, 32)
CHAR = [(34, 26, 32), (52, 40, 42), (72, 54, 50), (88, 66, 56), (104, 80, 66)]
atlas = json.load(open(f'{G}/atlas.json')); S = {k: v for k, v in atlas['sprites'].items() if v['sheet'] != 'objects.png'}; AX, AY = atlas['anchor']; C = atlas['cell']
listed = {p['name']: p for p in json.load(open(f'{O}/list.json'))}; pics = {f[:-4]: Image.open(f'{O}/out/{f}').convert('RGBA') for f in sorted(os.listdir(f'{O}/out')) if f.endswith('.png')}
ORIGINAL = json.load(open(f'{O}/reference/atlas.json'))['sprites']


def source(name):
    s = ORIGINAL[name]; im = Image.open(f"{G}/{s['sheet']}").convert('RGBA'); return im.crop((s['x'], s['y'], s['x'] + s.get('w', C), s['y'] + s.get('h', C))), s.get('ax', AX), s.get('ay', AY)


def charred(im):
    """Burnt black, for what has no burnt picture of its own."""
    out = im.copy()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = im.getpixel((x, y))
            if a and r + g + b > 110: out.putpixel((x, y), (*CHAR[min(4, (r + g + b) // 150)], a))
    return out


def recolour(im, tones):
    out = im.copy()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = im.getpixel((x, y))
            if a: out.putpixel((x, y), (*tones[min(len(tones) - 1, int((r + g + b) / 3 / 256 * len(tones)))], a))
    return out


# The list has no frost and only clear water splashing; a broken brazier had lost its flames, though it still burns.
for size in ('small', 'medium', 'large'): pics[f'puddle_frost_{size}'] = recolour(pics[f'puddle_water_{size}'], [(150, 190, 224), (176, 212, 238), (206, 232, 248), (244, 252, 255)])
for of, tones in {'ale': [(122, 74, 30), (170, 98, 40), (222, 158, 66), (250, 232, 180)], 'wine': [(76, 26, 54), (104, 36, 70), (150, 56, 90), (226, 130, 150)], 'oil': [(34, 28, 34), (48, 40, 44), (84, 66, 56), (140, 116, 84)], 'acid': [(60, 100, 36), (84, 140, 44), (150, 200, 60), (226, 250, 140)], 'blood': [(84, 20, 30), (112, 26, 38), (160, 40, 48), (220, 90, 90)]}.items():
    for i in range(4): pics[f'splash_{of}_{i}'] = recolour(pics[f'splash_{i}'], tones)
for i in range(4): pics[f'splash_water_{i}'] = pics.pop(f'splash_{i}')
whole, _, _ = source('brazier'); whole = whole.crop(whole.getbbox()); lit = pics['brazier_damaged'].copy()
for y in range(20):
    for x in range(whole.width):
        r, g, b, a = whole.getpixel((x, y))
        if a and r > 190 and g > 70 and r - b > 90: lit.putpixel((x, y), (r, g, b, a))
pics['brazier_damaged'] = lit
for n in list(pics):
    if n.endswith('_damaged') and ORIGINAL.get(n[:-8]) and n[:-8] + '_burnt' not in pics: pics[n[:-8] + '_burnt'] = charred(pics[n])
    if n.endswith('_broken') and not n.startswith(('bubble', 'window')): pics[n[:-7] + '_ashes'] = charred(pics[n])
pics['door_pieces_ashes'] = charred(pics['door_pieces'])


def spot(name, im):
    """Where the picture's own point on the floor is."""
    p = listed.get(name); place = p['place'] if p else 'floor'; base = p.get('base') if p else None
    for end in ('_damaged', '_burnt', '_broken', '_open', '_empty', '_hiding', '_unlit'):
        if name.endswith(end) and name[:-len(end)] in ORIGINAL: base = name[:-len(end)]
    if name in S and name not in listed: return im.width // 2, im.height - 1
    if base in ORIGINAL and place != 'floor' or name.endswith('_burnt'):
        b = base if base in ORIGINAL else None
        if b:
            if b in REDRAWN: return im.width // 2, im.height - 1
            pic, ax, ay = source(b); x0, y0, x1, y1 = pic.getbbox()
            return (ax - x0, ay - y0) if im.size == (x1 - x0, y1 - y0) else (im.width // 2, im.height - (y1 - ay))
    return (im.width // 2, im.height // 2) if place in ('floor', 'icon') else (im.width // 2, im.height - 1)


REDRAWN = {n for n in pics if n in ORIGINAL}
W = 512; x = y = row = 0; sheet = Image.new('RGBA', (W, 4096))
for name, im in sorted(pics.items(), key=lambda p: (-p[1].height, p[0])):
    w, h = im.size
    if x + w > W: x, y, row = 0, y + row + 1, 0
    sheet.paste(im, (x, y)); ax, ay = spot(name, im); S[name] = {'sheet': 'objects.png', 'x': x, 'y': y, 'size': [w, h], 'w': w, 'h': h, 'ax': ax, 'ay': ay}; x += w + 1; row = max(row, h)
sheet.crop((0, 0, W, y + row)).save(f'{G}/objects.png', optimize=True); atlas['sprites'] = S; json.dump(atlas, open(f'{G}/atlas.json', 'w'), separators=(',', ':')); print(len(pics), 'pictures', (W, y + row), os.path.getsize(f'{G}/objects.png'))
