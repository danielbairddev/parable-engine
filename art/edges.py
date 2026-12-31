"""Builds thin wall edges and corners from the wall cap in the tile sheet. Usage: python edges.py
Pieces are 24x24 with clear backgrounds, so they can be layered to make any room shape.
Each piece goes on the empty tile beside the room: edge_left is the wall to the room's left."""
import json, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); G = f'{HERE}/game'; T, W = 24, 8
src = Image.open(f'{HERE}/source/tiles.jpeg').convert('RGB')
small = lambda box: src.crop(box).resize((48, W), Image.LANCZOS).quantize(16, dither=Image.Dither.NONE).convert('RGBA')
back, flat = small((256, 768, 512, 812)), small((256, 768, 512, 798))   # back wall shows some of its front face
side = flat.rotate(90, expand=True)
sheet = Image.new('RGBA', (96, 72)); meta = json.load(open(f'{G}/atlas.json'))


def put(name, col, row, piece, x, y):
    sheet.paste(piece, (col * T + x, row * T + y))
    meta['tiles'][name] = {'sheet': 'edges.png', 'x': col * T, 'y': row * T, 'w': T, 'h': T}


for i in (0, 1):
    put(f'edge_back_{i}', i, 0, back.crop((i * T, 0, i * T + T, W)), 0, T - W)
    put(f'edge_front_{i}', i + 2, 0, flat.crop((i * T, 0, i * T + T, W)), 0, 0)
    put(f'edge_left_{i}', i, 1, side.crop((0, i * T, W, i * T + T)), T - W, 0)
    put(f'edge_right_{i}', i + 2, 1, side.crop((0, i * T, W, i * T + T)), 0, 0)
block = flat.crop((0, 0, 12, W)).resize((W, W), Image.NEAREST)
for i, (n, x, y) in enumerate([('back_left', T - W, T - W), ('back_right', 0, T - W), ('front_left', T - W, 0), ('front_right', 0, 0)]):
    put(f'corner_{n}', i, 2, block, x, y)
sheet.save(f'{G}/edges.png'); json.dump(meta, open(f'{G}/atlas.json', 'w'), indent=1)
