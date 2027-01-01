/** The ground outdoors, painted as one surface. Kinds of ground grow into each other instead of stopping at the edge of a square. Works on plain numbers, so it needs no page. */
export const GROUNDS = ['grass', 'crops', 'road', 'paved'] as const;
export type Ground = typeof GROUNDS[number];
/** One square in pixels, and after how many pixels a texture repeats. */
const T = 24, N = 192;
/** A texture: colours, and for paving how far each pixel is from the middle of its stone. */
export interface Texture { size: number; rgb: Uint8ClampedArray; dx?: Int8Array; dy?: Int8Array }

const hash = (x: number, y: number, s = 0) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 1, 2147483647 - 60493); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const mod = (n: number, m: number) => ((n % m) + m) % m, smooth = (t: number) => t * t * (3 - 2 * t);
/** Soft noise from 0 to 1 that comes round again after `wrap` steps. */
const noise = (x: number, y: number, step: number, s: number, wrap = 0) => { const a = x / step, b = y / step, i = Math.floor(a), j = Math.floor(b), u = smooth(a - i), v = smooth(b - j), m = wrap ? wrap / step : 0, h = (p: number, q: number) => m ? hash(mod(p, m), mod(q, m), s) : hash(p, q, s); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

const canvas = () => { const t: Texture = { size: N, rgb: new Uint8ClampedArray(N * N * 3) }; return { t, put: (c: number[], x: number, y: number, w = 1, h = 1) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) t.rgb.set(c, (mod(j, N) * N + mod(i, N)) * 3); } }; };
/** Broad patches of a few close colours, with a grainy border between them. */
const patches = (put: (c: number[], x: number, y: number) => void, colors: number[][], s: number, grain: number) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = noise(x, y, 48, s, N) * 0.55 + noise(x, y, 16, s + 1, N) * 0.45 + (hash(x, y, s + 2) - 0.5) * grain; put(colors[Math.max(0, Math.min(colors.length - 1, Math.floor((v - 0.2) / 0.6 * colors.length)))], x, y); } };
const MADE: Record<Ground, () => Texture> = {
  grass() {
    const { t, put } = canvas(); patches(put, ['#3a5a2b', '#40632f', '#476c33', '#4e7537'].map(rgb), 11, 0.16);
    // Blades stand in clumps, with open grass between them.
    const light = rgb('#6a9244'), mid = rgb('#57803b'), dark = rgb('#2f4c26');
    for (let k = 0; k < 1500; k++) { const x = Math.floor(hash(k, 1) * N), y = Math.floor(hash(k, 2) * N); if (noise(x, y, 24, 31, N) < 0.5) continue; const h = 2 + Math.floor(hash(k, 3) * 3), lean = hash(k, 4) < 0.5 ? 1 : -1; put(dark, x + 1, y, 1, h); put(hash(k, 5) < 0.45 ? light : mid, x, y, 1, h); if (h > 3) put(mid, x + lean, y - 1); }
    return t;
  },
  road() {
    const { t, put } = canvas(); patches(put, ['#6a4e39', '#735640', '#7c5e46', '#85674d'].map(rgb), 41, 0.2); const hi = rgb('#a08466'), lo = rgb('#553d2d'), pale = rgb('#927559');
    for (let k = 0; k < 420; k++) { const x = Math.floor(hash(k, 11) * N), y = Math.floor(hash(k, 12) * N), w = 1 + Math.floor(hash(k, 13) * 3); if (k % 4 === 0) { put(lo, x, y + 1, w + 1, 1); put(hi, x, y, w); } else if (k % 4 === 1) put(lo, x, y, w + 1); else put(pale, x, y, w); }
    return t;
  },
  crops() {
    const { t, put } = canvas(); put(rgb('#6a5230'), 0, 0, N, N); const ears = ['#8a9a3c', '#b3a948', '#d0bb58'].map(rgb);
    for (let j = 0; j < N; j += 8) { put(rgb('#54401f'), 0, j + 6, N, 2); for (let i = 0; i < N; i += 2) { const h = 4 + Math.floor(hash(i, j, 51) * 4); put(ears[Math.floor(hash(i, j, 52) * 3)], i, j + 6 - h, 1, h); put(rgb('#77702f'), i + 1, j + 7 - h, 1, h - 1); } }
    return t;
  },
  paved() {
    const { t, put } = canvas(), W = 12, H = 8, cols = N / W, rows = N / H, tones = ['#7c776f', '#86817a', '#8f8a82', '#989289', '#837a70'].map(rgb), grout = rgb('#565048'), moss = rgb('#4f5a3a'); t.dx = new Int8Array(N * N); t.dy = new Int8Array(N * N);
    // Every second row is shifted by half a stone, and no stone sits quite where it should.
    const at = (i: number, j: number) => { const a = mod(i, cols), b = mod(j, rows); return [(i + 0.5 + (b % 2) * 0.5) * W + (hash(a, b, 61) - 0.5) * 5, (j + 0.5) * H + (hash(a, b, 62) - 0.5) * 2.6, hash(a, b, 63)]; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i0 = Math.floor(x / W), j0 = Math.floor(y / H); let near = 1e9, next = 1e9, sx = 0, sy = 0, tone = 0;
      for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 2; i <= i0 + 1; i++) { const [a, b, c] = at(i, j), d = Math.hypot((x + 0.5 - a) * 0.68, y + 0.5 - b); if (d < near) { next = near; near = d; sx = a; sy = b; tone = c; } else if (d < next) next = d; }
      const edge = next - near, k = y * N + x; t.dx[k] = Math.round(sx - x); t.dy[k] = Math.round(sy - y); let c = edge < 1.15 ? noise(x, y, 32, 64, N) > 0.66 ? moss : grout : tones[Math.floor(tone * tones.length)];
      if (edge >= 1.15) { const up = (y + 0.5 - sy) / H; c = c.map(v => v + (up < -0.2 ? 13 : up > 0.24 ? -13 : 0) + (hash(x, y, 65) - 0.5) * 7); } put(c, x, y);
    }
    return t;
  },
};
const ready = new Map<Ground, Texture>();
export const texture = (g: Ground) => { let t = ready.get(g); if (!t) ready.set(g, t = MADE[g]()); return t; };

