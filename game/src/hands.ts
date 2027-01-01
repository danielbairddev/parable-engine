/** What a hero can do with an object besides hitting it: set it on fire, put it out, push it and throw it. In a fight each takes an action. */
import { attackPreview, cells, distance, type Command, type State, type Weapon } from '../../rules-engine/src/index';
import { reach } from './combat';
import type { Body, Game } from './game';
import { clearLine } from './light';
import type { Item } from './objects';
import { centre, dist, square, type Pt } from './world';

/** Feet, as in the rules for throwing something that was never meant to be a weapon. */
const NEAR = 20, FAR = 60;
/** Why nobody can throw this, or null. Weight is in pounds. */
export const unwieldy = (o: Item, str: number) => o.kind.size !== 'tiny' && o.kind.size !== 'small' ? 'That is too big to throw' : o.weight > str * 5 ? 'That is too heavy to throw' : null;
/** A hero with this object in hand, as the rules see it. */
export function armed(s: State, me: string, o: Item): State {
  const c = s.creatures[me], str = Math.floor((c.scores.str - 10) / 2), thrown: Weapon = { name: `Thrown ${o.kind.name.toLowerCase()}`, dice: { n: 1, sides: 4, bonus: str }, damage: 'bludgeoning', range: [NEAR, FAR], thrown: true, hit: str };
  return { ...s, creatures: { ...s.creatures, [me]: { ...c, attacks: { ...c.attacks, thrown }, inventory: { ...c.inventory, thrown: 1 } } } };
}
/** The chance to hit somebody with it from here. */
export const tossChance = (s: State, me: string, target: string, o: Item) => attackPreview(armed(s, me, o), me, target, 'thrown', { throw: true });

type Test = { stat: 'athletics' | 'dex'; dc: number; by?: string };
/** Which way a push goes: toward a square, or straight away from whoever pushes. */
export function heading(o: Item, to: Pt | null, from?: Pt): Pt {
  const p = to ? centre(to.x, to.y) : from!, s = [...o.squares].sort((a, b) => dist(centre(a.x, a.y), p) - dist(centre(b.x, b.y), p))[0], way = to ? 1 : -1, dx = (p.x - s.x - 0.5) * way, dy = (p.y - s.y - 0.5) * way; return Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) };
}
export class Hands {
  /** What the hero whose turn it is just set out to do, once the dice agree. */
  trick: { actor: string; what: string; run(ok: boolean): void } | null = null;
  /** What is about to be thrown at somebody. */
  held: { actor: string; id: string; target: string } | null = null;
  constructor(private game: Game) {}
  private get strong(): Body { const g = this.game; return [...g.party].filter(b => !b.down).sort((a, b) => g.state.creatures[b.id].scores.str - g.state.creatures[a.id].scores.str)[0] ?? g.leader; }

  /** Walks up to an object and does something, as one action in a fight. Returns why not, or null. */
  private try(o: Item, what: string, run: (ok: boolean, who: string) => void, test?: Test, sides?: Pt[]) { return this.act(o, what, (who, ok) => run(ok, who), { test, sides }); }
  /** The same for anything a hero does by hand. What is `free` only costs the one thing a turn that may be handled without an action. */
  act(o: Item | { at: Pt }, what: string, run: (who: string, ok: boolean) => void, { test, sides = 'squares' in o ? this.game.sides(o) : [], free }: { test?: Test; sides?: Pt[]; free?: boolean } = {}): string | null {
    const g = this.game, me = g.mine;
    if (!g.fighting) return g.goTo(o, () => { const who = test?.by ?? g.leader.id; g.hiding.leave('You come out of hiding.'); g.say('info', `${g.The(who)} ${what}.`); run(who, !test || g.check(who, test.stat, test.dc).ok); }, sides);
    if (!me) return 'Wait for your turn'; const go = this.walk(me, sides); if (typeof go === 'string') return go; const c = g.state.creatures[me]; if (!c.action && !(free && c.interaction)) return 'Action already used';
    this.trick = { actor: me, what, run: ok => run(me, ok) }; const cmd: Command = free ? { type: 'handle', actor: me, what } : { type: 'improvise', actor: me, what, ...(test ? { stat: test.stat, dc: test.dc } : {}) }; return go.length ? g.command({ type: 'move', actor: me, path: go }, [cmd]) : g.command(cmd);
  }
  /** The way to one of these squares this turn. */
  walk(me: string, sides: Pt[]): Pt[] | string {
    const g = this.game, at = g.state.creatures[me].pos, ok = (p: Pt) => sides.some(s => s.x === p.x && s.y === p.y); if (ok(at)) return [];
    const r = [...reach(g.state, me)].filter(r => ok(r.at)).sort((a, b) => a.provokes.length + a.perils - b.provokes.length - b.perils || a.cost - b.cost)[0]; return r ? r.path : 'Out of reach';
  }

