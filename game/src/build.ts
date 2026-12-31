/**
 * Lets the dungeon master change the map while the game runs: rooms, doors, walls, furniture, and things to look at and use.
 * Every change is kept as data and replayed over a clean copy of the campaign's map, so it can be saved, taken back, and thrown out if it
 * would break something. A change only stays if nobody is walled in, nothing is standing in it, and everything in the story can still be reached.
 */
import { abilities, skills, type Board, type Edge, type Tile } from '../../rules-engine/src/index';
import type { Game, Thing } from './game';
import type { GameMap, Light, Prop } from './place';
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
  torch: { sprite: 'torch', wall: 0.5, light: { radius: 7, color: FIRE } }, banner: { sprite: 'banner', wall: 0.2 }, window: { sprite: 'window', wall: 0.6 }, chains: { sprite: 'chains', wall: 0.4 }, slate: { sprite: 'slate', wall: 0.55 }, bottles: { sprite: 'bottles', wall: 0.55 }, door: { sprite: 'door_front_closed', wall: 0.02 },
};
export const FLOORS = ['boards', 'stone', 'tower', 'dirt', 'grass'] as const, LIGHTS = ['bright', 'dim', 'dark'] as const, MAKES = ['room', 'thing', 'prop', 'clear', 'edge', 'remove', 'person'] as const;
/** What a check can test. */ export const TESTS = [...abilities, ...Object.keys(skills)];
type Dir = 'n' | 'e' | 's' | 'w';
interface Option { label: string; stat: string; dc: number; need: string; win: string; lose: string; then: Deed[]; or: Deed[] }
type Work = { make: 'room'; id: string; name: string; about: string; x: number; y: number; w: number; h: number; way: 'door' | 'gap' | 'passage'; key?: string; gate: Pt; mouth: Pt; floor: typeof FLOORS[number]; light: typeof LIGHTS[number]; enter: Deed[]; lock: number; level: string }
  | { make: 'prop'; item: string; x: number; y: number; id?: string } | { make: 'clear'; x: number; y: number } | { make: 'edge'; key: string; as: 'wall' | 'gap' | 'door' }
  | { make: 'thing'; id: string; label: string; about: string; at: Pt; text: string; options: Option[] } | { make: 'gone'; id: string; /** Its furniture goes too. */ whole?: boolean };

const LONGEST = 90, MOST = 80, SPARE = 14;
const word = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '', whole = (v: unknown, lo: number, hi: number, or: number) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v as number))) : or;
const name = (v: unknown) => word(v, 30).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), one = <T extends string>(v: unknown, l: readonly T[], or: T) => l.includes(v as T) ? v as T : or;
const beyond = (p: Pt, d: Dir): Pt => ({ x: p.x + (d === 'e' ? 1 : d === 'w' ? -1 : 0), y: p.y + (d === 's' ? 1 : d === 'n' ? -1 : 0) });
const between = (p: Pt, d: Dir) => d === 'n' ? `h:${p.x},${p.y}` : d === 's' ? `h:${p.x},${p.y + 1}` : d === 'w' ? `v:${p.x},${p.y}` : `v:${p.x + 1},${p.y}`;

