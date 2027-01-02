/**
 * Everything that stands, lies or hangs in the world as an object of its own: what it is made of, how tough it is, which squares it
 * fills, and what state it is in. Nothing here knows a particular barrel. Behaviour follows from material and size, by the rules for
 * objects in the SRD. Only objects that changed are remembered, in flags.objects, so nothing else costs anything to save or send.
 */
import { cover, distance, thing, type Board, type Creature, type Edge, type State, type Tile } from '../../rules-engine/src/index';
import { stock } from './goods';
import type { GameMap, Prop } from './place';
import { centre, dist, type Pt } from './world';

export type Material = 'cloth' | 'straw' | 'glass' | 'clay' | 'wood' | 'stone' | 'metal';
export const LIQUIDS = ['water', 'ale', 'wine', 'oil', 'acid', 'blood'] as const;
export type Liquid = typeof LIQUIDS[number];
export type Size = 'tiny' | 'small' | 'medium' | 'large';
/** Armour class by material, and hit points by size for something fragile and something solid. */
export const AC: Record<Material, number> = { cloth: 11, straw: 11, glass: 13, clay: 13, wood: 15, stone: 17, metal: 19 };
/** Pounds, for something of wood, and how much heavier or lighter the same thing is in another material. */
const POUNDS: Record<Size, number> = { tiny: 3, small: 25, medium: 120, large: 300 }, DENSE: Record<Material, number> = { cloth: 0.5, straw: 0.2, glass: 0.8, clay: 0.8, wood: 1, stone: 3, metal: 2 };
/** What the contents weigh. */ const LOAD: Record<Size, number> = { tiny: 1, small: 10, medium: 180, large: 900 };
/** How many squares the contents cover when they run out. */
const POOL: Record<Size, number> = { tiny: 1, small: 2, medium: 4, large: 7 };
const HP: Record<Size, [number, number]> = { tiny: [2, 5], small: [3, 10], medium: [4, 18], large: [5, 27] };
export interface Kind {
  name: string; of: Material; size: Size; weak?: boolean; about: string;
  /** Why it can't be broken by hand. */ fixed?: string;
  /** Dirt, not a thing: worth a look at most. */ grime?: boolean;
  /** Made of several parts of its size. */ parts?: number; /** Gives light until it breaks. */ light?: boolean;
  /** Part of the wall: it stays where it is when broken. */ stays?: boolean;
  /** Bolted or built in. It breaks, but it doesn't move. */ rooted?: boolean;
  /** What runs out when it breaks. */ holds?: Liquid; /** What to say of it once that is gone. */ dry?: string;
  /** Things can be in it: under a lid, or there for anybody to go through. */ opens?: 'lid' | 'shelf'; /** Somebody could climb in. */ roomy?: boolean;
}
const kind = (name: string, of: Material, size: Size, about: string, more: Partial<Kind> = {}): Kind => ({ name, of, size, about, ...more });
const weak = { weak: true }, lid = { opens: 'lid' as const }, shelf = { opens: 'shelf' as const }, grime = (name: string, about: string): Kind => kind(name, 'stone', 'tiny', about, { grime: true, fixed: 'There is nothing there to break.' });
const rocks = (about: string) => kind('Rubble', 'stone', 'large', about, { fixed: 'It is rubble already. Hitting it only makes more.' });
const tree = (name: string, about: string) => kind(name, 'wood', 'large', about, { rooted: true, parts: 3 }), sells = (name: string, about: string) => kind(name, 'wood', 'large', about, { ...shelf });
const KINDS: Record<string, Kind> = {
  bed: kind('Bed', 'wood', 'large', 'A straw mattress, a wool blanket, and a dent where somebody sleeps.'), fireplace: kind('Fireplace', 'stone', 'large', 'A good fire, with a kettle that is nearly ready.', { rooted: true, light: true }), forge: kind('Forge', 'stone', 'large', 'The coals are white in the middle.', { rooted: true, light: true }), oven: kind('Oven', 'stone', 'large', 'Warm bricks, and the smell of bread.', { rooted: true, light: true }), anvil: kind('Anvil', 'metal', 'medium', 'It has been hit more often than anybody in this town.'), altar: kind('Altar', 'stone', 'large', 'Two candles, a cloth, and small gifts from people who hope for something.', { rooted: true }),
  oak_tree: tree('Oak tree', 'A broad old oak. Something rustles in it, and then pretends it didn\'t.'), pine_tree: tree('Pine tree', 'It smells of resin.'), birch_tree: tree('Birch tree', 'White bark, and leaves that never hold still.'), apple_tree: tree('Apple tree', 'The best apples are just out of reach, as always.'), bush: kind('Bush', 'wood', 'small', 'Thick enough to hide a surprised rabbit.', { rooted: true }), hedge: kind('Hedge', 'wood', 'medium', 'Somebody trims this with great care.', { rooted: true }),
  mossy_rock: kind('Mossy rock', 'stone', 'large', 'It has been here longer than the road.', { rooted: true }), tree_stump: kind('Tree stump', 'wood', 'medium', 'A good place to sit, or to split wood.', { rooted: true }), signpost: kind('Signpost', 'wood', 'medium', 'The paint is fresh on one arm and gone from the other.', { rooted: true }), street_lamp: kind('Street lamp', 'metal', 'medium', 'Somebody lights it every evening.', { rooted: true }), hay_bale: kind('Hay bale', 'straw', 'medium', 'Dry, golden and full of crickets.'), fence: kind('Fence', 'wood', 'medium', 'A few rails on posts.', { rooted: true }), cart: kind('Cart', 'wood', 'large', 'A two-wheeled cart without its horse.', { ...lid, roomy: true }),
  market_stall: sells('Market stall', 'Pots, rope, candles, and a very firm price for each.'), fruit_stall: sells('Fruit stall', 'Apples, pears, and plums that stain your fingers.'), fish_stall: sells('Fish stall', 'Fresh this morning. You can tell. Everybody can tell.'), flower_stall: sells('Flower stall', 'More colours than the rest of the street together.'), flowers: kind('Wild flowers', 'straw', 'tiny', 'Small, bright and in nobody\'s way.', { grime: true, fixed: 'They are flowers. Let them be.' }), tall_grass: kind('Tall grass', 'straw', 'tiny', 'It bends in the wind.', { grime: true, fixed: 'It is grass.' }),
  barrel: kind('Barrel', 'wood', 'medium', 'A stout oak barrel with iron hoops. It sloshes.', { holds: 'ale', dry: 'A stout oak barrel with iron hoops. It is empty.', roomy: true, ...lid }), barrel_side: kind('Barrel', 'wood', 'medium', 'A barrel lying on its side.', { holds: 'ale' }), barrel_end: kind('Cask', 'wood', 'medium', 'A cask on its side, bung facing out.', { holds: 'ale' }),
  barrel_small: kind('Small barrel', 'wood', 'small', 'A small barrel, light enough to roll with one hand.', { holds: 'ale', ...lid }), kegs: kind('Stacked kegs', 'wood', 'medium', 'Two kegs, one on top of the other.', { holds: 'ale' }), keg_copper: kind('Copper keg', 'metal', 'medium', 'A keg of beaten copper, green at the seams.', { weak: true, holds: 'ale' }),
  crates: kind('Stacked crates', 'wood', 'medium', 'Crates, stacked and nailed shut.', lid), crate: kind('Crate', 'wood', 'small', 'A nailed crate of rough boards.', { roomy: true, ...lid }), pot: kind('Clay pot', 'clay', 'small', 'A round clay pot, stoppered with wax. It smells of lamp oil.', { weak: true, holds: 'oil', dry: 'A round clay pot. It still smells of lamp oil.', ...lid }), bucket: kind('Bucket', 'wood', 'small', 'An old bucket, half full of water.', { weak: true, holds: 'water', dry: 'An old bucket.' }),
  chest_closed: kind('Chest', 'wood', 'small', 'A chest with iron bands.', lid), chest_open: kind('Open chest', 'wood', 'small', 'A chest with its lid thrown back.', shelf), brazier: kind('Brazier', 'metal', 'medium', 'An iron basket full of glowing coals.', { weak: true, light: true }), torch: kind('Torch', 'wood', 'small', 'A torch in an iron ring on the wall.', { weak: true, light: true }),
  table: kind('Table', 'wood', 'large', 'A heavy table, scarred by mugs and elbows.'), table_plates: kind('Old table', 'wood', 'large', 'A solid old table.'), table_bare: kind('Old table', 'wood', 'large', 'A solid old table.'), table_lab: kind('Workbench', 'wood', 'large', 'A long workbench, black with old burns.'),
  table_store: kind('Storeroom shelves', 'wood', 'large', 'Sturdy shelves that run along the whole wall.', { rooted: true, ...shelf }), shelf_side: kind('Narrow shelf', 'wood', 'medium', 'A narrow shelf along the wall.', shelf), shelf_junk: kind('Cluttered shelf', 'wood', 'medium', 'A shelf full of things nobody has needed for a long time.', shelf),
  stool: kind('Stool', 'wood', 'small', 'A three-legged stool.', weak), bench: kind('Bench', 'wood', 'medium', 'A plain bench.'), chair: kind('Chair', 'wood', 'small', 'A wooden chair.', weak), chair_burnt: kind('Burnt chair', 'wood', 'small', 'A chair burnt to charcoal. It stands up out of habit.', weak),
  desk_papers: kind('Desk', 'wood', 'medium', 'A scorched writing desk.', shelf), desk_book: kind('Desk', 'wood', 'medium', 'A scorched writing desk.', shelf), bookcase: kind('Bookcase', 'wood', 'large', 'A bookcase full of scorched spines.', shelf), bookcase_tall: kind('Tall bookcase', 'wood', 'large', 'A bookcase that reaches the ceiling.', shelf),
  counter: kind('Bar counter', 'wood', 'medium', 'Solid oak, polished by a thousand sleeves.', { rooted: true }), vat: kind('Brewing vat', 'metal', 'large', 'A huge copper vat, warm to the touch.', { parts: 2, holds: 'ale', rooted: true }), weapon_rack: kind('Weapon rack', 'wood', 'medium', 'A rack for swords.', shelf),
  sacks: kind('Sacks', 'cloth', 'medium', 'A pile of bulging sacks.', { ...weak, ...lid }), sack: kind('Sack', 'cloth', 'small', 'A tied sack.', { ...weak, ...lid }), straw: kind('Straw', 'straw', 'medium', 'A heap of straw.', weak), wood_pile: kind('Broken timbers', 'wood', 'medium', 'Splintered beams and boards.', weak),
  hammer: kind('Hammer', 'metal', 'tiny', 'A mason\'s hammer.'), pick: kind('Pick', 'metal', 'tiny', 'A pickaxe with a worn handle.'), bottle_blue: kind('Broken blue bottle', 'glass', 'tiny', 'The bottom half of a blue bottle.', weak), bottle_fire: kind('Cracked bottle', 'glass', 'tiny', 'A bottle with a scorched label.', weak),
  bottles: kind('Shelf of bottles', 'glass', 'medium', 'Bottles in every colour, lined up with care.', { ...weak, ...shelf }), banner: kind('Banner', 'cloth', 'medium', 'A banner with a tower on it.', weak), window: kind('Window', 'glass', 'small', 'A window of real glass.', { weak: true, stays: true, rooted: true }), slate: kind('Slate', 'stone', 'small', 'A chalked slate on a nail.', weak), rug: kind('Rug', 'cloth', 'large', 'A round red rug.', weak),
  chains: kind('Chains', 'metal', 'small', 'Rusty chains, bolted to the wall.', { rooted: true }), cell_bars: kind('Iron bars', 'metal', 'large', 'Bars as thick as a thumb.', { rooted: true }), cell_door_open: kind('Cell door', 'metal', 'large', 'A barred door.', { rooted: true }), door_front_closed: kind('Door', 'wood', 'medium', 'A sturdy wooden door.'),
  wardrobe: kind('Wardrobe', 'wood', 'large', 'A tall wardrobe with two doors. One hangs by a single hinge.', { ...lid, roomy: true }), sink: kind('Stone sink', 'stone', 'medium', 'A stone sink with a pump that gave up long ago.', { rooted: true }), stove: kind('Iron stove', 'metal', 'large', 'An iron stove, cold for now.', { rooted: true }), fireplace_cold: kind('Cold fireplace', 'stone', 'large', 'Old ash, and a draught from a chimney no wider than your arm.', { rooted: true }),
  rowing_boat: kind('Rowing boat', 'wood', 'large', 'A broad rowing boat with room for eight.', { parts: 2 }), bottle_rack: kind('Bottle rack', 'wood', 'large', 'A wooden rack full of round holes, one for each bottle.', shelf), cloth_bolts: kind('Bolts of cloth', 'cloth', 'medium', 'Rolled cloth, wrapped against the damp.', weak), garden_wall: kind('Garden wall', 'stone', 'large', 'Old stone, a little taller than you.', { rooted: true, parts: 2 }), iron_gate: kind('Iron gate', 'metal', 'large', 'Wrought iron, curled into leaves, with rust on every one.', { rooted: true }),
  hammock: kind('Hammock', 'cloth', 'medium', 'Canvas and rope, slung between two hooks.', weak), rope_coil: kind('Coil of rope', 'cloth', 'small', 'Good hemp, coiled flat.'), mast: kind('Mast', 'wood', 'large', 'A whole pine tree, bound with rope and as thick as a barrel.', { rooted: true, parts: 2, fixed: 'It would take a shipwright\'s saw and an hour.' }), capstan: kind('Capstan', 'wood', 'large', 'A drum with long bars to push. It pulls up the anchor.', { rooted: true, parts: 2 }), tiller: kind('Tiller', 'wood', 'large', 'A long arm on a heavy post. It steers the ship.', { rooted: true, parts: 2 }),
  jolly_boat: kind('Upturned boat', 'wood', 'large', 'A small boat, keel up and tied down.', { parts: 2 }), fishing_boat: kind('Fishing boat', 'wood', 'large', 'An open boat with nets in the stern. It smells of its work.', { parts: 3, fixed: 'You are standing in it.' }), deck_hatch: kind('Hatch', 'wood', 'large', 'A heavy wooden grating.', { fixed: 'It opens perfectly well.' }), parrot_cage: kind('Parrot', 'metal', 'small', 'A cage, and a parrot who has heard everything twice.'), bearskin: kind('Bearskin', 'cloth', 'large', 'The head is still on it, and looks disappointed.'),
  floor_hole: kind('Hole in the floor', 'wood', 'large', 'Broken boards around a drop.', { fixed: 'You can\'t break a hole.' }), red_mushrooms: kind('Red mushrooms', 'straw', 'tiny', 'Fat red caps with pale spots.', { grime: true, fixed: 'They are mushrooms. They give way at once and it proves nothing.' }), burrow: kind('Burrow', 'stone', 'medium', 'A hole in the earth, about as wide as your shoulders.', { fixed: 'You can\'t break a hole.' }), rose_bush: kind('Rose bush', 'wood', 'medium', 'A few late roses, and a great many thorns.', { rooted: true }), skeleton_bones: kind('Old bones', 'stone', 'small', 'Dry bones, and a skull that looks faintly surprised.', weak),
  well: kind('Well', 'stone', 'large', 'A wide stone well.', { fixed: 'It is a hole lined with stone. You could hit it all day.' }), stairs_collapsed: kind('Buried staircase', 'stone', 'large', 'Stairs under several tons of rock.', { fixed: 'Several tons of rock are not impressed.' }),
  rubble: rocks('Loose stones and mortar.'), rubble_big: rocks('A heap of fallen stone and earth.'), scrap: kind('Scrap wood', 'wood', 'small', 'Splinters and bent nails.', { fixed: 'It is in pieces already.' }),
  hole: kind('Hole in the wall', 'stone', 'large', 'A rough hole through old brick.', { fixed: 'You can\'t break a hole.' }), writing: kind('Golden writing', 'stone', 'large', 'Letters cut deep into the wall.', { fixed: 'The letters are cut deep into the stone. The blade skids off.' }),
  hatch_closed: kind('Cellar hatch', 'wood', 'medium', 'A heavy hatch in the floor.', { fixed: 'It is the only way down, and it opens perfectly well.' }), hatch_open: kind('Open hatch', 'wood', 'medium', 'A hatch in the floor, standing open.', { fixed: 'It is the only way down, and it is open.' }),
  blood: grime('Blood', 'Dried blood.'), dust: grime('Dust', 'Mortar dust.'), ash: grime('Ash', 'Cold ash.'), scorch: grime('Scorch mark', 'The stone is burnt black.'), cobweb: grime('Cobweb', 'Thick old cobweb.'), glass: grime('Broken glass', 'Glittering shards.'),
  rat_front: grime('Half a giant rat', 'The front half. The cut is perfectly straight.'), rat_back: grime('Half a giant rat', 'The back half. The cut is perfectly straight.'), rat_charred: grime('Charred rat', 'The back half of a giant rat, roasted black.'), rat_left: grime('Rat', 'An ordinary black rat.'),
};
const DOOR = kind('Door', 'wood', 'medium', 'A sturdy wooden door.');
export const family = (sprite: string) => sprite in KINDS ? sprite : sprite.replace(/_\d+$/, '');
/** What a picture shows. New art works at once, as something plain and wooden, until it gets a line of its own above. */
export const kindOf = (sprite: string): Kind => KINDS[family(sprite)] ?? kind(sprite.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()), 'wood', 'small', 'Nothing special about it.');
export const known = (sprite: string) => family(sprite) in KINDS;

