/**
 * Layouts: whole places that are ready to drop in, such as a river village with its inn, its people and something to find. A layout is the list of
 * forms that build it, in the same words the dungeon master uses. Every id in it starts with "@", which stands for the id the place gets in this
 * game. So the same layout can stand in any adventure, more than once, and under any name.
 */
import { ITEMS } from './build';
import { KINDS_OF_LAND, type LandKind } from './land';
import { drawn, slug, standing, type Wanted } from './pictures';

/** What the rules take a thing for, in words that do not mislead whoever paints it: a goat is not made of cloth. */
export const stuff = (of = '', size = ''): string => `Size: ${size || 'medium'}. The rules count it as ${of || 'wood'}, but paint what the words describe.`;

export type Form = Record<string, unknown>;
export interface Layout { id: string; name: string; kind: LandKind; /** One line to choose it by. */ about: string; /** The first form makes the place. The others go into it. */ forms: Form[] }

/** Goes through every text in a form, however deep. */
const texts = <T>(v: T, change: (s: string) => string): T => typeof v === 'string' ? change(v) as T : Array.isArray(v) ? v.map(x => texts(x, change)) as T : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, texts(x, change)])) as T : v;
/** Ids stand alone, or inside a road such as road:@:e. */
const put = (id: string) => (s: string) => s.replace(/^(road:)?@(?=$|_|:)/, (_, road = '') => road + id);
const take = (id: string) => (s: string) => { const m = /^(road:)?(.*)$/.exec(s)!, rest = m[2]; return rest === id || rest.startsWith(`${id}_`) || (m[1] && rest.startsWith(`${id}:`)) ? `${m[1] ?? ''}@${rest.slice(id.length)}` : s; };

/** The forms of a layout for one place in one game. `change` swaps names and words wherever they turn up. */
export function unpack(l: Layout, id: string, more: Form = {}, change: Record<string, string> = {}): Form[] {
  const swap = Object.entries(change).filter(([a, b]) => a && typeof b === 'string').sort((a, b) => b[0].length - a[0].length), words = (s: string) => swap.reduce((s, [a, b]) => s.split(a).join(b), s), own = Object.fromEntries(Object.entries(more).filter(([, v]) => v !== undefined && v !== ''));
  return texts(l.forms, s => put(id)(words(s))).map((f, i) => i ? f : { ...f, seed: l.id, ...own, make: 'land', id });
}
/** The other way round: takes the ids of one game out of a form. */
export const pack = (f: Form, id: string): Form => texts(f, take(id));

/** Says what is wrong with a layout, if anything. */
export function wrong(v: unknown): string | null {
  const l = v as Partial<Layout> | null; if (!l || typeof l !== 'object') return 'it is no layout'; if (!/^[a-z0-9_]{2,40}$/.test(l.id ?? '')) return 'its id needs small letters, digits and _'; if (!l.name || !l.about) return 'it needs a name and a line about it'; if (!KINDS_OF_LAND.includes(l.kind as LandKind)) return `its kind should be one of ${KINDS_OF_LAND.join(', ')}`;
  if (!Array.isArray(l.forms) || l.forms[0]?.make !== 'land') return 'its first form should make the land'; for (const f of l.forms.slice(1)) if (!['person', 'prop', 'thing', 'house', 'room'].includes(String(f?.make))) return `it can't hold a form that makes "${String(f?.make)}"`; else if (f.make !== 'house' && f.make !== 'room' && !String(f.room ?? '').startsWith('@')) return `"${String(f.id ?? f.item)}" needs a room that starts with @`; return null;
}
/** The layout somebody means, by its id or name. */
export const pick = (l: Layout[], what: string) => { const w = what.toLowerCase().replace(/^(the|an?) /, '').replace(/[^a-z0-9]+/g, '_'); return l.find(x => x.id === w) ?? l.find(x => x.name.toLowerCase().replace(/^(the|an?) /, '').replace(/[^a-z0-9]+/g, '_') === w) ?? (w.length > 3 ? l.find(x => x.id.includes(w)) : undefined); };
/** What the places in the library need a picture of, as far as the art doesn't have it. */
export function wants(list: Layout[]): Wanted[] {
  const all = new Map<string, Wanted>(), text = (v: unknown) => typeof v === 'string' ? v : '', add = (w: Wanted) => { if (w.name && !all.has(w.name)) all.set(w.name, w); };
  for (const l of list) for (const f of l.forms) for (const p of [f, ...(Array.isArray(f.furniture) ? f.furniture as Form[] : [])]) {
    const item = slug(p.item); if (item && !(item in ITEMS) && !drawn(item)) add({ name: item, kind: 'object', title: text(p.label) || item.replace(/_/g, ' '), about: `${text(p.about) || `Found in ${l.name}.`} ${stuff(text(p.of), text(p.size))}`, ...(p.flat === true ? { flat: true } : {}), ...(Number(p.wide) > 1 ? { wide: Number(p.wide) } : {}) });
    const look = slug(p.look); if (p.make === 'person' && look && !standing(look)) add({ name: look, kind: 'person', title: text(p.name), about: text(p.role) });
  }
  return [...all.values()];
}
