/** The pictures on the page: the game's own sheets, pictures that were drawn later, and stand-ins for those still missing. */
import atlas from '../../art/game/atlas.json';
import { texture, type Ground, type Texture } from './ground';
import { beast, costumed, dye } from './costumes';
import { sketch } from './outdoors';
import { drawn, SIDES, standing } from './pictures';

export interface Piece { sheet: string; x: number; y: number; size: [number, number]; w?: number; h?: number; ax?: number; ay?: number }
export const sprites = { ...atlas.sprites } as unknown as Record<string, Piece>;
export const sheets: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
const urls = import.meta.glob('../../art/game/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const fetchImage = (url: string, what: string) => new Promise<HTMLImageElement>((done, fail) => { const img = new Image(); img.onload = () => done(img); img.onerror = () => fail(new Error(`missing picture: ${what}`)); img.src = url; });
export const loadArt = () => Promise.all(Object.entries(urls).map(async ([path, url]) => { sheets[path.split('/').pop()!] = await fetchImage(url, path); }));
export const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; return [c, g] as const; };

/** Simpler names for the same thing: a `shaggy_brown_dog` is a `brown_dog`, and a `dog`. */
const tails = (name: string) => name.split('_').slice(1).map((_, i, l) => l.slice(i).join('_'));

// ---- Pictures that came later ----
/** Counts up whenever a picture changes, so that copies of the old one are thrown away. */
export const gallery = { version: 0 };
const TALLEST = 96, late = new Map<string, HTMLCanvasElement>(), cards = new Set<string>(), stamps = new Map<string, number>();
function hang(name: string, pic: HTMLCanvasElement, /** Drawn by somebody since, so it is better than what the game came with. */ newer = late.has(name)) { if (drawn(name) && !newer) return; sheets[`own:${name}`] = pic; sprites[name] = { sheet: `own:${name}`, x: 0, y: 0, size: [pic.width, pic.height], w: pic.width, h: pic.height, ax: Math.round(pic.width / 2), ay: pic.height }; cards.delete(name); }
const mirror = (pic: HTMLCanvasElement) => { const [c, g] = canvasOf(pic.width, pic.height); g.translate(pic.width, 0); g.scale(-1, 1); g.drawImage(pic, 0, 0); return c; };
/** One picture is enough for somebody. More sides and steps make them livelier. */
function sides(base: string) {
  const l = (d: string) => late.get(`${base}_${d}`), left = l('left'), right = l('right'), front = late.get(base) ?? l('down') ?? left ?? right ?? l('up'); if (!front) return;
  const all = { down: l('down') ?? front, up: l('up') ?? front, left: left ?? (right ? mirror(right) : front), right: right ?? (left ? mirror(left) : front) }; for (const d of SIDES) hang(`${base}_${d}`, all[d], late.has(`${base}_${d}`) || d === 'right' && !!left);
}
/** Fetches what is new in the list from the host: names of pictures, and when each was last changed. */
export function gather(list: Record<string, number> = {}) {
  for (const [name, stamp] of Object.entries(list)) if (stamps.get(name) !== stamp) { stamps.set(name, stamp); if (name.endsWith('_face')) continue;
    fetchImage(`/play/art/${name}.png?${stamp}`, name).then(img => {
      const k = Math.min(1, TALLEST / Math.max(img.width, img.height)), [c, g] = canvasOf(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))); g.drawImage(img, 0, 0, c.width, c.height);
      late.set(name, c); hang(name, c); const step = /^(.+)_left(_\d)$/.exec(name); if (step && !late.has(`${step[1]}_right${step[2]}`)) hang(`${step[1]}_right${step[2]}`, mirror(c), true); sides(name.replace(/_(down|up|left|right)(_\d)?$/, '')); gallery.version++;
    }, () => stamps.delete(name)); }
}