/** The square something belongs to. What hangs on a wall belongs to the floor below it. */
export const footing = (p: Prop): Pt => ({ x: Math.floor(p.x), y: Math.floor(p.wall ? p.y + 0.9 : p.y - 0.05) });
export const keyOf = (p: Prop) => p.key ?? `${family(p.sprite)}@${footing(p).x},${footing(p).y}`;
/** Gives every object a name of its own that stays the same for as long as the map does. */
export function stamp(props: Prop[]) {
  const seen = new Set(props.flatMap(p => p.key ?? []));
  for (const p of props) { if (p.key) continue; const first = keyOf(p); let key = first; for (let n = 2; seen.has(key); n++) key = `${first}~${n}`; seen.add(key); p.key = key; }
}

/** One object as it is now. */
export interface Item {
  id: string; name: string; kind: Kind; ac: number; hp: number; max: number; broken: boolean; about: string;
  /** The squares it fills, or the one it lies on. */ squares: Pt[]; at: Pt; prop?: Prop; /** The line between squares a door stands on. */ edge?: string; /** Why it can't be broken, if it can't. */ fixed?: string;
  /** In flames. */ burning?: boolean; /** Burning now, or burnt before. */ scorched?: boolean; /** In pounds. */ weight: number;
  /** Its lid is off, or somebody went through it. */ open?: boolean; /** What is in it, once somebody looked. */ inside?: string[]; /** One small thing on its own, and its name. */ loose?: string;
}
/** What is remembered of one object: its hit points, whether it burns or burnt, and how many squares it was moved. `away` is while it flies. */
export interface Mark { hp?: number; /** Nothing is left in it. */ spent?: true; fire?: true; burnt?: true; by?: Pt; away?: true; /** Opened, or searched. */ open?: true; /** What is in it now, if that changed. */ in?: string[] }
/** Something small that lies about, and which square it is on. */
export interface Loose { id: number; name: string; x: number; y: number }
/** What a hero has in both hands, and the squares it was taken from. */
export interface Load { id: string; sprite: string; name: string; from: Pt[] }
export const CARGO = 'loose:';
/** How many things fit. */ export const ROOM: Record<Size, number> = { tiny: 1, small: 6, medium: 10, large: 20 };
type Hurt = Record<string, Mark>;
/** What this needs of the game. The page has the same, without the rules running. */
export interface Scene { built?: { version: number }; story: { props(): Prop[]; things: { at: Pt[]; plain?: boolean }[]; spare?(key: string): string | null }; flags: Record<string, unknown>; state: State; roomAt(p: Pt): string | null; leader: Pt }