export const BUILDING = `Every form has all its fields. Leave out nothing; use "" or 0 or [] for what you don't need. x and y are squares of 5 feet. With "room" set to the id of a room you make, they count from that room's top left corner (0,0). With room "" they are the map's own numbers, as in the lists above.
{"make":"room","id","name","about","from","side","way","w","h","floor","light","lock","furniture","enter"}: a new place, inside or outside. about = what the heroes see on first entering, 45 words at most. from = the thing, place or "x,y" it opens from. side = the wall n/e/s/w it lies behind, or "" if that doesn't matter. North is up on the map. way = door, gap (an open hole), or passage (a ladder, trapdoor or path to somewhere further away). w, h = 3 to 10 squares. floor = ${FLOORS.join('/')}. light = ${LIGHTS.join('/')}. lock = 0, or the difficulty 8 to 20 to break or pick a locked door. furniture = [{"item","x","y"}]. enter = deeds that happen the first time the heroes walk in, such as monsters.
{"make":"thing","id","label","room","x","y","item","text","about","options"}: something to look at or use. item = what it looks like, or "" only for marks, smells and things already there. If your words name an object, choose the item closest to it. Reusing an id replaces that thing. options = [{"label","stat","dc","need","win","lose","then","or"}]: what heroes can do with it. stat = "" for no check, or one of ${TESTS.join('/')}. need = something they must have found first, or "". win and lose = what happens, in words. then and or = deeds that follow.
{"make":"prop","item","room","x","y"}: furniture. {"make":"clear","room","x","y"}: removes furniture there. {"make":"edge","room","x","y","side","as"}: the wall on side n/e/s/w of a square becomes a wall, gap or door.
{"make":"remove","id"}: takes away a thing.
{"make":"person","id","name","look","role","hello","tough","room","x","y"}: somebody who is already there. look and tough are as in create.
Items: ${Object.keys(ITEMS).join(', ')}. ${Object.keys(ITEMS).filter(k => ITEMS[k].wall).join(', ')} hang on the wall and only go in a room's top row (y 0).`;

export class Builder {
  /** Goes up whenever the map changes, so the page knows to draw it again. */
  version = 0; /** An order from the owner may break the story. */ force = false; /** Set by the page: something the heroes reached that nobody has worked out yet. */ write: (what: string) => void = () => {};
  private readonly clean: Omit<GameMap, 'wall'>; private readonly things: Thing[]; private readonly board: () => Board; private made = new Map<string, Extract<Work, { make: 'room' }>>();
  constructor(private game: Game) {
    // Empty columns on the right, so there is somewhere to build to the east. The width never changes after this, because saves count squares by it.
    const M = game.story.map, wide = M.w + SPARE, spread = <T,>(l: T[], or: T) => Array.from({ length: M.h }, (_, y) => [...l.slice(y * M.w, (y + 1) * M.w), ...Array<T>(SPARE).fill(or)]).flat(), tiles = { ...M.board.tiles };
    for (let y = 0; y < M.h; y++) for (let x = M.w; x < wide; x++) tiles[`${x},${y}`] = { wall: true }; M.rooms = spread(M.rooms, null); M.floors = spread(M.floors, ''); M.w = wide; M.board = { ...M.board, tiles, width: wide }; game.state.board = M.board;
    const { wall, ...rest } = game.story.map, m = game.story.map; this.clean = structuredClone(rest); this.things = [...game.story.things]; this.board = () => game.state.board;
    m.wall = (room, x) => { const r = this.made.get(room); return r ? r.floor === 'boards' || r.floor === 'grass' || r.floor === 'stone' ? 'wall' : 'wall_cracked' : wall?.(room, x) ?? 'wall'; };
  }
  private get works(): Work[] { return (this.game.flags.built ?? []) as Work[]; }
  private get memo() { return (this.game.flags.places ??= { entered: [], locks: {}, done: {} }) as { entered: string[]; locks: Record<string, number>; done: Record<string, number[]> }; }
  /** What stands in a room, in plain words. */
  furniture(room: string | null): string { const m = this.game.story.map, names = new Map(Object.entries(ITEMS).map(([k, v]) => [v.sprite, k])), n = new Map<string, number>(); for (const p of m.props) { const y = Math.floor(p.y - (p.wall ? -0.9 : 0.05)), w = names.get(p.sprite) ?? p.sprite.replace(/(_\d+|_closed|_front)+$/, ''); if (!p.hidden && m.rooms[y * m.w + Math.floor(p.x)] === room) n.set(w, (n.get(w) ?? 0) + 1); } return [...n].map(([k, c]) => `${c > 1 ? `${c} ` : ''}${k.replace(/_/g, ' ')}`).join(', '); }
  get rooms() { return [...this.made.keys()]; }
  about(room: string | null) { return room ? this.made.get(room)?.about : undefined; }

