/**
 * Small things that fit in a bag, a barrel or a hand. A thing is only its name, so the dungeon master can think up any of them. What it is
 * made of, what it looks like and what happens when it is thrown follow from the words in that name.
 */
import type { Kind, Liquid, Material, Size } from './objects';
import { slug } from './pictures';

export interface Good { name: string; /** Its picture is item_<art> on the floor and icon_<art> in a bag. */ art: string; of: Material; size: Size; about: string; weak?: boolean; holds?: Liquid; light?: boolean; /** Gold pieces. */ coins?: number }
type Row = [words: RegExp, art: string, of: Material, about: string, more?: Partial<Good>];
const frail = { weak: true }, flask = (holds: Liquid): Partial<Good> => ({ weak: true, holds });
/** The first line that fits a name decides, so the special ones come first. */
const ROWS: Row[] = [
  [/\b(oil)\b/, 'flask_oil', 'glass', 'Thick yellow oil. It would burn nicely.', flask('oil')], [/\b(acid|vitriol)\b/, 'flask_acid', 'glass', 'The stopper is smoking a little.', flask('acid')],
  [/\b(healing|red potion)\b/, 'potion_red', 'glass', 'A red potion that glows faintly.', frail], [/\b(potion|elixir|philtre|draught|vial)\b/, 'potion_blue', 'glass', 'A small corked vial.', frail],
  [/\bempty (mug|tankard|cup)s?\b/, 'mug_empty', 'clay', 'Somebody finished it.', frail], [/\b(mug|tankard|cup|beer|stein)s?\b/, 'mug', 'clay', 'A good heavy mug.', frail], [/\b(bottle|wine|brandy|flask|flagon)s?\b/, 'bottle', 'glass', 'A corked bottle.', frail],
  [/\b(plate|dish|bowl|platter)s?\b/, 'plate', 'clay', 'A plain plate.', frail], [/\b(bread|loaf|bun|roll)s?\b/, 'bread', 'cloth', 'Yesterday\'s bread, still good.'], [/\b(cheese)\b/, 'cheese', 'cloth', 'A wedge of hard cheese.'], [/\b(meat|ham|sausage|bacon|jerky)s?\b/, 'meat', 'cloth', 'Smoked and salted.'],
  [/\b(apple|pear|fruit|turnip|onion)s?\b/, 'apple', 'cloth', 'A little wrinkled.'], [/\b(mushroom)s?\b/, 'mushroom', 'cloth', 'Probably fine to eat. Probably.'], [/\b(flower|rose|posy)s?\b/, 'flower', 'straw', 'Dried, but the colour is still there.'], [/\b(herb|sage|thyme|hops)s?\b/, 'herbs', 'straw', 'A bundle tied with string.'],
  [/\b(lit lantern)\b/, 'lantern_lit', 'metal', 'It throws a warm circle of light.', { light: true }], [/\b(lantern|lamp)s?\b/, 'lantern', 'metal', 'A tin lantern with a horn window.'], [/\b(lit candle)\b/, 'candle_lit', 'cloth', 'The flame leans when you breathe.', { light: true }], [/\b(candle|taper)s?\b/, 'candle', 'cloth', 'Cheap tallow.'],
  [/\b(brass key|gold key)\b/, 'key_brass', 'metal', 'A small brass key.'], [/\bkeys?\b/, 'key_iron', 'metal', 'A heavy iron key.'], [/\b(open book)\b/, 'book_open', 'cloth', 'The page is marked.'], [/\b(book|tome|ledger|spellbook|journal|diary)s?\b/, 'book', 'cloth', 'It smells of damp and dust.'],
  [/\b(scroll|map|parchment)s?\b/, 'scroll', 'cloth', 'Rolled up tight.'], [/\b(letter|note|paper|envelope)s?\b/, 'letter', 'cloth', 'Folded twice.'], [/\b(purse|pouch)\b/, 'purse', 'cloth', 'It clinks.'], [/\b(coin|gold|silver pieces|copper pieces)s?\b/, 'coins', 'metal', 'They count.'],
  [/\b(gem|ruby|emerald|sapphire|diamond|jewel|pearl|ring|amulet|necklace)s?\b/, 'gem', 'stone', 'It catches the light.'], [/\b(rope|cord|twine|line)\b/, 'rope', 'cloth', 'Hemp, coiled neatly.'], [/\b(table leg|chair leg|club|stick)\b/, 'chair_leg', 'wood', 'It fits the hand rather well.'], [/\b(plank|board)s?\b/, 'plank', 'wood', 'A rough board.'],
  [/\b(knife|dagger|cleaver)s?\b/, 'knife', 'metal', 'Sharp enough.'], [/\b(sword|blade|sabre)s?\b/, 'sword', 'metal', 'Plain, and looked after.'], [/\bshields?\b/, 'shield', 'wood', 'Scratched across the front.', { size: 'small' }], [/\b(crowbar|pry bar)\b/, 'crowbar', 'metal', 'For things that don\'t want to open.'],
  [/\b(shovel|spade)\b/, 'shovel', 'metal', 'There is still earth on it.'], [/\b(broom|mop)\b/, 'broom', 'wood', 'It has swept this floor a thousand times.'], [/\b(tap|spigot|bung)\b/, 'cask_tap', 'wood', 'A tap for a cask.'], [/\b(bone)s?\b/, 'bone', 'stone', 'Gnawed.'], [/\b(skull)s?\b/, 'skull', 'stone', 'It looks at you.'],
  [/\b(blanket|cloak|cloth|apron|towel|rag)s?\b/, 'blanket', 'cloth', 'Rough wool.'], [/\b(bell)\b/, 'bell', 'metal', 'It rings at the slightest touch.'], [/\b(dice|die)\b/, 'dice', 'stone', 'One of them always rolls high.'], [/\b(lute|fiddle|harp)\b/, 'lute', 'wood', 'Two strings are missing.'], [/\bhats?\b/, 'hat', 'cloth', 'It has seen better heads.'],
  [/\b(boot|shoe)s?\b/, 'boots', 'cloth', 'Somebody is walking around without them.'], [/\b(backpack|satchel|bag)\b/, 'backpack', 'cloth', 'Empty, and full of pockets.'], [/\b(rock|stone|brick|pebble)s?\b/, 'rock', 'stone', 'A fist-sized rock.'],
];
const known = new Map<string, Good>();
/** What a name stands for. Anything can be named. */
export function good(name: string): Good {
  const was = known.get(name); if (was) return was; const low = name.toLowerCase(), plain = low.replace(/\([^)]*\)/g, ' '), row = ROWS.find(([w]) => w.test(plain)), gold = /^(\d+) *(gp|gold)\b/.exec(low);
  const g: Good = gold ? { name, art: 'coins', of: 'metal', size: 'tiny', about: 'They count.', coins: Number(gold[1]) } : row ? { name, art: row[1], of: row[2], size: 'tiny', about: row[3], ...row[4] } : { name, art: slug(plain.trim()) || 'thing', of: 'wood', size: 'tiny', about: 'Nothing special about it.' };
  if (known.size > 500) known.clear(); known.set(name, g); return g;
}
/** The same as an object on the floor. */
export const lying = (name: string): Partial<Kind> & { name: string } => { const { art: _, coins: __, ...k } = good(name); return k; };
/** The one of these that somebody means: the whole name, or the most words of it. */
export function named(list: string[], words: string): string | undefined {
  const low = words.toLowerCase().trim(), exact = list.find(n => n.toLowerCase() === low); if (exact || !low) return exact; const said = low.split(/[^a-z0-9]+/).map(stem);
  return list.map(n => ({ n, hits: n.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !SMALL.has(w) && said.includes(stem(w))).length })).filter(c => c.hits).sort((a, b) => b.hits - a.hits)[0]?.n;
}
const SMALL = new Set(['the', 'and', 'with', 'from', 'old']), stem = (w: string) => w.length > 3 ? w.replace(/s$/, '') : w;
/** "a rope", "an apple", "three candles", "Ada's hat": how a name reads in the middle of a sentence. */
export const some = (name: string) => { const n = /^[A-Z][a-z]+('s)? /.test(name) || /^[A-Z][a-z]+$/.test(name) ? name[0].toLowerCase() + name.slice(1) : name; return /^(a|an|the|some|two|three|four|five|six|\d+) /i.test(n) || /(^|\W)(coins|bread|cheese|dice|boots|herbs|meat)$/i.test(n) ? n : `${/^[aeiou]/i.test(n) ? 'an' : 'a'} ${n}`; };
export const list = (names: string[]) => { const l = names.map(some); return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] ?? ''; };

/** Everyday things that turn up where nobody wrote down what there is. Nothing here is worth a story. */
const STOCK: Record<string, string[]> = {
  crate: ['Coil of rope', 'Candle', 'Clay mug', 'Wool blanket', 'Loaf of bread', 'Empty bottle', 'Plank', 'Apple', 'Cask tap', 'Tin lantern'], sack: ['Apple', 'Loaf of bread', 'Turnip', 'Bundle of hops', 'Onion', 'Rag'], chest_closed: ['Wool blanket', 'Old boots', 'Candle', 'Felt hat', 'Coil of rope', 'Clay mug', 'Bone dice'],
  bookcase: ['Mouldy book', 'Dull ledger', 'Blank parchment', 'Candle', 'Book of sermons'], shelf_junk: ['Clay plate', 'Candle', 'Cracked mug', 'Rag', 'Cask tap', 'Coil of twine', 'Small bell', 'Kitchen knife'], bottles: ['Bottle of wine', 'Bottle of brandy', 'Clay mug', 'Empty bottle'], weapon_rack: ['Notched sword', 'Wooden shield', 'Wooden club'], desk: ['Blank parchment', 'Dull letter', 'Candle'],
};
const LIKE: Record<string, string> = { crates: 'crate', sacks: 'sack', chest_open: 'chest_closed', bookcase_tall: 'bookcase', shelf_side: 'shelf_junk', table_store: 'shelf_junk', desk_papers: 'desk', desk_book: 'desk' };
/** The same thing holds the same goods every time somebody asks. */
export function stock(family: string, key: string): string[] {
  const from = STOCK[LIKE[family] ?? family]; if (!from) return []; let h = 2166136261; for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const out: string[] = []; for (let n = h % 4; n > 0; n--) { h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0; const g = from[h % from.length]; if (!out.includes(g)) out.push(g); } return out;
}