  burn(id: string): string | null { const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; const why = g.objects.damp(o); if (why) return why; return this.try(o, `holds a flame to ${g.objects.the(id)}`, () => { g.hazards.ignite(id); g.manners.saw('burn', o); }); }
  douse(id: string): string | null {
    const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; if (!o.burning) return 'It isn\'t burning';
    return this.try(o, `beats at the flames on ${g.objects.the(id)}`, ok => { if (ok) { g.hazards.douse(id); g.say('good', 'The fire is out.'); g.manners.saw('help', o); } else g.say('bad', 'The flames leap back up.'); }, { stat: 'dex', dc: 10 });
  }

  heading(o: Item, to?: Pt) { return heading(o, to ?? null, this.game.leader); }
  push(id: string, to?: Pt): string | null {
    const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; const why = g.objects.moored(o); if (why) return why; const by = this.heading(o, to), bar = g.built.barred(o, by); if (bar) return bar;
    // By the rules someone can push thirty pounds for every point of Strength. Outside a fight a friend lends a shoulder.
    const who = g.fighting ? g.mine ?? '' : this.strong.id; if (!g.state.creatures[who]) return 'Wait for your turn'; const able = g.state.creatures[who].scores.str * 30 * (!g.fighting && g.party.filter(b => !b.down).length > 1 ? 2 : 1); if (o.weight > able * 2) return 'It is far too heavy to move';
    const all = g.sides(o).filter(p => !o.squares.some(s => s.x + by.x === p.x && s.y + by.y === p.y)), behind = all.filter(p => o.squares.some(s => s.x === p.x + by.x && s.y === p.y + by.y)), test = o.weight > able ? { stat: 'athletics' as const, dc: 15, by: who } : undefined, the = g.objects.the(id);
    const run = (ok: boolean, who: string) => { if (!ok) return g.say('bad', g.objects.says(id, "doesn't move an inch.", "don't move an inch.")); const why = g.built.shift(id, by); if (why) return g.say('info', `${why}.`); g.heard('drag'); g.observe('object', { id, name: o.kind.name, moved: by, by: who }); g.witness(2, `${g.name(who)} pushes ${the} across the floor.`); g.manners.saw('push', o); g.story.loud?.({ x: g.leader.x, y: g.leader.y }); };
    const first = behind.length ? this.try(o, `puts a shoulder to ${the}`, run, test, behind) : 'x'; return first && all.length > behind.length ? this.try(o, `takes hold of ${the} and pulls`, run, test, all.filter(p => !behind.includes(p))) : first === 'x' ? 'There is no way to get at it' : first;
  }

