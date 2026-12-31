"""Recolours our own characters into wardens and visitors, so new people can turn up without new drawings.
Reads and writes art/game. Safe to run again: it always starts from the original sheets."""
import json, colorsys, os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/game'
DIRS = ['down', 'left', 'right', 'up']
atlas = json.load(open(f'{OUT}/atlas.json')); S = atlas['sprites']


def cell(name):
    s = S[name]; return np.array(Image.open(f"{OUT}/{s['sheet']}").convert('RGBA').crop((s['x'], s['y'], s['x'] + 64, s['y'] + 64)))


def hsv(p): return colorsys.rgb_to_hsv(*(v / 255 for v in p[:3]))


def recolour(img, rules, top=0, bottom=1.0):
    """Each rule: (hue from, hue to, least saturation, least value, new hue, saturation factor, value factor, y from, y to), with y as a share of the figure."""
    out = img.copy(); ys, xs = np.nonzero(img[..., 3] > 40); y0, y1 = ys.min(), ys.max()
    for y, x in zip(ys, xs):
        h, s, v = hsv(img[y, x]); k = (y - y0) / max(1, y1 - y0)
        for a, b, ms, mv, nh, fs, fv, ya, yb, *top in rules:
            if a <= h * 360 <= b and s >= ms and v >= mv and ya <= k <= yb and s <= ([*top, 1, 1])[0] and v <= ([*top, 1, 1][1 if len(top) > 1 else -1]):
                r = colorsys.hsv_to_rgb(nh / 360, min(1, s * fs), min(1, v * fv)); out[y, x, :3] = [int(c * 255) for c in r]; break
    return out


def dehorn(img):
    """Takes the horns off the helmet. Horn in front of the helmet turns to steel, and horn beside it vanishes with its outline."""
    out = img.copy(); ys, xs = np.nonzero(img[..., 3] > 40); y0, y1 = ys.min(), ys.max(); limit = y0 + int((y1 - y0) * 0.44)
    steel = np.zeros((64, 64), bool)
    for y in range(y0, limit):
        for x in range(18, 46):
            if img[y, x, 3] > 40:
                h, s, v = hsv(img[y, x]); steel[y, x] = 190 <= h * 360 <= 240 and s > 0.15 and v > 0.4
    cols = np.nonzero(steel.sum(axis=0) >= 3)[0]; rows = np.nonzero(steel[:, cols.min():cols.max() + 1].sum(axis=1) >= 3)[0]; x0, x1, top = cols.min(), cols.max(), rows.min(); mid = (x0 + x1) / 2
    for y in range(0, limit):
        for x in range(64):
            if img[y, x, 3] <= 40: continue
            h, s, v = hsv(img[y, x]); bone = 15 <= h * 360 <= 62 and s < 0.5 and v > 0.5; high = y < top + (limit - top) * 0.5
            if x < x0 - 1 or x > x1 + 1 or y < top - 1:
                if high: out[y, x] = 0
            elif bone and high: out[y, x] = (118, 132, 158, 255)
    # A round top and a closed outline.
    for y in range(max(0, top - 1), int(top + (limit - top) * 0.5)):
        row = np.nonzero(out[y, x0:x1 + 1, 3] > 40)[0]
        if y > top and len(row):
            for x in range(x0, x1 + 1):
                if out[y, x, 3] <= 40 and y > top + 2: out[y, x] = (118, 132, 158, 255)
            for x in (x0 - 1, x1 + 1):
                if out[y, x, 3] <= 40 and y > top + 2: out[y, x] = (32, 24, 36, 255)
    return out


