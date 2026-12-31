"""Makes one-tile versions of the giant rat and centipede from the big ones in art/source.
Each small pixel takes the most typical colour of the area it covers, limited to the big sprite's
own colours, then gets a fresh one-pixel dark outline. Usage: python shrink.py"""
import json, os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); G = f'{HERE}/game'
OUTLINE = (30, 20, 36)
SCALE = {'giant_rat': .50, 'giant_centipede': .50}
meta = json.load(open(f'{G}/atlas.json')); C, (AX, BASE) = meta['cell'], meta['anchor']
big = np.asarray(Image.open(f'{G}/creatures.png')).astype(int)
out = np.zeros((C * 2, C * 4, 4), np.uint8)
for r, (name, k) in enumerate(SCALE.items()):
    cells = [big[r * C:(r + 1) * C, c * C:(c + 1) * C] for c in range(4)]
    for c, cell in enumerate(cells):
        ys, xs = np.where(cell[..., 3] > 0); s = cell[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        h, w = s.shape[:2]; H, W = round(h * k), round(w * k)
        fill = np.zeros((H + 2, W + 2, 4), int)
        for y in range(H):
            for x in range(W):
                a = s[int(y / k):max(int((y + 1) / k), int(y / k) + 1), int(x / k):max(int((x + 1) / k), int(x / k) + 1)].reshape(-1, 4)
                a = a[a[:, 3] > 0]
                if len(a) * 2 < 1 / k / k * .99: continue
                lum = a[:, :3].sum(1); body = a[lum > 150]
                a = body if len(body) else a
                sat = a[:, :3].max(1) - a[:, :3].min(1)
                fill[y + 1, x + 1] = a[np.argmax(sat * (sat > 70) + a[:, :3].sum(1) * .15)]
        m = fill[..., 3] > 0; p = np.pad(m, 1)
        if name == 'giant_centipede':   # redraw the body segments, which are too fine to survive shrinking
            red = m & (fill[..., 0] > fill[..., 1] * 2.2)
            along = np.arange(W + 2)[None, :] if c in (1, 2) else np.arange(H + 2)[:, None]
            fill[..., :3] = np.where((red & (along % 4 == 1))[..., None], (92, 22, 34), fill[..., :3])
            leg = m & (fill[..., 1] > 110)
            fill[..., :3] = np.where(leg[..., None], fill[..., :3] * .82, fill[..., :3]).astype(int)
        ring = (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & ~m
        fill[ring] = (*OUTLINE, 255)
        ys, xs = np.where(fill[..., 3] > 0); fill = fill[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        H, W = fill.shape[:2]; x0, y0 = c * C + AX - W // 2, r * C + BASE - H
        out[y0:y0 + H, x0:x0 + W] = fill
        d = ['down', 'left', 'right', 'up'][c]
        meta['sprites'][f'{name}_small_{d}'] = {'sheet': 'creatures_small.png', 'x': c * C, 'y': r * C, 'size': [W, H]}
        print(name, d, W, H)
Image.fromarray(out).save(f'{G}/creatures_small.png')
json.dump(meta, open(f'{G}/atlas.json', 'w'), indent=1)
