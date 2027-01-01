/**
 * Lets the dungeon master change the map while the game runs: rooms, doors, walls, furniture, and things to look at and use.
 * Every change is kept as data and replayed over a clean copy of the campaign's map, so it can be saved, taken back, and thrown out if it
 * would break something. A change only stays if nobody is walled in, nothing is standing in it, and everything in the story can still be reached.
 */
import { abilities, skills, type Board, type Edge, type Tile } from '../../rules-engine/src/index';
import type { Game, Thing } from './game';
import type { GameMap, LandMark, Light, Prop } from './place';
import { good, lying } from './goods';
import { pack, pick, stuff, unpack, type Form, type Layout } from './library';
import { amid, across, floorOf, furnish, horizon, kindFor, KINDS_OF_LAND, plan, SIDES_OF, SIZES, type Hall, type Home, type House, type Land, type Bit, type Plan, type Road, type Side } from './land';
import { CARGO, carry, footing, kindOf, stamp, wreck, type Item, type Loose } from './objects';
import { drawn, slug, type Wanted } from './pictures';
import { readDeeds, type Deed } from './powers';
import { centre, dist, square, type Pt } from './world';

interface Kind { sprite: string; solid?: boolean; wide?: number; flat?: boolean; wall?: number; light?: Omit<Light, 'x' | 'y' | 'flame'>; seat?: boolean }
const wallItem = (i: string) => ITEMS[i]?.wall !== undefined;
const FIRE: Light['color'] = [1, 0.72, 0.4], big = (sprite: string, wide = 1): Kind => ({ sprite, solid: true, wide }), low = (sprite: string): Kind => ({ sprite, flat: true });
/** Everything the art has that can stand, lie or hang somewhere. */
export const ITEMS: Record<string, Kind> = {
  barrel: big('barrel'), crate: big('crate'), crates: big('crates'), sacks: big('sacks'), kegs: big('kegs'), shelf: big('shelf_junk'), bookcase: big('bookcase_0'), table: big('table', 2), bench: big('bench', 2), counter: big('counter_1'),
  desk: big('desk_papers'), chest: big('chest_closed'), open_chest: big('chest_open'), well: big('well'), weapon_rack: big('weapon_rack'), rubble_heap: big('rubble_big'), wood_pile: big('wood_pile'), brazier: { sprite: 'brazier', solid: true, light: { radius: 6, color: FIRE } },
  stool: { sprite: 'stool', seat: true }, chair: { sprite: 'chair' }, pot: { sprite: 'pot' }, bucket: { sprite: 'bucket' }, sack: { sprite: 'sack' }, straw: { sprite: 'straw' }, rubble: { sprite: 'rubble_0' }, scrap: { sprite: 'scrap' },
  rug: low('rug'), blood: low('blood'), ash: low('ash'), scorch: low('scorch_0'), cobweb: low('cobweb'), bottle: low('bottle_blue'), broken_glass: low('glass'), hammer: low('hammer'), pick: low('pick'), dust: low('dust'),
  torch: { sprite: 'torch', wall: 0.5, light: { radius: 7, color: FIRE } }, banner: { sprite: 'banner', wall: 0.2 }, window: { sprite: 'window', wall: 0.6 }, chains: { sprite: 'chains', wall: 0.4 }, slate: { sprite: 'slate', wall: 0.55 }, bottles: { sprite: 'bottles', wall: 0.55 }, door: { sprite: 'door_front_closed', wall: 0.02 }, barn: { sprite: 'barn', wall: 0.02 },
  bed: big('bed'), anvil: big('anvil'), altar: big('altar'),
  oak_tree: big('oak_tree'), pine_tree: big('pine_tree'), birch_tree: big('birch_tree'), apple_tree: big('apple_tree'), bush: big('bush'), hedge: big('hedge'), mossy_rock: big('mossy_rock'), tree_stump: big('tree_stump'), signpost: big('signpost'), street_lamp: big('street_lamp'), hay_bale: big('hay_bale'), fence: big('fence'), cart: big('cart', 2), market_stall: big('market_stall', 2), fruit_stall: big('fruit_stall', 2), fish_stall: big('fish_stall', 2), flower_stall: big('flower_stall', 2), flowers: low('flowers'), tall_grass: low('tall_grass'),
};
export const FLOORS = ['boards', 'stone', 'tower', 'dirt', 'grass'] as const, LIGHTS = ['bright', 'dim', 'dark'] as const, MAKES = ['place', 'land', 'house', 'room', 'thing', 'prop', 'clear', 'edge', 'remove', 'person'] as const;
/** What a check can test. */ export const TESTS = [...abilities, ...Object.keys(skills)];
export type Dir = 'n' | 'e' | 's' | 'w';
interface Option { label: string; stat: string; dc: number; need: string; win: string; lose: string; then: Deed[]; or: Deed[] }
/** An item that was made up: what it is like, and how it stands. */
interface Own { like: NonNullable<Prop['like']>; flat?: boolean; wide?: number; /** A fire burns in it. */ lit?: boolean }
/** How an item stands. Anything can be named. What the art doesn't have gets a stand-in. */
const shape = (item: string, own?: Own): Kind => ITEMS[item] ?? { sprite: item, ...(own?.flat ? { flat: true } : { solid: true, wide: own?.wide ?? 1 }), ...(own?.lit ? { light: { radius: 6, color: FIRE } } : {}) };
const COLD = /\b(cold|unlit|dead|empty)\b/i, HOT = /fire_?place|hearth|camp_?fire|bonfire|furnace|forge$/, STONE = /fire_?place|hearth|oven|statue|altar|fountain|pillar|column|tomb|gravestone/, IRON = /armou?r|cauldron|cage|anvil|furnace|safe$|gong/;
const own = (d: Record<string, unknown>): Own => ({ like: { ...(word(d.label, 40) ? { name: word(d.label, 40) } : {}), of: one(d.of, ['wood', 'metal', 'stone', 'glass', 'clay', 'cloth', 'straw'] as const, STONE.test(slug(d.item)) ? 'stone' : IRON.test(slug(d.item)) ? 'metal' : 'wood'), size: one(d.size, ['tiny', 'small', 'medium', 'large'] as const, 'medium'), about: word(d.about, 160) || 'Nothing special about it.', ...(d.opens === true || d.opens === 'lid' || d.opens === 'shelf' || goods(d.inside) ? { opens: d.opens === 'shelf' ? 'shelf' as const : 'lid' as const } : {}) }, ...(d.flat === true ? { flat: true } : {}), ...(d.lit === true || (d.lit !== false && HOT.test(slug(d.item)) && !COLD.test(word(d.about, 160))) ? { lit: true } : {}), wide: whole(d.wide, 1, 3, 1) });
/** What the art has stays what it is, under the name and the description it was given here. */
const renamed = (d: Record<string, unknown>): { own?: Own } => { const label = word(d.label, 40), about = word(d.about, 160), k = kindOf(ITEMS[slug(d.item)].sprite ?? slug(d.item)); return label || about ? { own: { like: { of: k.of, size: k.size, name: label || k.name, about: about || k.about } } } : {}; };
type Work = { make: 'room'; id: string; name: string; about: string; x: number; y: number; w: number; h: number; way: 'door' | 'gap' | 'passage'; key?: string; gate: Pt; mouth: Pt; floor: typeof FLOORS[number]; light: typeof LIGHTS[number]; enter: Deed[]; lock: number; level: string; /** Under the open sky, and laid out by itself. */ land?: Land; /** The road or the house that leads here. */ by?: string; /** The story has its own way in. */ quiet?: boolean; /** One of the houses of a place. */ house?: true }
  | { make: 'house'; id: string; name: string; about: string; lock: number }
  | { make: 'prop'; item: string; x: number; y: number; id?: string; own?: Own; in?: string[]; /** The square that was asked for. */ ask?: Pt } | { make: 'clear'; x: number; y: number } | { make: 'edge'; key: string; as: 'wall' | 'gap' | 'door'; /** Filled in by hand, and can be opened again. */ sealed?: true }
  | { make: 'thing'; id: string; label: string; about: string; at: Pt; text: string; options: Option[] } | { make: 'gone'; id: string; /** Its furniture goes too. */ whole?: boolean; /** One object, by its key. */ key?: string; sealed?: true };

/** What plain country is called when nobody gave it a name. */
const ROADS = ['The open road', 'The long lane', 'The old post road', 'The ridge way', 'The salt road', 'The drovers\' track', 'The pilgrims\' way', 'The sunken lane', 'The low road', 'The high road', 'The milestone road', 'The windy mile'], WOODS = ['The woods', 'The birch wood', 'The deep wood', 'The fern hollow', 'The crooked pines', 'The rookery', 'The foxglove wood', 'The old oaks', 'The mossy dell', 'The whispering wood', 'The charcoal wood', 'The hazel copse'];
const LONGEST = 1100, MOST = 80;
const word = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '', whole = (v: unknown, lo: number, hi: number, or: number) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v as number))) : or;
/** What somebody put in it: a list, or words with commas. */
const goods = (v: unknown): string[] | undefined => { const l = typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v : undefined; return l?.map(t => word(t, 60)).filter(Boolean).slice(0, 20); };
const name = (v: unknown) => word(v, 30).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), one = <T extends string>(v: unknown, l: readonly T[], or: T) => l.includes(v as T) ? v as T : or;
const ground = (floor: string, x: number, y: number) => floor === 'boards' ? `tile_boards_${(x + y) % 3}` : floor === 'tower' ? `tile_tower_${(x * 7 + y * 3) % 3}` : floor === 'stone' ? (x * 7 + y * 5) % 6 ? 'floor' : 'floor_cracked' : `${floor === 'grass' ? 'grass:' : ''}tile_dirt_${(x * 3 + y) % 4}`;
export const beyond = (p: Pt, d: Dir): Pt => ({ x: p.x + (d === 'e' ? 1 : d === 'w' ? -1 : 0), y: p.y + (d === 's' ? 1 : d === 'n' ? -1 : 0) });
export const between = (p: Pt, d: Dir) => d === 'n' ? `h:${p.x},${p.y}` : d === 's' ? `h:${p.x},${p.y + 1}` : d === 'w' ? `v:${p.x},${p.y}` : `v:${p.x + 1},${p.y}`;