SHIRT = (15, 62, 0.03, 0.55); GREEN = (70, 170, 0.12, 0.12)
GUESTS = {
    # name: (made from, colour rules)
    'warden': ('fighter', [(190, 250, 0.08, 0.2, 135, 1.5, 0.82, 0.42, 0.8), (190, 250, 0.08, 0.2, 215, 0.45, 0.95, 0, 0.42)]),
    'farmer': ('worker_b', [(*GREEN, 8, 1.6, 0.95, 0, 1), (0, 32, 0.3, 0.2, 100, 0.55, 0.85, 0, 0.23, 0.62, 0.72), (*SHIRT, 205, 2.2, 0.85, 0.42, 0.78, 0.32), (33, 60, 0.4, 0.4, 20, 1.0, 0.55, 0, 0.45)]),
    'carter': ('worker_a', [(22, 45, 0.55, 0.3, 208, 0.75, 0.8, 0.46, 0.85), (*GREEN, 208, 1, 0.8, 0.4, 1), (*SHIRT, 40, 2.6, 0.9, 0.42, 0.7, 0.32)]),
    'pedlar': ('worker_d', [(35, 62, 0.4, 0.4, 355, 1.0, 0.82, 0, 0.45), (*GREEN, 275, 1.2, 1, 0, 1), (*SHIRT, 280, 1.8, 0.8, 0.42, 0.8, 0.32)]),
}
sheet = Image.new('RGBA', (256, 64 * len(GUESTS)))
for r, (name, (base, rules)) in enumerate(GUESTS.items()):
    for c, d in enumerate(DIRS):
        img = cell(f'{base}_{d}'); img = recolour(dehorn(img) if base == 'fighter' else img, rules)
        sheet.paste(Image.fromarray(img), (c * 64, r * 64)); S[f'{name}_{d}'] = {'sheet': 'guests.png', 'x': c * 64, 'y': r * 64, 'size': S[f'{base}_{d}']['size']}
sheet.save(f'{OUT}/guests.png'); json.dump(atlas, open(f'{OUT}/atlas.json', 'w'), separators=(',', ':') if open(f'{OUT}/atlas.json').read(200).count('\n') == 0 else None)

# Portraits: a fifth row of four, in the same order.
P = Image.open(f'{OUT}/portraits.png').convert('RGBA').crop((0, 0, 624, 624)); big = Image.new('RGBA', (624, 780)); big.paste(P, (0, 0)); FACES = {'fighter': 0, 'worker_a': 5, 'worker_b': 6, 'worker_d': 8}


def face(base, rules, warden=False):
    i = FACES[base]; img = np.array(P.crop((i % 4 * 156, i // 4 * 156, i % 4 * 156 + 156, i // 4 * 156 + 156))); out = img.copy(); back = img[2, 150 if i != 0 else 78].copy(); H = 156
    for y in range(H):
        for x in range(H):
            h, s, v = hsv(img[y, x]); h *= 360; k = y / H
            if abs(img[y, x, :3].astype(int) - back[:3].astype(int)).sum() < 26: continue
            for a, b, ms, mv, nh, fs, fv, ya, yb, *top in rules:
                if a <= h <= b and s >= ms and v >= mv and ya <= k <= yb and s <= ([*top, 1, 1])[0] and v <= ([*top, 1, 1][1 if len(top) > 1 else -1]): out[y, x, :3] = [int(c * 255) for c in colorsys.hsv_to_rgb(nh / 360, min(1, s * fs), min(1, v * fv))]; break
    return out


faces = [
    face('fighter', [(190, 250, 0.12, 0.3, 135, 1.3, 0.75, 0.66, 1)]),
    face('worker_b', [(*GREEN, 8, 1.6, 1, 0, 1), (0, 33, 0.25, 0.2, 100, 0.5, 0.85, 0, 0.36, 0.7, 0.68), (*SHIRT, 205, 1.8, 0.8, 0.72, 1, 0.32), (33, 52, 0.45, 0.4, 20, 1, 0.55, 0, 0.6)]),
    face('worker_a', [(15, 45, 0.5, 0.35, 208, 0.75, 0.8, 0.78, 1), (*GREEN, 208, 1, 0.9, 0.6, 1), (*SHIRT, 40, 2.4, 0.9, 0.78, 1, 0.32)]),
    face('worker_d', [(35, 62, 0.45, 0.4, 355, 1, 0.85, 0, 0.75), (*GREEN, 275, 1.2, 1, 0.6, 1), (*SHIRT, 280, 1.6, 0.8, 0.78, 1, 0.32)]),
]
# The horns: everything bone-coloured left and right of the helmet goes back to the background.
f = faces[0]; src = np.array(P.crop((0, 0, 156, 156))); bg = tuple(src[2, 78])
for y in range(0, 74):
    for x in range(156):
        h, s, v = hsv(src[y, x]); left, right = 30, 128
        if x < left or x > right or (15 <= h * 360 <= 60 and v > 0.45 and y < 62 and not 52 < x < 122) or (y < 30 and (x < 46 or x > 118)): f[y, x] = bg
faces[0] = f
for i, im in enumerate(faces): big.paste(Image.fromarray(im), (i * 156, 624))
big.save(f'{OUT}/portraits.png')
