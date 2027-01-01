/**
 * What goes in and out of things: opening a barrel, going through a shelf, taking, putting away, pouring out, and carrying something
 * too big for a bag in both hands. Whatever is in the bag is a name in `stash`, and whatever is put down becomes an object like any other.
 * In a fight the first thing a hero opens, takes or puts down each turn is free, by the rules. Pouring out a barrel takes an action.
 */
import type { Game } from './game';
import { good, list, lying, some } from './goods';
import { unwieldy } from './hands';
import { CARGO, ROOM, type Item, type Load, type Loose } from './objects';
import { centre, square, type Pt } from './world';

/** As many small things as may lie about before the oldest are swept away. */ const MOST = 120;

export class Bags {
  constructor(private game: Game) {}
  get loose() { return (this.game.flags.loose ?? []) as Loose[]; }
  get carried() { return (this.game.flags.carry ?? {}) as Record<string, Load>; }
  /** Who the player gives orders to now. */
  private get who() { return this.game.mine ?? this.game.leader.id; }
  /** What this hero has in both hands, as an object. */
  held(who = this.who): Item | undefined { const l = this.carried[who], p = l && this.game.built.home(l.id); return p && this.game.objects.lifted(p); }
  /** Something from the bag as the object it would be on the floor. */
  sample(name: string): Item { return this.game.objects.lifted({ key: `${CARGO}0`, sprite: `item_${good(name).art}`, like: lying(name), x: 0.5, y: 0.6, flat: true }); }
  /** Whoever carries this object. */
  bearer(id: string) { return Object.keys(this.carried).find(k => this.carried[k].id === id); }

  /** Why this can't be opened or gone through, or null if it can. */
  shut(o: Item): string | null { const g = this.game; return o.broken ? 'Only pieces are left of it.' : !o.kind.opens ? 'There is nothing in it to open.' : g.objects.claimed(o) ? 'Have a closer look at it instead.' : o.burning ? g.objects.says(o.id, 'is on fire.', 'are on fire.') : null; }
  private find(id: string): Item | string { const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; return this.shut(o) ?? o; }
  /** People who aren't with the party and would see it. */
  private seen() { const g = this.game; return !g.hiding.now && g.world.npcs.some(n => !n.down && g.roomAt(n) === g.room); }
  private tell(id: string, by: string, more: object) { const g = this.game; g.observe('object', { id, name: g.objects.get(id)?.kind.name, by, ...more }); }

  /** What somebody finds when they look inside. */
  words(o: Item): string { const g = this.game, pool = g.objects.pool(o), l = g.objects.inside(o), the = g.objects.the(o.id), The = `${the[0].toUpperCase()}${the.slice(1)}`; return pool ? `${The} is full of ${pool.of}.` : l.length ? `In ${the}: ${list(l)}.` : g.objects.says(o.id, 'is empty.', 'are empty.'); }
  open(id: string): string | null {
    const g = this.game, o = this.find(id); if (typeof o === 'string') return o; const lid = o.kind.opens === 'lid'; if (o.open && !lid) { g.say('info', this.words(o)); return null; } if (o.open) return 'It is open already';
    return g.hands.act(o, `${lid ? 'opens' : 'goes through'} ${g.objects.the(id)}`, who => { this.unlid(id, who); if (this.seen()) g.witness(2, `${g.name(who)} ${lid ? 'opens' : 'goes through'} ${g.objects.the(id)}.`); g.manners.saw('open', o); }, { free: true });
  }
  /** It stands open from now on. */
  unlid(id: string, who = this.who) { const g = this.game; g.objects.mark(id, { open: true }); const o = g.objects.get(id)!; g.heard(o.kind.opens === 'lid' ? 'lid' : 'page'); g.say('info', this.words(o)); this.tell(id, who, { open: true, inside: g.objects.inside(o) }); }
  close(id: string): string | null {
    const g = this.game, o = this.find(id); if (typeof o === 'string') return o; if (o.kind.opens !== 'lid' || !o.open) return 'It isn\'t open';
    return g.hands.act(o, `closes ${g.objects.the(id)}`, who => { g.objects.mark(id, { open: undefined }); g.heard('lid'); this.tell(id, who, { open: false }); }, { free: true });
  }

