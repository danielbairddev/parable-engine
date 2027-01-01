/**
 * Drinking whatever there is to drink: a potion of one's own, something from the bag, off the floor or out of an open barrel, or the last drops in a
 * broken bottle the adventure tells about. The leader walks up to it, and what the rules know does what the rules say. In a fight it takes an action.
 */
import { items } from '../../rules-engine/src/index';
import { itemName } from './combat';
import type { Game, Thing } from './game';
import { good, some } from './goods';
import type { Item } from './objects';
import { square, type Pt } from './world';

/** Which potion of the rules a name or a description is about. */
const BREWS: [RegExp, string][] = [[/\b(enlarg\w*|growth|growing)\b/i, 'enlargement'], [/\b(heal\w*|cure|curing)\b/i, 'healing'], [/\binvisib\w*/i, 'invisibility'], [/\bvitality\b/i, 'vitality']];
export const brew = (text: string) => /\b(potion|elixir|philtre|draught|essence|vial|dregs)s?\b/i.test(text) ? BREWS.find(([w]) => w.test(text))?.[1] : undefined;
const WET = /\b(ale|beer|wine|brandy|mead|cider|water|milk|tea|broth|soup)\b/i, LEFT: Record<string, string> = { mug: 'Empty mug', bottle: 'Empty bottle' };
/** Whether somebody could drink this, going by its name. */
export const drinkable = (name: string) => !/^(empty|broken|cracked)\b/i.test(name) && (!!brew(name) || WET.test(name) || /^(potion_|flask_|bottle$)/.test(good(name).art));

/** One thing to drink, and where it is. */
interface Sip { key: string; name: string; /** A potion of the rules, or a plain name. */ of: string; words: string; /** In the bag already, under this name. */ own?: string; /** What the hand closes on, when that isn't the drink itself. */ hold?: string; at?: Item | { at: Pt }; sides?: Pt[]; /** Uses it up. False when it is gone by now. */ take(): boolean; /** What comes of it, once it is down. */ seen?(): void }

const SMALL = new Set('the a an of my our his her their its this that some any all last rest it from on in at to up out off left lying remaining remains what is was and with one'.split(' ')), PLAIN = new Set('potion bottle vial flask drop dreg drink content liquid ground floor here mug cup glass sip'.split(' '));
const bare = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !SMALL.has(w)).map(w => w.length > 3 ? w.replace(/s$/, '') : w);
/** The same word, give or take a slip of the finger. */
export function alike(a: string, b: string): boolean {
  if (a === b) return true; const most = Math.min(a.length, b.length) >= 8 ? 2 : Math.min(a.length, b.length) >= 5 ? 1 : 0; if (!most || Math.abs(a.length - b.length) > most) return false;
  let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1])); row = next; } return row[b.length] <= most;
}

export class Drinks {
  constructor(private game: Game) {}
  private get drained() { return (this.game.flags.drained ?? []) as string[]; }