  // ---- Reading what the dungeon master asked for ----
  private corner(room: string): Pt | null { if (!room) return { x: 0, y: 0 }; const m = this.game.story.map; let x = Infinity, y = Infinity; m.rooms.forEach((r, i) => { if (r === room) { x = Math.min(x, i % m.w); y = Math.min(y, Math.floor(i / m.w)); } }); return x < Infinity ? { x, y } : null; }
  private at(d: Record<string, unknown>): Pt | string {
    const room = name(d.room), c = this.corner(room), m = this.game.story.map; if (!c) return `there is no room "${room}"`; const n = { x: Math.round(Number(d.x)), y: Math.round(Number(d.y)) }, near = { x: c.x + n.x, y: c.y + n.y }, of = (q: Pt) => q.x >= 0 && q.x < m.w ? m.rooms[q.y * m.w + q.x] : null;
    // Naming a room and still counting by the map's own numbers is an easy slip, and it's clear what was meant.
    const p = room && of(near) !== room && of(n) === room ? n : near, r = of(p);
    return !Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < 0 || p.x >= m.w || !r || (room && r !== room) ? `square ${d.x},${d.y} is not inside ${room ? `the room "${room}"` : 'any room'}` : p;
  }
  /** The nearest square of the same room where an item fits. */
  private fit(item: string, p: Pt): Pt {
    const g = this.game, m = g.story.map, k = ITEMS[item], room = m.rooms[p.y * m.w + p.x], kept = this.kept(), wide = k.wide ?? 1, E = this.board().edges ?? {};
    const ok = (q: Pt) => wallItem(item) ? E[`h:${q.x},${q.y}`]?.kind === 'wall' && !m.props.some(o => o.wall && Math.abs(o.x - q.x - 0.5) < 0.8 && Math.abs(o.y - q.y) < 1) : !k.solid || Array.from({ length: wide }, (_, i) => ({ x: q.x + i, y: q.y })).every(s => m.rooms[s.y * m.w + s.x] === room && !kept.has(`${s.x},${s.y}`) && !this.stood(s) && g.world.open(s.x, s.y));
    if (ok(p)) return p; const near = m.rooms.flatMap((r, i) => r === room ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : []).filter(q => dist(q, p) < (wallItem(item) ? 7 : 2.5) && ok(q)).sort((a, b) => dist(a, p) - dist(b, p)); return near[0] ?? p;
  }
  private options(v: unknown): Option[] {
    return (Array.isArray(v) ? v as Record<string, unknown>[] : []).slice(0, 4).flatMap(o => { const label = word(o?.label, 60); if (!label) return []; const stat = TESTS.find(s => s === o.stat) ?? ''; return [{ label, stat, dc: stat ? whole(o.dc, 5, 25, 12) : 0, need: word(o.need, 40), win: word(o.win, 300), lose: word(o.lose, 300), then: readDeeds(o.then), or: readDeeds(o.or) }]; });
  }
  /** The middle of a free square of a room. */
  inside(room: string, x: number, y: number): Pt | null { const p = this.at({ room, x, y }); if (typeof p === 'string') return null; const m = this.game.story.map, here = m.rooms[p.y * m.w + p.x], ok = (q: Pt) => this.game.world.open(q.x, q.y) && !this.stood(q); if (ok(p)) return centre(p.x, p.y);
    const l = m.rooms.flatMap((r, i) => r === here ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : []).filter(q => dist(q, p) < 4 && ok(q)).sort((a, b) => dist(a, p) - dist(b, p)); return l[0] ? centre(l[0].x, l[0].y) : null; }
  /** Finds a place for a new room: against a wall near `from` if there is space, or further away behind a passage. */
  private place(d: Record<string, unknown>): Work | string {
    const g = this.game, m = g.story.map, id = name(d.id), title = word(d.name, 40), from = word(d.from, 40), thing = g.story.things.find(t => t.id === from), start = thing ? centre(thing.at[0].x, thing.at[0].y) : g.powers.spot(from) ?? { ...g.leader };
    if (!id || !title) return 'a room needs an id and a name'; if (m.names[id]) return `there is already a room "${id}"`; if (this.made.size >= 12) return 'there are enough new rooms already';
    const home = g.roomAt(start) ?? g.room; if (!home) return `"${from}" is not in a room`; const w = whole(d.w, 3, 10, 5), h = whole(d.h, 3, 10, 5), level = levelOf(m, home), board = this.board(), reach = this.kept(), want = ['n', 'e', 's', 'w'].find(s => s === d.side);
    const free = (x: number, y: number, w: number, h: number) => { if (x < 1 || y < 2 || x + w > m.w - 1 || y + h > LONGEST) return false; for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) { const r = m.rooms[j * m.w + i]; if (r && (i >= x && j >= y && i < x + w && j < y + h || levelOf(m, r) !== level)) return false; } return true; };
    const solid = (p: Pt) => { const t = board.tiles[`${p.x},${p.y}`]; return !!t?.solid || !!t?.wall; }, squares: Pt[] = []; m.rooms.forEach((r, i) => { const p = { x: i % m.w, y: Math.floor(i / m.w) }; if (r === home && !solid(p)) squares.push(p); }); squares.sort((a, b) => dist(centre(a.x, a.y), start) - dist(centre(b.x, b.y), start));
    const rest = { make: 'room' as const, id, name: title, about: word(d.about, 400), floor: one(d.floor, FLOORS, 'stone'), light: one(d.light, LIGHTS, 'dim'), enter: readDeeds(d.enter), lock: d.lock ? whole(d.lock, 8, 20, 12) : 0 };
    let best: { cost: number; work: Work } | null = null;
    if (d.way !== 'passage') for (const p of squares) {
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
    const gate = squares.find(p => !reach.has(`${p.x},${p.y}`) && !this.stood(p) && !m.props.some(q => q.flat && Math.floor(q.x) === p.x && Math.floor(q.y - 0.1) === p.y)), y = m.h + 2; if (!gate) return 'there is no free floor for a way in'; if (y + h > LONGEST) return 'the map is as big as it can be';
    return { ...rest, x: 2, y, w, h, way: 'passage', gate, mouth: { x: 2 + Math.floor(w / 2), y: y + h - 1 }, level: `place:${id}` };
  }
  /** Turns one form into changes. */
  private read(d: Record<string, unknown>): Work[] | string {
    const g = this.game, m = g.story.map;
    switch (d.make) {
      case 'room': {
        const r = this.place(d); if (typeof r === 'string') return r; const from = word(d.from, 40), old = this.works.some(w => w.make === 'thing' && w.id === from) || g.story.loose?.includes(from) ? [{ make: 'gone' as const, id: from }] : [], R = r as Extract<Work, { make: 'room' }>;
        return [...old, r, ...(R.light === 'dim' ? [{ make: 'prop' as const, item: 'torch', x: R.x + (R.mouth.x === R.x + Math.floor(R.w / 2) ? 0 : Math.floor(R.w / 2)), y: R.y }] : [])];
      }
      case 'thing': {
        const id = name(d.id), label = word(d.label, 40), p = this.at(d), text = word(d.text, 500); if (!id || !label || !text) return 'a thing needs an id, a label and a text'; if (typeof p === 'string') return p;
        if (this.things.some(t => t.id === id) && !g.story.loose?.includes(id) && !this.force) return `"${id}" belongs to the story and can't be replaced`; const item = word(d.item, 20); if (item && !ITEMS[item]) return `there is no item "${item}"`;
        const spot = item ? this.fit(item, p) : p; return [{ make: 'gone', id }, ...(item ? [{ make: 'prop' as const, item, ...spot, id: `thing:${id}` }] : []), { make: 'thing', id, label, about: word(d.about, 160), at: spot, text, options: this.options(d.options) }];
      }
      case 'prop': { const p = this.at(d), item = word(d.item, 20); return typeof p === 'string' ? p : ITEMS[item] ? [{ make: 'prop', item, ...this.fit(item, p) }] : `there is no item "${item}"`; }
      case 'remove': { const id = word(d.id, 30), t = g.story.things.find(t => t.id === id); if (!t) return `there is no thing "${id}"`; return !this.force && this.things.includes(t) && !g.story.loose?.includes(id) ? `"${id}" belongs to the story and can't be removed` : [{ make: 'gone', id, whole: true }]; }
      case 'clear': { const p = this.at(d); return typeof p === 'string' ? p : [{ make: 'clear', ...p }]; }
      case 'edge': { const p = this.at(d); if (typeof p === 'string') return p; const side = one(d.side, ['n', 'e', 's', 'w'] as const, 'n'), o = beyond(p, side), as = one(d.as, ['wall', 'gap', 'door'] as const, 'wall'); if (!m.rooms[o.y * m.w + o.x]) return 'there is nothing beyond that wall. Make a room there instead'; const key = between(p, side); return this.clean.board.edges?.[key]?.kind === 'door' && !this.force ? 'that door belongs to the story' : [{ make: 'edge', key, as }]; }
      default: return `"${String(d.make)}" can't be built`;
    }
  }

