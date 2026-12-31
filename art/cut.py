"""Cuts the sheets in art/source into game sprites. Usage: python cut.py, then shrink.py, then edges.py (needs pillow, numpy)
The creatures and tiles are Gemini sheets. The heroes and props are ChatGPT sheets, cut by grid.py.
1 art pixel = 4 source pixels for sprites. 1 tile = 24 art pixels = 5 ft."""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grid

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT = f'{HERE}/source', f'{HERE}/game'
TILE, CELL, BASE = 24, 64, 60   # tile size, atlas cell size, baseline inside a cell
DIRS = ['down', 'left', 'right', 'up']
SHEETS = {
    'creatures': [[f'{n}_{d}' for d in DIRS] for n in ('giant_rat', 'giant_centipede', 'fire_spider', 'glowkindle')],
}
PROPS = [['barrel', 'crates', 'crate', 'pot'], ['chest_open', 'chest_closed', 'brazier', 'torch'],
         ['table', 'stool', 'bench', 'weapon_rack'], ['straw', 'chains', 'cell_door_open', 'cell_bars']]
# Source pixels per art pixel (down, across) in each walk sheet. Rows are DIRS, columns are the 4 walk frames.
HEROES = {'fighter': (5.7, 6.1), 'wizard': (5.0, 5.5), 'rogue': (5.7, 5.6), 'cleric': (5.35, 5.4)}
WORKERS = ('worker_a', 'worker_b', 'worker_c', 'worker_d')   # the brewery's people, standing only
STAND = 1   # the walk frame with both feet together
FEET = ('glowkindle',)   # centred on the feet, not on the weapon
TILES = [['floor', 'floor_cracked', 'floor_pale', 'floor_cobble'], ['wall', 'wall_cracked', 'wall_window', 'wall_ivy'],
         ['wall_door', 'wall_arch', 'wall_portcullis', 'stairs'], ['water', 'wall_top', 'void', 'floor_straw']]


def is_magenta(a):
    r, g, b = (a[..., i].astype(int) for i in range(3))
    return (np.minimum(r, b) - g > 100) & (abs(r - b) < 80)


def shrink(img):
    """4x4 source pixels -> 1 art pixel, taking the median of the inner 2x2 so JPEG edge blur is ignored."""
    a = np.asarray(img.convert('RGB'))
    h, w = a.shape[0] // 4, a.shape[1] // 4
    b = a.reshape(h, 4, w, 4, 3).transpose(0, 2, 1, 3, 4)[:, :, 1:3, 1:3].reshape(h, w, 4, 3)
    return np.median(b, axis=2).astype(np.uint8)


def biggest_parts(m, smallest=4):
    """Drops specks of fewer than `smallest` pixels."""
    m, seen = m.copy(), np.zeros_like(m)
    for y, x in zip(*np.where(m)):
        if seen[y, x]: continue
        stack, part = [(y, x)], []
        seen[y, x] = True
        while stack:
            cy, cx = stack.pop(); part.append((cy, cx))
            for ny in range(max(0, cy - 1), min(m.shape[0], cy + 2)):
                for nx in range(max(0, cx - 1), min(m.shape[1], cx + 2)):
                    if m[ny, nx] and not seen[ny, nx]: seen[ny, nx] = True; stack.append((ny, nx))
        if len(part) < smallest:
            for q in part: m[q] = False
    return m


def feet(f):
    x = np.where(f[-4:, :, 3].any(0))[0]
    return (x.min() + x.max() + 1) / 2


def place(atlas, meta, sheet, r, c, f, left, names):
    h, w = f.shape[:2]; x = CELL // 2 + left
    assert x >= 0 and x + w <= CELL and h <= BASE, names
    atlas[r * CELL + BASE - h:r * CELL + BASE, c * CELL + x:c * CELL + x + w] = f
    for n in names: meta['sprites'][n] = {'sheet': sheet, 'x': c * CELL, 'y': r * CELL, 'size': [w, h]}