  /** Everything there is to drink for this hero, here and now. */
  private all(who: string): Sip[] {
    const g = this.game, B = g.bags, out: Sip[] = [], name = (n: string) => brew(n) ?? n;
    for (const [k, n] of Object.entries(g.state.creatures[who]?.inventory ?? {})) if (n > 0 && k in items && items[k].kind !== 'torch') out.push({ key: k, name: itemName(k), of: k, words: `${itemName(k)} ${k}`, own: k, take: () => true });
    for (const n of new Set(g.stash)) if (drinkable(n)) out.push({ key: n, name: n, of: name(n), words: n, own: n, take: () => { const i = g.stash.indexOf(n); if (i < 0) return false; g.stash.splice(i, 1, ...this.empty(n)); return true; } });
    for (const o of g.objects.list(g.room)) {
      if (o.broken || o.burning) continue; const the = o.kind.name, pool = g.objects.pool(o);
      if (o.loose) { if (drinkable(o.loose)) out.push({ key: o.id, name: o.loose, of: name(o.loose), words: o.loose, at: o, take: () => { const s = o.squares[0]; if (!B.sweep(o.id)) return false; for (const e of this.empty(o.loose!)) B.lay(e, s); return true; }, seen: () => g.manners.saw('take', o, [o.loose!]) }); continue; }
      if (pool && pool.of !== 'blood' && (o.open || !o.kind.opens)) out.push({ key: o.id, name: `${pool.of} from ${g.objects.the(o.id)}`, of: pool.of, words: `${pool.of} ${the}`, at: o, take: () => !!g.objects.pool(g.objects.get(o.id) ?? o) });
      if (o.open) for (const n of new Set(g.objects.inside(o))) if (drinkable(n)) out.push({ key: `${o.id}/${n}`, name: n, of: name(n), words: `${n} ${the}`, at: o, take: () => { const have = [...g.objects.inside(g.objects.get(o.id) ?? o)], i = have.indexOf(n); if (i < 0) return false; have.splice(i, 1, ...this.empty(n)); g.objects.mark(o.id, { in: have }); return true; }, seen: () => g.manners.saw('take', o, [n]) });
    }
    for (const t of g.told()) { const d = this.hook(t); if (d) out.push({ key: t.id, name: d.name, of: d.of, words: `${d.name} ${t.label} ${t.also ?? ''} ${t.about ?? ''}`, hold: `the ${t.label.replace(/^The /, '').toLowerCase()}`, at: { at: this.middle(t) }, sides: t.at.flatMap(p => g.world.open(p.x, p.y) ? [p] : g.world.beside(p.x, p.y)), take: () => !!this.hook(t), seen: () => this.hook(t)?.gone() }); }
    return out;
  }
  private empty(name: string) { const e = LEFT[good(name).art]; return e ? [e] : []; }
  private middle(t: Thing) { return { x: t.at.reduce((n, p) => n + p.x + 0.5, 0) / t.at.length, y: t.at.reduce((n, p) => n + p.y + 0.5, 0) / t.at.length }; }
  /** What the adventure says there is to drink here. Without words of its own, a description that names a potion will do, once. */
  private hook(t: Thing): { of: string; name: string; gone(): void } | undefined {
    if (t.drink) return t.drink.left() ? t.drink : undefined; const of = t.leads || this.drained.includes(t.id) ? undefined : brew(`${t.label}. ${t.about ?? ''}`);
    return of ? { of, name: itemName(of), gone: () => { this.game.flags.drained = [...this.drained, t.id]; } } : undefined;
  }

  /** The one somebody means, a question when it could be more than one, or nothing when no drink here fits all of the words. */
  private find(words: string, who: string): Sip | string | undefined {
    const all = this.all(who), exact = all.find(s => s.key.toLowerCase() === words.trim().toLowerCase()); if (exact) return exact;
    const said = bare(words), ground = /\b(ground|floor)\b/i.test(words); if (!said.length) return undefined;
    const fits = all.flatMap(s => { const has = bare(s.words); let n = 0; for (const w of said) { if (has.some(h => alike(h, w))) n += PLAIN.has(w) ? 1 : 3; else if (!PLAIN.has(w)) return []; } if (said.includes('potion') && !(s.of in items) && !/potion/i.test(s.words)) return []; return n ? [{ s, n: n + (ground && !s.own ? 1 : 0) }] : []; }).sort((a, b) => b.n - a.n || Number(!!b.s.own) - Number(!!a.s.own)), best = fits.filter(f => f.n === fits[0].n), kinds = [...new Map(best.map(f => [f.s.of, f.s.name])).values()];
    return kinds.length > 1 ? `Which one? There is ${kinds.map(some).join(', ').replace(/, ([^,]*)$/, ' and $1')}` : best[0]?.s;
  }
  /** What there is, for whoever asked for something else. */
  offer(who = this.game.leader.id) { return [...new Set(this.all(who).map(s => `${s.key}${s.key === s.name ? '' : ` (${s.name})`}`))].join(', '); }