  // ---- Changing the map ----
  private lay(w: Work, m: GameMap) {
    const tiles = m.board.tiles as Record<string, Tile>, edges = m.board.edges as Record<string, Edge>, tile = (x: number, y: number, t: Tile) => { tiles[`${x},${y}`] = { ...tiles[`${x},${y}`], ...t }; };
    if (w.make === 'room') {
      const rows = w.y + w.h + 1; while (m.h < rows) { for (let x = 0; x < m.w; x++) { m.rooms.push(null); m.floors.push(''); tile(x, m.h, { wall: true }); } m.h++; } m.board = { ...m.board, width: m.w, height: m.h };
      for (let y = w.y; y < w.y + w.h; y++) for (let x = w.x; x < w.x + w.w; x++) { const i = y * m.w + x; m.rooms[i] = w.id; tiles[`${x},${y}`] = { light: w.light }; m.floors[i] = w.floor === 'boards' ? `tile_boards_${(x + y) % 3}` : w.floor === 'tower' ? `tile_tower_${(x * 7 + y * 3) % 3}` : w.floor === 'stone' ? (x * 7 + y * 5) % 6 ? 'floor' : 'floor_cracked' : `${w.floor === 'grass' ? 'grass:' : ''}tile_dirt_${(x * 3 + y) % 4}`; }
      for (let x = w.x; x < w.x + w.w; x++) for (const y of [w.y, w.y + w.h]) edges[`h:${x},${y}`] ??= { kind: 'wall' }; for (let y = w.y; y < w.y + w.h; y++) for (const x of [w.x, w.x + w.w]) edges[`v:${x},${y}`] ??= { kind: 'wall' };
      if (w.key) { if (w.way === 'gap') delete edges[w.key]; else edges[w.key] = { kind: 'door', open: false }; } else { m.floors[w.mouth.y * m.w + w.mouth.x] = 'tile_steps'; m.props.push({ sprite: 'hatch_open', x: w.gate.x + 0.5, y: w.gate.y + 1.02, flat: true, id: `way:${w.id}` }); }
      m.names[w.id] = w.name; (m.level ??= {})[w.id] = w.level; if (w.light === 'bright') m.bright.push(w.id); this.made.set(w.id, w);
    } else if (w.make === 'prop') {
      const k = ITEMS[w.item], wide = k.wide ?? 1; m.props.push({ sprite: k.sprite, x: w.x + wide / 2, y: w.y + (k.wall !== undefined ? -k.wall : k.flat ? 0.9 : 0.92), ...(w.id ? { id: w.id } : {}), ...(k.flat ? { flat: true } : {}), ...(k.wall !== undefined ? { wall: true } : {}), ...(k.seat ? { seat: true } : {}) });
      if (k.solid) for (let i = 0; i < wide; i++) tile(w.x + i, w.y, { solid: true, cover: 2 }); if (k.light) m.lights.push({ ...k.light, x: w.x + 0.5, y: w.y + (k.wall !== undefined ? 0.1 : 0.8), flame: [w.x + 0.5, w.y + (k.wall !== undefined ? -1.5 : -0.3)] });
    } else if (w.make === 'clear') {
      const near = (p: Prop) => !p.wall && Math.abs(p.x - w.x - 0.5) < 0.8 && Math.floor(p.y - 0.05) === w.y, hit = m.props.filter(p => near(p) && (!p.id || p.id.startsWith('thing:'))); m.props = m.props.filter(p => !hit.includes(p));
      for (const x of [w.x - 1, w.x, w.x + 1]) if (x === w.x || hit.some(p => Math.abs(p.x - x - 0.5) < 0.6)) { const t = { ...tiles[`${x},${w.y}`] }; delete t.solid; delete t.cover; delete t.difficult; tiles[`${x},${w.y}`] = t; }
      m.lights = m.lights.filter(l => l.steady || Math.abs(l.x - w.x - 0.5) > 0.6 || Math.floor(l.y) !== w.y);
    } else if (w.make === 'edge') { if (w.as === 'gap') delete edges[w.key]; else edges[w.key] = w.as === 'door' ? { kind: 'door', open: false } : { kind: 'wall' }; }
    else if (w.make === 'gone') { const old = m.props.filter(p => p.id === `thing:${w.id}` || (w.whole && p.id === w.id)); m.props = m.props.filter(p => !old.includes(p)); for (const p of old) if (!p.flat && !p.wall) { const k = `${Math.floor(p.x)},${Math.floor(p.y - 0.05)}`, t = { ...tiles[k] }; delete t.solid; delete t.cover; tiles[k] = t; } }
  }
  /** Puts the campaign's map back, and every change since on top of it. Doors stay as they are now. */
  rebuild() {
    const g = this.game, m = g.story.map, was = this.board().edges ?? {}; this.made.clear(); delete m.level; Object.assign(m, structuredClone(this.clean)); for (const w of this.works) this.lay(w, m);
    for (const [k, e] of Object.entries(m.board.edges!)) { const o = was[k]; if (e.kind === 'door' && o?.kind === 'door') m.board.edges![k] = { ...e, open: o.open }; }
    g.state = { ...g.state, board: { ...m.board } }; const gone = new Set<string>(), own = new Map<string, Thing>(); for (const w of this.works) if (w.make === 'gone') { gone.add(w.id); own.delete(w.id); } else if (w.make === 'thing') own.set(w.id, this.thing(w));
    g.story.things.splice(0, g.story.things.length, ...this.things.filter(t => !gone.has(t.id)), ...own.values(), ...[...this.made.values()].flatMap(r => this.ways(r))); this.version++;
  }
  /** How many separate stretches of floor there are, with every door open. */
  private pieces() {
    const m = this.game.story.map, W = this.game.world, seen = new Set<number>(), b = m.board; let n = 0;
    for (let i = 0; i < m.rooms.length; i++) { if (seen.has(i) || !W.open(i % m.w, Math.floor(i / m.w))) continue; n++; const todo = [i]; seen.add(i);
      while (todo.length) { const c = todo.pop()!, x = c % m.w, y = Math.floor(c / m.w); for (const [dx, dy, k] of [[0, -1, `h:${x},${y}`], [0, 1, `h:${x},${y + 1}`], [-1, 0, `v:${x},${y}`], [1, 0, `v:${x + 1},${y}`]] as const) { const e = b.edges![k], j = (y + dy) * m.w + x + dx; if (seen.has(j) || !W.open(x + dx, y + dy) || (e && e.kind !== 'door')) continue; seen.add(j); todo.push(j); } } }
    return n;
  }
  private stood(p: Pt) { const g = this.game; return [...g.bodies, ...g.world.npcs].some(b => { const s = square(b); return s.x === p.x && s.y === p.y; }); }
  /** Squares the story needs: where people work, come in, or wait. */
  private kept() { const g = this.game, s = g.story; return new Set([...(s.places ?? []), ...(s.keep ?? []), ...s.things.flatMap(t => t.at), ...(s.door ? [s.door.at] : []), ...(s.hall ? [square(s.hall)] : []), ...[...this.made.values()].flatMap(r => [r.gate, r.mouth])].map(p => `${p.x},${p.y}`)); }
  private reached() { const g = this.game, W = g.world; return new Set(this.things.concat(g.story.things).filter(t => t.at.some(p => W.open(p.x, p.y) || W.beside(p.x, p.y).length)).map(t => t.id)); }
  /** Makes one change, or says why it can't be. Nothing is left half done. */
  make(d: Record<string, unknown>): string | null {
    const g = this.game; if (g.fighting && !this.force) return 'nothing can be built during a fight'; if (this.works.length >= MOST) return 'the world has changed enough'; const list = this.read(d); if (typeof list === 'string') return list;
    const kept = this.kept(), n = this.works.length, pieces = this.pieces(), reached = this.reached(); for (const w of list) if (w.make === 'prop' && !list.some(l => l.make === 'room')) { const k = ITEMS[w.item]; if (k.solid) for (let i = 0; i < (k.wide ?? 1); i++) { const p = { x: w.x + i, y: w.y }; if ((!this.force && kept.has(`${p.x},${p.y}`)) || this.stood(p)) return 'somebody needs that square'; if (!g.world.open(p.x, p.y)) return 'something already stands there'; } if (k.wall !== undefined && this.board().edges?.[`h:${w.x},${w.y}`]?.kind !== 'wall') return `${w.item} needs a wall above it`; }
    this.game.flags.built ??= []; const undo = (why: string) => { this.works.splice(n); this.rebuild(); return why; }; this.works.push(...list);
    try { this.rebuild(); } catch { return undo('it made no sense'); }
    const room = list.find(w => w.make === 'room') as Extract<Work, { make: 'room' }> | undefined; if (!this.force && this.pieces() > pieces + (room?.way === 'passage' ? 1 : 0)) return undo('it would cut part of the place off');
    const now = this.reached(), dropped = new Set(list.flatMap(w => w.make === 'gone' ? [w.id] : [])); for (const id of reached) if (!this.force && !now.has(id) && !dropped.has(id)) return undo(`nobody could reach "${id}" any more`);
    if (room) { if (room.lock && room.way === 'door') this.memo.locks[room.id] = room.lock; const bad: string[] = []; for (const f of (Array.isArray(d.furniture) ? d.furniture as Record<string, unknown>[] : []).slice(0, 14)) { const why = this.make({ make: 'prop', item: f?.item, room: room.id, x: f?.x, y: f?.y }); if (why) bad.push(why); } }
    return null;
  }
  /** Tries a whole plan and takes it all back. Returns what would go wrong. */
  trial(list: Record<string, unknown>[]): string[] {
    const flags = structuredClone(this.game.flags), wrong = list.flatMap(d => { if (d.make === 'person') return []; const why = this.make(d); return why ? [`${String(d.make)} "${word(d.id ?? d.item, 30)}": ${why}`] : []; });
    this.game.flags = flags; this.rebuild(); return wrong;
  }

