"""Portraits and action icons for the interface. Usage: python interface.py (needs pillow)
Portraits and the first 16 icons come from ChatGPT sheets. The other 16 icons are drawn here, on a 32 x 32 grid, to match."""
import math, os
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
BG = (38, 38, 54)

def cells(name, size):
    im = Image.open(f'{HERE}/source/{name}.png').convert('RGB'); s = im.width / 4
    return [im.crop((round(c * s) + 3, round(r * s) + 3, round((c + 1) * s) - 3, round((r + 1) * s) - 3)).resize((size, size), Image.BOX) for r in range(4) for c in range(4)]

sheet = Image.new('RGB', (4 * 156, 4 * 156), BG)
for i, c in enumerate(cells('portraits', 156)): sheet.paste(c, (i % 4 * 156, i // 4 * 156))
sheet.save(f'{HERE}/game/portraits.png')

O = (20, 16, 32)
class Icon:
    def __init__(s): s.im = Image.new('RGBA', (32, 32), (0, 0, 0, 0)); s.d = ImageDraw.Draw(s.im)
    def poly(s, p, c): s.d.polygon(p, fill=c); return s
    def line(s, p, c, w=1): s.d.line(p, fill=c, width=w); return s
    def rect(s, x, y, w, h, c): s.d.rectangle((x, y, x + w - 1, y + h - 1), fill=c); return s
    def oval(s, x, y, w, h, c): s.d.ellipse((x, y, x + w - 1, y + h - 1), fill=c); return s
    def arc(s, x, y, w, h, a, b, c, t=2): s.d.arc((x, y, x + w - 1, y + h - 1), a, b, fill=c, width=t); return s
    def dots(s, c, *p):
        for q in p: s.im.putpixel(q, c)
        return s
    def done(s):
        out = Image.new('RGB', (32, 32), BG); px, a = out.load(), s.im.load()
        solid = lambda x, y: 0 <= x < 32 and 0 <= y < 32 and a[x, y][3] > 0
        for y in range(32):
            for x in range(32):
                if solid(x, y): px[x, y] = a[x, y][:3]
                elif any(solid(x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1)): px[x, y] = O
        return out.resize((96, 96), Image.NEAREST)

SKIN, SKIN2, SKIN3 = (236, 178, 128), (206, 140, 96), (156, 94, 66)
WOOD, WOOD2, WOOD3 = (176, 112, 60), (134, 80, 44), (92, 54, 34)
STEEL, STEEL2, STEEL3 = (214, 220, 230), (150, 158, 176), (96, 104, 126)
GOLD, GOLD2, GOLD3 = (255, 222, 110), (230, 168, 56), (168, 108, 36)
CLOTH, CLOTH2 = (96, 124, 86), (62, 86, 64)
def wing(i, x, y, c=(236, 240, 248)):
    for k in range(3): i.poly([(x, y + k * 3), (x - 9 + k * 2, y - 5 + k * 3), (x - 7 + k * 2, y + k * 3), (x, y + 2 + k * 3)], c if k % 2 == 0 else STEEL2)
dash = Icon(); dash.poly([(13, 5), (21, 5), (21, 18), (28, 21), (28, 26), (11, 26), (11, 18)], WOOD).poly([(13, 5), (16, 5), (15, 25), (11, 25), (11, 18)], (204, 140, 80)).rect(11, 25, 18, 3, WOOD3).rect(13, 5, 8, 3, GOLD2); wing(dash, 13, 13); dash.line([(1, 22), (6, 22)], STEEL, 1).line([(3, 26), (8, 26)], STEEL2, 1)
dis = Icon().poly([(24, 3), (28, 3), (28, 8), (19, 17), (16, 14)], STEEL).line([(27, 4), (18, 14)], (255, 255, 255)).line([(14, 14), (20, 19)], GOLD2, 2).line([(15, 18), (12, 21)], WOOD, 2).arc(3, 9, 20, 18, 60, 210, (120, 206, 255), 3).poly([(1, 12), (11, 11), (5, 20)], (120, 206, 255))
dodge = Icon().oval(6, 4, 21, 24, WOOD2).oval(8, 6, 17, 20, WOOD).oval(8, 6, 13, 14, (204, 140, 80)).arc(6, 4, 21, 24, 0, 360, STEEL2, 2).oval(12, 11, 9, 10, STEEL3).oval(13, 12, 7, 8, STEEL2).oval(14, 13, 3, 3, (255, 255, 255)).line([(2, 8), (2, 22)], (120, 206, 255)).line([(30, 8), (30, 22)], (120, 206, 255))
hide = Icon().poly([(16, 2), (24, 9), (26, 20), (29, 29), (3, 29), (6, 20), (8, 9)], CLOTH2).poly([(16, 2), (10, 9), (8, 20), (5, 28), (12, 28), (12, 14)], CLOTH).oval(10, 8, 12, 13, (16, 14, 26)).rect(13, 14, 2, 2, (160, 255, 140)).rect(18, 14, 2, 2, (160, 255, 140))
helps = Icon().poly([(1, 12), (8, 9), (19, 14), (17, 20), (8, 20), (1, 20)], SKIN).poly([(31, 12), (24, 9), (13, 15), (14, 21), (23, 21), (31, 20)], SKIN2).line([(15, 16), (15, 20)], SKIN3).line([(18, 16), (18, 20)], SKIN3).line([(21, 15), (21, 20)], SKIN3).rect(0, 11, 4, 10, (90, 120, 190)).rect(28, 11, 4, 10, (180, 70, 62)).dots(GOLD, (16, 4), (12, 6), (20, 6))
shove = Icon().poly([(11, 13), (13, 4), (15, 4), (15, 12), (17, 3), (19, 3), (19, 12), (21, 5), (23, 5), (22, 14), (25, 10), (27, 11), (24, 20), (21, 24), (13, 24), (8, 17), (6, 12), (8, 11)], SKIN).poly([(13, 24), (21, 24), (22, 29), (13, 29)], (90, 120, 190)).line([(13, 18), (20, 17)], SKIN2).arc(0, 3, 12, 22, 120, 240, STEEL2, 1).line([(29, 5), (29, 16)], STEEL, 1)
grab = Icon().line([(3, 28), (12, 19)], WOOD, 4).line([(20, 12), (28, 3)], WOOD, 4).dots(WOOD3, (5, 27), (8, 24), (23, 9), (26, 6)).poly([(9, 12), (14, 8), (22, 11), (24, 18), (20, 24), (12, 23), (8, 18)], SKIN).line([(12, 12), (20, 15)], SKIN3).line([(10, 15), (19, 19)], SKIN3).line([(10, 19), (17, 22)], SKIN3)
end = Icon().rect(7, 3, 18, 3, GOLD2).rect(7, 26, 18, 3, GOLD2).poly([(9, 6), (22, 6), (17, 15), (22, 25), (9, 25), (14, 15)], (170, 206, 226)).poly([(11, 9), (20, 9), (16, 15), (15, 15)], GOLD).poly([(15, 18), (16, 18), (20, 24), (11, 24)], GOLD).rect(7, 3, 18, 1, GOLD)
def flask(c, hi, lo): return Icon().rect(13, 2, 6, 4, WOOD).rect(13, 6, 6, 5, (190, 214, 226)).oval(6, 9, 20, 20, (190, 214, 226)).oval(7, 11, 18, 17, c).poly([(8, 21), (24, 21), (21, 27), (11, 27)], lo).oval(10, 13, 5, 5, hi)
heal = flask((214, 52, 60), (255, 170, 160), (150, 28, 48))
invis = flask((120, 170, 210), (240, 250, 255), (80, 120, 170)).dots((255, 255, 255), (17, 15), (20, 19), (14, 22), (18, 24))
vital = flask(GOLD2, (255, 246, 190), GOLD3).poly([(16, 25), (11, 19), (12, 16), (14, 16), (16, 18), (18, 16), (20, 16), (21, 19)], (220, 60, 70))
bag = Icon().arc(10, 1, 12, 12, 180, 360, WOOD3, 2).poly([(8, 7), (24, 7), (27, 14), (27, 29), (5, 29), (5, 14)], WOOD).poly([(6, 7), (26, 7), (27, 16), (16, 19), (5, 16)], WOOD2).rect(14, 15, 4, 6, GOLD2).rect(8, 22, 16, 7, WOOD2).rect(8, 22, 16, 1, WOOD3)
rest = Icon().line([(5, 27), (26, 22)], WOOD2, 3).line([(5, 22), (26, 27)], WOOD, 3).poly([(16, 2), (21, 10), (24, 16), (21, 23), (10, 23), (7, 16), (11, 12), (12, 8)], (240, 118, 40)).poly([(16, 10), (20, 17), (18, 23), (12, 23), (11, 18)], GOLD).poly([(16, 17), (17, 23), (13, 23)], (255, 250, 220))
book = Icon().poly([(6, 5), (24, 3), (27, 25), (9, 29)], (86, 60, 140)).poly([(6, 5), (9, 5), (12, 28), (9, 29)], (58, 38, 100)).poly([(9, 29), (27, 25), (27, 28), (11, 31)], (232, 222, 190)).poly([(17, 9), (19, 14), (23, 14), (20, 17), (21, 22), (17, 19), (13, 22), (14, 17), (11, 14), (15, 14)], GOLD)
coin = Icon()
for x, y in [(4, 21), (12, 22), (19, 21), (8, 16), (16, 16), (12, 10)]: coin.oval(x, y, 11, 8, GOLD3).oval(x, y - 1, 11, 7, GOLD2).oval(x + 2, y, 6, 4, GOLD)
quest = Icon().poly([(5, 6), (25, 4), (27, 24), (7, 27)], (228, 204, 152)).rect(4, 4, 4, 5, (190, 158, 104)).rect(24, 22, 5, 5, (190, 158, 104)).line([(10, 21), (13, 16), (17, 18), (20, 12)], WOOD2).line([(19, 8), (24, 13)], (206, 52, 48), 2).line([(24, 8), (19, 13)], (206, 52, 48), 2)
bolt = Icon().poly([(3, 29), (18, 10), (23, 15)], (255, 240, 170)).poly([(3, 29), (20, 11), (22, 14)], (255, 255, 240)).oval(16, 4, 13, 13, GOLD2).oval(18, 6, 9, 9, GOLD).oval(20, 8, 5, 5, (255, 255, 250)).line([(22, 0), (22, 3)], GOLD).line([(29, 10), (31, 10)], GOLD).line([(28, 4), (30, 2)], GOLD)
faith = Icon().poly([(5, 5), (16, 2), (27, 5), (27, 16), (16, 30), (5, 16)], GOLD2).poly([(7, 7), (16, 4), (25, 7), (25, 15), (16, 27), (7, 15)], (236, 232, 214)).poly([(16, 4), (25, 7), (25, 15), (16, 27)], (200, 196, 190)).rect(14, 9, 4, 13, GOLD2).rect(10, 12, 12, 4, GOLD2)
wind = Icon().poly([(16, 28), (4, 15), (4, 9), (8, 5), (13, 5), (16, 9), (19, 5), (24, 5), (28, 9), (28, 15)], (214, 52, 60)).poly([(7, 13), (6, 9), (9, 7), (12, 7)], (255, 170, 160)).line([(3, 18), (11, 18), (14, 12), (17, 23), (20, 18), (28, 18)], (255, 255, 255), 2)
guide = Icon().poly([(16, 2), (19, 12), (29, 15), (19, 18), (16, 29), (13, 18), (3, 15), (13, 12)], GOLD).poly([(16, 7), (18, 13), (24, 15), (18, 17), (16, 23), (14, 17), (8, 15), (14, 13)], (255, 255, 236)).dots(GOLD, (6, 5), (26, 6), (6, 25), (26, 25))
hand = Icon().poly([(11, 13), (13, 4), (15, 4), (15, 12), (17, 3), (19, 3), (19, 12), (21, 5), (23, 5), (22, 14), (25, 10), (27, 11), (24, 20), (21, 24), (13, 24), (8, 17), (6, 12), (8, 11)], (110, 196, 240)).line([(13, 18), (20, 17)], (60, 130, 200)).poly([(13, 24), (21, 24), (18, 30), (12, 29)], (60, 110, 180))
torch = Icon().poly([(14, 15), (18, 15), (17, 30), (15, 30)], WOOD).rect(12, 13, 8, 3, STEEL3).poly([(16, 1), (21, 7), (21, 12), (11, 12), (11, 7)], (240, 118, 40)).poly([(16, 5), (19, 9), (18, 12), (13, 12), (13, 9)], GOLD)
stand = Icon().poly([(16, 3), (26, 14), (20, 14), (20, 24), (12, 24), (12, 14), (6, 14)], (130, 214, 120)).poly([(16, 3), (12, 14), (6, 14)], (190, 246, 170)).rect(5, 27, 22, 3, STEEL2)
look = Icon().poly([(2, 16), (9, 9), (16, 7), (23, 9), (30, 16), (23, 23), (16, 25), (9, 23)], (240, 240, 244)).oval(10, 9, 13, 14, (86, 150, 120)).oval(13, 12, 7, 8, (20, 24, 34)).rect(14, 13, 2, 2, (255, 255, 255))
sheet = Image.new('RGB', (4 * 96, 10 * 96), BG)
for i, c in enumerate(cells('icons', 96) + [i.done() for i in (dash, dis, dodge, hide, helps, shove, grab, end, heal, invis, vital, bag, rest, book, coin, quest, bolt, faith, wind, guide, hand, torch, stand, look)]): sheet.paste(c, (i % 4 * 96, i // 4 * 96))
sheet.save(f'{HERE}/game/icons.png')