def same_head(a, b, left):
    """Where to put walk frame `b` so its head stays where the standing frame `a` has it."""
    def top(f, x):
        o = np.zeros((16, CELL * 2, 4), int); o[:, CELL + x:CELL + x + f.shape[1]] = f[:16]; return o
    want = top(a, left)
    return min(range(left - 7, left + 8), key=lambda x: (np.abs(want - top(b, x)).sum(), abs(x - left)))


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {'tile': TILE, 'cell': CELL, 'anchor': [CELL // 2, BASE], 'sprites': {}, 'tiles': {}}
    for sheet, names in SHEETS.items():
        a = shrink(Image.open(f'{SRC}/{sheet}.jpeg'))
        solid = biggest_parts(~is_magenta(a))
        atlas = np.zeros((CELL * 4, CELL * 4, 4), np.uint8)
        for r in range(4):
            for c in range(4):
                y0, x0 = r * 64, c * 64
                m = solid[y0:y0 + 64, x0:x0 + 64]; px = a[y0:y0 + 64, x0:x0 + 64].astype(int)
                pad = np.pad(m, 1)
                edge = m & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
                spill = np.clip(np.minimum(px[..., 0], px[..., 2]) - px[..., 1], 0, None) * edge
                px[..., 0] -= spill; px[..., 2] -= (spill * .6).astype(int)
                ys, xs = np.where(m); t, b, l, q = ys.min(), ys.max(), xs.min(), xs.max()
                name = names[r][c]
                mid = (l + q + 1) / 2
                if name.rsplit('_', 1)[0] in FEET:
                    fx = np.where(m[b - 3:b + 1].any(0))[0]; mid = (fx.min() + fx.max() + 1) / 2
                dx, dy = CELL // 2 - int(round(mid)), BASE - 1 - b
                l2 = l + dx
                assert l2 >= 0 and q + dx < CELL and t + dy >= 0, name
                cell = atlas[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL]
                cell[t + dy:b + dy + 1, l2:q + dx + 1, :3] = np.clip(px[t:b + 1, l:q + 1], 0, 255)
                cell[t + dy:b + dy + 1, l2:q + dx + 1, 3] = m[t:b + 1, l:q + 1] * 255
                cell[cell[..., 3] == 0] = 0
                meta['sprites'][name] = {'sheet': f'{sheet}.png', 'x': c * CELL, 'y': r * CELL, 'size': [int(q - l + 1), int(b - t + 1)]}
        Image.fromarray(atlas).save(f'{OUT}/{sheet}.png')
    for hero, pitch in HEROES.items():
        frames, atlas = grid.sheet(f'{SRC}/walk_{hero}.png', pitch), np.zeros((CELL * 4, CELL * 4, 4), np.uint8)
        for r, d in enumerate(DIRS):
            stand = frames[r][STAND]; left = -int(round(feet(stand)))
            for c, f in enumerate(frames[r]):
                names = [f'{hero}_{d}_{c}'] + ([f'{hero}_{d}'] if c == STAND else [])
                place(atlas, meta, f'{hero}.png', r, c, f, left if c == STAND else same_head(stand, f, left), names)
        Image.fromarray(atlas).save(f'{OUT}/{hero}.png')
    atlas = np.zeros((CELL * 4, CELL * 4, 4), np.uint8)
    for r, row in enumerate(grid.sheet(f'{SRC}/workers.png', (5.75, 6.2))):
        for c, f in enumerate(row): place(atlas, meta, 'workers.png', r, c, f, -int(round(feet(f))), [f'{WORKERS[r]}_{DIRS[c]}'])
    Image.fromarray(atlas).save(f'{OUT}/workers.png')
    atlas = np.zeros((CELL * 4, CELL * 4, 4), np.uint8)
    for r, row in enumerate(grid.sheet(f'{SRC}/props_grid.png', (5.05, 5.5))):
        for c, f in enumerate(row): place(atlas, meta, 'props.png', r, c, f, -(f.shape[1] // 2), [PROPS[r][c]])
    Image.fromarray(atlas).save(f'{OUT}/props.png')
    # The tile sheet has 16 slabs across 1024 px, so 384 px makes each slab exactly one 24 px tile.
    t = Image.open(f'{SRC}/tiles.jpeg').convert('RGB').resize((384, 384), Image.LANCZOS)
    for r in range(4):   # each cell gets its own palette, so small colours like ivy green survive
        for c in range(4):
            box = (c * 96, r * 96, c * 96 + 96, r * 96 + 96)
            t.paste(t.crop(box).quantize(32, dither=Image.Dither.NONE).convert('RGB'), box)
    t.save(f'{OUT}/tiles.png')
    for r in range(4):
        for c in range(4):
            meta['tiles'][TILES[r][c]] = {'sheet': 'tiles.png', 'x': c * 96, 'y': r * 96, 'w': 96, 'h': 96}
    json.dump(meta, open(f'{OUT}/atlas.json', 'w'), indent=1)


main()