const PREFIX = 'obj:';
export const isObject = (id: string) => id.startsWith(PREFIX);
/** Sacks and stacked kegs, but not a bar counter or a shelf of bottles. */
export const several = (name: string) => /^(?!.* of ).*[^s]s$/.test(name);
export const target = (key: string) => PREFIX + key;
const lines = (edge: string): { side: string; x: number; y: number } => { const [side, at] = edge.split(':'), [x, y] = at.split(',').map(Number); return { side, x, y }; };

export class Objects {
  constructor(private game: Scene) {}
  private get hurt() { return (this.game.flags.objects ?? {}) as Hurt; }
  private item(key: string, k: Kind, rest: Pick<Item, 'squares' | 'at' | 'prop' | 'edge'>): Item {
    const max = HP[k.size][k.weak ? 0 : 1] * (k.parts ?? 1), hp = this.hurt[key]?.hp ?? max, broken = hp <= 0;
    const was = this.hurt[key] ?? {}, full = !!k.holds && !was.spent && !rest.prop?.dry, calm = k.holds && !full && k.dry ? k.dry : k.about, open = !broken && !!k.opens && !!was.open;
    return { id: key, name: broken ? `Broken ${k.name.toLowerCase().replace(/^broken /, '')}` : k.name, kind: k, ac: AC[k.of], hp, max, broken, weight: Math.round(POUNDS[k.size] * DENSE[k.of] * (k.parts ?? 1)) + (full && !broken ? LOAD[k.size] : 0), ...(this.hurt[key]?.fire && !broken ? { burning: true } : {}), ...(this.hurt[key]?.fire || this.hurt[key]?.burnt ? { scorched: true } : {}),
      about: broken ? this.hurt[key]?.burnt ? 'There is little left of it but charcoal.' : 'It is in pieces.' : this.hurt[key]?.fire ? `${calm} It is on fire.` : this.hurt[key]?.burnt ? `${calm} It is scorched black.` : hp < max ? `${calm} ${hp < max / 2 ? 'It won\'t take much more.' : 'It has taken a few blows.'}` : calm, ...rest, ...(k.fixed ? { fixed: k.fixed } : {}), ...(open ? { open, inside: this.contents(key, k, rest.prop) } : {}), ...(key.startsWith(CARGO) ? { loose: k.name } : {}) };
  }
  /** What is in an object, whether or not anybody looked. */
  private contents(key: string, k: Kind, p?: Prop): string[] { const m = this.hurt[key]; return m?.in ?? p?.in ?? (k.opens && p && !p.dry && !k.holds ? stock(family(p.sprite), key) : []); }
  inside(o: Item): string[] { return o.broken ? [] : this.contents(o.id, o.kind, o.prop); }
  /** An object that is off the floor, as it would be if it were put down. */
  lifted(p: Prop): Item { return this.item(keyOf(p), p.like ? { ...kindOf(p.sprite), ...p.like } : kindOf(p.sprite), { prop: p, squares: p.on?.length ? p.on : [footing(p)], at: { x: p.x, y: p.y } }); }
  /** Whether the story has its own plans for this. */
  claimed(o: Item) { return this.game.story.things.some(t => !t.plain && t.at.some(p => o.squares.some(s => s.x === p.x && s.y === p.y))); }
  private door(edge: string): Item {
    const { side, x, y } = lines(edge), h = side === 'h';
    return this.item(`door:${edge}`, DOOR, { edge, squares: h ? [{ x, y }, { x, y: y - 1 }] : [{ x, y }, { x: x - 1, y }], at: h ? { x: x + 0.5, y: y + 0.1 } : { x, y: y + 0.6 } });
  }
  /** Every object there is, or those of one room. */
  list(room?: string | null): Item[] {
    const g = this.game, out = new Map<string, Item>();
    for (const p of g.story.props()) { const key = keyOf(p); if (p.hidden || out.has(key) || key.startsWith('door:')) continue; const s = footing(p); out.set(key, this.item(key, p.like ? { ...kindOf(p.sprite), ...p.like } : kindOf(p.sprite), { prop: p, squares: p.on?.length ? p.on : [s], at: { x: p.x, y: p.wall ? p.y + 0.6 : p.y } })); }
    for (const [edge, e] of Object.entries(g.state.board.edges ?? {})) if (e.kind === 'door') out.set(`door:${edge}`, this.door(edge));
    for (const key of Object.keys(this.hurt)) if (key.startsWith('door:') && !out.has(key)) out.set(key, this.door(key.slice(5)));
    ((this.game.flags.corpses ?? []) as { sprite: string; x: number; y: number; person?: boolean }[]).forEach((c, i) => { const name = c.person ? 'Body' : `Dead ${c.sprite.replace(/_(up|down|left|right)$/, '').replace(/_/g, ' ')}`; out.set(`corpse@${i}`, this.item(`corpse@${i}`, kind(name, 'cloth', 'medium', c.person ? 'Nobody you can still help.' : 'It is very dead.', { grime: true, fixed: 'It is dead already. Let it lie.' }), { squares: [{ x: Math.floor(c.x), y: Math.floor(c.y) }], at: { x: c.x, y: c.y } })); });
    const all = [...out.values()]; return room === undefined ? all : all.filter(o => o.squares.some(s => g.roomAt(centre(s.x, s.y)) === room));
  }
  get(id: string): Item | undefined { const key = isObject(id) ? id.slice(PREFIX.length) : id; return this.list().find(o => o.id === key); }
  /** By its id, or by words that name it: the nearest one in the room that still stands. */
  find(words: string): Item | undefined {
    const exact = this.get(words); if (exact) return exact;
    const g = this.game, low = ` ${words.toLowerCase().replace(/[^a-z]+/g, ' ')} `, room = g.roomAt(g.leader), hits = (o: Item) => o.kind.name.toLowerCase().split(' ').filter(w => w.length > 2 && !/^(the|and|with)$/.test(w) && (low.includes(` ${w} `) || low.includes(` ${w}s `) || (w.endsWith('s') && low.includes(` ${w.slice(0, -1)} `)))).length;
    return this.list(room).map(o => ({ o, n: hits(o), d: dist(o.at, g.leader) })).filter(c => c.n).sort((a, b) => Number(a.o.broken) - Number(b.o.broken) || Number(!!a.o.kind.grime) - Number(!!b.o.kind.grime) || b.n - a.n || a.d - b.d)[0]?.o;
  }
  /** "the barrel", for the middle of a sentence. */
  the(id: string) { const o = this.get(id); return o ? `the ${o.kind.name.toLowerCase()}` : 'it'; }
  /** A sentence about it: "The barrel is on fire.", but "The sacks are on fire." */
  says(id: string, one: string, many: string) { const the = this.the(id); return `${the[0].toUpperCase()}${the.slice(1)} ${several(the) ? many : one}`; }
  /** Why this can't be broken now, or null if it can. */
  spared(o: Item): string | null { return o.broken ? `${o.name.replace(/^Broken/, 'The')} ${several(o.name) ? 'are' : 'is'} in pieces already.` : o.fixed ?? this.game.story.spare?.(o.id) ?? null; }
  /** Changes what is remembered of one object. */
  mark(key: string, m: Partial<Mark>) { const next = { ...this.hurt[key], ...m }; for (const k of Object.keys(next) as (keyof Mark)[]) if (next[k] === undefined) delete next[k]; const all = { ...this.hurt, [key]: next }; if (!Object.keys(next).length) delete all[key]; this.game.flags.objects = all; }
  /** Nothing is remembered of it any more. */
  forget(key: string) { const { [key]: was, ...rest } = this.hurt; if (was) this.game.flags.objects = rest; }
  marked(key: string): Mark { return this.hurt[key] ?? {}; }
  get burning() { return Object.entries(this.hurt).filter(([, h]) => h.fire && (h.hp ?? 1) > 0).map(([k]) => k); }
  get moved() { return Object.entries(this.hurt).filter(([, h]) => h.by || h.away).map(([k]) => k); }
  /** What runs out of it, and over how many squares. */
  pool(o: Item): { of: Liquid; n: number } | null { return o.kind.holds && !o.prop?.dry && !this.marked(o.id).spent ? { of: o.kind.holds, n: POOL[o.kind.size] * (o.kind.parts ?? 1) } : null; }
  /** Why this can't be moved, or null if it can. What hangs on a wall can only be taken down. */
  moored(o: Item, lift = false): string | null {
    const k = o.kind, says = (one: string, many: string) => this.says(o.id, one, many); if (o.broken) return 'Only pieces are left of it.'; if (k.grime || o.fixed) return o.fixed ?? 'There is nothing there to move.'; if (o.edge) return 'It hangs firmly on its hinges.'; if (k.rooted || k.stays) return says("is built in. It doesn't move.", "are built in. They don't move."); if (o.prop?.wall && !(lift && (k.size === 'tiny' || k.size === 'small'))) return says('hangs firmly on the wall.', 'hang firmly on the wall.');
    const no = this.game.story.spare?.(o.id); if (no) return no;
    return this.claimed(o) && !o.loose ? says('has its place here. Nobody wants to drag it around.', 'have their place here. Nobody wants to drag them around.') : null;
  }
  /** Why it won't burn, or null if it will. */
  damp(o: Item): string | null { return o.broken ? 'There is nothing left to burn.' : o.burning ? 'It is burning already.' : o.kind.grime || o.fixed || !['wood', 'cloth', 'straw'].includes(o.kind.of) ? this.says(o.id, "won't burn.", "won't burn.") : this.game.story.spare?.(o.id) ?? null; }
  /** Whether everything breakable on these squares is broken or was taken away. False if there was nothing breakable to begin with. */
  gone(squares: Pt[]): boolean {
    const hurt = this.hurt, v = this.game.built?.version ?? 0, key = squares.map(p => `${p.x},${p.y}`).join(' '); if (!Object.values(hurt).some(h => h.by || h.away || h.hp === 0)) return false;
    // Asked many times a second, and the answer only changes when something breaks or is built.
    if (this.seen.hurt !== hurt || this.seen.v !== v) this.seen = { hurt, v, at: new Map() }; const was = this.seen.at.get(key); if (was !== undefined) return was;
    const home = (o: Item) => { const by = hurt[o.id]?.by; return by ? o.squares.map(s => ({ x: s.x - by.x, y: s.y - by.y })) : o.squares; };
    const l = this.list().filter(o => !o.fixed && !o.edge && !o.loose && home(o).some(s => squares.some(p => p.x === s.x && p.y === s.y))), taken = Object.values((this.game.flags.carry ?? {}) as Record<string, Load>).some(c => c.from.some(s => squares.some(p => p.x === s.x && p.y === s.y))), now = (l.length > 0 || taken) && l.every(o => o.broken || hurt[o.id]?.by); this.seen.at.set(key, now); return now;
  }
  private seen: { hurt: Hurt | null; v: number; at: Map<string, boolean> } = { hurt: null, v: 0, at: new Map() };

