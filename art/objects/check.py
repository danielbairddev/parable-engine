"""Checks every picture in out/ against list.json and builds the preview sheets.
Usage: python3 check.py            checks everything that should exist
       python3 check.py --stage 1  checks one stage
Needs pillow. Ends with exit code 1 if anything is wrong."""
import json, os, sys, warnings
from PIL import Image, ImageChops, ImageDraw

warnings.filterwarnings("ignore", category=DeprecationWarning); HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/out'; REF = f'{HERE}/reference'
stage = int(sys.argv[sys.argv.index('--stage') + 1]) if '--stage' in sys.argv else None
every = json.load(open(f'{HERE}/list.json')); todo = [e for e in every if stage in (None, e['stage'])]
atlas = json.load(open(f'{REF}/atlas.json')); sheets = {}


def base(name):
    """An existing picture, cut out of its sheet to its visible part."""
    s = atlas['sprites'][name]; im = sheets.setdefault(s['sheet'], Image.open(f"{REF}/{s['sheet']}").convert('RGBA'))
    w, h = s.get('w', atlas['cell']), s.get('h', atlas['cell']); im = im.crop((s['x'], s['y'], s['x'] + w, s['y'] + h)); return im.crop(im.getbbox())


def edge(im):
    """How much of the picture's edge is dark."""
    p = im.load(); rim = dark = 0
    for y in range(im.height):
        for x in range(im.width):
            if p[x, y][3] and any(not (0 <= u < im.width and 0 <= v < im.height) or not p[u, v][3] for u, v in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))): rim += 1; dark += sum(p[x, y][:3]) < 200
    return dark / rim if rim else 1


def faults(e, im):
    bad = []
    if im.size != (e['w'], e['h']): return [f"is {im.width}x{im.height}, should be {e['w']}x{e['h']}"]
    px = list(im.getdata()); alpha = [p[3] for p in px]; solid = [p for p in px if p[3] > 0]; box = im.getbbox()
    if not box: return ['is empty']
    if len(solid) == len(px) and not e['name'].startswith(('door_', 'window', 'bookcase', 'counter', 'table', 'shelf', 'crate', 'desk', 'bottles')): bad.append('has no see-through background')
    if not e.get('soft') and any(0 < a < 255 for a in alpha): bad.append('has half see-through pixels (only entries marked "soft" may)')
    if e['place'] in ('stand', 'bubble') and not e.get('soft') and box[3] < e['h'] - 1: bad.append('floats: the lowest pixel must touch the bottom row or the one above')
    if box[2] - box[0] < e['w'] * .55 and not e['name'].startswith(('flame', 'smoke', 'splash', 'icon')) and 'unlit' not in e['name']: bad.append('fills less than about half of its width')
    n = len({p[:3] for p in solid}); most = 48 if e['place'] != 'icon' else 64
    if 'base' in e: most = max(most, len({p[:3] for p in base(e['base']).getdata() if p[3] > 0}) + 24)
    if n > most: bad.append(f'uses {n} colours, at most {most}: it looks like a shrunken painting, not pixel art')
    if not e.get('soft') and e['place'] != 'bubble' and not e['name'].startswith(('flame', 'embers', 'ash', 'splinters', 'shards', 'dents')):
        need = min(.5, edge(base(e['base'])) * .6) if 'base' in e else .5; have = edge(im)
        if have < need: bad.append(f'is missing its dark outline ({round(100 * have)}% of the edge is dark, needs {round(100 * need)}%)')
    if 'base' in e:
        b = base(e['base'])
        if b.size == im.size and not ImageChops.difference(b, im).getbbox(): bad.append('is the same as the picture it should differ from')
    return bad


def sheet(k):
    """Every picture of a stage at four times its size, next to the one it came from."""
    l = [e for e in every if e['stage'] == k and os.path.exists(f"{OUT}/{e['name']}.png")]
    if not l: return
    im = Image.new('RGBA', (1600, 9000), (88, 84, 98, 255)); d = ImageDraw.Draw(im); x = y = row = 0
    for e in l:
        p = [base(e['base'])] if 'base' in e else []; p.append(Image.open(f"{OUT}/{e['name']}.png").convert('RGBA'))
        p = [q.resize((q.width * 4, q.height * 4), 0) for q in p]; w = max(sum(q.width + 8 for q in p), 8 + 6 * len(e['name'])) + 12; h = max(q.height for q in p) + 24
        if x + w > im.width: x, y, row = 0, y + row, 0
        if y + h > im.height: break
        u = x + 6
        for q in p: im.alpha_composite(q, (u, y + h - 18 - q.height)); u += q.width + 8
        d.text((x + 6, y + h - 15), e['name'], fill=(236, 230, 214)); x += w; row = max(row, h)
    im.crop((0, 0, im.width, y + row)).save(f'{HERE}/preview_{k}.png')


missing, wrong = [], 0
for e in todo:
    f = f"{OUT}/{e['name']}.png"
    if not os.path.exists(f): missing.append(e['name']); continue
    for w in faults(e, Image.open(f).convert('RGBA')): wrong += 1; print(f"{e['name']} {w}")
known = {f"{e['name']}.png" for e in every}; extra = sorted(f for f in (os.listdir(OUT) if os.path.isdir(OUT) else []) if f not in known and not f.startswith('.'))
for f in extra: wrong += 1; print(f'{f} is not in list.json')
for k in ([stage] if stage else (1, 2, 3, 4)): sheet(k)
print(f'{len(todo) - len(missing)} of {len(todo)} pictures made, {len(missing)} missing, {wrong} problems')
if missing: print('Missing:', ', '.join(missing[:12]) + (' ...' if len(missing) > 12 else ''))
sys.exit(1 if missing or wrong else 0)