/** What sets the map version of one opened game apart from the next. */
export const GAMES = 1e6;
export class Builder {
  /** Goes up whenever the map changes, so the page knows to draw it again. */
  version = 0; /** Campaign tools can opt into continuity checks. */ force = false; /** What the last change came to, in words for the dungeon master. */ said = ''; /** Report something the heroes reached that nobody has worked out yet. */ write: (what: string) => void = () => {};
  private readonly clean: Omit<GameMap, 'wall'>; private readonly things: Thing[]; private readonly board: () => Board; private made = new Map<string, Extract<Work, { make: 'room' }>>();
  constructor(private game: Game) {
    // Empty columns on the right, so there is somewhere to build to the east. The width never changes after this, because saves count squares by it.
    // Places outdoors need the width too.
    const M = game.story.map, SPARE = Math.max(14, SIZES.town.w[2] + 4 - M.w), wide = M.w + SPARE, spread = <T,>(l: T[], or: T) => Array.from({ length: M.h }, (_, y) => [...l.slice(y * M.w, (y + 1) * M.w), ...Array<T>(SPARE).fill(or)]).flat(), tiles = { ...M.board.tiles };
    for (let y = 0; y < M.h; y++) for (let x = M.w; x < wide; x++) tiles[`${x},${y}`] = { wall: true }; M.rooms = spread(M.rooms, null); M.floors = spread(M.floors, ''); M.w = wide; stamp(M.props); M.board = { ...M.board, tiles, width: wide }; game.state.board = M.board;
    const { wall, ...rest } = game.story.map, m = game.story.map; this.clean = structuredClone(rest); this.things = [...game.story.things]; this.board = () => game.state.board;
    m.wall = (room, x) => { const r = this.made.get(room); return r ? r.land ? horizon(r.land.kind) : r.floor === 'grass' && r.light === 'bright' ? 'open' : r.floor === 'boards' || r.floor === 'grass' || r.floor === 'stone' ? 'wall' : 'wall_cracked' : wall?.(room, x) ?? 'wall'; };
  }
  private get works(): Work[] { return (this.game.flags.built ?? []) as Work[]; }
  private get memo() { return (this.game.flags.places ??= { entered: [], locks: {}, done: {} }) as { entered: string[]; locks: Record<string, number>; done: Record<string, number[]>; asked?: string[]; /** Roads that turned out to be one and the same, when the map was full. */ loops?: Record<string, string> }; }
  /** What stands in a room, in plain words. */
  furniture(room: string | null): string { const g = this.game, n = new Map<string, number>(); for (const o of g.objects.list(room)) { const w = o.name.toLowerCase(); n.set(w, (n.get(w) ?? 0) + 1); } return [...n].map(([k, c]) => `${c > 1 ? `${c} × ` : ''}${k}`).join(', '); }
  get rooms() { return [...this.made.keys()]; }
  /** The houses around here that have a name, and how many more there are. */
  houses(room: string | null) { const r = this.land(room); if (!r) return undefined; const l = this.plan(r).homes.filter(h => !h.hall); return { in: r.id, named: Object.fromEntries(l.filter(h => h.known).map(h => [h.id, h.name])), unnamed: l.filter(h => !h.known).length }; }
  about(room: string | null) { return room ? this.made.get(room)?.about : undefined; }