  /** Puts objects into the rules for the length of one blow, or says why they can't be hit. */
  stage(s: State, ids: string[], actor: string): State | string {
    const by = s.creatures[actor], add: Record<string, Creature> = {};
    for (const id of new Set(ids)) {
      const o = this.get(id); if (!o) return 'There is nothing like that here'; const why = this.spared(o); if (why) return why;
      // The part that is nearest, and on this side of any wall.
      const parts = o.squares.map(pos => thing(id, o.name, { ...pos }, o.ac, o.hp, o.max)).map(c => ({ c, far: by ? distance(by, c) + (Number.isFinite(cover(s, by, c)) ? 0 : 1000) : 0 })).sort((a, b) => a.far - b.far); add[id] = parts[0].c;
    }
    return { ...s, creatures: { ...s.creatures, ...add } };
  }
  /** Takes them out of the rules again and remembers what the blow did. Returns what broke. */
  unstage(s: State, ids: string[]): { state: State; broke: string[] } {
    const creatures = { ...s.creatures }, broke: string[] = [];
    for (const id of new Set(ids)) { const c = creatures[id], key = id.slice(PREFIX.length); if (!c) continue; delete creatures[id]; const hp = c.dead ? 0 : c.hp; if (hp < c.maxHp) this.mark(key, { hp }); if (!hp) broke.push(key); }
    return { state: { ...s, creatures }, broke };
  }
  /** Everything that lies in pieces. */
  get broken() { return Object.entries(this.hurt).filter(([, h]) => h.hp !== undefined && h.hp <= 0).map(([k]) => k); }
  /** Makes one object whole again, where it is now. */
  heal(key: string) { this.mark(key, { hp: undefined, fire: undefined, burnt: undefined }); }
}

