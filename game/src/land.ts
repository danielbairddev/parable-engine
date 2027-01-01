/**
 * Places under the open sky. The dungeon master names the place, its roads and its houses; the streets, trees, fields and everything else are laid
 * out here at once. The same place always comes out the same, so only its description is saved.
 */
import type { Pt } from './world';

export type Side = 'n' | 'e' | 's' | 'w';
export const SIDES_OF = ['n', 'e', 's', 'w'] as const, KINDS_OF_LAND = ['town', 'village', 'road', 'forest', 'field', 'hill'] as const;
export type LandKind = typeof KINDS_OF_LAND[number];
/** A way off the edge, and what lies beyond it. */
export interface Road { side: Side; to: string; kind: LandKind; about: string }
export interface House { id: string; name: string; about: string; /** How hard the door is to open, or 0. */ lock?: number }
/** The building the party came out of. It stands here in its own size, and its door leads back in. */
export interface Hall { name: string; w: number; h: number; face: Side; /** How far along its wall the door is. */ off: number }
export interface Land { kind: LandKind; roads: Road[]; houses: House[]; hall?: Hall; /** What the layout is drawn from, if not from its id. A place out of the library looks the same everywhere. */ seed?: string }
/** One thing standing in a place. */
export interface Bit { item: string; x: number; y: number; wide?: number; flat?: boolean; lit?: boolean }
export type Style = 'timber' | 'stone' | 'barn';
/** A whole building: walls around a floor as large as it looks from outside, with its door on any side. */
export interface Home extends House { x: number; y: number; w: number; h: number; face: Side; /** The square outside the door, and the one inside. */ step: Pt; mouth: Pt; style: Style; look: number; /** Which way the top of its roof runs. */ ridge: 'x' | 'y'; lock: number; hall?: boolean; /** Somebody gave it a name. */ known?: boolean }
export interface Plan { floors: string[]; bits: Bit[]; homes: Home[]; /** The squares where each road leaves. */ ends: Partial<Record<Side, Pt[]>>; /** A good place to stand for somebody who just arrived. */ middle: Pt }

