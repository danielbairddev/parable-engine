/** The pictures on the page: the game's own sheets, pictures that were drawn later, and stand-ins for those still missing. */
import atlas from '../../art/game/atlas.json';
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
function hang(name: string, pic: HTMLCanvasElement) { if (drawn(name)) return; sheets[`own:${name}`] = pic; sprites[name] = { sheet: `own:${name}`, x: 0, y: 0, size: [pic.width, pic.height], w: pic.width, h: pic.height, ax: Math.round(pic.width / 2), ay: pic.height }; cards.delete(name); }
const mirror = (pic: HTMLCanvasElement) => { const [c, g] = canvasOf(pic.width, pic.height); g.translate(pic.width, 0); g.scale(-1, 1); g.drawImage(pic, 0, 0); return c; };
/** One picture is enough for somebody. More sides and steps make them livelier. */
function sides(base: string) {
  const l = (d: string) => late.get(`${base}_${d}`), left = l('left'), right = l('right'), front = late.get(base) ?? l('down') ?? left ?? right ?? l('up'); if (!front) return;
  const all = { down: l('down') ?? front, up: l('up') ?? front, left: left ?? (right ? mirror(right) : front), right: right ?? (left ? mirror(left) : front) }; for (const d of SIDES) hang(`${base}_${d}`, all[d]);
}
/** Fetches what is new in the list from the host: names of pictures, and when each was last changed. */
export function gather(list: Record<string, number> = {}) {
  for (const [name, stamp] of Object.entries(list)) if (stamps.get(name) !== stamp) { stamps.set(name, stamp); if (name.endsWith('_face')) continue;
    fetchImage(`/play/art/${name}.png?${stamp}`, name).then(img => {
      const k = Math.min(1, TALLEST / Math.max(img.width, img.height)), [c, g] = canvasOf(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))); g.drawImage(img, 0, 0, c.width, c.height);
      late.set(name, c); hang(name, c); sides(name.replace(/_(down|up|left|right)(_\d)?$/, '')); gallery.version++;
    }, () => stamps.delete(name)); }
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
/** Makes sure there is something to see. */
export const figure = (look: string, name = look) => {
  if (standing(look) || !once(`${look}:`) || !waiting(`${look}_down`)) return; const kin = tails(look).find(n => !waiting(`${n}_down`));
  for (const d of SIDES) if (kin) lend(`${look}_${d}`, `${kin}_${d}`); else if (!(`${look}_${d}` in sprites)) put(`${look}_${d}`, name, true);
};
export const tile = (sprite: string, flat?: boolean, wide = 1) => { if (drawn(sprite) || !once(sprite) || !waiting(sprite)) return; const kin = tails(sprite).find(n => !waiting(n)); if (kin) lend(sprite, kin); else if (!(sprite in sprites)) put(sprite, sprite, false, flat, wide); };
/** Is this one still waiting for its picture? */
export const pending = (name: string) => cards.has(name);