/** Whether this is the light an object gives. */
const its = (l: GameMap['lights'][number], p: Prop) => !!l.flame && Math.abs(l.x - p.x) <= 0.6 && Math.floor(l.y) === footing(p).y;
/** Carries an object some squares along, with the squares it fills and the light it gives. Without `by` it is off the map, in somebody's hands or in the air. */
export function carry(m: Pick<GameMap, 'props' | 'lights'>, board: Board, key: string, by?: Pt): Board {
  const p = m.props.find(p => p.key === key && !p.broken); if (!p) return board; const tiles: Record<string, Tile> = { ...board.tiles }, rest = m.props.filter(o => o !== p), lit = kindOf(p.sprite).light ? m.lights.filter(l => its(l, p)) : [], was = (p.on ?? []).map(s => tiles[`${s.x},${s.y}`] ?? {}), foot = footing(p);
  for (const s of p.on ?? []) { if (rest.some(o => !o.broken && o.on?.some(q => q.x === s.x && q.y === s.y))) continue; const { solid: _, cover: __, ...t } = tiles[`${s.x},${s.y}`] ?? {}; tiles[`${s.x},${s.y}`] = t; }
  m.props = rest; m.lights = m.lights.filter(l => !lit.includes(l)); if (!by) return { ...board, tiles };
  const on = p.on?.map(s => ({ x: s.x + by.x, y: s.y + by.y })); on?.forEach((s, i) => { tiles[`${s.x},${s.y}`] = { ...tiles[`${s.x},${s.y}`], solid: true, ...(was[i].cover ? { cover: was[i].cover } : {}) }; });
  const { wall, ...q } = p; m.props.push({ ...q, x: p.x + by.x, y: (wall ? foot.y + 0.9 : p.y) + by.y, ...(on ? { on } : {}) }); m.lights.push(...lit.map(l => ({ ...l, x: l.x + by.x, y: wall ? foot.y + by.y + 0.7 : l.y + by.y, flame: [l.flame![0] + by.x, wall ? foot.y + by.y + 0.3 : l.flame![1] + by.y] as [number, number] })));
  return { ...board, tiles };
}