  /** Takes one thing, or everything, out of an open container or off the floor. */
  take(id: string, what?: string): string | null {
    const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; const the = g.objects.the(id);
    if (o.loose) { if (o.broken) return 'Only pieces are left of it.'; if (o.burning) return 'It is on fire.'; const name = o.loose; return g.hands.act(o, `picks up ${some(name)}`, who => { if (!this.sweep(id)) return; this.pack([name]); this.tell(id, who, { taken: [name] }); this.noticed(`${g.name(who)} picks up ${some(name)}.`); g.manners.saw('take', o, [name]); }, { free: true }); }
    const why = this.shut(o); if (why) return why; if (!o.open) return 'Open it first'; const l = g.objects.inside(o); if (!l.length) return 'There is nothing in it'; if (what && !l.includes(what)) return 'That isn\'t in there';
    return g.hands.act(o, `takes ${what ? some(what) : list(l)} from ${the}`, who => {
      const now = g.objects.get(id), had = now ? g.objects.inside(now) : [], got = what ? had.includes(what) ? [what] : [] : had; if (!got.length) return; const left = [...had]; for (const n of got) left.splice(left.indexOf(n), 1);
      g.objects.mark(id, { in: left }); this.pack(got); this.tell(id, who, { taken: got }); this.noticed(`${g.name(who)} takes ${list(got)} from ${the}.`); g.manners.saw('take', o, got);
    }, { free: true });
  }
  private noticed(what: string) { if (this.seen()) this.game.witness(3, what); }
  /** Into the bag, or into the purse. */
  private pack(names: string[]) { const g = this.game; for (const n of names) { const c = good(n).coins; if (c) g.gold += c; else g.stash.push(n); } g.heard(names.some(n => good(n).coins) ? 'coins' : 'bag'); }
  /** Takes a small thing off the floor for good. */
  sweep(id: string) { const g = this.game, n = Number(id.slice(CARGO.length)), was = this.loose; if (!id.startsWith(CARGO) || !was.some(l => l.id === n)) return false; g.flags.loose = was.filter(l => l.id !== n); g.objects.forget(id); g.built.rebuild(); return true; }
  /** Puts something from the bag into an open container. */
  put(id: string, name: string): string | null {
    const g = this.game, o = this.find(id); if (typeof o === 'string') return o; if (!g.stash.includes(name)) return 'That isn\'t in the bag'; if (!o.open) return 'Open it first'; const full = this.full(o); if (full) return full;
    return g.hands.act(o, `puts ${some(name)} into ${g.objects.the(id)}`, who => { if (!g.stash.includes(name)) return; g.stash.splice(g.stash.indexOf(name), 1); this.stow(id, name); this.tell(id, who, { put: [name] }); g.heard('bag'); g.manners.returned(o, name); }, { free: true });
  }
  /** Why nothing more goes in. */
  full(o: Item): string | null { const g = this.game, pool = g.objects.pool(o); return pool ? `It is full of ${pool.of}` : g.objects.inside(o).length >= ROOM[o.kind.size] ? 'It is full' : g.hiding.now?.inside && g.hiding.now.at === o.id ? 'Somebody is in there' : null; }
  stow(id: string, name: string) { const g = this.game, o = g.objects.get(id); if (o) g.objects.mark(id, { in: [...g.objects.inside(o), name] }); }
  /** Tips out whatever sloshes in it. */
  pour(id: string): string | null {
    const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; const pool = g.objects.pool(o); if (o.broken || !pool) return 'There is nothing in it to pour out'; const why = g.objects.moored(o); if (why) return why; if (o.kind.opens === 'lid' && !o.open) return 'Open it first';
    return g.hands.act(o, `pours out ${g.objects.the(id)}`, who => { const now = g.objects.get(id), p = now && g.objects.pool(now); if (!p) return; g.objects.mark(id, { spent: true }); g.hazards.spill(o.squares, p.of, p.n); this.tell(id, who, { poured: p.of }); if (this.seen()) g.witness(3, `${g.name(who)} pours out ${g.objects.the(id)}. There is ${p.of} everywhere.`); g.manners.saw('pour', o); });
  }

