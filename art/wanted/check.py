"""Checks the pictures here, or in another folder, and says what to draw next.
Usage: python3 check.py          the finished pictures
       python3 check.py local    work in progress
Makes local/preview.png. Needs Pillow. Ends with exit code 1 if anything is wrong."""
import json, os, re, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); WHERE = os.path.join(HERE, sys.argv[1]) if len(sys.argv) > 1 else HERE
read = lambda f: json.load(open(f'{HERE}/{f}')) if os.path.exists(f'{HERE}/{f}') else []
queue = read('queue.json'); planned = {f: q for q in queue for f in q['files']}


def wanted(w):
    """The pictures a request from the game needs, unless the queue has them already."""
    if w['kind'] == 'person': files = [f"{w['name']}_{d}" for d in ('down', 'up', 'left', 'face')]
    else: files = [w['name']] + ([] if w.get('flat') else [f"{w['name']}_damaged", f"{w['name']}_broken"])
    return {**w, 'what': f"{w['title']}: {w['about']}", 'files': files, 'batch': 'asked for while playing'}


asked = [wanted(w) for w in read('list.local.json')]; first = {q['files'][0]: q for q in queue}
requests = [{**r, **first.get(r['files'][0], {}), 'batch': r['batch']} for r in asked]; todo = requests + [q for q in queue if not any(r['files'][0] == q['files'][0] for r in asked)]
have = {f[:-4] for f in os.listdir(HERE) if f.endswith('.png')}


def edge(im):
    """How much of the picture's edge is dark."""
    p = im.load(); rim = dark = 0
    for y in range(im.height):
        for x in range(im.width):
            if p[x, y][3] and any(not (0 <= u < im.width and 0 <= v < im.height) or not p[u, v][3] for u, v in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))): rim += 1; dark += sum(p[x, y][:3]) < 200
    return dark / rim if rim else 1


def faults(name, im):
    bad = []
    if not re.fullmatch('[a-z0-9_]{1,60}', name): bad.append('has a name the game cannot use: only small letters, digits and _')
    if name.endswith('_face'): return bad + ([] if im.size == (156, 156) else [f'is {im.width}x{im.height}, a portrait is 156x156'])
    px = [im.getpixel((x, y)) for y in range(im.height) for x in range(im.width)]; solid = {p[:3] for p in px if p[3]}; box = im.getbbox()
    if not box: return bad + ['is empty']
    if name.startswith('icon_') and im.size != (32, 32): bad.append(f'is {im.width}x{im.height}, a picture for the bag is 32x32')
    if max(im.size) > 96: bad.append(f'is {im.width}x{im.height}, at most 96x96')
    if any(0 < p[3] < 255 for p in px): bad.append('has half see-through pixels')
    if all(p[3] for p in px) and name not in ('trapdoor', 'pit'): bad.append('has no see-through background')
    if box != (0, 0, *im.size) and not re.search(r'_\d$|^icon_', name): bad.append('has empty space around it: cut it off at its edges')
    if len(solid) > 48: bad.append(f'uses {len(solid)} colours, at most 48')
    if edge(im) < .5: bad.append(f'is missing its dark outline ({round(100 * edge(im))}% of the edge is dark, needs 50%)')
    q = planned.get(name)
    if q and not name.endswith(('_broken', '_up', '_left', '_lying', '_cower')) and not re.search(r'_\d$|^icon_', name) and any(not .74 * a <= b <= 1.27 * a + 1 for a, b in zip((q['w'], q['h']), im.size)): bad.append(f"is {im.width}x{im.height}, asked for about {q['w']}x{q['h']}")
    for state in ('_damaged', '_burnt'):
        if name.endswith(state):
            whole = next((f'{d}/{name[:-len(state)]}.png' for d in (WHERE, HERE) if os.path.exists(f'{d}/{name[:-len(state)]}.png')), None)
            if whole:
                w = Image.open(whole).convert('RGBA')
                if w.size != im.size: bad.append(f'is {im.width}x{im.height}, but the whole one is {w.width}x{w.height}')
                elif w.tobytes() == im.tobytes(): bad.append('is the same as the whole one')
    return bad


names = sorted(f[:-4] for f in os.listdir(WHERE) if f.endswith('.png') and f != 'preview.png') if os.path.isdir(WHERE) else []; pics = {}; problems = 0
for n in names:
    try: pics[n] = Image.open(f'{WHERE}/{n}.png').convert('RGBA')
    except Exception as e: print(f'{n} cannot be opened: {e}'); problems += 1; continue
    for b in faults(n, pics[n]): print(f'{n} {b}'); problems += 1
if pics:
    place = []; x = y = row = 0
    for n, p in pics.items():
        k = 1 if n.endswith('_face') else 4; w, h = p.width * k + 12, p.height * k + 12
        if x + w > 1600: x, y, row = 0, y + row, 0
        place.append((p.resize((p.width * k, p.height * k), 0), x + 6, y + 6)); x += w; row = max(row, h)
    sheet = Image.new('RGBA', (1600, y + row), (88, 84, 98, 255)); [sheet.alpha_composite(p, (a, b)) for p, a, b in place]; os.makedirs(f'{HERE}/local', exist_ok=True); sheet.save(f'{HERE}/local/preview.png')
left = [(t, [f for f in t['files'] if f not in have]) for t in todo]; left = [(t, f) for t, f in left if f]
print(f'{len(pics)} pictures checked, {problems} problems. {len(todo) - len(left)} of {len(todo)} subjects finished.')
for t, f in left[:8]: print(f"next: {', '.join(f)}{' (about %dx%d)' % (t['w'], t['h']) if 'w' in t else ''}. {t['what']} [{t['batch']}]")
sys.exit(problems > 0)
