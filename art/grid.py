"""Cuts sheets whose pixels are chunky but uneven (the ChatGPT ones, about 5 source pixels each).
For every figure it finds the pixel edges, then takes one clean colour from inside each pixel."""
import numpy as np
from PIL import Image

PAD = 6


def cuts(profile, pitch):
    """Best set of grid lines through a figure: on strong edges, and close to `pitch` apart."""
    e = np.minimum(profile / (np.percentile(profile, 90) + 1e-6), 1.5); n = len(e)
    gaps = range(max(3, int(pitch) - 2), int(pitch) + 4)
    best, back = np.full(n, -1e9), np.full(n, -1)
    best[:int(pitch) + 1] = e[:int(pitch) + 1]
    for i in range(n):
        for g in gaps:
            if i >= g:
                s = best[i - g] + e[i] - 0.55 - 9 * ((g - pitch) / pitch) ** 2
                if s > best[i]: best[i], back[i] = s, i - g
    tail = range(n - int(pitch) - 1, n); i = max(tail, key=lambda k: best[k]); out = []
    while i >= 0: out.append(i); i = back[i]
    return out[::-1]


def pink(a):
    a = a.astype(int)
    return np.minimum(a[..., 0], a[..., 2]) - a[..., 1]


def figure(cell, pitch):
    """RGB source cell -> small RGBA figure, trimmed. `pitch` is (y, x)."""
    solid = pink(cell) < 110
    ys, xs = np.where(solid & (np.abs(cell.astype(int) - cell[2, 2]).sum(2) > 90))
    t, b, l, r = max(ys.min() - PAD, 0), ys.max() + 1 + PAD, max(xs.min() - PAD, 0), xs.max() + 1 + PAD
    a = cell[t:b, l:r]; lines = []
    for ax in (0, 1):
        d = np.minimum(np.abs(np.diff(a.astype(float), axis=ax)).sum(2), 220).sum(1 - ax)
        lines.append([k + 1 for k in cuts(d, pitch[ax])])
    Y, X = lines
    out = np.zeros((len(Y) - 1, len(X) - 1, 4), np.uint8)
    for i in range(len(Y) - 1):
        for j in range(len(X) - 1):
            p = a[Y[i] + 1:Y[i + 1] - 1, X[j] + 1:X[j + 1] - 1].reshape(-1, 3)
            clear = pink(p) > 110
            if clear.mean() > .5: continue
            c = np.median(p[~clear], axis=0).astype(int)
            spill = max(min(c[0], c[2]) - c[1], 0)
            if spill > 30: c[0] -= spill * .8; c[2] -= spill * .8   # pink leaking in from the background
            out[i, j] = (*np.clip(c, 0, 255), 255)
    m = out[..., 3] > 0
    near = np.pad(m, 1); near = sum(np.roll(near, s, (0, 1)) for s in [(0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)])[1:-1, 1:-1]
    out[m & (near == 0)] = 0
    ys, xs = np.where(out[..., 3] > 0)
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def sheet(path, pitch):
    a = np.asarray(Image.open(path).convert('RGB')); n = a.shape[0] / 4
    return [[figure(a[int(r * n):int((r + 1) * n), int(c * n):int((c + 1) * n)], pitch) for c in range(4)] for r in range(4)]