  /** Why this can't be thrown there, or null. */
  private far(from: Pt, to: Pt) { const g = this.game, a = square(from); return Math.max(Math.abs(a.x - to.x), Math.abs(a.y - to.y)) * 5 > FAR ? 'That is too far to throw' : !clearLine(g.state.board, a.x + 0.5, a.y + 0.5, to.x + 0.5, to.y + 0.5) ? 'There is a wall in the way' : null; }
  /** Somebody who isn't in a fight yet stands where this would land. That is another matter, and they are asked about it. */
  bystander(to: Pt) { const g = this.game, n = g.world.npcs.find(n => { const s = square(n); return !n.down && s.x === to.x && s.y === to.y; }), foe = g.foes.find(f => !f.dead && !f.hidden && g.covers(f, to)); if (n) g.town.assault(n.id); else if (foe) g.story.provoke(foe); return !!n || !!foe; }
  /** Picks something up and throws it at a square, or at whoever stands there. */
  toss(id: string, to: Pt): string | null {
    const g = this.game, me = g.fighting ? g.mine : g.leader.id, mine = !!me && g.bags.carried[me]?.id === id, o = mine ? g.bags.held(me!) : g.objects.get(id); if (!me) return 'Wait for your turn'; if (!o) return 'There is nothing like that here';
    const sides = mine ? [g.fighting ? g.state.creatures[me].pos : square(g.leader)] : g.sides(o), why = (mine ? null : g.objects.moored(o, true)) ?? unwieldy(o, g.state.creatures[me].scores.str); if (why) return why; if (!g.roomAt(centre(to.x, to.y))) return 'There is nothing but wall there'; const the = `the ${o.kind.name.toLowerCase()}`, does = mine || o.loose && sides[0] && o.squares.some(s => s.x === sides[0].x && s.y === sides[0].y) ? `throws ${the}` : `picks up ${the} and throws it`;
    if (!g.fighting) {
      if (this.bystander(to)) return null;      const off = this.far(mine ? g.leader : o.at, to); if (off) return off; return this.try(o, does, () => { const off = this.far(g.leader, to); if (off) return g.say('info', `${off}.`); this.fly(id, g.leader, to); g.witness(3, `${g.name(me)} throws ${the} across the room.`); g.manners.saw('throw', o); }, undefined, sides);
    }
    const t = Object.values(g.state.creatures).find(c => !c.dead && c.id !== me && !c.hidden && cells(c).some(p => p.x === to.x && p.y === to.y)), go = this.walk(me, sides); if (typeof go === 'string') return go; if (!g.state.creatures[me].action) return 'Action already used'; const at = go.at(-1) ?? g.state.creatures[me].pos;
    if (!t) { const off = this.far(centre(at.x, at.y), to); return off ?? this.try(o, does, () => this.fly(id, g.find(me)!, to), undefined, sides); }
    if (distance({ ...g.state.creatures[me], pos: at }, t) > FAR) return 'That is too far to throw'; this.held = { actor: me, id, target: t.id };
    const cmd: Command = { type: 'attack', actor: me, target: t.id, attack: 'thrown', throw: true }; return go.length ? g.command({ type: 'move', actor: me, path: go }, [cmd]) : g.command(cmd);
  }
  /** It leaves the floor, crosses the room and comes down. */
  fly(id: string, from: Pt, to: Pt, shown = false) {
    const g = this.game, who = g.bags.bearer(id), o = who ? g.bags.held(who) : g.objects.get(id); if (!o) return; if (who) g.bags.let(who); g.objects.mark(id, { away: true }); g.built.rebuild(); const a = { x: from.x, y: from.y }; if (!shown) g.later(0.4, () => { g.fx.push({ kind: 'shot', x: a.x, y: a.y - 0.8, tx: to.x + 0.5, ty: to.y + 0.3, color: '#fff', age: 0, life: 0.4 / g.options.pace, look: `prop:${o.prop!.sprite}` }); g.heard('swing'); }, () => this.land(id, to, o)); else g.later(0, () => this.land(id, to, o));
  }
  private land(id: string, to: Pt, o: Item) {
    const g = this.game, frail = o.kind.of === 'glass' || o.kind.of === 'clay' || o.kind.weak, hp = frail ? 0 : o.hp - g.roll(1, 6); g.built.drop(id, hp > 0 ? g.built.vacant(o, to) : to); g.observe('object', { id, name: o.kind.name, thrown: to });
    if (hp <= 0) return g.wreck(id); g.objects.mark(id, { hp: hp < o.max ? hp : undefined }); g.heard('hit'); const s = g.objects.get(id)?.squares[0]; if (s && (o.burning || o.kind.light)) g.hazards.kindle(s);
  }
}