// ---- Walking ----
/** Steps made out of a picture of somebody standing, for everybody whose steps nobody has drawn: seen from the side the legs part, from the front one foot lifts, and animals scurry. */
const gaits = new Map<string, Piece>();
function stride(stand: string, step: 1 | 3): string {
  const name = `${stand}~${step}`, from = sprites[stand]; if (gaits.get(name) === from) return name; gaits.set(name, from);
  const w = from.w ?? 64, h = from.h ?? 64, [still, s] = canvasOf(w, h); s.drawImage(sheets[from.sheet], from.x, from.y, w, h, 0, 0, w, h); const a = s.getImageData(0, 0, w, h).data, solid = (x: number, y: number) => a[(y * w + x) * 4 + 3] > 40;
  const box = (y0: number) => { let l = w, r = 0, t = h, b = 0; for (let y = y0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); } return { l, r, t, b }; };
  const all = box(0), tall = all.b - all.t, beast = tall < 29 && all.r - all.l >= tall, cut = all.b - Math.max(4, Math.round(tall * (beast ? 0.24 : 0.2))), legs = box(cut), mid = (legs.l + legs.r) >> 1, first = step === 1, side = /_(left|right)$/.test(stand);
  const [pic, g] = canvasOf(w, h), leg = (x0: number, x1: number, dx: number, dy: number) => { if (x1 > x0) g.drawImage(still, x0, cut, x1 - x0, h - cut, x0 + dx, cut + dy, x1 - x0, h - cut); }, both = (up: (left: boolean) => [number, number]) => { leg(0, mid, ...up(true)); leg(mid, w, ...up(false)); };
  if (beast) both(left => left === first ? [side ? 1 : 0, -1] : [side ? -1 : 0, 0]);
  else if (side) { leg(0, w, first ? 2 : -2, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(16,10,22,.34)'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; leg(0, w, first ? -2 : 2, 0); }
  else both(left => [0, left === first ? -2 : 0]);
  g.drawImage(still, 0, 0, w, cut, 0, beast ? (first ? 1 : 0) : side ? 1 : 0, w, cut);
  sheets[name] = pic; sprites[name] = { ...from, sheet: name, x: 0, y: 0, w, h, ax: from.ax ?? atlas.anchor[0], ay: from.ay ?? atlas.anchor[1] }; return name;
}
/** The picture of somebody in the middle of a walk. */
export function walking(look: string, dir: string, step: number): string {
  const stand = `${look}_${dir}`, own = `${stand}_${step % 4}`; if (own in sprites && !(late.has(stand) && !late.has(own) && !(dir === 'right' && late.has(`${look}_left_${step % 4}`)))) return own; return step % 2 && stand in sprites && !cards.has(stand) ? stride(stand, step % 4 as 1 | 3) : stand;
}

/** The address of a portrait that came later. */
export const portrait = (look: string) => { const name = [look, ...tails(look)].map(n => `${n}_face`).find(n => stamps.has(n)); return name && `/play/art/${name}.png?${stamps.get(name)}`; };

// ---- Stand-ins ----
/** A paper figure on a little wooden foot, or a paper tile for a thing, with the first letter of its name. */
function card(name: string, person: boolean, flat = false, wide = 1, small = false) {
  const w = small ? 13 : person ? 20 : wide * 24, h = small ? 13 : person ? 32 : flat ? 18 : 25, [c, g] = canvasOf(w, h), box = (x: number, y: number, bw: number, bh: number, color: string) => { g.fillStyle = color; g.fillRect(x, y, bw, bh); }, INK = 'rgb(30,18,32)', bottom = person ? h - 4 : h;
  box(1, 0, w - 2, bottom, INK); box(0, 1, w, bottom - 2, INK); box(1, 1, w - 2, bottom - 2, '#b89a6a'); box(2, 2, w - 4, bottom - 4, '#e4cf9c'); box(2, 2, w - 4, 1, '#f3e4bc'); box(2, bottom - 4, w - 4, 2, '#cdb27c');
  if (person) { box(1, h - 5, w - 2, 5, INK); box(2, h - 4, w - 4, 2, '#8a5a34'); box(2, h - 2, w - 4, 1, '#5f3b24'); }
  const [l, t] = canvasOf(16, 16); t.font = `700 ${small ? 10 : 15}px Georgia, serif`; t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillText((name.match(/[a-z]/i)?.[0] ?? '?').toUpperCase(), 8, 9); const a = t.getImageData(0, 0, 16, 16), [r, gr, b] = [74, 44, 40];
  for (let i = 0; i < a.data.length; i += 4) { const on = a.data[i + 3] > 110; a.data.set([r, gr, b, on ? 255 : 0], i); } t.putImageData(a, 0, 0); g.drawImage(l, Math.round(w / 2 - 8), Math.round(bottom / 2 - 8)); return c;
}
const put = (key: string, name: string, person: boolean, flat?: boolean, wide?: number) => { hang(key, card(name.replace(/^item_/, ''), person, flat, wide, name.startsWith('item_'))); cards.add(key); };
/** Something close, such as the plain dog for a shaggy one, is better than paper. Its own picture still replaces it when it comes. */
const lent = new Map<string, string>(), lend = (key: string, from: string) => { sprites[key] = sprites[from]; cards.delete(key); lent.set(key, from); };
const waiting = (key: string) => !(key in sprites) || cards.has(key);
let tried = -1; const done = new Set<string>();
const once = (key: string) => { if (tried !== gallery.version) { tried = gallery.version; done.clear(); for (const [k, from] of lent) if (late.has(k.replace(/_(down|up|left|right)$/, '')) || late.has(k)) lent.delete(k); else sprites[k] = sprites[from]; } return !done.has(key) && !!done.add(key); };
/** Somebody in other colours, or a creature the code can draw. Real pictures take their place as soon as there are any. */
const worn = new Map<string, Piece>();
function dress(look: string): boolean {
  const from = costumed(look); for (const d of SIDES) { const own = beast(look, d); if (own) { hang(`${look}_${d}`, own); continue; } if (!from) return false;
    for (const step of ['', '_0', '_1', '_2', '_3']) { const p = sprites[`${from}_${d}${step}`], key = `${look}_${d}${step}`; if (!p || late.has(key) || worn.get(key) === p) continue; worn.set(key, p); const w = p.w ?? 64, h = p.h ?? 64, [c, g] = canvasOf(w, h); g.drawImage(sheets[p.sheet], p.x, p.y, w, h, 0, 0, w, h); g.putImageData(dye(look, g.getImageData(0, 0, w, h)), 0, 0); sheets[`own:${key}`] = c; sprites[key] = { ...p, sheet: `own:${key}`, x: 0, y: 0, w, h, ax: p.ax ?? atlas.anchor[0], ay: p.ay ?? atlas.anchor[1] }; } }
  return true;
}
/** The head of a figure, for somebody without a portrait. A creature is shown whole. */
const heads = new Map<string, string>();
export function head(look: string): string | undefined {
  const p = sprites[`${look}_down`], key = `${look}${gallery.version}`; if (!p || cards.has(`${look}_down`) || !sheets[p.sheet]) return; const had = heads.get(key); if (had) return had;
  const w = p.w ?? 64, h = p.h ?? 64, [c, g] = canvasOf(w, h); g.drawImage(sheets[p.sheet], p.x, p.y, w, h, 0, 0, w, h); const a = g.getImageData(0, 0, w, h).data; let l = w, r = 0, t = h, b = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3]) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  const tall = b - t, person = tall > 28 && r - l < tall * 1.2, side = person ? 19 : Math.max(r - l, tall) + 3, mid = person ? (p.ax ?? atlas.anchor[0]) : (l + r + 1) / 2, [out, o] = canvasOf(side, side); o.drawImage(c, Math.round(mid - side / 2), person ? t - 1 : Math.round((t + b) / 2 - side / 2), side, side, 0, 0, side, side); const url = out.toDataURL(); heads.set(key, url); return url;
}
/** Makes sure there is something to see. */
export const figure = (look: string, name = look) => {
  if (standing(look) || !once(`${look}:`)) return; if (worn.has(`${look}_down`)) { dress(look); return; } if (!waiting(`${look}_down`) || dress(look)) return; const kin = tails(look).find(n => !waiting(`${n}_down`));
  for (const d of SIDES) if (kin) lend(`${look}_${d}`, `${kin}_${d}`); else if (!(`${look}_${d}` in sprites)) put(`${look}_${d}`, name, true);
};
export const tile = (sprite: string, flat?: boolean, wide = 1) => { if (drawn(sprite) || !once(sprite) || !waiting(sprite)) return; const own = sketch(sprite); if (own) { hang(sprite, own); return; } const kin = tails(sprite).find(n => !waiting(n)); if (kin) lend(sprite, kin); else if (!(sprite in sprites)) put(sprite, sprite, false, flat, wide); };
/** Is this one still waiting for its picture? */
export const pending = (name: string) => cards.has(name);