/**
 * Paints `w` by `h` squares starting at square `x0`, `y0`. `at` says what lies on a square, or null for the inside of a house.
 * Squares outside may be asked for too. Painted textures from somebody else can take the place of the game's own.
 */
export function paint(x0: number, y0: number, w: number, h: number, at: (x: number, y: number) => Ground | null, own: (g: Ground) => Texture = texture): Uint8ClampedArray<ArrayBuffer> {
  const W = w * T, H = h * T, out = new Uint8ClampedArray(W * H * 4), kind = new Uint8Array((w + 2) * (h + 2)), looks = GROUNDS.map(own);
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) { const g = at(x0 + x, y0 + y); kind[(y + 1) * (w + 2) + x + 1] = g === null ? 255 : GROUNDS.indexOf(g); }
  const of = (x: number, y: number) => kind[(Math.max(-1, Math.min(h, y)) + 1) * (w + 2) + Math.max(-1, Math.min(w, x)) + 1], on = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const own = of(x, y); let same = true; if (own !== 255) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = of(x + i, y + j); if (k !== own && k !== 255) same = false; }
    for (let j = 0; j < T; j++) { const row = (y * T + j) * W + x * T; if (own === 255 || same) { on.fill(own, row, row + T); continue; }
      for (let i = 0; i < T; i++) {
        const X = x * T + i, Y = y * T + j, gx = X + x0 * T, gy = Y + y0 * T, sq = (a: number, b: number) => { const k = of(Math.floor(a / T), Math.floor(b / T)); return k === 255 ? own : k; }; let k = -1;
        // A stone is there as a whole or not at all, and here and there one is missing.
        if (looks[3].dx) { const q = mod(gy, looks[3].size) * looks[3].size + mod(gx, looks[3].size), dx = looks[3].dx[q], dy = looks[3].dy![q], out = hash(gx + dx, gy + dy, 71); if (sq(X + dx + (out - 0.5) * 7, Y + dy + (hash(gx + dx, gy + dy, 72) - 0.5) * 7) === 3) k = 3; }
        if (k < 0) { const a = X + (noise(gx, gy, 12, 73) - 0.5) * 15 + (noise(gx, gy, 4, 74) - 0.5) * 7, b = Y + (noise(gx, gy, 12, 75) - 0.5) * 15 + (noise(gx, gy, 4, 76) - 0.5) * 7; k = sq(a, b); if (k === 3 && looks[3].dx) k = 0; }
        on[row + i] = k;
      } }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = on[i]; if (k === 255) continue; const t = looks[k], s = (mod(y + y0 * T, t.size) * t.size + mod(x + x0 * T, t.size)) * 3, up = y ? on[i - W] : k, up2 = y > 1 ? on[i - 2 * W] : k, down = y < H - 1 ? on[i + W] : k, left = x ? on[i - 1] : k, right = x < W - 1 ? on[i + 1] : k;
    // Grass stands a little higher than a road: a dark line where it ends, and its shadow below.
    let f = 1; if (k === 0) { if (down > 0 && down < 255) f = 0.62; else if (left > 0 && left < 255 || right > 0 && right < 255) f = 0.8; else if (up > 0 && up < 255) f = 1.12; } else if (up === 0) f = 0.68; else if (up2 === 0 || left === 0) f = 0.84;
    out[i * 4] = t.rgb[s] * f; out[i * 4 + 1] = t.rgb[s + 1] * f; out[i * 4 + 2] = t.rgb[s + 2] * f; out[i * 4 + 3] = 255;
  }
  return out;
}

/** A square of floor as the map names it: whether grass grows over it, and the picture underneath. Rooms from older saves can be grassy too. */
export const turf = (name: string) => { const grass = name.startsWith('grass:'); return { grass, tile: grass ? name.slice(6) : name }; };