  /** A hero drinks it. `of` says what it turns out to be, when its name doesn't. Returns why not, null, or undefined when there is nothing like it here. */
  drink(words: string, who = this.game.mine ?? this.game.leader.id, of = ''): string | null | undefined {
    const g = this.game, s = this.find(words, who); if (s === undefined || typeof s === 'string') return s; const b = g.find(who); if (!b || b.down || b.dead) return `${g.name(who)} can't drink now`;
    if (g.fighting) { if (g.mine !== who) return 'Wait for your turn'; } else if (g.acting || g.scene || g.over) return 'Not now'; else if (g.leader !== b) g.world.setLeader(g.party.indexOf(b));
    const real = of ? of in items ? of : brew(`potion of ${of}`) ?? of : s.of; if (s.own === real && real in items) return g.command({ type: 'item', actor: who, item: real });
    const run = (me: string) => { if (!s.take()) return g.say('info', 'There is nothing left of it.'); this.swallow(me, real, s.name); g.later(0, () => s.seen?.()); }, what = real in items ? `${s.own ? 'takes out' : 'picks up'} ${s.hold ?? some(s.name)}` : `drinks ${/ from /.test(s.name) ? s.name : some(s.name)}`;
    return g.hands.act(s.at ?? { at: { x: b.x, y: b.y } }, what, run, { sides: s.own ? [g.fighting ? g.state.creatures[who].pos : square(b)] : s.sides ?? g.sides(s.at as Item) });
  }
  /** It is down. A potion of the rules works by the rules. The action it takes in a fight is already spent. */
  private swallow(me: string, of: string, name: string) {
    const g = this.game; g.observe('drink', { who: me, what: name, ...(of in items ? { of } : {}) }); g.heard('drink');
    if (of in items) { g.edit(me, c => { c.inventory[of] = (c.inventory[of] ?? 0) + 1; if (g.fighting) c.action++; }); const why = g.run({ type: 'item', actor: me, item: of }); if (!why) return g.later(0, () => g.checkpoint()); g.edit(me, c => { c.inventory[of]--; if (g.fighting) c.action--; }); return g.say('info', `${why}.`); }
    if (/\bacid\b/i.test(of)) { g.say('bad', 'It burns all the way down.'); g.powers.run({ do: 'harm', who: me, to: '', text: '2d6 acid', n: 0 }); }
  }
}

/** What somebody wants to drink, in the player's own words, and which hero does. Only whole sentences about drinking count. */
export function thirst(text: string, party: { id: string; name: string }[]): { who?: string; what: string } | undefined {
  const line = text.trim().toLowerCase().replace(/\u2019/g, "'").replace(/[\s.!?]+$/, '').replace(/^i'll /, 'i '), safe = (n: string) => n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), subject = `(i|we|let's|the party${party.map(b => `|(?:the )?(?:${safe(b.id)}|${safe(b.name)})`).join('')})`;
  const m = new RegExp(`^(?:(?:can|could|may|shall) )?(?:${subject},? )?(?:(?:can|will|want to|wants to|would like to|try to|tries to|now|then|quickly|carefully|just|please|go and|goes and) )*(?:(?:picks? up|takes?|grabs?) (.+?) and (?:then )?)?(?:drinks?|sips?|quaffs?|gulps?|swallows?|chugs?|licks?)(?: up| down)? (.+)$`).exec(line); if (!m) return undefined;
  const who = party.find(b => [b.id, b.name.toLowerCase()].includes(m[1]?.replace(/^the /, '')))?.id, it = /^(?:it|them|that)$/.test(m[3]); return it && !m[2] ? undefined : { ...(who ? { who } : {}), what: it ? m[2] : m[2] ? `${m[2]} ${m[3]}` : m[3] };
}