// ---- Outdoors ----
/** What somebody painted under this name, if anybody did. */
export const painted = (name: string) => late.get(name);
const grounds = new Map<string, Texture>();
/** The texture of a kind of ground: the painted `ground_grass` and so on if there is one, which has to join up with itself on all sides, or the game's own. */
export function lay(g: Ground): Texture {
  const pic = late.get(`ground_${g}`); if (!pic || pic.width !== pic.height) return texture(g); const key = `${g}${gallery.version}`; let t = grounds.get(key);
  if (!t) { const a = pic.getContext('2d')!.getImageData(0, 0, pic.width, pic.height).data, rgb = new Uint8ClampedArray(pic.width * pic.height * 3); for (let k = 0; k < rgb.length / 3; k++) rgb.set(a.subarray(k * 4, k * 4 + 3), k * 3); grounds.clear(); grounds.set(key, t = { size: pic.width, rgb }); } return t;
}
let view: HTMLCanvasElement | undefined, trees: HTMLCanvasElement | undefined, bare: HTMLCanvasElement | undefined;
/** The edge of a forest, as deep as the eye can see. */
export function woods(): HTMLCanvasElement {
  if (trees) return trees; const W = 96, H = 48, [c, g] = canvasOf(W, H); g.fillStyle = '#9fc0c4'; g.fillRect(0, 0, W, H); g.fillStyle = '#5f8a80'; for (let x = 0; x < W; x++) { const t = Math.abs(x % 12 - 6); g.fillRect(x, 6 + t, 1, H); } g.fillStyle = '#28483c'; g.fillRect(0, 26, W, H - 26);
  const pine = sketch('pine_tree')!, birch = sketch('birch_tree')!; for (const [pic, x, y, dark] of [[pine, -4, 2, .35], [birch, 20, 4, .3], [pine, 42, 0, .35], [pine, 68, 3, .35], [pine, 8, 9, .12], [pine, 30, 11, .12], [birch, 54, 10, .1], [pine, 78, 9, .12], [pine, -18, 9, .12]] as const) { const [p, q] = canvasOf(pic.width, pic.height); q.drawImage(pic, 0, 0); q.globalCompositeOperation = 'source-atop'; q.fillStyle = `rgba(20,44,44,${dark})`; q.fillRect(0, 0, p.width, p.height); for (const wrap of [0, W]) g.drawImage(p, x + wrap, y - 8); }
  return trees = c;
}
let hull: HTMLCanvasElement | undefined, night: HTMLCanvasElement | undefined;
/** A wall of ship's planks. */
export function timber(): HTMLCanvasElement {
  if (hull) return hull; const W = 96, H = 48, [c, g] = canvasOf(W, H), dot = (color: string, x: number, y: number, w = 1, h = 1) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  for (let y = 0, n = 0; y < H; y += 8, n++) { dot('#6a4630', 0, y, W, 8); dot('#835a3c', 0, y, W, 1); dot('#3a2418', 0, y + 7, W, 1); for (let i = 0; i < 9; i++) dot(i % 2 ? '#5c3b27' : '#775138', (i * 37 + n * 23) % W, y + 2 + (i * 5) % 4, 8 + (i * 7) % 11, 1); dot('#3a2418', (n * 41 + 9) % W, y, 1, 8); }
  for (const x of [0, 48]) { dot('#3a2418', x, 0, 7, H); dot('#8f6239', x + 1, 0, 5, H); dot('#b98750', x + 1, 0, 1, H); for (let y = 4; y < H; y += 16) dot('#2b2d36', x + 3, y, 2, 2); } dot('#3a2418', 0, H - 4, W, 4); dot('#8f6239', 0, H - 3, W, 2);
  return hull = c;
}
/** The horizon at sea on a dark night. */
export function dark(): HTMLCanvasElement {
  if (night) return night; const W = 96, H = 48, [c, g] = canvasOf(W, H), dot = (color: string, x: number, y: number, w = 1, h = 1) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  ['#1b2440', '#222e4e', '#2a395c', '#33466a'].forEach((color, i) => dot(color, 0, i * 9, W, 10)); for (let i = 0; i < 16; i++) dot(i % 3 ? '#8fa0c4' : '#e6ecf8', (i * 29 + 7) % W, (i * 11) % 28); dot('#1a2c44', 0, 37, W, 11); for (let i = 0; i < 12; i++) dot('#3c5878', (i * 23) % W, 38 + (i * 5) % 9, 5 + i % 6, 1);
  return night = c;
}
/** What stands along the far side of a place under the open sky instead of a wall: a fence, and the country behind it. Four squares wide, and it repeats. */
export function country(fenced = true): HTMLCanvasElement {
  if (fenced ? view : bare) return (fenced ? view : bare)!; const W = 96, H = 48, [c, g] = canvasOf(W, H), wave = (x: number, n: number, a: number, off: number) => Math.round(Math.sin((x / W * n + off) * Math.PI * 2) * a), dot = (color: string, x: number, y: number, w = 1, h = 1) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  ['#7fb2d8', '#93c0df', '#a9cde3', '#c3dce6'].forEach((color, i) => dot(color, 0, i * 7, W, 8));
  for (const [x, y, w] of [[10, 5, 16], [14, 3, 8], [58, 10, 20], [63, 8, 10]]) { dot('#e9f1f2', x, y, w, 2); dot('#d3e2e9', x + 1, y + 2, w - 3, 1); }
  for (let x = 0; x < W; x++) { const far = 20 + wave(x, 1, 3, 0.1) + wave(x, 3, 1, 0.3), mid = 27 + wave(x, 2, 2, 0.45), near = 35 + wave(x, 1, 2, 0.7);
    dot('#6f93a0', x, far, 1, H - far); dot('#86a9b0', x, far); dot('#4f7f52', x, mid, 1, H - mid); dot('#6a9a5c', x, mid); dot('#3f6a33', x, near, 1, H - near); dot('#5c8d3f', x, near); if ((x * 37) % 11 < 2) dot('#2f5230', x, mid - 2, 2, 4); if ((x * 53) % 7 < 2) dot('#2f5226', x, near + 3 + (x * 29) % 7, 1, 2); }
  if (!fenced) return bare = c;
  for (const y of [34, 41]) { dot('#3a2418', 0, y - 1, W, 5); dot('#9a6438', 0, y, W, 3); dot('#c8925a', 0, y, W, 1); }
  for (let x = 10; x < W; x += 24) { dot('#3a2418', x - 1, 28, 6, 20); dot('#8a5a34', x, 29, 4, 19); dot('#c8925a', x, 29, 1, 19); dot('#d8a86c', x, 29, 4, 1); }
  return view = c;
}
