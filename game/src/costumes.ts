/** Figures the code can make by itself until somebody paints them: people in other colours, and a few creatures drawn by hand. */
import { SIDES } from './pictures';

type Side = (typeof SIDES)[number];
type Hsl = [hue: number, sat: number, light: number];
/** Changes one colour. Nothing back means it stays as it is. */
type Dye = (hue: number, sat: number, light: number) => Hsl | void;
type Put = (color: string, x: number, y: number, w?: number, h?: number) => void;
const skin = (h: number, s: number, l: number) => h > 8 && h < 38 && s > 0.35 && l > 0.58, brown = (h: number, s: number, l: number) => h > 12 && h < 48 && s > 0.2 && l <= 0.58 && l > 0.12, grey = (_: number, s: number, l: number) => s < 0.22 && l > 0.14, blue = (h: number, s: number, l: number) => h > 205 && h < 270 && s > 0.15 && l > 0.14;
const all = (...dyes: Dye[]): Dye => (h, s, l) => { for (const d of dyes) { const to = d(h, s, l); if (to) return to; } };
const to = (which: (h: number, s: number, l: number) => boolean, hue: number, sat: number, light = 1): Dye => (h, s, l) => which(h, s, l) ? [hue, sat, Math.min(0.95, l * light)] : undefined;
const red = (h: number, s: number, l: number) => (h > 335 || h < 12) && s > 0.3 && l > 0.14, green = (h: number, s: number, l: number) => h > 70 && h < 175 && s > 0.12 && l > 0.1, pale = (h: number, _: number, l: number) => l > 0.72 && h > 20 && h < 60;

/** Whose picture it starts from, and what changes. */
const COSTUMES: Record<string, [from: string, dye: Dye]> = {
  bandit: ['rogue', all(to(brown, 356, 0.42, 0.95), to(green, 30, 0.3, 0.9))], ranger: ['rogue', to(brown, 128, 0.28, 0.9)], spy: ['rogue', all(to(brown, 226, 0.22, 0.8), to(green, 226, 0.2, 0.7))], assassin: ['rogue', all(to(brown, 270, 0.1, 0.55), to(green, 356, 0.5, 0.8))],
  hobgoblin: ['warden', all(to(skin, 14, 0.72, 0.68), to(green, 2, 0.5, 0.95), to(grey, 30, 0.14, 0.72))], orc: ['warden', all(to(skin, 96, 0.28, 0.62), to(green, 28, 0.4, 0.9), to(grey, 30, 0.12, 0.7))], goblin: ['worker_c', all(to(skin, 92, 0.42, 0.66), to(red, 24, 0.3, 0.5), to(pale, 32, 0.35, 0.55))], guard: ['warden', to(green, 218, 0.4)],
  sorcerer: ['wizard', all(to(blue, 352, 0.48, 0.8), to((h, s, l) => s < 0.3 && l > 0.5, 260, 0.1, 0.28))], necromancer: ['wizard', all(to(blue, 270, 0.14, 0.55), to(skin, 46, 0.24, 1.08), to((h, s, l) => s < 0.3 && l > 0.5, 250, 0.08, 0.4))],
  prisoner: ['worker_c', all(to((h, s, l) => h < 24 && s > 0.45 && l < 0.58 && l > 0.14, 26, 0.34, 0.72), to(green, 40, 0.28, 2), (h, s, l) => s < 0.25 && l > 0.1 && l < 0.45 ? [40, 0.2, Math.min(0.8, l * 2.6)] : undefined)], zombie: ['worker_b', all(to(skin, 110, 0.16, 0.7), to(pale, 50, 0.14, 0.7), to(brown, 90, 0.12, 0.7))],
  commoner: ['farmer', to(blue, 34, 0.35)],
  ship_captain: ['warden', all(to(green, 352, 0.5, 0.75), to(grey, 30, 0.1, 0.55))], ship_mate: ['warden', all(to(green, 222, 0.4, 0.6), to(grey, 220, 0.1, 0.85))], boatswain: ['worker_c', all(to(green, 20, 0.35, 0.8), to(blue, 20, 0.35, 0.8))],
  sea_wizard: ['wizard', all(to(blue, 338, 0.42, 0.62), to((h, s, l) => s < 0.3 && l > 0.5, 26, 0.3, 0.4))], sailor: ['worker_d', all(to((h, s, l) => h > 38 && h < 62 && s > 0.6 && l > 0.3, 4, 0.58, 0.78), to(pale, 212, 0.24, 0.8))], sea_elf: ['rogue', all(to(skin, 196, 0.38, 0.98), to(brown, 178, 0.36, 0.85), to(green, 200, 0.4, 0.8))],
  weasel: ['giant_rat', all(to(red, 24, 0.42, 0.62), (h, s, l) => l > 0.1 && l < 0.6 ? [24, 0.5, Math.min(0.62, l * 1.75)] : undefined)],
};
/** Where the picture of a look starts from, for instance `rogue_left_2` for `bandit_left_2`. */
export const costumed = (look: string): string | undefined => Object.hasOwn(COSTUMES, look) ? COSTUMES[look][0] : undefined;
export function dye(look: string, img: ImageData): ImageData {
  const d = COSTUMES[look][1], a = img.data, known = new Map<number, [number, number, number]>();
  for (let i = 0; i < a.length; i += 4) { if (!a[i + 3]) continue; const key = a[i] << 16 | a[i + 1] << 8 | a[i + 2]; let c = known.get(key); if (!c) { const hsl = toHsl(a[i], a[i + 1], a[i + 2]), now = d(...hsl); known.set(key, c = now ? toRgb(...now) : [a[i], a[i + 1], a[i + 2]]); } a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; }
  return img;
}
export function toHsl(r: number, g: number, b: number): Hsl { r /= 255; g /= 255; b /= 255; const top = Math.max(r, g, b), low = Math.min(r, g, b), l = (top + low) / 2, d = top - low; if (!d) return [0, 0, l]; const h = top === r ? ((g - b) / d + 6) % 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]; }
export function toRgb(h: number, s: number, l: number): [number, number, number] { const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }

// ---- Creatures ----
type Beast = [w: number, h: number, draw: (put: Put, side: 'down' | 'up' | 'right') => void];
/** A fat line through some points. `skin` gives the colour for how far along it is, and whether that is its back. */
const tube = (put: Put, pts: [number, number][], thick: (k: number) => number, skin: (k: number, top: boolean) => string) => { const n = 60; for (let i = 0; i <= n; i++) { const at = i / n * (pts.length - 1), j = Math.min(pts.length - 2, Math.floor(at)), f = at - j, x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, y = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f, r = thick(i / n); put(skin(i / n, false), Math.round(x - r), Math.round(y - r), r * 2, r * 2); put(skin(i / n, true), Math.round(x - r), Math.round(y - r), r * 2, Math.max(1, r - 1)); } };
const swarm = (n: number, w: number, h: number, one: (x: number, y: number, i: number) => void) => { for (let i = 0; i < n; i++) { const a = i * 2.399963, r = Math.sqrt((i + 0.5) / n); one(Math.round(w / 2 + Math.cos(a) * r * (w / 2 - 3)), Math.round(h / 2 + Math.sin(a) * r * (h / 2 - 3)), i); } };
const BONE = '#e8dfc4', SHADE = '#b3a684', DARK = '#33232f';
const BEASTS: Record<string, Beast> = {
  skeleton: [26, 34, (put, side) => {
    const at = side === 'right', x = at ? 9 : 8; put(BONE, x, 2, 9, 7); put(SHADE, x, 8, 9, 1); put(BONE, x + (at ? 3 : 2), 9, at ? 6 : 5, 2); put('#fbf6e4', x + 1, 2, 6, 1);
    if (side === 'down') { put(DARK, x + 1, 5, 3, 2); put(DARK, x + 5, 5, 3, 2); put(DARK, x + 4, 7, 1, 1); for (const t of [3, 5]) put(DARK, x + t, 10); } else if (at) { put(DARK, x + 5, 5, 3, 2); put(DARK, x + 6, 10); } else put(SHADE, x + 2, 6, 5, 1);
    const m = at ? 12 : 12; put(SHADE, m, 11, 1, 12); const ribs = at ? 5 : 9, l = m - (ribs >> 1); for (const y of [13, 15, 17]) { put(BONE, l, y, ribs, 1); put(SHADE, l, y + 1, 1, 1); put(SHADE, l + ribs - 1, y + 1, 1, 1); } put(BONE, l, 22, ribs, 2); put(SHADE, l + 1, 24, ribs - 2, 1);
    if (at) { put(BONE, 13, 13, 2, 5); put(BONE, 14, 18, 4, 2); put(BONE, 11, 25, 2, 5); put(SHADE, 14, 25, 2, 5); put(BONE, 11, 30, 4, 2); put(SHADE, 15, 30, 3, 2); } else { put(BONE, 6, 13, 2, 6); put(BONE, 17, 13, 2, 6); put(SHADE, 5, 19, 2, 4); put(SHADE, 18, 19, 2, 3); put(BONE, 9, 25, 2, 6); put(BONE, 14, 25, 2, 6); put(SHADE, 8, 31, 3, 1); put(SHADE, 14, 31, 3, 1); }
    const s = at ? 18 : side === 'down' ? 20 : 3; put('#6a4a30', s, 19, 2, 3); put('#8f8a84', s, 8, 2, 10); put('#c5beb2', s, 8, 1, 10); put('#8a5a34', s, 12, 1, 2); put('#6a4a30', s - 1, 18, 4, 1); }],
  giant_snake: [40, 30, (put, side) => {
    const band = (k: number, top: boolean) => k * 14 % 2 < 0.7 ? (top ? '#3f5a2c' : '#2f4522') : top ? '#8fae4e' : '#6d8a3c', fat = (k: number) => Math.max(1, Math.round(4 * Math.min(1, k * 4)));
    if (side === 'right') { tube(put, [[3, 24], [10, 20], [17, 24], [25, 24], [29, 19], [27, 12], [31, 8]], fat, band); put('#8fae4e', 28, 4, 9, 7); put('#a9c768', 29, 4, 7, 2); put('#ffcf4a', 33, 6, 2, 2); put(DARK, 34, 6, 1, 2); put('#d8456a', 37, 9, 3, 1); }
    else { tube(put, [[6, 22], [13, 26], [27, 26], [33, 21], [26, 17], [13, 18], [13, 12], [20, 10]], fat, band); put('#8fae4e', 15, 3, 10, 9); put('#a9c768', 16, 3, 8, 2); if (side === 'down') { put('#ffcf4a', 16, 6, 2, 2); put('#ffcf4a', 22, 6, 2, 2); put(DARK, 17, 6, 1, 2); put(DARK, 22, 6, 1, 2); put('#d8456a', 20, 12, 1, 3); } else put('#3f5a2c', 18, 5, 4, 5); } }],
  stirge: [34, 30, (put, side) => {
    const wing = (x: number, dir: number) => { for (let i = 0; i < 11; i++) { put('#7c3a34', x + dir * i, 7 - Math.round(Math.sin(i / 3.4) * 4) + (i >> 2), 1, 9 - (i % 4)); put('#a8574a', x + dir * i, 7 - Math.round(Math.sin(i / 3.4) * 4) + (i >> 2), 1, 2); } };
    if (side === 'right') { wing(15, -1); put('#8d4238', 12, 11, 11, 7); put('#b5644f', 13, 11, 9, 2); put('#8d4238', 21, 9, 6, 6); put('#ffd23e', 24, 11, 2, 2); for (let i = 0; i < 6; i++) put('#e9d7a6', 26 + i, 14 + (i >> 1), 2, 1); put('#5f2b28', 14, 18, 1, 5); put('#5f2b28', 18, 18, 1, 5); }
    else { wing(12, -1); wing(21, 1); put('#8d4238', 12, 8, 10, 11); put('#b5644f', 13, 8, 8, 2); if (side === 'down') { put('#ffd23e', 13, 12, 3, 2); put('#ffd23e', 18, 12, 3, 2); put(DARK, 14, 12, 1, 2); put(DARK, 19, 12, 1, 2); put('#e9d7a6', 16, 15, 2, 9); put('#fff3cf', 16, 15, 1, 8); } put('#5f2b28', 12, 19, 1, 4); put('#5f2b28', 21, 19, 1, 4); } }],
  spider_swarm: [34, 24, put => swarm(15, 34, 24, (x, y, i) => { put('#241c28', x - 2, y - 1, 5, 1); put('#241c28', x - 2, y + 1, 5, 1); put(i % 3 ? '#4a3c50' : '#5c4438', x - 1, y - 1, 3, 3); put('#8a7690', x - 1, y - 1); if (i % 2) put('#e0553c', x + 1, y + 1); })],
  insect_swarm: [34, 24, put => swarm(26, 34, 24, (x, y, i) => { put(i % 3 ? '#3b2a22' : '#57402a', x, y, 2, 2); if (i % 2) put('#cfd8dccc', x - 1, y - 1, 1, 1); else put('#8c6a3c', x, y); })],
  lizardfolk: [34, 36, (put, side) => {
    const G = '#6f8f45', D = '#48622f', B = '#c9c48a', R = '#7a4f30';
    if (side === 'right') { tube(put, [[13, 24], [8, 28], [3, 27], [1, 23]], k => Math.round(5 - k * 3), (_, top) => top ? D : '#3b5226'); put(G, 16, 2, 9, 7); put(G, 24, 5, 7, 4); put(B, 24, 8, 7, 1); put(D, 15, 1, 4, 7); put('#ffd24a', 22, 4, 2, 2); put(DARK, 23, 4, 1, 2); put(G, 13, 9, 9, 15); put(B, 19, 11, 3, 12); put(D, 12, 10, 2, 13); put(R, 12, 20, 11, 5); put(G, 14, 25, 4, 7); put(D, 19, 25, 4, 7); put(G, 14, 32, 6, 2); put(D, 20, 32, 5, 2); put(G, 17, 13, 4, 7); put(G, 20, 18, 5, 3); put('#6a4a30', 25, 6, 2, 26); put('#c5beb2', 25, 1, 2, 6); return; }
    const front = side === 'down'; if (!front) tube(put, [[16, 22], [18, 28], [14, 33]], k => Math.round(6 - k * 3), (_, top) => top ? D : '#3b5226');
    put(G, 11, 3, 12, 8); put(D, 11, 2, 12, 2); put(G, 9, 11, 16, 13); put(front ? B : D, front ? 13 : 15, 12, front ? 8 : 4, 11); put(G, 5, 12, 4, 10); put(G, 25, 12, 4, 10); put(D, 5, 21, 4, 2); put(D, 25, 21, 4, 2); put(R, 9, 20, 16, 5); put(G, 10, 25, 5, 7); put(G, 19, 25, 5, 7); put(D, 9, 32, 7, 2); put(D, 18, 32, 7, 2);
    if (front) { put('#ffd24a', 12, 5, 3, 2); put('#ffd24a', 19, 5, 3, 2); put(DARK, 13, 5, 1, 2); put(DARK, 20, 5, 1, 2); put(G, 13, 8, 8, 5); put(B, 13, 12, 8, 1); put(DARK, 14, 9); put(DARK, 19, 9); } put('#6a4a30', front ? 28 : 4, 5, 2, 27); put('#c5beb2', front ? 28 : 4, 0, 2, 6); }],
  pseudodragon: [32, 22, (put, side) => {
    const C = '#b5533c', D = '#84382c', W = '#d98a5a', B = '#e6b98a';
    if (side === 'right') { tube(put, [[12, 15], [7, 17], [3, 14], [2, 8]], k => Math.max(1, Math.round(3 - k * 2)), (_, top) => top ? C : D); for (let i = 0; i < 9; i++) put(i % 3 ? W : D, 8 + i, 9 - Math.round(Math.sin(i / 2.6) * 6), 1, 5 + (i >> 1)); put(C, 11, 11, 10, 6); put(B, 13, 15, 8, 2); put(C, 19, 7, 4, 6); put(C, 20, 4, 7, 5); put(B, 24, 7, 4, 2); put(D, 19, 2, 2, 3); put('#ffe066', 24, 5, 2, 2); put(DARK, 25, 5, 1, 2); put(D, 12, 17, 2, 3); put(D, 18, 17, 2, 3); return; }
    for (const d of [-1, 1]) for (let i = 0; i < 10; i++) put(i % 3 ? W : D, d < 0 ? 12 - i : 19 + i, 9 - Math.round(Math.sin(i / 3) * 6), 1, 6 + (i >> 2)); put(C, 12, 8, 8, 10); put(C, 12, 3, 8, 6); put(D, 12, 1, 2, 3); put(D, 18, 1, 2, 3); put(D, 11, 17, 3, 3); put(D, 18, 17, 3, 3);
    if (side === 'down') { put(B, 14, 10, 4, 7); put('#ffe066', 13, 5, 2, 2); put('#ffe066', 17, 5, 2, 2); put(DARK, 14, 5, 1, 2); put(DARK, 17, 5, 1, 2); put(B, 14, 8, 4, 1); } else { put(D, 15, 4, 2, 13); tube(put, [[16, 16], [19, 19], [24, 18]], k => k < 0.6 ? 2 : 1, (_, top) => top ? C : D); } }],
  grub_swarm: [34, 22, put => swarm(22, 34, 22, (x, y, i) => { const long = i % 2; put('#c9b184', x - 1, y, long ? 4 : 2, long ? 2 : 4); put('#f0e2bd', x - 1, y, long ? 3 : 1, long ? 1 : 3); put('#7c4a34', x + (long ? 2 : -1), y, 1, 1); })],
};
/** A creature seen from one side, with a dark line around it, or nothing for one the code can't draw. */
export function beast(name: string, side: Side): HTMLCanvasElement | undefined {
  const b = Object.hasOwn(BEASTS, name) ? BEASTS[name] : undefined; if (!b) return; const [w, h, draw] = b, c = document.createElement('canvas'); c.width = w + 2; c.height = h + 2; const g = c.getContext('2d')!; if (side === 'left') { g.translate(c.width, 0); g.scale(-1, 1); }
  draw((color, x, y, pw = 1, ph = 1) => { g.fillStyle = color; g.fillRect(x + 1, y + 1, pw, ph); }, side === 'left' ? 'right' : side);
  const img = g.getImageData(0, 0, c.width, c.height), a = img.data, was = new Uint8Array(c.width * c.height).map((_, i) => a[i * 4 + 3] > 0 ? 1 : 0); was.forEach((on, i) => { if (!on && (i % c.width && was[i - 1] || (i + 1) % c.width && was[i + 1] || was[i - c.width] || was[i + c.width])) a.set([30, 18, 32, 255], i * 4); }); g.putImageData(img, 0, 0); return c;
}
/** Whether the code can make a figure for this look. */
export const made = (look: string) => Object.hasOwn(COSTUMES, look) || Object.hasOwn(BEASTS, look);
export const FIGURES = [...Object.keys(COSTUMES), ...Object.keys(BEASTS)];