  // ---- Down on the floor ----
  /** Something small lies on this square from now on. Returns its id. */
  lay(name: string, at: Pt): string { const g = this.game, id = Math.max(0, ...this.loose.map(l => l.id)) + 1, old = this.loose.slice(0, Math.max(0, this.loose.length + 1 - MOST)); for (const l of old) g.objects.forget(`${CARGO}${l.id}`); g.flags.loose = [...this.loose.slice(old.length), { id, name, x: at.x, y: at.y }]; g.built.rebuild(); g.built.draw(name); return `${CARGO}${id}`; }
  /** Where the hero who acts now stands. */
  private get feet(): Pt { const g = this.game; return g.mine ? g.state.creatures[g.mine].pos : square(g.leader); }
  /** Puts something from the bag on the floor, here or on a square nearby. */
  drop(name: string, to: Pt = this.feet): string | null {
    const g = this.game; if (!g.stash.includes(name)) return 'That isn\'t in the bag'; const way = this.near(to); if (typeof way === 'string') return way;
    return g.hands.act({ at: centre(to.x, to.y) }, `puts down ${some(name)}`, who => { if (!g.stash.includes(name)) return; g.stash.splice(g.stash.indexOf(name), 1); const id = this.lay(name, to); g.heard('bag'); this.tell(id, who, { dropped: to }); if (this.seen()) g.witness(2, `${g.name(who)} puts ${some(name)} on the floor.`); const o = g.objects.get(id); if (o) g.manners.returned(o, name); }, { free: true, sides: way });
  }
  /** The squares from which something can be put down here. */
  private near(to: Pt): Pt[] | string { const W = this.game.world; if (!this.game.roomAt(centre(to.x, to.y)) || !W.open(to.x, to.y)) return 'There is no room for it there'; return [to, ...W.beside(to.x, to.y)]; }
  /** Throws something straight out of the bag. */
  hurl(name: string, to: Pt): string | null {
    const g = this.game; if (!g.stash.includes(name)) return 'That isn\'t in the bag'; if (!g.fighting && g.hands.bystander(to)) return null; const was = this.loose, id = this.lay(name, this.feet), why = g.hands.toss(id, to);
    if (why) { g.flags.loose = was; g.objects.forget(id); g.built.rebuild(); } else { g.stash.splice(g.stash.indexOf(name), 1); g.manners.lend(name); } return why;
  }

  // ---- In both hands ----
  /** Why this can't be picked up by this hero, or null if it can. */
  heavy(o: Item, who = this.who): string | null { const g = this.game; return this.carried[who] ? 'Your hands are full' : g.objects.moored(o, true) ?? (o.burning ? g.objects.says(o.id, 'is on fire.', 'are on fire.') : o.kind.light ? 'It is far too hot to carry' : unwieldy(o, g.state.creatures[who].scores.str)?.replace('throw', 'carry') ?? null); }
  lift(id: string): string | null {
    const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; if (o.loose) return this.take(id); const why = this.heavy(o); if (why) return why; const the = g.objects.the(id);
    return g.hands.act(o, `picks up ${the}`, who => { if (this.heavy(o, who)) return; const by = g.objects.marked(id).by ?? { x: 0, y: 0 }; g.flags.carry = { ...this.carried, [who]: { id, sprite: o.prop!.sprite, name: o.kind.name, from: o.squares.map(s => ({ x: s.x - by.x, y: s.y - by.y })) } satisfies Load }; g.objects.mark(id, { away: true }); g.built.rebuild(); g.heard('drag'); g.observe('object', { id, name: o.kind.name, by: who, lifted: true }); if (this.seen()) g.witness(2, `${g.name(who)} picks up ${the}.`); g.manners.saw('lift', o); }, { free: true });
  }
  /** Sets down what this hero carries, on this square or next to them. */
  down(to?: Pt): string | null {
    const g = this.game, o = this.held(), me = this.who; if (!o) return 'Your hands are empty'; if (!to) { this.release(me); return null; } const way = this.near(to); if (typeof way === 'string') return way;
    return g.hands.act({ at: centre(to.x, to.y) }, `sets down ${o.name.toLowerCase().replace(/^/, 'the ')}`, () => this.release(me, to), { free: true, sides: way });
  }
  /** Lets go of it, whatever the reason. */
  release(who: string, to?: Pt) {
    const g = this.game, o = this.held(who), at = to ?? (g.fighting ? g.state.creatures[who].pos : square(g.find(who)!)); if (!this.let(who) || !o) return; g.built.drop(o.id, g.built.vacant(o, at)); g.heard('drag'); g.observe('object', { id: o.id, name: o.kind.name, by: who, dropped: g.objects.get(o.id)?.squares[0] });
  }
  /** Forgets who carries it. Whoever calls this decides where it goes. */
  let(who: string): boolean { const { [who]: was, ...rest } = this.carried; if (!was) return false; this.game.flags.carry = rest; return true; }
  /** Nobody fights or casts with a crate in their arms, and nobody holds on to one while they fall. */
  tick() { const g = this.game; for (const who of Object.keys(this.carried)) { const b = g.find(who); if (!b || b.down) this.release(who); } }

  /** It broke: whatever was in it lies among the pieces. Only what can't burn is left after a fire. */
  scatter(o: Item, inside: string[], burnt: boolean) { const g = this.game, left = burnt ? inside.filter(n => !['cloth', 'straw', 'wood'].includes(good(n).of)) : inside; g.objects.mark(o.id, { in: undefined, open: undefined }); left.forEach((n, i) => this.lay(n, o.squares[i % o.squares.length])); if (left.length) g.say('info', `Among the pieces: ${list(left)}.`); }
}