/** Takes a broken object off the map: its squares open up, its light goes out, and its pieces are left on the floor. */
export function wreck(m: Pick<GameMap, 'props' | 'lights'>, board: Board, key: string, burnt = false): Board {
  const tiles: Record<string, Tile> = { ...board.tiles }, edges: Record<string, Edge> = { ...board.edges };
  if (key.startsWith('door:')) {
    const edge = key.slice(5); if (edges[edge]?.kind !== 'door') return board; delete edges[edge]; const { side, x, y } = lines(edge), h = side === 'h';
    m.props = [...m.props, ...(h ? [{ key, sprite: 'door_front_broken', x: x + 0.5, y: y - 0.04, wall: true }] : []), { key, sprite: 'door_front_closed', x: h ? x + 0.5 : x + 0.1, y: h ? y + 0.5 : y + 0.7, flat: true, broken: true, ...(burnt ? { burnt } : {}) }];
    return { ...board, edges };
  }
  const p = m.props.find(p => p.key === key && !p.broken); if (!p) return board; const k = kindOf(p.sprite), rest = m.props.filter(o => o !== p), at = footing(p);
  if (k.stays) { m.props = [...rest, { ...p, cracked: true }]; return board; }
  for (const s of p.on ?? []) { if (rest.some(o => !o.broken && o.on?.some(q => q.x === s.x && q.y === s.y))) continue; const { solid: _, cover: __, wall: ___, ...t } = tiles[`${s.x},${s.y}`] ?? {}; tiles[`${s.x},${s.y}`] = { ...t, difficult: true }; }
  const { seat: _, wall: __, shadow: ___, ...pieces } = p; m.props = [...rest, { ...pieces, y: p.wall ? at.y + 0.5 : p.y, flat: true, broken: true, ...(burnt ? { burnt } : {}) }];
  if (k.light) m.lights = m.lights.filter(l => !its(l, p));
  return { ...board, tiles };
}