/** Smallest, usual and largest size. Everything is to scale: a square is five feet, so a town needs room. */
export const SIZES: Record<LandKind, { w: [number, number, number]; h: [number, number, number] }> = {
  town: { w: [44, 54, 54], h: [37, 38, 46] }, village: { w: [36, 48, 54], h: [26, 30, 42] }, road: { w: [30, 46, 54], h: [15, 17, 30] },
  forest: { w: [30, 42, 54], h: [18, 24, 36] }, field: { w: [30, 44, 54], h: [18, 24, 36] }, hill: { w: [30, 42, 54], h: [18, 24, 36] },
};
export const across = (s: Side): Side => ({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[s];
/** Guesses what kind of place a name stands for. */
export const kindFor = (text: string): LandKind | null => /\b(town|city|street|market|square|harbou?r|port|quay|docks)\b/i.test(text) ? 'town' : /\b(village|hamlet|farms?|mill)\b/i.test(text) ? 'village' : /\b(forest|woods?|grove|jungle|swamp|marsh)\b/i.test(text) ? 'forest' : /\b(hills?|hilltop|moors?|cliffs?|mountains?|ridge|yard|barrow)\b/i.test(text) ? 'hill'
  : /\b(fields?|meadows?|farmland|pasture|plains?|valley|orchard|garden|graveyard|camp|outside|outdoors)\b/i.test(text) ? 'field' : /\b(road|track|path|trail|lane|highway|crossroads|bridge)\b/i.test(text) ? 'road' : null;

const dice = (seed: string) => { let n = 2166136261; for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return () => { n = Math.imul(n ^ (n >>> 15), 2246822519) ^ Math.imul(n ^ (n >>> 13), 3266489917); n ^= n >>> 16; return (n >>> 0) / 4294967296; }; };
const SHUT = [['A narrow house', 'The shutters are closed. Somebody is cooking onions.'], ['A family house', 'Small boots stand in a row by the door, sorted by size.'], ['A quiet house', 'A curtain moves.'], ['An old house', 'The door has been painted so often that it is mostly paint.'], ['A tidy house', 'The step was scrubbed this morning, and you are standing on it.'], ['A crooked house', 'It leans like a friend after a long evening.'], ['A weaver\'s house', 'Wool in every colour hangs over every chair.'], ['A cooper\'s house', 'Half a barrel serves as a flowerpot.']];
const styleOf = (name: string): Style => /\b(barn|stable|shed|byre|granary)\b/i.test(name) ? 'barn' : /\b(temple|chapel|church|shrine|tower|keep|guard|hall|bank|prison|jail|watch|castle|smithy|forge)\b/i.test(name) ? 'stone' : 'timber';
const large = (name: string) => /\b(inn|tavern|temple|hall|church|keep|barn|guild|market|stable)\b/i.test(name);
/** What covers the ground inside. */
export const floorOf = (h: Home) => h.style === 'barn' ? 'dirt' : h.style === 'stone' ? 'stone' : 'boards';

/** Puts the usual things into a building, by what it is. Large ones stand along the walls or in the middle, so there is always a way around. */
export function furnish(h: Home): Bit[] {
  const rnd = dice(`${h.x},${h.y}:${h.look}:${h.name}`), is = (r: RegExp) => r.test(h.name), l: Bit[] = [], taken = new Set<string>(), put = (item: string, x: number, y: number, more: Partial<Bit> = {}) => { const wide = more.wide ?? 1; for (let i = 0; i < wide; i++) if (taken.has(`${x + i},${y}`)) return false; for (let i = 0; i < wide; i++) taken.add(`${x + i},${y}`); l.push({ item, x: h.x + x, y: h.y + y, ...more }); return true; };
  const door = { x: h.mouth.x - h.x, y: h.mouth.y - h.y }, back = Array.from({ length: h.w }, (_, x) => ({ x, y: 0 })), rest = [...Array.from({ length: h.h - 1 }, (_, y) => [{ x: 0, y: y + 1 }, { x: h.w - 1, y: y + 1 }]).flat(), ...Array.from({ length: h.w - 2 }, (_, x) => ({ x: x + 1, y: h.h - 1 }))], ok = (p: Pt) => Math.abs(p.x - door.x) + Math.abs(p.y - door.y) > 1 && !taken.has(`${p.x},${p.y}`);
  const against = (...items: string[]) => { for (const item of items) { const s = back.filter(ok), p = s[Math.floor(rnd() * s.length)]; if (p) put(item, p.x, p.y, /^(fireplace|forge|oven)$/.test(item) ? { lit: true } : {}); } }, along = (...items: string[]) => { for (const item of items) { const s = rest.filter(ok), p = s[Math.floor(rnd() * s.length)]; if (p) put(item, p.x, p.y); } };
  const tables = (item: string, seats: string) => { for (let y = 2; y < h.h - 2; y += 2) for (let x = 2; x + 1 < h.w - 2; x += 3) if (put(item, x, y, { wide: 2 })) { if (rnd() < 0.8) put(seats, x - 1, y); if (rnd() < 0.8) put(seats, x + 2, y); } }, mid = Math.floor(h.w / 2);
  if (is(/\b(inn|tavern|alehouse|pub|taproom)\b/i)) { put('kegs', 1, 0); put('barrel', 2, 0); for (let x = 1; x < 4; x++) put('counter', x, 2); against('fireplace'); for (let y = 2; y < h.h - 2; y += 2) for (let x = 5; x + 1 < h.w - 1; x += 3) { put('table', x, y, { wide: 2 }); put('stool', x - 1, y); } along('barrel', 'crate', 'bucket'); }
  else if (is(/\b(smith|smithy|forge|armou?rer|weapons?)\b/i)) { put('forge', mid, 0, { lit: true }); put('anvil', mid, 2); against('weapon_rack', 'weapon_rack'); along('barrel', 'crate', 'bucket', 'crates', 'wood_pile'); }
  else if (is(/\b(temple|chapel|church|shrine)\b/i)) { put('altar', mid, 0); put('brazier', mid - 2, 0); put('brazier', mid + 2, 0); for (let y = 3; y < h.h - 1; y += 2) for (const x of [mid - 3, mid + 1]) if (x > 0 && x + 1 < h.w - 1) put('bench', x, y, { wide: 2 }); put('rug', mid, 2, { flat: true }); }
  else if (is(/\b(shop|store|trader|goods|apothecary|herbalist|market|baker|bakery|butcher|tailor)\b/i)) { for (let x = 2; x < h.w - 2; x++) put('counter', x, 2); if (is(/baker/i)) put('oven', 1, 0, { lit: true }); against('shelf', 'shelf', 'shelf'); along('crates', 'sacks', 'barrel', 'chest', 'sacks'); }
  else if (is(/\b(hall|office|guild|bank|court|library|school)\b/i)) { put('bookcase', 1, 0); put('bookcase', 2, 0); put('bookcase', h.w - 2, 0); tables('table', 'chair'); put('desk', mid, 0); along('chest', 'crate'); }
  else if (is(/\b(guard|watch|barracks|prison|jail|keep)\b/i)) { against('weapon_rack', 'weapon_rack', 'fireplace'); tables('table', 'stool'); along('bed', 'bed', 'chest', 'barrel'); }
  else if (h.style === 'barn') { against('hay_bale', 'hay_bale', 'hay_bale'); along('sacks', 'sacks', 'barrel', 'crate', 'wood_pile', 'bucket'); for (let i = 0; i < 5; i++) put('straw', 1 + Math.floor(rnd() * (h.w - 2)), 1 + Math.floor(rnd() * (h.h - 2))); if (is(/cart/i)) put('cart', 3, 2, { wide: 2 }); }
  else { against('fireplace', 'bed', rnd() < 0.5 ? 'bed' : 'shelf', 'shelf'); tables('table', rnd() < 0.5 ? 'stool' : 'chair'); along('chest', rnd() < 0.5 ? 'barrel' : 'crate', rnd() < 0.5 ? 'sacks' : 'pot', 'bucket'); if (rnd() < 0.3) along('bookcase'); }
  // Every free square can be reached from the door. Whatever closes one off goes out again.
  for (;;) {
    const solid = new Map<string, Bit>(); for (const b of l) if (!b.flat && !PASSABLE.has(b.item)) for (let i = 0; i < (b.wide ?? 1); i++) solid.set(`${b.x + i},${b.y}`, b); const seen = new Set([`${h.mouth.x},${h.mouth.y}`]), todo = [h.mouth], round = (p: Pt) => [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([x, y]) => ({ x: p.x + x, y: p.y + y })).filter(q => q.x >= h.x && q.y >= h.y && q.x < h.x + h.w && q.y < h.y + h.h);
    while (todo.length) for (const q of round(todo.pop()!)) { const k = `${q.x},${q.y}`; if (!seen.has(k) && !solid.has(k)) { seen.add(k); todo.push(q); } }
    let out: Bit | undefined; for (let y = h.y; y < h.y + h.h && !out; y++) for (let x = h.x; x < h.x + h.w && !out; x++) if (!seen.has(`${x},${y}`) && !solid.has(`${x},${y}`)) out = round({ x, y }).map(q => solid.get(`${q.x},${q.y}`)).find(b => b && !/^(counter|altar|forge|anvil)$/.test(b.item)) ?? round({ x, y }).map(q => solid.get(`${q.x},${q.y}`)).find(b => b); if (!out) return l; l.splice(l.indexOf(out), 1);
  }
}
const PASSABLE = new Set(['stool', 'chair', 'pot', 'bucket', 'sack', 'straw', 'rubble', 'scrap', 'rug']);

export function plan(id: string, w: number, h: number, land: Land): Plan {
  const rnd = dice(`${land.seed ?? id}:${w}x${h}`), { kind, hall } = land, built = kind === 'town' || kind === 'village', at = (x: number, y: number) => y * w + x, inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const way = new Uint8Array(w * h), full = new Uint8Array(w * h), bits: Bit[] = [], homes: Home[] = [], ends: Plan['ends'] = {};
  const broad = kind === 'town' ? 4 : 3, above = hall?.face === 's' ? hall.h + 2 : 0, below = hall && hall.face !== 's' ? hall.h + 2 : 0, cx = Math.floor(w / 2), street = built ? Math.max(8, above) : Math.max(above, land.houses.length ? 8 : 4, hall ? 0 : Math.min(h - 7, Math.floor(h / 2) - 1)), lane = street + broad + Math.max(13, below + 2), middle = { x: cx, y: street + 1 };
  const walk = (x: number, y: number) => { if (inside(x, y) && full[at(x, y)] !== 2) way[at(x, y)] = 1; }, strip = (x0: number, x1: number, y0: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) walk(x, y); };
  const has = (s: Side) => land.roads.some(r => r.side === s);

  // ---- The roads ----
  if (built) { strip(has('w') ? 0 : 2, has('e') ? w - 1 : w - 3, street, street + broad - 1); strip(cx, cx + 1, has('n') ? 0 : street, has('s') ? h - 1 : kind === 'town' ? lane : street + broad + 8); if (kind === 'town') { strip(1, w - 2, lane, lane + 1); strip(1, 2, street, lane); strip(w - 3, w - 2, street, lane); } }
  else {
    // A road wanders a little on its way, but it always arrives.
    const wander = (from: number, to: number, fixed: number, put: (along: number, off: number) => void) => { let off = 0; for (let i = from; i !== to; i += Math.sign(to - from)) { const left = Math.abs(to - i), out = Math.abs(i - from); if (rnd() < 0.3 && left > 4 && out > 3) off = Math.max(-1, Math.min(2, off + (rnd() < 0.5 ? -1 : 1))); else if (left <= 4 && off) off -= Math.sign(off); put(i, fixed + off); } };
    const side = (x: number, y: number) => strip(x, x, y - 1, y + 1), down = (y: number, x: number) => strip(x - 1, x + 1, y, y), out = below ? Math.min(w - 4, cx + Math.ceil(hall!.w / 2) + 5) : cx;
    strip(cx - 1, cx + 1, street, street + 2);
    if (has('w')) wander(0, cx, street + 1, side); if (has('e')) wander(w - 1, cx, street + 1, side); if (has('n')) wander(0, street + 1, cx, down); if (has('s')) { wander(h - 1, street + 1, out, down); if (out !== cx) strip(cx, out + 1, street, street + 2); }
  }
  const edge = (s: Side) => { const l: Pt[] = []; for (let i = 0; i < (s === 'n' || s === 's' ? w : h); i++) { const p = s === 'n' ? { x: i, y: 0 } : s === 's' ? { x: i, y: h - 1 } : s === 'w' ? { x: 0, y: i } : { x: w - 1, y: i }; if (way[at(p.x, p.y)]) l.push(p); } return l; };
  for (const r of land.roads) ends[r.side] = edge(r.side);

  // ---- The houses ----
  type Spot = { x: number; y: number; w: number; h: number; face: Side; off: number };
  const doorway = (s: Spot) => { const mouth = s.face === 's' ? { x: s.x + s.off, y: s.y + s.h - 1 } : s.face === 'n' ? { x: s.x + s.off, y: s.y } : s.face === 'e' ? { x: s.x + s.w - 1, y: s.y + s.off } : { x: s.x, y: s.y + s.off }, [dx, dy] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[s.face]; return { mouth, step: { x: mouth.x + dx, y: mouth.y + dy } }; };
  /** The shortest way from a doorstep to a road, around everything else. */
  const path = (from: Pt, s: Spot): Pt[] | null => { const seen = new Map<number, number>([[at(from.x, from.y), -1]]), todo = [from]; for (let i = 0; i < todo.length && i < 900; i++) { const p = todo[i]; if (way[at(p.x, p.y)]) { const l: Pt[] = []; for (let k = at(p.x, p.y); k >= 0; k = seen.get(k)!) l.push({ x: k % w, y: Math.floor(k / w) }); return l; } for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const x = p.x + dx, y = p.y + dy; if (!inside(x, y) || full[at(x, y)] === 2 || seen.has(at(x, y)) || (x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)) continue; seen.set(at(x, y), at(p.x, p.y)); todo.push({ x, y }); } } return null; };
  const raise = (s: Spot, house: House, more: Partial<Home> = {}) => {
    if (s.x < 1 || s.y < 1 || s.x + s.w > w - 1 || s.y + s.h > h - 1) return false; for (let y = s.y - 1; y <= s.y + s.h; y++) for (let x = s.x - 1; x <= s.x + s.w; x++) if (full[at(x, y)] || (way[at(x, y)] && x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)) return false;
    const d = doorway(s); if (!inside(d.step.x, d.step.y)) return false; const l = path(d.step, s); if (!l) return false; for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) full[at(x, y)] = 2; for (const p of l) walk(p.x, p.y);
    const style = styleOf(house.name); homes.push({ ...house, lock: house.lock ?? 0, x: s.x, y: s.y, w: s.w, h: s.h, face: s.face, ...d, style, look: Math.floor(rnd() * 4), ridge: s.face === 'e' || s.face === 'w' || s.h > s.w ? rnd() < 0.7 ? 'y' : 'x' : rnd() < 0.25 && s.w < 9 ? 'y' : 'x', ...more }); return true;
  };
  if (hall) { const { face, off } = hall, y = face === 's' ? street - 1 - hall.h : face === 'n' ? street + broad + 1 : street + broad + 1, x = face === 's' || face === 'n' ? cx - (built ? hall.w + 3 : off) : face === 'e' ? cx - 2 - hall.w : cx + 4; for (const [dx, dy] of [[0, 0], [0, 1], [0, 2], [3, 1], [-3, 1], [0, 3], [6, 2], [-6, 2]]) if (raise({ x: Math.max(1, Math.min(w - 1 - hall.w, x + dx)), y: face === 's' ? y - dy : y + dy, w: hall.w, h: hall.h, face, off }, { id: `${id}_hall`, name: hall.name, about: 'The way back in.' }, { hall: true, style: 'stone', look: 0, ridge: 'x', known: true })) break; }
  // Houses stand around the streets and look at them, whichever way that is.
  const size = (name: string, turn: boolean) => { const big = large(name), a = (big ? 9 : 7) + Math.floor(rnd() * 2), b = (big ? 6 : 5) + (rnd() < 0.3 ? 1 : 0); return turn ? { w: Math.min(a, 7), h: big ? 8 : 7 } : { w: a, h: Math.min(b, street - 2) }; };
  const spots: { x: number; y: number; face: Side }[] = [];
  for (let x = 1; x < w - 6; x++) { spots.push({ x, y: street - 1, face: 's' }, { x, y: street + broad + 1, face: 'n' }); if (kind === 'town') spots.push({ x, y: lane - 1, face: 's' }, { x, y: lane + 3, face: 'n' }); }
  for (let y = street + broad + 1; y < h - 6; y++) { spots.push({ x: cx - 1, y, face: 'e' }, { x: cx + 3, y, face: 'w' }); if (kind === 'town') spots.push({ x: 4, y, face: 'w' }, { x: w - 4, y, face: 'e' }); }
  const far = (p: { x: number; y: number }, wide: number) => Math.abs(p.x + wide / 2 - cx) + Math.abs(p.y - street - 2) * 0.8, stand = (p: typeof spots[number], s: { w: number; h: number }): Spot => ({ ...s, face: p.face, x: p.face === 'e' ? p.x - s.w : p.x, y: p.face === 's' ? p.y - s.h : p.y, off: p.face === 's' || p.face === 'n' ? 1 + Math.floor(rnd() * (s.w - 2)) : 1 + Math.floor(rnd() * (s.h - 2)) });
  const settle = (house: House, more: Partial<Home>, share: number) => { const upright = size(house.name, false), turned = size(house.name, true), list = spots.map(p => ({ p, s: p.face === 'e' || p.face === 'w' ? turned : upright, cost: far(p, 7) + rnd() * share })).sort((a, b) => a.cost - b.cost); return list.some(({ p, s }) => raise(stand(p, s), house, more)); };
  // Those with a name get the places next to the crossroads. The rest fill up the streets.
  for (const house of land.houses) settle(house, { known: true }, 8);
  if (built) { let n = Math.floor(rnd() * SHUT.length); const most = kind === 'town' ? 18 : 7; for (let k = 0; homes.length < most && k < most; k++) { const [name, about] = SHUT[(n + k) % SHUT.length]; if (!settle({ id: `${id}_h${k}`, name, about, lock: rnd() < 0.5 ? 10 + Math.floor(rnd() * 6) : 0 }, {}, 30)) break; } }

  // ---- What stands around ----
  const clear = (x: number, y: number) => { if (!inside(x, y) || full[at(x, y)] || way[at(x, y)]) return false; for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) if (inside(i, j) && full[at(i, j)] === 2) return false; return true; };
  /** Nothing solid ever touches anything else solid, not even by a corner, so there is always a way around. */
  const set = (item: string, x: number, y: number, more: Partial<Bit> = {}, street = false) => { const wide = more.wide ?? 1; for (let i = 0; i < wide; i++) { const was = way[at(x + i, y)]; if (street) way[at(x + i, y)] = 0; const ok = clear(x + i, y); way[at(x + i, y)] = was; if (!ok) return false; } for (let i = 0; i < wide; i++) full[at(x + i, y)] = 2; bits.push({ item, x, y, ...more }); return true; };
  if (built) {
    const plaza = street + broad - 2; set('well', cx + 4, plaza, {}, true); set('signpost', cx - 2, plaza, {}, true);
    if (kind === 'town') { for (const [x, item] of [[cx - 9, 'market_stall'], [cx - 5, 'flower_stall'], [cx + 8, 'fruit_stall'], [cx + 12, 'fish_stall']] as const) set(item, x, plaza, { wide: 2 }, true); for (let x = 5; x < w - 4; x += 8) set('street_lamp', x, street + broad); for (let x = 9; x < w - 4; x += 11) set('street_lamp', x, lane - 1); }
    else { set('hay_bale', cx + 8, plaza + 2); set('hay_bale', cx - 9, plaza + 2); set('cart', cx - 14, plaza + 2, { wide: 2 }); }
  } else if (land.roads.length) set('signpost', cx + 3, street - 1) || set('signpost', cx + 4, street + 4);
  const green = { town: ['oak_tree', 'bush', 'barrel', 'crates', 'bush'], village: ['oak_tree', 'bush', 'hay_bale', 'wood_pile', 'apple_tree'], road: ['oak_tree', 'bush', 'mossy_rock', 'birch_tree', 'tree_stump'], forest: ['pine_tree', 'oak_tree', 'pine_tree', 'birch_tree', 'bush', 'tree_stump', 'mossy_rock'], field: ['hay_bale', 'bush', 'apple_tree', 'oak_tree'], hill: ['mossy_rock', 'bush', 'pine_tree', 'oak_tree'] }[kind], thick = { town: 0.1, village: 0.07, road: 0.13, forest: 0.62, field: 0.05, hill: 0.07 }[kind];
  // The far side, and the near one, grow thicker: that frames the place.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const rim = !built && (y < 2 || y > h - 3 || x < 2 || x > w - 3); if (rnd() < thick * (rim ? 2.4 : 1)) set(green[Math.floor(rnd() * green.length)], x, y); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!way[at(x, y)] && !full[at(x, y)] && rnd() < (kind === 'town' ? 0.06 : 0.11)) bits.push({ item: rnd() < 0.5 ? 'flowers' : 'tall_grass', x, y, flat: true });

  // ---- The ground ----
  const paved = kind === 'town', floors = Array.from({ length: w * h }, (_, i) => { const x = i % w, y = Math.floor(i / w), step = `tile_dirt_${(x * 3 + y) % 4}`; if (way[i]) return paved && y <= lane + 1 ? 'paved' : step; return (kind === 'field' ? y > street + 4 : kind === 'village' && y > street + broad + 10) && y < h - 2 && Math.abs(x - cx) > 3 ? 'crops' : `grass:${step}`; });
  return { floors, bits, homes, ends, middle };
}
/** What stands along the far side, behind the last row of squares. */
export const horizon = (k: LandKind) => k === 'forest' ? 'woods' : 'open';

/** A name in the middle of a sentence: the river road, not The river road. */
export const amid = (name: string) => name.replace(/^(The|An?) /, w => w.toLowerCase());