  // ---- Reading what the dungeon master asked for ----
  private corner(room: string): Pt | null { if (!room) return { x: 0, y: 0 }; const m = this.game.story.map; let x = Infinity, y = Infinity; m.rooms.forEach((r, i) => { if (r === room) { x = Math.min(x, i % m.w); y = Math.min(y, Math.floor(i / m.w)); } }); return x < Infinity ? { x, y } : null; }
  private at(d: Record<string, unknown>): Pt | string {
    const g = this.game, room = name(d.room), c = this.corner(room), m = g.story.map; if (!c) return `there is no room "${room}"`; const n = { x: Math.round(Number(d.x)), y: Math.round(Number(d.y)) }, near = { x: c.x + n.x, y: c.y + n.y }, of = (q: Pt) => q.x >= 0 && q.x < m.w ? m.rooms[q.y * m.w + q.x] : null;
    // Naming a room and still counting by the map's own numbers is an easy slip, and it's clear what was meant.
    let p = room && of(near) !== room && of(n) === room ? n : near; const r0 = this.made.get(room)?.land || this.made.get(room)?.house ? this.made.get(room) : undefined;
    // Nobody outside the game can know where the houses stand, or how large they came out. The nearest free square is what was meant.
    if (r0 && of(p) !== room && Number.isFinite(p.x + p.y)) { let best = Infinity; for (let y = r0.y; y < r0.y + r0.h; y++) for (let x = r0.x; x < r0.x + r0.w; x++) { const far = Math.hypot(x - near.x, y - near.y); if (far < best && of({ x, y }) === room && g.world.open(x, y)) { best = far; p = { x, y }; } } } const r = of(p);
    return !Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < 0 || p.x >= m.w || !r || (room && r !== room) ? `square ${d.x},${d.y} is not inside ${room ? `the room "${room}"` : 'any room'}` : p;
  }
  /** The nearest square of the same room where an item fits and everybody can still get past. */
  private fit(item: string, p: Pt, own?: Own, exact = false): Pt {
    if (exact) return p;
    const g = this.game, m = g.story.map, k = shape(item, own), room = m.rooms[p.y * m.w + p.x], kept = this.kept(), wide = k.wide ?? 1, E = this.board().edges ?? {};
    const ok = (q: Pt) => wallItem(item) ? E[`h:${q.x},${q.y}`]?.kind === 'wall' && !m.props.some(o => o.wall && Math.abs(o.x - q.x - 0.5) < 0.8 && Math.abs(o.y - q.y) < 1) : !k.solid || Array.from({ length: wide }, (_, i) => ({ x: q.x + i, y: q.y })).every(s => m.rooms[s.y * m.w + s.x] === room && !kept.has(`${s.x},${s.y}`) && !this.stood(s) && g.world.open(s.x, s.y));
    const whole = k.solid ? this.pieces() : 0, past = (q: Pt) => !k.solid || this.pieces(Array.from({ length: wide }, (_, i) => ({ x: q.x + i, y: q.y }))) <= whole;
    if (ok(p) && past(p)) return p; const near = m.rooms.flatMap((r, i) => r === room ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : []).filter(q => dist(q, p) < (wallItem(item) ? 7 : 12) && ok(q)).sort((a, b) => dist(a, p) - dist(b, p)); return near.find(past) ?? near[0] ?? p;
  }
  private options(v: unknown): Option[] {
    return (Array.isArray(v) ? v as Record<string, unknown>[] : []).slice(0, 4).flatMap(o => { const label = word(o?.label, 60); if (!label) return []; const stat = TESTS.find(s => s === o.stat) ?? ''; return [{ label, stat, dc: stat ? whole(o.dc, 5, 25, 12) : 0, need: word(o.need, 40), win: word(o.win, 300), lose: word(o.lose, 300), then: readDeeds(o.then), or: readDeeds(o.or) }]; });
  }
  /** The middle of a free square of a room. */
  inside(room: string, x: number, y: number): Pt | null { const p = this.at({ room, x, y }); if (typeof p === 'string') return null; const m = this.game.story.map, here = m.rooms[p.y * m.w + p.x], ok = (q: Pt) => this.game.world.open(q.x, q.y) && !this.stood(q); if (ok(p)) return centre(p.x, p.y);
    const l = m.rooms.flatMap((r, i) => r === here ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : []).filter(q => dist(q, p) < 4 && ok(q)).sort((a, b) => dist(a, p) - dist(b, p)); return l[0] ? centre(l[0].x, l[0].y) : null; }
  /** A room by its id or name, or the floor right next to a square in a wall. */
  private named(from: string): Pt | null {
    const m = this.game.story.map, want = from.toLowerCase().replace(/^the /, ''), id = Object.keys(m.names).find(r => r === want || m.names[r].toLowerCase().replace(/^the /, '') === want), n = /^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(from), at = n ? { x: Number(n[1]), y: Number(n[2]) } : null;
    const l = m.rooms.flatMap((r, i) => { const p = { x: i % m.w, y: Math.floor(i / m.w) }; return r && (id ? r === id : at && dist(p, at) < 2.3) ? [p] : []; }); if (!l.length) return null;
    const mid = at ?? { x: l.reduce((s, p) => s + p.x, 0) / l.length, y: l.reduce((s, p) => s + p.y, 0) / l.length }, p = l.sort((a, b) => dist(a, mid) - dist(b, mid))[0]; return centre(p.x, p.y);
  }
  /** Reads what a place under the open sky should be like. Leaves out what makes no sense, rather than failing. */
  private country(d: Record<string, unknown>, id: string, title: string): Land {
    const kind = one(d.kind, KINDS_OF_LAND, kindFor(title) ?? kindFor(word(d.about, 400)) ?? 'field'), list = (v: unknown) => (Array.isArray(v) ? v : []).filter(o => o && typeof o === 'object') as Record<string, unknown>[], roads: Road[] = [];
    for (const o of list(d.roads).slice(0, 4)) { const to = word(o.to, 40), side = SIDES_OF.find(s => s === o.side && !roads.some(r => r.side === s)) ?? (['e', 'w', 's', 'n'] as const).find(s => !roads.some(r => r.side === s)); if (to && side) roads.push({ side, to, kind: one(o.kind, KINDS_OF_LAND, kindFor(to) ?? 'road'), about: word(o.about, 300) }); }
    const houses: House[] = []; for (const o of list(d.houses).slice(0, 14)) { const title = word(o.name, 40), hid = `${id}_${name(o.id) || name(title)}`.slice(0, 40); if (title && !houses.some(h => h.id === hid)) houses.push({ id: hid, name: title, about: word(o.about, 300), ...(o.lock ? { lock: whole(o.lock, 8, 20, 12) } : {}) }); }
    return { kind, roads, houses, ...(word(d.seed, 40) ? { seed: word(d.seed, 40) } : {}) };
  }
  private readonly plans = new Map<string, Plan>();
  /** How a place is laid out. Worked out once, because the map is put together again after every change. */
  plan(r: Extract<Work, { make: 'room' }>): Plan { const names = this.works.filter(w => w.make === 'house' && w.id.startsWith(`${r.id}_h`)) as Extract<Work, { make: 'house' }>[], key = JSON.stringify([r.id, r.w, r.h, r.land, names]); let p = this.plans.get(key); if (!p) { p = plan(r.id, r.w, r.h, r.land!); for (const n of names) { const h = p.homes.find(h => h.id === n.id); if (h) Object.assign(h, { name: n.name, about: n.about, lock: n.lock, known: true }); } this.plans.set(key, p); } return p; }
  private readonly inner = new Map<string, Bit[]>();
  private inside_of(h: Home) { const key = `${h.id}:${h.name}`; let l = this.inner.get(key); if (!l) this.inner.set(key, l = furnish(h)); return l; }
  /** The place a house stands in, or the place itself. */
  private land(room: string | null | undefined) { const r = this.made.get(room ?? ''); return r?.land ? r : r?.house ? this.made.get(r.by!) : undefined; }
  /** Gives a name to a house where nobody has been yet, so a town fills up while it is being lived in. */
  private settle(d: Record<string, unknown>, at: Pt | null): Work | string {
    const from = word(d.in, 40) || word(d.from, 60), r = this.land(from) ?? this.land(this.game.room), title = word(d.name, 40); if (!r) return `"${from}" is not a place with houses`; if (!title) return 'a house needs a name';
    const free = this.plan(r).homes.filter(h => !h.hall && !h.known && !this.memo.entered.includes(h.id) && !this.stoodIn(h, r)), near = (h: Home) => at ? dist({ x: r.x + h.step.x, y: r.y + h.step.y }, at) : Math.abs(h.w * h.h - (/inn|hall|temple|guild/i.test(title) ? 60 : 36)); if (!free.length) return `every house in ${r.name} has a name already`; const h = free.find(h => h.id === word(d.id, 40)) ?? free.sort((a, b) => near(a) - near(b))[0];
    return { make: 'house', id: h.id, name: title, about: word(d.about, 400), lock: d.lock ? whole(d.lock, 8, 20, 12) : 0 };
  }
  private stoodIn(h: Home, r: Pt) { const g = this.game; return [...g.bodies, ...g.world.npcs].some(b => { const s = square(b); return s.x >= r.x + h.x && s.y >= r.y + h.y && s.x < r.x + h.x + h.w && s.y < r.y + h.y + h.h; }); }
  /** A place outdoors gets a map of its own, as large as it needs to be. */
  private outdoors(d: Record<string, unknown>): Work[] | string {
    const g = this.game, m = g.story.map, id = name(d.id), title = word(d.name, 40); if (!id || !title) return 'a place needs an id and a name'; if (m.names[id]) return `there is already a place "${id}"`;
    const from = word(d.from, 60), road = this.road(from) ?? (this.made.get(from)?.land ? this.loose_end(from) : undefined), land = this.country(d, id, title), size = SIZES[land.kind], most = Math.min(m.w - 4, size.w[2]), y = m.h + 4; let w = Math.min(most, whole(d.w, size.w[0], size.w[2], size.w[1])), h = whole(d.h, size.h[0], size.h[2], size.h[1]);
    // Every house that was asked for gets its place, even if the whole has to be larger.
    const fits = () => plan(land.seed ?? id, w, h, land).homes.filter(h => h.known).length >= land.houses.length; while (!fits() && (w < most || h < size.h[2])) { w = Math.min(most, w + 4); h = Math.min(size.h[2], h + 4); } if (y + h > LONGEST) return 'the map is as big as it can be';
    const rest = { make: 'room' as const, id, name: title, about: word(d.about, 400), floor: 'grass' as const, light: 'bright' as const, enter: readDeeds(d.enter), lock: 0, x: Math.floor((m.w - w) / 2), y, w, h, way: 'passage' as const, level: `place:${id}`, ...(d.quiet === true ? { quiet: true } : {}) };
    if (road) {
      if (this.beyond(road.id)) return `"${road.id}" leads to ${this.beyond(road.id)!.name} already. Add people and things to that place instead`;
      const back = across(road.side), taken = land.roads.find(r => r.side === back); if (taken) { const free = (['e', 'w', 's', 'n'] as const).find(s => !land.roads.some(r => r.side === s)); if (free) taken.side = free; else land.roads.splice(land.roads.indexOf(taken), 1); }
      land.roads.unshift({ side: back, to: road.land.name, kind: road.land.land!.kind, about: '' }); const work = { ...rest, land, by: road.id, gate: this.landing(road.land, road.side), mouth: { x: 0, y: 0 } }; return [{ ...work, mouth: this.landing(work, back) }];
    }
    const thing = g.story.things.find(t => t.id === from) ?? this.things.find(t => t.id === from), start = thing ? centre(thing.at[0].x, thing.at[0].y) : g.powers.spot(from) ?? this.named(from) ?? (from ? null : { ...g.leader }); if (!start) return `"${from}" is not a place to build from. Use a road, a thing, a room or a square inside a room`;
    const home = g.roomAt(start) ?? g.room; if (!home) return `"${from}" is not in a room`; const gate = this.step(home, start); if (!gate) return 'there is no free floor for a way in';
    if (!this.land(home) && levelOf(m, home) === 'up') land.hall = this.outline(home, start, word(d.hall, 40) || m.names[home]); const work = { ...rest, h: Math.max(rest.h, land.hall ? land.hall.h + 17 : 0), land, gate, mouth: { x: 0, y: 0 } }, p = this.plan(work), door = p.homes.find(h => h.hall)?.step ?? p.middle;
    return [...(d.quiet !== true && this.works.some(w => w.make === 'thing' && w.id === from) || d.quiet !== true && g.story.loose?.includes(from) ? [{ make: 'gone' as const, id: from }] : []), { ...work, mouth: { x: work.x + door.x, y: work.y + door.y } }];
  }
  /** How a building looks from outside: as large as it is inside, with the door in the wall where this spot is. */
  private outline(home: string, at: Pt, name: string): Hall {
    const m = this.game.story.map; let x0 = m.w, y0 = m.h, x1 = 0, y1 = 0; m.rooms.forEach((r, i) => { if (r !== home) return; const x = i % m.w, y = Math.floor(i / m.w); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); });
    const w = Math.max(5, Math.min(18, x1 - x0)), h = Math.max(5, Math.min(12, y1 - y0)), away = { n: at.y - y0, s: y1 - at.y, w: at.x - x0, e: x1 - at.x }, face = (['s', 'n', 'e', 'w'] as const).reduce((a, b) => away[b] < away[a] ? b : a), along = face === 'n' || face === 's' ? [at.x - x0, w] : [at.y - y0, h]; return { name, w, h, face, off: Math.max(1, Math.min(along[1] - 2, Math.floor(along[0]))) };
  }
  /** The free square of a room closest to this spot. */
  private step(home: string, start: Pt): Pt | undefined { const g = this.game, m = g.story.map, l: Pt[] = []; m.rooms.forEach((r, i) => { const p = { x: i % m.w, y: Math.floor(i / m.w) }; if (r === home && g.world.open(p.x, p.y)) l.push(p); }); return l.sort((a, b) => dist(centre(a.x, a.y), start) - dist(centre(b.x, b.y), start))[0]; }
  /** Two squares in from where a road leaves. */
  private landing(r: Extract<Work, { make: 'room' }>, side: Side): Pt { const l = this.plan(r).ends[side] ?? [this.plan(r).middle], p = l[Math.floor(l.length / 2)], [dx, dy] = { n: [0, 2], s: [0, -2], w: [2, 0], e: [-2, 0] }[side]; return { x: r.x + p.x + dx, y: r.y + p.y + dy }; }

  // ---- The roads between places ----
  /** A road by its id, such as `road:village:e`. */
  road(id: string) { const [, land, side] = /^road:([a-z0-9_]+):([nesw])$/.exec(id) ?? [], r = this.made.get(land ?? ''), way = r?.land?.roads.find(w => w.side === side); return r && way ? { id, land: r, ...way } : undefined; }
  /** A road of this place that leads nowhere yet. */
  private loose_end(land: string) { return this.made.get(land)?.land?.roads.map(w => this.road(`road:${land}:${w.side}`)!).find(w => !this.beyond(w.id)); }
  /** The place at the other end of a road, or behind the door of a house, once there is one. */
  beyond(id: string) { const on = [...this.made.values()].find(r => r.by === id) ?? this.road(this.memo.loops?.[id] ?? '')?.land; if (on) return on; const here = this.road(id), from = here && this.road(here.land.by ?? ''); return from && across(from.side) === here.side ? from.land : undefined; }
  /** Roads and houses the party can see that nobody has written yet. */
  get unwritten() { return [...this.made.values()].filter(r => r.land && this.memo.entered.includes(r.id)).flatMap(r => r.land!.roads.map(w => `road:${r.id}:${w.side}`)).filter(id => !this.beyond(id)); }
  /** Every road without an end, also those nobody has seen yet. */
  get open_ends() { return [...this.made.values()].flatMap(r => (r.land?.roads ?? []).map(w => `road:${r.id}:${w.side}`)).filter(id => !this.beyond(id)); }
  /** Is there somebody who writes what comes next? */
  helped: () => boolean = () => false;
  /** Asks for the place at the end of a road, once, unless a player asks again. `spare` is one step further than anybody can see, for a quiet moment. */
  ahead(id: string, soon = false, wish = '', spare = false) {
    const w = this.road(id), asked = (this.memo.asked ??= []); if (!w || this.beyond(id) || spare && this.game.story.map.h > 260 || (asked.includes(id) && !soon && (spare || !this.spared.delete(id)))) return; if (spare) this.spared.add(id); else this.spared.delete(id); if (!asked.includes(id)) asked.push(id);
    this.game.observe('ahead', { road: id, to: w.to, kind: w.kind, ...(w.about ? { about: w.about } : {}), from: w.land.name, ...(soon ? { waiting: true } : {}), ...(spare ? { spare: true } : {}), ...(wish ? { wish } : {}) });
  }
  /** A plain version of what lies at the end of a road, for when nobody writes it or nobody wants to wait. */
  plainly(id: string): string | null { const w = this.road(id); if (!w) return 'there is no such road'; const base = name(w.to) || 'country', m = this.game.story.map; let n = base; for (let i = 2; m.names[n]; i++) n = `${base.slice(0, 34)}_${i}`; const taken = new Set([...Object.values(m.names), ...[...this.made.values()].flatMap(r => (r.land?.roads ?? []).map(r => r.to))]), fresh = (l: string[]) => { const free = l.filter(x => !taken.has(x)); return (free.length ? free : l)[Math.floor(this.game.random() * (free.length || l.length))]; }; const on = w.side, used = new Set([...this.made.values()].map(r => r.land?.seed)), ready = this.shelf().filter(l => l.kind === w.kind && !used.has(l.id)), l = ready[Math.floor(this.game.random() * ready.length)];
    // Something from the library has people in it, and things to find.
    if (l && !this.make({ make: 'place', use: l.id, id: n, name: w.to, from: id, about: w.about })) return null; const turn = w.side === 'n' || w.side === 's' ? 'e' : 's';
    const why = this.make({ make: 'land', id: n, name: w.to, kind: w.kind, from: id, about: w.about, roads: [{ side: on, to: fresh(ROADS), kind: 'road' }, { side: turn, to: fresh(WOODS), kind: 'forest' }] }); if (!why) return null;
    // No room left on the map. Roads have a way of meeting again: this one comes out at another loose end, as far off as possible.
    const end = this.open_ends.filter(e => e !== id && this.road(e)!.land.id !== w.land.id).sort((a, b) => Math.abs(this.road(b)!.land.y - w.land.y) - Math.abs(this.road(a)!.land.y - w.land.y))[0]; if (!end) return why;
    Object.assign(this.memo.loops ??= {}, { [id]: end, [end]: id }); this.game.tell(`The road bends, and bends again, and comes out somewhere you know: ${amid(this.road(end)!.land.name)}.`); return null;
  }
  /** Brings the whole party to the other end of a road. */
  private travel(to: Extract<Work, { make: 'room' }>, at: Pt, dir: 'up' | 'down' | 'left' | 'right') { const g = this.game, l = [at, ...g.world.beside(at.x, at.y)].filter((p, i) => g.world.open(p.x, p.y) && (i === 0 || g.roomAt(centre(p.x, p.y)) === to.id)); g.move(l.slice(0, 4), dir); this.told = ''; g.checkpoint(); }
  /** Puts the party into a place outdoors, wherever they are now. */
  visit(id: string) { const r = this.made.get(id); if (!r?.land) return false; this.travel(r, r.mouth, 'down'); return true; }
  private told = ''; private since = 0; /** The road the party waits for. */ private awaited = ''; private readonly spared = new Set<string>();
  /** Places that are ready to drop in. */
  shelf: () => Layout[] = () => [];
  /** The road somebody is being asked about: what do they hope to find there? */
  hoping = '';
  /** The road whose mist is being asked about, and that question. */
  private before = ''; private onward = ''; private box: unknown = null;
  /** The player says what should lie behind the mist. Returns the name of the place, or nothing if that isn't what the words are for. */
  hope(text: string): string | null { const w = this.road(this.hoping), id = this.hoping; this.hoping = ''; if (!w || this.beyond(id) || !this.helped()) return null; this.ahead(id, true, text); /* What is made to order gets its full time. */ this.since = this.game.time; this.awaited = id; return w.to; }
  /** Drops a layout from the library into the game. */
  private place_in(d: Record<string, unknown>): string | null {
    const g = this.game, all = this.shelf(), what = word(d.use, 60), l = pick(all, what), m = g.story.map; if (!l) return `the library has no "${what}". It has ${all.map(x => x.id).join(', ') || 'nothing yet'}`;
    let id = name(d.id) || name(d.name) || l.id; for (let n = 2, was = id; m.names[id]; n++) id = `${was}_${n}`; const change = d.change && typeof d.change === 'object' ? d.change as Record<string, string> : {}, about = word(d.about, 400), [land, ...rest] = unpack(l, id, { name: word(d.name, 40), from: d.from, ...(about ? { about: `${about} ${word(l.forms[0].about, 300)}` } : {}), ...(Array.isArray(d.roads) ? { roads: d.roads } : {}), ...(Array.isArray(d.enter) ? { enter: d.enter } : {}) }, change);
    const why = this.make(land); if (why) return why; const said = this.said, bad: string[] = []; for (const f of rest) { const why = g.powers.run({ do: 'build', who: '', to: '', text: '', n: 0, form: { ...f, kept: true } }); if (why) bad.push(`${String(f.id ?? f.item ?? f.name)}: ${why}`); }
    this.said = `${said} From the library came ${rest.filter(f => f.make === 'person').map(f => `${String(f.id)} (${String(f.name)})`).join(', ') || 'nobody'}${rest.some(f => f.make === 'thing') ? `, and ${rest.filter(f => f.make === 'thing').map(f => String(f.id)).join(', ')}` : ''}.${bad.length ? ` Left out: ${bad.join('; ')}.` : ''}`; if (!this.trying) g.observe('kept', { place: id, start: true, copy: true, forms: [land, ...rest].map(f => this.plain(f, id)) }); return null;
  }
  private plain(f: Form, id: string): Form { const { kept, from, seed, ...rest } = pack(f, id); return f.make === 'room' ? { ...rest, from } : rest; }
  /** Something was built for good. If it belongs to a place outdoors, the library hears about it. */
  keep(f: Form) {
    if (this.trying || f.kept || f.make === 'place') return; const r = f.make === 'land' || f.make === 'room' ? this.made.get(name(f.id)) : undefined; if (r?.land) { this.game.observe('kept', { place: r.id, start: true, forms: [this.plain({ ...f, make: 'land', kind: r.land.kind, w: r.w, h: r.h, seed: undefined }, r.id)] }); return; }
    const own = f.make === 'house' || f.make === 'room' ? [...this.works].reverse().find(w => w.make === 'house') : undefined; if (own) { const l = this.land(own.id); if (l) this.game.observe('kept', { place: l.id, start: false, forms: [this.plain({ ...f, make: 'house', id: own.id, in: l.id }, l.id)] }); return; }
    if (!['person', 'prop', 'thing'].includes(String(f.make))) return; const p = this.at(f), m = this.game.story.map; if (typeof p === 'string') return; const room = m.rooms[p.y * m.w + p.x], l = this.land(room), c = l && this.corner(room!); if (l && c) this.game.observe('kept', { place: l.id, start: false, forms: [this.plain({ ...f, ...(f.id && f.make !== 'prop' && !String(f.id).startsWith(l.id) ? { id: `${l.id}_${String(f.id)}` } : {}), room, x: p.x - c.x, y: p.y - c.y }, l.id)] });
  }
  /** What the page shows about the mist. */
  get mist() { const w = this.road(this.hoping); return w ? { hope: w.to } : undefined; }
  /** Somebody walks off the edge of a place. */
  cross(id: string) {
    const g = this.game, w = this.road(id); if (!w || g.fighting || g.scene) return; const to = this.beyond(id), dir = ({ n: 'up', s: 'down', w: 'left', e: 'right' } as const)[w.side];
    if (to) { const back = this.road(this.memo.loops?.[id] ?? '')?.side ?? across(w.side); return this.travel(to, to.land?.roads.some(r => r.side === back) ? this.landing(to, back) : to.mouth, dir); } g.world.halt(); if (this.told === id) return; this.told = id;
    if (!this.helped()) { if (!this.plainly(id)) this.cross(id); else g.tell('The path runs out in brambles and bog. There is no way through here.'); return; }
    this.ahead(id, true); this.since = g.time; this.awaited = id; this.before = id;
    g.ask({ title: `The way to ${amid(w.to)}`, text: 'Mist lies across the road. The Dungeon Master is writing what lies behind it right now, and it clears by itself when that is done.', choices: [{ label: 'Wait for the mist to clear', hint: 'Usually less than a minute. You can walk around meanwhile', run() {} }, { label: 'Ask for something', hint: 'Say what you hope to find there, and it may well be there', run: () => { this.hoping = id; this.since = g.time; } }, { label: 'Go on now', hint: this.shelf().some(l => l.kind === w.kind) ? 'A place from the library, ready at once' : 'A plain version of the place, without its own story yet', run: () => { const why = this.beyond(id) ? null : this.plainly(id); if (why) g.tell('The mist is too thick. Not this way, not now.'); else { this.told = ''; this.cross(id); } } }] });
    this.box = g.scene;
  }
  /** Finds a place for a new room: against a wall near `from` if there is space, or further away behind a passage. */
  private place(d: Record<string, unknown>): Work | string {
    const g = this.game, m = g.story.map, id = name(d.id), title = word(d.name, 40), from = word(d.from, 40), thing = g.story.things.find(t => t.id === from) ?? this.things.find(t => t.id === from), start = thing ? centre(thing.at[0].x, thing.at[0].y) : g.powers.spot(from) ?? this.named(from) ?? (from ? null : { ...g.leader });
    if (!start) return `"${from}" is not a place to build from. Use a thing, a room or a square inside a room`;
    if (!id || !title) return 'a room needs an id and a name'; if (m.names[id]) return `there is already a room "${id}"`;
    const home = g.roomAt(start) ?? g.room; if (!home) return `"${from}" is not in a room`; const w = whole(d.w, 3, 10, 5), h = whole(d.h, 3, 10, 5), level = levelOf(m, home), board = this.board(), reach = this.kept(), want = ['n', 'e', 's', 'w'].find(s => s === d.side);
    const free = (x: number, y: number, w: number, h: number) => { if (x < 1 || y < 2 || x + w > m.w - 1 || y + h > LONGEST) return false; for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) { const r = m.rooms[j * m.w + i]; if (r && (i >= x && j >= y && i < x + w && j < y + h || levelOf(m, r) !== level)) return false; } return true; };
    const solid = (p: Pt) => { const t = board.tiles[`${p.x},${p.y}`]; return !!t?.solid || !!t?.wall; }, squares: Pt[] = []; m.rooms.forEach((r, i) => { const p = { x: i % m.w, y: Math.floor(i / m.w) }; if (r === home && !solid(p)) squares.push(p); }); squares.sort((a, b) => dist(centre(a.x, a.y), start) - dist(centre(b.x, b.y), start));
    const rest = { make: 'room' as const, id, name: title, about: word(d.about, 400), floor: one(d.floor, FLOORS, 'stone'), light: one(d.light, LIGHTS, 'dim'), enter: readDeeds(d.enter), lock: d.lock ? whole(d.lock, 8, 20, 12) : 0 };
    let best: { cost: number; work: Work } | null = null;
    const sky = !!this.made.get(home)?.land;
    if (d.way !== 'passage' && !sky) for (const p of squares) {
      const far = dist(centre(p.x, p.y), start); if (far > (want ? 16 : 9) || (best && far > best.cost)) break;
      for (const dir of ['n', 'e', 'w', 's'] as Dir[]) {
        const out = beyond(p, dir), key = between(p, dir); if (m.rooms[out.y * m.w + out.x] || !board.edges?.[key]) continue;
        for (let cut = 0; cut < 5; cut++) {
          const W = Math.max(3, w - cut), H = Math.max(3, h - cut), side = dir === 'n' || dir === 's' ? W : H, mid = Math.floor(side / 2), cost = far + cut * 1.5 + (dir === 'n' ? 0 : 0.4) + (want && dir !== want ? 12 : 0); if (best && cost >= best.cost) break;
          const slide = [...Array(side).keys()].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)).find(o => free(dir === 'n' || dir === 's' ? out.x - o : dir === 'e' ? out.x : out.x - W + 1, dir === 'n' ? out.y - H + 1 : dir === 's' ? out.y : out.y - o, W, H));
          if (slide !== undefined) { best = { cost, work: { ...rest, x: dir === 'n' || dir === 's' ? out.x - slide : dir === 'e' ? out.x : out.x - W + 1, y: dir === 'n' ? out.y - H + 1 : dir === 's' ? out.y : out.y - slide, w: W, h: H, way: d.way === 'gap' ? 'gap' : 'door', key, gate: p, mouth: out, level } }; break; }
        }
      }
    }
    if (best) return best.work;
    const step = sky && thing ? squares.find(p => dist(p, thing.at[0]) < 2.3) : undefined, gate = step ?? squares.find(p => !reach.has(`${p.x},${p.y}`) && !this.stood(p) && !m.props.some(q => q.flat && Math.floor(q.x) === p.x && Math.floor(q.y - 0.1) === p.y)), y = m.h + 2; if (!gate) return 'there is no free floor for a way in'; if (y + h > LONGEST) return 'the map is as big as it can be';
    return { ...rest, x: 2, y, w, h, way: 'passage', gate, mouth: { x: 2 + Math.floor(w / 2), y: y + h - 1 }, level: `place:${id}` };
  }
  /** Turns one form into changes. */
  private read(d: Record<string, unknown>): Work[] | string {
    const g = this.game, m = g.story.map;
    switch (d.make) {
      case 'land': return this.outdoors(d);
      case 'house': { const w = this.settle(d, null); return typeof w === 'string' ? w : [w]; }
      case 'room': {
        // A street or a field is no room. Whoever asks for one as a room still gets the open sky.
        if (d.sky !== false && (d.floor === 'grass' || d.floor === 'dirt' || d.light === 'bright') && d.way !== 'door' && !word(d.from, 60).startsWith('road:') && kindFor(word(d.name, 40)) || word(d.from, 60).startsWith('road:')) return this.outdoors({ ...d, w: undefined, h: undefined });
        // In a town there are houses enough. One of them turns out to be this one.
        const spot = g.powers.spot(word(d.from, 60)) ?? g.leader, here = this.made.get(g.roomAt(spot) ?? '') ?? this.made.get(word(d.from, 60)); if (here?.land && d.way !== 'passage' && !/cellar|cave|crypt|tunnel|sewer|dungeon|vault|basement/i.test(word(d.name, 40))) { const w = this.settle({ ...d, in: here.id }, g.powers.spot(word(d.from, 60)) ?? null); if (typeof w !== 'string') return [w]; }
        const r = this.place(d); if (typeof r === 'string') return r; const from = word(d.from, 40), old = this.works.some(w => w.make === 'thing' && w.id === from) || g.story.loose?.includes(from) ? [{ make: 'gone' as const, id: from }] : [], R = r as Extract<Work, { make: 'room' }>;
        return [...old, r, ...(R.light === 'dim' ? [{ make: 'prop' as const, item: 'torch', x: R.x + (R.mouth.x === R.x + Math.floor(R.w / 2) ? 0 : Math.floor(R.w / 2)), y: R.y }] : [])];
      }
      case 'thing': {
        const id = name(d.id), label = word(d.label, 40), p = this.at(d), text = word(d.text, 500) || word(d.about, 500); if (!id || !label || !text) return 'a thing needs an id, a label, and a text or what it is about'; if (typeof p === 'string') return p;
        if (this.things.some(t => t.id === id) && !g.story.loose?.includes(id) && !this.force) return `"${id}" belongs to the story and can't be replaced`; const item = slug(d.item), mine: { own?: Own } = !item ? {} : ITEMS[item] ? renamed(d) : { own: own({ ...d, about: d.about ?? label }) };
        const spot = item ? this.fit(item, p, mine.own, d.exact === true) : p; return [{ make: 'gone', id }, ...(item ? [{ make: 'prop' as const, item, ...mine, ...spot, id: `thing:${id}` }] : []), { make: 'thing', id, label, about: word(d.about, 160), at: spot, text, options: this.options(d.options) }];
      }
      case 'prop': { const p = this.at(d), item = slug(d.item); if (typeof p === 'string') return p; if (!item) return 'a prop needs an item'; const mine = ITEMS[item] ? renamed(d) : { own: own(d) }; const inside = goods(d.inside); return [{ make: 'prop', item, ...mine, ...(inside ? { in: inside } : {}), ask: p, ...this.fit(item, p, mine.own, d.exact === true) }]; }
      case 'remove': { const id = word(d.id, 30), t = g.story.things.find(t => t.id === id); if (!t) { const o = g.objects.get(word(d.id, 60)) ?? g.objects.find(word(d.id, 60)); if (!o) return `there is no thing "${id}"`; return o.prop && (this.force || this.works.some((_, n) => o.id.endsWith(`:${n}`))) ? [{ make: 'gone', id: o.id, key: o.id }] : `"${id}" belongs to the story and can't be removed`; } return !this.force && this.things.includes(t) && !g.story.loose?.includes(id) ? `"${id}" belongs to the story and can't be removed` : [{ make: 'gone', id, whole: true }]; }
      case 'clear': { const p = this.at(d); return typeof p === 'string' ? p : [{ make: 'clear', ...p }]; }
      case 'edge': { const p = this.at(d); if (typeof p === 'string') return p; const side = one(d.side, ['n', 'e', 's', 'w'] as const, 'n'), o = beyond(p, side), as = one(d.as, ['wall', 'gap', 'door'] as const, 'wall'); if (!m.rooms[o.y * m.w + o.x]) return 'there is nothing beyond that wall. Make a room there instead'; const key = between(p, side); return this.clean.board.edges?.[key]?.kind === 'door' && !this.force ? 'that door belongs to the story' : [{ make: 'edge', key, as }]; }
      default: return `"${String(d.make)}" can't be built`;
    }
  }

  // ---- Changing the map ----
  private lay(w: Work, m: GameMap, n = 0) {
    const tiles = m.board.tiles as Record<string, Tile>, edges = m.board.edges as Record<string, Edge>, tile = (x: number, y: number, t: Tile) => { tiles[`${x},${y}`] = { ...tiles[`${x},${y}`], ...t }; };
    if (w.make === 'house') return;
    if (w.make === 'room') {
      const rows = w.y + w.h + (w.land ? 3 : 1); while (m.h < rows) { for (let x = 0; x < m.w; x++) { m.rooms.push(null); m.floors.push(''); tile(x, m.h, { wall: true }); } m.h++; } m.board = { ...m.board, width: m.w, height: m.h };
      if (w.land) {
        const p = this.plan(w); p.floors.forEach((f, i) => { const x = w.x + i % w.w, y = w.y + Math.floor(i / w.w), at = y * m.w + x; m.rooms[at] = w.id; m.floors[at] = f; tiles[`${x},${y}`] = { light: 'bright' }; });
        const stand = (b: Bit, key: string) => { const wide = b.wide ?? 1, k = shape(b.item), on = k.solid ? Array.from({ length: wide }, (_, j) => ({ x: w.x + b.x + j, y: w.y + b.y })) : [], x = w.x + b.x, y = w.y + b.y; m.props.push({ key, sprite: k.sprite, x: x + wide / 2, y: y + (k.flat ? 0.9 : 0.94), ...(k.flat ? { flat: true } : {}), ...(on.length ? { on } : {}), ...(k.seat ? { seat: true } : {}) }); for (const q of on) tile(q.x, q.y, { solid: true, cover: 2 }); if (k.light || b.lit) m.lights.push({ radius: 6, color: FIRE, ...k.light, x: x + 0.5, y: y + 0.8, flame: [x + 0.5, y + (b.lit ? 0.55 : -0.3)] }); };
        p.bits.forEach((b, i) => stand(b, `${w.id}#${i}`));
        // Every house is a room of its own, as large as it looks.
        for (const h of p.homes) {
          const x0 = w.x + h.x, y0 = w.y + h.y, mouth = { x: w.x + h.mouth.x, y: w.y + h.mouth.y }, gate = { x: w.x + h.step.x, y: w.y + h.step.y }, key = between(mouth, h.face), floor = floorOf(h); for (let y = y0; y < y0 + h.h; y++) for (let x = x0; x < x0 + h.w; x++) { const i = y * m.w + x; m.rooms[i] = h.id; m.floors[i] = ground(floor, x, y); }
          for (let x = x0; x < x0 + h.w; x++) for (const y of [y0, y0 + h.h]) edges[`h:${x},${y}`] = { kind: 'wall' }; for (let y = y0; y < y0 + h.h; y++) for (const x of [x0, x0 + h.w]) edges[`v:${x},${y}`] = { kind: 'wall' }; edges[key] = { kind: 'door', open: false };
          m.names[h.id] = h.name; (m.level ??= {})[h.id] = w.level; m.bright.push(h.id); (m.houses ??= {})[h.id] = { land: w.id, x: x0, y: y0, w: h.w, h: h.h, style: h.style, look: h.look, ridge: h.ridge, face: h.face, door: key, ...(h.hall && { hall: true as const }) };
          if (h.hall) continue; for (const [i, b] of this.inside_of(h).entries()) stand(b, `${h.id}#${h.known ? h.name : ''}${i}`);
          this.made.set(h.id, { make: 'room', id: h.id, name: h.name, about: h.about, x: x0, y: y0, w: h.w, h: h.h, way: 'door', key, gate, mouth, floor, light: 'bright', enter: [], lock: h.lock, level: w.level, by: w.id, house: true });
        }
        (m.lands ??= {})[w.id] = { x: w.x, y: w.y, w: w.w, h: w.h, kind: w.land.kind, roads: w.land.roads.map(r => ({ side: r.side, to: r.to, at: (p.ends[r.side] ?? []).map(e => ({ x: w.x + e.x, y: w.y + e.y })) })) };
      } else for (let y = w.y; y < w.y + w.h; y++) for (let x = w.x; x < w.x + w.w; x++) { const i = y * m.w + x; m.rooms[i] = w.id; tiles[`${x},${y}`] = { light: w.light }; m.floors[i] = ground(w.floor, x, y); }
      for (let x = w.x; x < w.x + w.w; x++) for (const y of [w.y, w.y + w.h]) edges[`h:${x},${y}`] ??= { kind: 'wall' }; for (let y = w.y; y < w.y + w.h; y++) for (const x of [w.x, w.x + w.w]) edges[`v:${x},${y}`] ??= { kind: 'wall' };
      if (w.key) { if (w.way === 'gap') delete edges[w.key]; else edges[w.key] = { kind: 'door', open: false }; } else if (!w.land && !m.lands?.[m.rooms[w.gate.y * m.w + w.gate.x] ?? '']) { m.floors[w.mouth.y * m.w + w.mouth.x] = 'tile_steps'; m.props.push({ sprite: 'hatch_open', x: w.gate.x + 0.5, y: w.gate.y + 1.02, flat: true, id: `way:${w.id}` }); }
      m.names[w.id] = w.name; (m.level ??= {})[w.id] = w.level; if (w.light === 'bright') m.bright.push(w.id); this.made.set(w.id, w);
    } else if (w.make === 'prop') {
      const k = shape(w.item, w.own), wide = k.wide ?? 1; m.props.push({ ...(w.own ? { like: w.own.like } : {}), ...(w.in ? { in: w.in, dry: true } : {}), key: `${w.item}@${w.x},${w.y}:${n}`, ...(k.solid ? { on: Array.from({ length: wide }, (_, i) => ({ x: w.x + i, y: w.y })) } : {}), sprite: k.sprite, x: w.x + wide / 2, y: w.y + (k.wall !== undefined ? -k.wall : k.flat ? 0.9 : 0.92), ...(w.id ? { id: w.id } : {}), ...(k.flat ? { flat: true } : {}), ...(k.wall !== undefined ? { wall: true } : {}), ...(k.seat ? { seat: true } : {}) });
      if (k.solid) for (let i = 0; i < wide; i++) tile(w.x + i, w.y, { solid: true, cover: 2 }); if (k.light) m.lights.push({ ...k.light, x: w.x + 0.5, y: w.y + (k.wall !== undefined ? 0.1 : 0.8), flame: [w.x + 0.5, w.y + (k.wall !== undefined ? -1.5 : -0.3)] });
    } else if (w.make === 'clear') {
      const near = (p: Prop) => !p.wall && Math.abs(p.x - w.x - 0.5) < 0.8 && Math.floor(p.y - 0.05) === w.y, hit = m.props.filter(p => near(p) && (!p.id || p.id.startsWith('thing:'))); m.props = m.props.filter(p => !hit.includes(p));
      for (const x of [w.x - 1, w.x, w.x + 1]) if (x === w.x || hit.some(p => Math.abs(p.x - x - 0.5) < 0.6)) { const t = { ...tiles[`${x},${w.y}`] }; delete t.solid; delete t.cover; delete t.difficult; tiles[`${x},${w.y}`] = t; }
      m.lights = m.lights.filter(l => l.steady || Math.abs(l.x - w.x - 0.5) > 0.6 || Math.floor(l.y) !== w.y);
    } else if (w.make === 'edge') { if (w.as === 'gap') delete edges[w.key]; else edges[w.key] = w.as === 'door' ? { kind: 'door', open: false } : { kind: 'wall' }; }
    else if (w.make === 'gone' && w.key) { const p = m.props.find(p => p.key === w.key); if (p) { m.props = m.props.filter(q => q !== p); for (const s of p.on ?? []) { const t = { ...tiles[`${s.x},${s.y}`] }; delete t.solid; delete t.cover; tiles[`${s.x},${s.y}`] = t; } m.lights = m.lights.filter(l => l.steady || Math.hypot(l.x - p.x, l.y - p.y) > 0.9); } }
    else if (w.make === 'gone') { const old = m.props.filter(p => p.id === `thing:${w.id}` || (w.whole && p.id === w.id)); m.props = m.props.filter(p => !old.includes(p)); for (const p of old) if (!p.flat && !p.wall) { const k = `${Math.floor(p.x)},${Math.floor(p.y - 0.05)}`, t = { ...tiles[k] }; delete t.solid; delete t.cover; tiles[k] = t; } }
  }
  /** Puts the campaign's map back, and every change since on top of it. Doors stay as they are now. */
  rebuild() {
    const g = this.game, m = g.story.map, was = this.board().edges ?? {}, traps = Object.entries(this.board().tiles).filter(([, t]) => t.trap); this.made.clear(); delete m.level; delete m.lands; delete m.houses; Object.assign(m, structuredClone(this.clean)); this.works.forEach((w, n) => this.lay(w, m, n)); stamp(m.props); this.strew(m); for (const [id, l] of Object.entries((m.lands ?? {}) as Record<string, LandMark>)) for (const w of l.roads) w.open = !!this.beyond(`road:${id}:${w.side}`);
    for (const [k, e] of Object.entries(m.board.edges!)) { const o = was[k]; if (e.kind === 'door' && o?.kind === 'door') m.board.edges![k] = { ...e, open: o.open }; }
    for (const key of g.objects.moved) { const o = g.objects.marked(key); m.board = carry(m, m.board, key, o.away ? undefined : o.by); }
    for (const key of g.objects.broken) m.board = wreck(m, m.board, key, g.objects.marked(key).burnt);
    g.state = { ...g.state, board: { ...m.board, tiles: { ...m.board.tiles, ...Object.fromEntries(traps.map(([k, t]) => [k, { ...m.board.tiles[k], trap: t.trap }])) } } }; const gone = new Set<string>(), own = new Map<string, Thing>(); for (const w of this.works) if (w.make === 'gone') { gone.add(w.id); own.delete(w.id); } else if (w.make === 'thing') own.set(w.id, this.thing(w));
    g.story.things.splice(0, g.story.things.length, ...this.things.filter(t => !gone.has(t.id)), ...own.values(), ...[...this.made.values()].flatMap(r => this.ways(r))); this.version++; g.hazards.paint();
  }
  /** Something just broke. Only that changes, so nothing else has to be worked out again. */
  shatter(key: string) { const g = this.game, m = g.story.map; m.board = wreck(m, g.state.board, key, g.objects.marked(key).burnt); g.state = { ...g.state, board: m.board }; this.version++; }
  /** Why an object can't go this many squares that way, or null. */
  barred(o: Item, by: Pt): string | null {
    const g = this.game, m = g.story.map, W = g.world, kept = this.kept(), own = (p: Pt) => o.squares.some(s => s.x === p.x && s.y === p.y), stands = m.props.filter(p => !p.flat && !p.wall && !p.hidden && !p.broken && p.key !== o.id);
    for (const s of o.squares) { const p = { x: s.x + by.x, y: s.y + by.y }; if (!m.rooms[p.y * m.w + p.x] || (Math.abs(by.x) + Math.abs(by.y) === 1 && !W.crosses(s.x, s.y, p.x, p.y))) return 'There is a wall in the way'; if (own(p)) continue; if (this.stood(p)) return 'Somebody is standing there'; if (!W.open(p.x, p.y) || stands.some(q => { const f = footing(q); return f.x === p.x && f.y === p.y; })) return 'Something stands in the way'; if (kept.has(`${p.x},${p.y}`)) return 'People need that square'; }
    return null;
  }
  /** Moves an object. Forced, only walls and people stop it. */
  shift(key: string, by: Pt, force = false): string | null {
    const g = this.game, o = g.objects.get(key); if (!o) return 'there is no such object'; if (force) { const m = g.story.map; if (o.squares.some(s => !m.rooms[(s.y + by.y) * m.w + s.x + by.x])) return 'there is no floor there'; if (o.prop?.on && o.squares.some(s => this.stood({ x: s.x + by.x, y: s.y + by.y }))) return 'somebody is standing there'; } else { const why = this.barred(o, by); if (why) return why; }
    const was = g.objects.marked(key).by, to = { x: (was?.x ?? 0) + by.x, y: (was?.y ?? 0) + by.y }; g.objects.mark(key, { by: to.x || to.y || o.prop?.wall ? to : undefined }); this.rebuild(); g.hazards.settle(g.objects.get(key)?.squares ?? []); return null;
  }
  /** Puts something that was off the floor down on this square. */
  drop(key: string, at: Pt) { const g = this.game, l = this.loose.find(l => `${CARGO}${l.id}` === key); if (l) { g.flags.loose = this.loose.map(o => o === l ? { ...l, x: at.x, y: at.y } : o); g.objects.mark(key, { away: undefined }); this.rebuild(); return; } const p = this.home(key); if (!p) return; const f = footing(p); g.objects.mark(key, { by: { x: at.x - f.x, y: at.y - f.y }, away: undefined }); this.rebuild(); this.game.hazards.settle(g.objects.get(key)?.squares ?? []); }
  private get loose() { return (this.game.flags.loose ?? []) as Loose[]; }
  /** Lays out the small things that were dropped. A few on one square don't hide each other. */
  private strew(m: Pick<GameMap, 'props' | 'lights'>) {
    const n = new Map<string, number>(); for (const l of this.loose) { const at = `${l.x},${l.y}`, i = n.get(at) ?? 0, [dx, dy] = [[0, 0], [-0.27, -0.16], [0.27, -0.12], [-0.22, 0.16], [0.24, 0.18]][i % 5], x = l.x + 0.5 + dx, y = l.y + 0.62 + dy, g = good(l.name); n.set(at, i + 1);
      m.props.push({ key: `${CARGO}${l.id}`, sprite: `item_${g.art}`, like: lying(l.name), x, y, flat: true }); if (g.light) m.lights.push({ x, y, radius: 5, color: FIRE, flame: [x, y - 0.25] }); }
  }
  /** Where an object stood before anybody moved it. */
  home(key: string): Prop | undefined { const m = structuredClone(this.clean) as GameMap; this.works.forEach((w, n) => this.lay(w, m, n)); stamp(m.props); this.strew(m); return m.props.find(p => p.key === key); }
  /** The nearest square to this one where the object fits. */
  vacant(o: Item, at: Pt): Pt {
    if (!o.prop?.on && !o.loose) return at; const g = this.game, kept = this.kept(), seen = new Set([`${at.x},${at.y}`]), todo = [at]; for (let i = 0; i < todo.length && i < 60; i++) { const p = todo[i]; if (g.world.open(p.x, p.y) && (o.loose || (!this.stood(p) && !kept.has(`${p.x},${p.y}`)))) return p; for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const q = { x: p.x + dx, y: p.y + dy }, k = `${q.x},${q.y}`; if (!seen.has(k) && g.world.crosses(p.x, p.y, q.x, q.y) && g.roomAt(centre(q.x, q.y))) { seen.add(k); todo.push(q); } } } return at;
  }
  /** The openings that were filled in by hand. */
  sealed() { return this.works.flatMap(w => w.make === 'edge' && w.as === 'wall' && w.sealed && this.board().edges?.[w.key] ? [w.key] : []); }
  /** Closes an opening in a wall for good, and takes away what marked it. */
  seal(key: string, thing?: string, hole?: Item) { this.game.flags.built ??= []; this.works.push({ make: 'edge', key, as: 'wall', sealed: true }, ...(thing ? [{ make: 'gone' as const, id: thing, whole: true, sealed: true as const }] : []), ...(hole ? [{ make: 'gone' as const, id: hole.id, key: hole.id, sealed: true as const }] : [])); this.rebuild(); }
  /** Opens it again, with everything that was there. The list keeps its length, since what was built is known by its place in it. */
  unseal(key: string): boolean { const i = this.works.map(w => w.make === 'edge' && w.key === key && w.as === 'wall' && !!w.sealed).lastIndexOf(true); if (i < 0) return false; this.works[i] = { make: 'edge', key, as: 'gap' }; for (let n = i + 1; n < this.works.length; n++) { const w = this.works[n]; if (w.make !== 'gone' || !w.sealed) break; this.works[n] = { make: 'edge', key, as: 'gap' }; } this.rebuild(); return true; }
  /** Puts broken things back as they were. Returns why not, if somebody is in the way. */
  mend(keys: string[]): string | null {
    const g = this.game, l = keys.flatMap(k => g.objects.get(k) ?? []); if (l.some(o => o.broken && o.prop?.on && o.squares.some(s => this.stood(s)))) return 'somebody is standing in the way';
    for (const o of l) { g.objects.heal(o.id); g.observe('object', { id: o.id, name: o.kind.name, mended: true }); } if (l.some(o => o.broken)) this.rebuild(); return null;
  }
  /** How many separate stretches of floor there are, with every door open and something standing on these squares. */
  private pieces(taken: Pt[] = []) {
    const m = this.game.story.map, W = this.game.world, seen = new Set<number>(taken.map(p => p.y * m.w + p.x)), b = m.board; let n = 0;
    for (let i = 0; i < m.rooms.length; i++) { if (!m.rooms[i] || seen.has(i) || !W.open(i % m.w, Math.floor(i / m.w))) continue; n++; const todo = [i]; seen.add(i);
      while (todo.length) { const c = todo.pop()!, x = c % m.w, y = Math.floor(c / m.w); for (const [dx, dy, k] of [[0, -1, `h:${x},${y}`], [0, 1, `h:${x},${y + 1}`], [-1, 0, `v:${x},${y}`], [1, 0, `v:${x + 1},${y}`]] as const) { const e = b.edges![k], j = (y + dy) * m.w + x + dx; if (seen.has(j) || !W.open(x + dx, y + dy) || (e && e.kind !== 'door')) continue; seen.add(j); todo.push(j); } } }
    return n;
  }
  stood(p: Pt) { const g = this.game; return [...g.bodies, ...g.world.npcs].some(b => { const s = square(b); return s.x === p.x && s.y === p.y; }); }
  /** Squares the story needs: where people work, come in, or wait. */
  kept() { const g = this.game, s = g.story; return new Set([...(s.places ?? []), ...(s.keep ?? []), ...s.things.flatMap(t => t.at), ...(s.door ? [s.door.at] : []), ...(s.hall ? [square(s.hall)] : []), ...[...this.made.values()].flatMap(r => [r.gate, r.mouth])].map(p => `${p.x},${p.y}`)); }
  private reached() { const g = this.game, W = g.world; return new Set(this.things.concat(g.story.things).filter(t => t.at.some(p => W.open(p.x, p.y) || W.beside(p.x, p.y).length)).map(t => t.id)); }
  /** The same item asked for on the same square is the same one, described better. A room's furniture is often named twice. */
  private again(d: Record<string, unknown>): boolean {
    const p = this.at(d), item = slug(d.item); if (typeof p === 'string' || d.exact === true || shape(item).flat) return false;
    const n = this.works.findIndex((w, n) => { const o = w.make === 'prop' && w.item === item && w.ask?.x === p.x && w.ask.y === p.y ? this.game.objects.get(`${w.item}@${w.x},${w.y}:${n}`) : undefined; return !!o && !o.broken; }); if (n < 0) return false;
    const w = this.works[n] as Extract<Work, { make: 'prop' }>, inside = goods(d.inside), like = own(d);
    this.works[n] = { ...w, ...(w.own ? { own: { ...like, flat: w.own.flat, wide: w.own.wide, lit: like.lit ?? w.own.lit } } : {}), ...(inside ? { in: inside } : {}) }; this.rebuild(); this.want([this.works[n]]); return true;
  }
  private report(list: Work[]): string {
    const g = this.game, m = g.story.map, own = list.find(w => w.make === 'house'), lives = own && this.made.get(own.id); if (lives) return `It is the room "${lives.id}", ${lives.w} by ${lives.h} squares, in ${this.land(lives.id)!.name}. In it: ${g.objects.list(lives.id).filter(o => !o.id.startsWith('door:')).map(o => o.id).join(', ') || 'nothing'}.`;
    const r = list.find(w => w.make === 'room') as Extract<Work, { make: 'room' }> | undefined; if (r?.land) { const p = this.plan(r); return `${r.name} (${r.id}) is a ${r.land.kind} of ${r.w} by ${r.h} squares. Streets, trees and the other houses are there by themselves. Roads: ${r.land.roads.map(w => `road:${r.id}:${w.side} to ${w.to}`).join(', ') || 'none'}. Every house is a real room with furniture, where you can put people and things: ${p.homes.filter(h => h.known && !h.hall).map(h => `${h.id} (${h.name}, ${h.w} by ${h.h})`).join(', ') || 'none with a name yet'}. ${p.homes.filter(h => !h.known).length} more can still get a name.`; }
    if (r) return `${r.name} (${r.id}) is ${r.w} by ${r.h} squares. Its ${r.way === 'passage' ? 'way in' : r.way} is at ${r.gate.x},${r.gate.y} in ${m.names[g.roomAt(centre(r.gate.x, r.gate.y)) ?? ''] ?? 'the open'}. In it: ${g.objects.list(r.id).filter(o => !o.id.startsWith('door:')).map(o => o.id).join(', ') || 'nothing'}.`;
    const p = list.at(-1); return p?.make === 'prop' ? `It stands at ${p.x},${p.y}.` : '';
  }
  private want(list: Work[]) { if (!this.trying) for (const w of list) if (w.make === 'prop' && !ITEMS[w.item] && !drawn(w.item)) this.game.observe('wanted', { name: w.item, kind: 'object', title: w.own?.like.name ?? kindOf(w.item).name, about: `${w.own?.like.about ?? ''} ${stuff(w.own?.like.of, w.own?.like.size)}`.trim(), ...(w.own?.flat ? { flat: true } : {}), ...((w.own?.wide ?? 1) > 1 ? { wide: w.own!.wide } : {}) } satisfies Wanted); }
  /** Makes one change, or says why it can't be. Nothing is left half done. */
  make(d: Record<string, unknown>): string | null {
    const g = this.game; if (g.fighting && !this.force) return 'nothing can be built during a fight'; this.said = ''; if (d.make === 'place') return this.place_in(d); if (d.make === 'prop' && this.again(d)) { this.said = 'It was there already, and is described like this now.'; return null; } const list = this.read(d); if (typeof list === 'string') return list;
    const kept = this.kept(), n = this.works.length, pieces = this.pieces(), reached = this.reached(); for (const w of list) if (w.make === 'prop' && !list.some(l => l.make === 'room')) { const k = shape(w.item, w.own); if (k.solid) for (let i = 0; i < (k.wide ?? 1); i++) { const p = { x: w.x + i, y: w.y }; if ((!this.force && kept.has(`${p.x},${p.y}`)) || this.stood(p)) return 'somebody needs that square'; if (!g.world.open(p.x, p.y)) return 'something already stands there'; } if (k.wall !== undefined && this.board().edges?.[`h:${w.x},${w.y}`]?.kind !== 'wall') return `${w.item} needs a wall above it`; }
    this.game.flags.built ??= []; const undo = (why: string) => { this.works.splice(n); this.rebuild(); return why; }; this.works.push(...list); for (const w of list) if (w.make === 'gone' && w.key) { g.objects.forget(w.key); g.flags.loose = this.loose.filter(l => `${CARGO}${l.id}` !== w.key); }
    try { this.rebuild(); } catch { return undo('it made no sense'); }
    const room = list.find(w => w.make === 'room') as Extract<Work, { make: 'room' }> | undefined; if (!this.force && this.pieces() > pieces + (room?.way === 'passage' ? 1 : 0)) return undo('it would cut part of the place off');
    if (list.length === 1 && list[0].make === 'prop' && d.exact !== true && this.pieces() > pieces) return undo('there is no space for it where people can still get past. To block the way on purpose, add "exact":true');
    const now = this.reached(), dropped = new Set(list.flatMap(w => w.make === 'gone' ? [w.id] : [])); for (const id of reached) if (!this.force && !now.has(id) && !dropped.has(id)) return undo(`nobody could reach "${id}" any more`);
    for (const h of room?.land ? this.plan(room).homes : []) if (h.lock) this.memo.locks[h.id] = h.lock; const own = list.find(w => w.make === 'house'); if (own) { if (own.lock) this.memo.locks[own.id] = own.lock; else delete this.memo.locks[own.id]; for (const f of (Array.isArray(d.furniture) ? d.furniture as Record<string, unknown>[] : []).slice(0, 14)) this.make({ ...f, make: 'prop', room: own.id }); }
    if (room) { if (room.lock && room.way === 'door') this.memo.locks[room.id] = room.lock; const bad: string[] = []; for (const f of (Array.isArray(d.furniture) ? d.furniture as Record<string, unknown>[] : []).slice(0, 14)) { const why = this.make({ ...f, make: 'prop', room: room.id }); if (why) bad.push(why); } }
    if (!this.trying) for (const w of list) if (w.make === 'prop') for (const n of w.in ?? []) this.draw(n);
    this.want(list); this.said = this.report(list); if (room?.land && room.by && !this.trying) this.lift(room);
    return null;
  }
  private trying = false;
  /** The mist on a road is gone. Whoever waits in front of it can walk on. */
  private lift(to: Extract<Work, { make: 'room' }>) { const g = this.game, here = this.land(g.room)?.id; /* There before anybody answered: the question goes away, and they walk on. */ if (this.box && g.scene === this.box && this.before === to.by) { g.scene = null; this.onward = to.by; } this.box = g.scene && this.box; if (here && to.by!.startsWith(`road:${here}:`)) for (const w of to.land!.roads) this.ahead(`road:${to.id}:${w.side}`, false, '', true); if (this.hoping === to.by) this.hoping = ''; if (this.awaited === to.by) this.awaited = ''; if (!here || !to.by!.startsWith(`road:${here}:`) || !this.memo.entered.includes(here)) return; if (this.told === to.by) this.told = ''; g.say('good', `The mist lifts. The way to ${amid(to.name)} is open.`); g.heard('good'); }
  /** Asks for a picture of a small thing that has none yet. */
  draw(name: string) { const k = good(name); if (!drawn(`item_${k.art}`)) this.game.observe('wanted', { name: `item_${k.art}`, kind: 'object', title: name, about: `A small thing lying on the floor, seen from above. ${k.about}`, flat: true } satisfies Wanted); }
  /** Tries a whole plan and takes it all back. Returns what would go wrong. */
  trial(list: Record<string, unknown>[]): string[] {
    this.trying = true; const flags = structuredClone(this.game.flags), wrong = list.flatMap(d => { if (d.make === 'person') return []; const why = this.make(d); return why ? [`${String(d.make)} "${word(d.id ?? d.item, 30)}": ${why}`] : []; });
    this.trying = false; this.game.flags = flags; this.rebuild(); return wrong;
  }

  // ---- What can be done with it ----
  private ways(r: Extract<Work, { make: 'room' }>): Thing[] {
    const g = this.game, seen = () => this.memo.entered.includes(r.id), other = g.story.map.names[g.roomAt(centre(r.gate.x, r.gate.y)) ?? ''] ?? 'the way back';
    if (r.way === 'gap') return [];
    if (r.land) {
      const p = this.plan(r), put = (q: Pt) => ({ x: r.x + q.x, y: r.y + q.y }), home = g.roomAt(centre(r.gate.x, r.gate.y)), list: Thing[] = [];
      for (const w of r.land.roads) { const id = `road:${r.id}:${w.side}`, on = this.beyond(id); list.push({ id, label: on ? `To ${amid(on.name)}` : `To ${amid(w.to)} (in the mist)`, at: (p.ends[w.side] ?? []).map(put), about: on ? `Leads to ${amid(on.name)}.` : `Leads to ${amid(w.to)}. Nobody has written that place yet.`, ...(on ? { leads: on.id } : {}), use: () => { this.told = ''; this.cross(id); } }); }
      if (!r.by) { const back = () => { const l = [r.gate, ...g.world.beside(r.gate.x, r.gate.y)].filter(q => g.world.open(q.x, q.y) && g.roomAt(centre(q.x, q.y)) === home); g.move(l.slice(0, 4), 'up'); g.checkpoint(); }; list.push({ id: `back:${r.id}`, label: r.land.hall?.name ?? `Back to ${other}`, at: [r.mouth], about: 'The way back in.', leads: home ?? undefined, use: back });
        if (!r.quiet) list.push({ id: `way:${r.id}`, label: seen() ? r.name : 'A way out', at: [r.gate], about: `Leads to ${amid(r.name)}.`, leads: r.id, use: () => this.travel(r, r.mouth, 'down') }); }
      return list;
    }
    if (r.way === 'passage') { const go = (to: Pt, room: string) => { const l = g.world.beside(to.x, to.y).filter(p => g.roomAt(centre(p.x, p.y)) === room), all = [...(g.world.open(to.x, to.y) ? [to] : []), ...l]; g.move(all.slice(0, 4), 'down'); g.checkpoint(); };
      return [...(r.by ? [] : [{ id: `way:${r.id}`, label: seen() ? r.name : 'A way on', at: [r.gate], about: `Leads to ${amid(r.name)}.`, leads: r.id, use: () => go(r.mouth, r.id) }]), { id: `back:${r.id}`, label: `Back to ${other}`, at: [r.mouth], leads: g.roomAt(centre(r.gate.x, r.gate.y)) ?? undefined, use: () => go(r.gate, g.roomAt(centre(r.gate.x, r.gate.y))!) }]; }
    const shut = () => { const e = this.board().edges?.[r.key!]; return e?.kind === 'door' && !e.open; }, open = () => { delete this.memo.locks[r.id]; g.door(r.key!, true); };
    const use = () => { const dc = this.memo.locks[r.id]; if (!dc) { open(); if (r.house) g.world.go(r.mouth.x, r.mouth.y); return; } const rogue = g.party.find(b => b.id === 'rogue' && !b.down), force = () => { if (g.check(g.leader.id, 'str', dc).ok) { g.tell('Wood splinters, and the door gives way.'); open(); } else g.tell('The door shudders, and holds.'); g.witness(2, `${g.name(g.leader.id)} threw their weight against a locked door.`); };
      g.ask({ title: 'A locked door', text: 'It doesn\'t move. Somebody wanted this door to stay shut.', choices: [{ label: 'Force it open', hint: `Strength, ${dc} or more. Everyone will hear it`, run: force }, ...(rogue ? [{ label: `Let ${g.the('rogue')} pick the lock`, hint: `Dexterity, ${dc} or more`, run: () => { if (g.check('rogue', 'dex', dc).ok) { g.tell('A click, and the lock turns.'); open(); } else g.tell('The lock is stubborn. Not this time.'); } }] : []), { label: 'Leave it', run() {} }] }); };
    return [{ id: `door:${r.id}`, label: r.house ? r.name : 'Door', at: [r.gate], about: r.house && r.about ? r.about : 'A closed door.', leads: r.id, show: shut, use }];
  }
  private thing(w: Extract<Work, { make: 'thing' }>): Thing {
    const g = this.game; return { id: w.id, label: w.label, at: [w.at], about: w.about, ...(w.options.length ? {} : { plain: true, show: () => !g.objects.gone([w.at]) }), use: () => {
      const done = this.memo.done[w.id] ?? [], left = w.options.map((o, i) => ({ o, i })).filter(({ i }) => !done.includes(i)); g.ask({ title: w.label, text: w.text, choices: [...left.map(({ o, i }) => { const lacks = !!o.need && !g.stash.some(s => s.toLowerCase().includes(o.need.toLowerCase()));
        return { label: o.label, ...(lacks ? { hint: `You need: ${o.need}` } : o.stat ? { hint: `${o.stat.length === 3 ? { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' }[o.stat as 'str'] : o.stat[0].toUpperCase() + o.stat.slice(1)}, ${o.dc} or more` } : {}), run: () => { if (lacks) return g.tell(`That needs something you don't have: ${o.need}.`); this.choose(w.id, i, o); } }; }), { label: left.length ? 'Leave it' : 'Close', run() {} }] }); } };
  }
  private choose(id: string, i: number, o: Option) {
    const g = this.game, ok = !o.stat || g.check(g.leader.id, o.stat as 'str', o.dc).ok, words = ok ? o.win : o.lose; if (words) g.tell(words); const next = ok ? o.then : o.or;
    if (ok && !next.some(d => d.do === 'write')) (this.memo.done[id] ??= []).push(i); for (const d of next) this.game.powers.run(d); g.witness(1, `${g.name(g.leader.id)} did this: ${o.label}. It ${ok ? 'worked' : 'failed'}.`); if (!g.fighting && !g.over) g.checkpoint();
  }
  /** Walking off the edge where a road leaves is enough. */
  private leaving() { const g = this.game, r = g.room ? this.made.get(g.room) : undefined; if (!r?.land || g.fighting || g.scene || g.over) return; const s = square(g.leader), side = SIDES_OF.find(d => this.plan(r).ends[d]?.some(p => r.x + p.x === s.x && r.y + p.y === s.y)); if (side) this.cross(`road:${r.id}:${side}`); else if (this.told) { const w = this.road(this.told); if (!w || dist(s, this.landing(w.land, w.side)) > 4) this.told = ''; } }
  /** The first time the party walks into a new place. */
  tick() {
    if (this.onward) { const id = this.onward; this.onward = ''; this.told = ''; this.cross(id); }
    this.leaving(); if (this.awaited && this.game.time - this.since > (this.helped() ? 150 : 10) && !this.game.fighting && !this.game.scene) { const id = this.awaited; this.awaited = ''; if (!this.beyond(id)) this.plainly(id); } const g = this.game, r = g.room ? this.made.get(g.room) : undefined; if (!r || g.fighting || g.scene || this.memo.entered.includes(r.id)) return; this.memo.entered.push(r.id); if (r.enter.length) g.world.halt(); if (r.about) g.tell(r.about); for (const d of r.enter) g.powers.run(d); for (const w of r.land?.roads ?? []) this.ahead(`road:${r.id}:${w.side}`);
    for (const t of this.game.story.things) if (t.id === `way:${r.id}`) t.label = r.name; if (!g.fighting && !g.over) g.checkpoint();
  }
}
/** Rooms on the same level share one view and one map page. */
export const levelOf = (m: GameMap, room: string) => m.level?.[room] ?? (m.bright.includes(room) ? 'up' : 'down');