  // ---- What can be done with it ----
  private ways(r: Extract<Work, { make: 'room' }>): Thing[] {
    const g = this.game, seen = () => this.memo.entered.includes(r.id), other = g.story.map.names[g.roomAt(centre(r.gate.x, r.gate.y)) ?? ''] ?? 'the way back';
    if (r.way === 'gap') return [];
    if (r.way === 'passage') { const go = (to: Pt, room: string) => { const l = g.world.beside(to.x, to.y).filter(p => g.roomAt(centre(p.x, p.y)) === room), all = [...(g.world.open(to.x, to.y) ? [to] : []), ...l]; g.move(all.slice(0, 4), 'down'); g.checkpoint(); };
      return [{ id: `way:${r.id}`, label: seen() ? r.name : 'A way on', at: [r.gate], about: `Leads to ${r.name}.`, use: () => go(r.mouth, r.id) }, { id: `back:${r.id}`, label: `Back to ${other}`, at: [r.mouth], use: () => go(r.gate, g.roomAt(centre(r.gate.x, r.gate.y))!) }]; }
    const shut = () => { const e = this.board().edges?.[r.key!]; return e?.kind === 'door' && !e.open; }, open = () => { delete this.memo.locks[r.id]; g.door(r.key!, true); };
    const use = () => { const dc = this.memo.locks[r.id]; if (!dc) return open(); const rogue = g.party.find(b => b.id === 'rogue' && !b.down), force = () => { if (g.check(g.leader.id, 'str', dc).ok) { g.tell('Wood splinters, and the door gives way.'); open(); } else g.tell('The door shudders, and holds.'); g.witness(2, `${g.name(g.leader.id)} threw their weight against a locked door.`); };
      g.ask({ title: 'A locked door', text: 'It doesn\'t move. Somebody wanted this door to stay shut.', choices: [{ label: 'Force it open', hint: `Strength, ${dc} or more. Everyone will hear it`, run: force }, ...(rogue ? [{ label: `Let ${g.the('rogue')} pick the lock`, hint: `Dexterity, ${dc} or more`, run: () => { if (g.check('rogue', 'dex', dc).ok) { g.tell('A click, and the lock turns.'); open(); } else g.tell('The lock is stubborn. Not this time.'); } }] : []), { label: 'Leave it', run() {} }] }); };
    return [{ id: `door:${r.id}`, label: 'Door', at: [r.gate], about: 'A closed door.', show: shut, use }, ...(shut() ? [] : [])];
  }
  private thing(w: Extract<Work, { make: 'thing' }>): Thing {
    const g = this.game; return { id: w.id, label: w.label, at: [w.at], about: w.about, use: () => {
      const done = this.memo.done[w.id] ?? [], left = w.options.map((o, i) => ({ o, i })).filter(({ i }) => !done.includes(i)); g.ask({ title: w.label, text: w.text, choices: [...left.map(({ o, i }) => { const lacks = !!o.need && !g.stash.some(s => s.toLowerCase().includes(o.need.toLowerCase()));
        return { label: o.label, ...(lacks ? { hint: `You need: ${o.need}` } : o.stat ? { hint: `${o.stat.length === 3 ? { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' }[o.stat as 'str'] : o.stat[0].toUpperCase() + o.stat.slice(1)}, ${o.dc} or more` } : {}), run: () => { if (lacks) return g.tell(`That needs something you don't have: ${o.need}.`); this.choose(w.id, i, o); } }; }), { label: left.length ? 'Leave it' : 'Close', run() {} }] }); } };
  }
  private choose(id: string, i: number, o: Option) {
    const g = this.game, ok = !o.stat || g.check(g.leader.id, o.stat as 'str', o.dc).ok, words = ok ? o.win : o.lose; if (words) g.tell(words); const next = ok ? o.then : o.or;
    if (ok && !next.some(d => d.do === 'write')) (this.memo.done[id] ??= []).push(i); for (const d of next) this.game.powers.run(d); g.witness(1, `${g.name(g.leader.id)} did this: ${o.label}. It ${ok ? 'worked' : 'failed'}.`); if (!g.fighting && !g.over) g.checkpoint();
  }
  /** The first time the party walks into a new place. */
  tick() {
    const g = this.game, r = g.room ? this.made.get(g.room) : undefined; if (!r || g.fighting || g.scene || this.memo.entered.includes(r.id)) return; this.memo.entered.push(r.id); g.world.halt(); if (r.about) g.tell(r.about); for (const d of r.enter) g.powers.run(d);
    for (const t of this.game.story.things) if (t.id === `way:${r.id}`) t.label = r.name; if (!g.fighting && !g.over) g.checkpoint();
  }
}
/** Rooms on the same level share one view and one map page. */
export const levelOf = (m: GameMap, room: string) => m.level?.[room] ?? (m.bright.includes(room) ? 'up' : 'down');
